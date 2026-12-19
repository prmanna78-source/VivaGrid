"""CSV templates and bulk import for rosters and availability."""

import csv
import io
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, time
from typing import Annotated, Any, Literal

from fastapi import APIRouter, File, Query, Response, UploadFile
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from vivagrid import access, roster, tables
from vivagrid.database import Db
from vivagrid.errors import AppError
from vivagrid.scheduling.types import IST, subject_key

router = APIRouter(prefix="/api")

ImportKind = Literal["examiners", "students", "rooms", "availability"]
MAX_BYTES = 1024 * 1024
MAX_ROWS = 1000
_CSV_ERR = "This line can't be read as CSV."
_SCIENTIFIC_RE = re.compile(r"^\d+(\.\d+)?[eE][+\-]?\d+$")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")

_TEMPLATES: dict[ImportKind, tuple[list[str], list[str]]] = {
    "examiners": (
        ["code", "name", "subjects", "daily_limit", "email", "phone"],
        [
            "EX01",
            "Dr. Meera Nair",
            "Databases|Machine Learning",
            "4",
            "meera.nair@example.com",
            "+919876543210",
        ],
    ),
    "students": (
        ["code", "name", "subject", "guide_code", "email", "phone"],
        [
            "23CS001",
            "Aarav Sharma",
            "Databases",
            "EX01",
            "aarav.sharma@example.com",
            "+919876543211",
        ],
    ),
    "rooms": (["code", "name"], ["R01", "Seminar Hall"]),
    "availability": (
        ["kind", "code", "date", "start", "end"],
        ["student", "23CS001", "2026-12-21", "10:00", "13:00"],
    ),
}
_REQUIRED: dict[ImportKind, tuple[str, ...]] = {
    "examiners": ("code", "name", "subjects"),
    "students": ("code", "name", "subject", "guide_code"),
    "rooms": ("code", "name"),
    "availability": ("kind", "code", "date", "start", "end"),
}
_KNOWN: dict[ImportKind, frozenset[str]] = {k: frozenset(h) for k, (h, _) in _TEMPLATES.items()}
_KIND_MAP: dict[str, roster.RosterKind] = {
    "student": "students",
    "students": "students",
    "examiner": "examiners",
    "examiners": "examiners",
    "room": "rooms",
    "rooms": "rooms",
}


class RowIssue(BaseModel):
    line: int
    column: str | None = None
    message: str


class ImportResult(BaseModel):
    saved: bool
    created: int
    updated: int
    errors: list[RowIssue]
    warnings: list[RowIssue]


@dataclass(frozen=True)
class _ParsedRow:
    line: int
    values: dict[str, str]


@dataclass(frozen=True)
class _ParsedCsv:
    present: frozenset[str]
    rows: list[_ParsedRow]
    errors: list[RowIssue]
    warnings: list[RowIssue]


@dataclass(frozen=True)
class _RosterSpec:
    kind: roster.RosterKind
    model: type[roster.OwnerRow]
    schema: type[BaseModel]
    optional: tuple[str, ...]
    skip: frozenset[str]
    to_payload: Callable[[_ParsedRow, frozenset[str], dict[str, Any]], dict[str, object]]
    check_row: (
        Callable[[_ParsedRow, dict[str, Any], list[RowIssue], list[RowIssue]], bool] | None
    ) = None
    prepare: Callable[[Session, tables.Round], dict[str, Any]] | None = None
    after_create: Callable[[Session, tables.Round, list[roster.OwnerRow]], None] | None = None


def _parse_csv(raw: bytes, kind: ImportKind) -> _ParsedCsv:
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        msg = "Save the file as 'CSV UTF-8' in Excel and upload it again."
        raise AppError(422, "NOT_UTF8", msg) from None

    first_line = text.splitlines()[0] if text else ""
    sep = max((",", ";", "\t"), key=first_line.count)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=sep)
    try:
        raw_header = next(reader, None)
    except csv.Error:
        return _ParsedCsv(frozenset(), [], [RowIssue(line=1, message=_CSV_ERR)], [])
    if (
        raw_header is None
        or not any(c.strip() for c in raw_header)
        or any("\0" in c for c in raw_header)
    ):
        msg = (
            _CSV_ERR if raw_header and any("\0" in c for c in raw_header) else "The file is empty."
        )
        return _ParsedCsv(frozenset(), [], [RowIssue(line=1, message=msg)], [])

    headers = [c.strip().lower() for c in raw_header]
    present = frozenset(h for h in headers if h)
    errors = [
        RowIssue(line=1, column=col, message=f"Missing required column '{col}'.")
        for col in _REQUIRED[kind]
        if col not in present
    ]
    warnings = [
        RowIssue(line=1, column=col, message=f"Unknown column '{col}' will be ignored.")
        for col in dict.fromkeys(h for h in headers if h)
        if col not in _KNOWN[kind]
    ]
    if errors:
        return _ParsedCsv(present, [], errors, warnings)

    rows: list[_ParsedRow] = []
    while True:
        start_line = reader.line_num + 1
        try:
            cells = next(reader)
        except StopIteration:
            break
        except csv.Error:
            errors.append(RowIssue(line=start_line, message=_CSV_ERR))
            break
        if any("\0" in c for c in cells):
            errors.append(RowIssue(line=start_line, message=_CSV_ERR))
            continue
        if not any(c.strip() for c in cells):
            continue
        rows.append(
            _ParsedRow(
                start_line,
                {
                    col: cells[i].strip() if i < len(cells) else ""
                    for i, col in reversed(list(enumerate(headers)))
                    if col
                },
            )
        )
        if len(rows) > MAX_ROWS:
            raise AppError(422, "TOO_MANY_ROWS", f"Upload at most {MAX_ROWS} rows at a time.")
    return _ParsedCsv(present, rows, errors, warnings)


def _pydantic_issues(
    line: int, error: ValidationError, values: dict[str, str], skip: frozenset[str]
) -> list[RowIssue]:
    issues: list[RowIssue] = []
    for item in error.errors():
        field = str(item["loc"][0]) if item["loc"] else None
        if field in skip:
            continue
        msg = item["msg"].removeprefix("Value error, ")
        if field == "phone" and _SCIENTIFIC_RE.match(values.get("phone", "")):
            msg = (
                "Excel shortened this phone number. Format the column as Text, then enter it again."
            )
        issues.append(RowIssue(line=line, column=field, message=msg))
    return issues


def _with_optionals(
    payload: dict[str, object], row: _ParsedRow, present: frozenset[str], fields: tuple[str, ...]
) -> dict[str, object]:
    for field in fields:
        if field in present:
            raw = row.values.get(field, "")
            payload[field] = None if raw == "" else raw
    return payload


def _examiner_payload(r: _ParsedRow, p: frozenset[str], _ctx: dict[str, Any]) -> dict[str, object]:
    return _with_optionals(
        {
            "code": r.values.get("code", ""),
            "name": r.values.get("name", ""),
            "subjects": [s.strip() for s in r.values.get("subjects", "").split("|") if s.strip()],
        },
        r,
        p,
        ("daily_limit", "email", "phone"),
    )


def _student_prepare(db: Session, round: tables.Round) -> dict[str, Any]:
    stmt = select(tables.Examiner).where(
        tables.Examiner.round_id == round.id, tables.Examiner.active.is_(True)
    )
    return {
        "examiners": {e.code: e for e in db.scalars(stmt)},
        "covered": roster.covered_subjects(db, round),
    }


def _student_check(
    r: _ParsedRow, ctx: dict[str, Any], errors: list[RowIssue], warnings: list[RowIssue]
) -> bool:
    guide_code, raw_subj = r.values.get("guide_code", ""), r.values.get("subject", "")
    ok = guide_code in ctx["examiners"]
    if not ok:
        msg = f"'{guide_code}' is not an active examiner in this round."
        errors.append(RowIssue(line=r.line, column="guide_code", message=msg))
    if raw_subj and subject_key(raw_subj) not in ctx["covered"]:
        msg = f"No active examiner covers '{raw_subj}' yet."
        warnings.append(RowIssue(line=r.line, column="subject", message=msg))
    return ok


def _student_payload(r: _ParsedRow, p: frozenset[str], ctx: dict[str, Any]) -> dict[str, object]:
    guide = ctx["examiners"].get(r.values.get("guide_code", ""))
    return _with_optionals(
        {
            "code": r.values.get("code", ""),
            "name": r.values.get("name", ""),
            "subject": r.values.get("subject", ""),
            "guide_id": guide.id if guide is not None else 0,
        },
        r,
        p,
        ("email", "phone"),
    )


def _open_new_room_slots(db: Session, round: tables.Round, created: list[roster.OwnerRow]) -> None:
    slot_ids = db.scalars(select(tables.Slot.id).where(tables.Slot.round_id == round.id)).all()
    db.add_all(
        tables.Availability(round_id=round.id, slot_id=sid, room_id=room.id)
        for room in created
        for sid in slot_ids
    )


_ROSTER_SPECS: dict[roster.RosterKind, _RosterSpec] = {
    "examiners": _RosterSpec(
        "examiners",
        tables.Examiner,
        roster.ExaminerIn,
        ("daily_limit", "email", "phone"),
        frozenset(),
        _examiner_payload,
    ),
    "students": _RosterSpec(
        "students",
        tables.Student,
        roster.StudentIn,
        ("email", "phone"),
        frozenset({"guide_id"}),
        _student_payload,
        _student_check,
        _student_prepare,
    ),
    "rooms": _RosterSpec(
        "rooms",
        tables.Room,
        roster.RoomIn,
        (),
        frozenset(),
        lambda r, _p, _c: {"code": r.values.get("code", ""), "name": r.values.get("name", "")},
        after_create=_open_new_room_slots,
    ),
}


def _import_roster(
    db: Session, round: tables.Round, parsed: _ParsedCsv, dry_run: bool, spec: _RosterSpec
) -> ImportResult:
    errors, warnings = list(parsed.errors), list(parsed.warnings)
    ctx = spec.prepare(db, round) if spec.prepare else {}
    existing = {
        r.code: r
        for r in db.scalars(select(spec.model).where(spec.model.round_id == round.id)).all()
    }
    seen_codes: set[str] = set()
    to_create: list[dict[str, object]] = []
    to_update: list[tuple[roster.OwnerRow, dict[str, object]]] = []
    reactivating = 0

    for row in parsed.rows:
        code = row.values.get("code", "")
        if code and code in seen_codes:
            errors.append(
                RowIssue(
                    line=row.line, column="code", message=f"Duplicate code '{code}' in this file."
                )
            )
            continue
        if code:
            seen_codes.add(code)

        row_ok = spec.check_row(row, ctx, errors, warnings) if spec.check_row else True
        try:
            validated = spec.schema.model_validate(spec.to_payload(row, parsed.present, ctx))
        except ValidationError as exc:
            errors.extend(_pydantic_issues(row.line, exc, row.values, spec.skip))
            continue
        if not row_ok:
            continue

        data = validated.model_dump()
        current = existing.get(str(data["code"]))
        if current is None:
            to_create.append(data)
        else:
            reactivating += not current.active
            to_update.append((current, data))

    adding = len(to_create) + reactivating
    if adding > 0:
        try:
            roster.check_space(db, round, spec.kind, adding)
        except AppError as exc:
            errors.append(RowIssue(line=1, message=exc.message))

    saved = not dry_run and not errors
    if saved:
        new_rows = [spec.model(round_id=round.id, **data) for data in to_create]
        if new_rows:
            db.add_all(new_rows)
            db.flush()
            if spec.after_create:
                spec.after_create(db, round, new_rows)
        for current, data in to_update:
            for field, value in data.items():
                if field == "code" or (field in spec.optional and field not in parsed.present):
                    continue
                setattr(current, field, value)
            current.active = True
        db.flush()
    return ImportResult(
        saved=saved,
        created=len(to_create),
        updated=len(to_update),
        errors=errors,
        warnings=warnings,
    )


def _import_availability(
    db: Session, round: tables.Round, parsed: _ParsedCsv, dry_run: bool
) -> ImportResult:
    errors, warnings = list(parsed.errors), list(parsed.warnings)
    err = lambda line, col, msg: errors.append(RowIssue(line=line, column=col, message=msg))  # noqa: E731

    by_code: dict[str, dict[str, Any]] = {
        k: {r.code: r for r in db.scalars(select(m).where(m.round_id == round.id))}
        for k, m in (
            ("students", tables.Student),
            ("examiners", tables.Examiner),
            ("rooms", tables.Room),
        )
    }
    slots = db.scalars(
        select(tables.Slot).where(tables.Slot.round_id == round.id).order_by(tables.Slot.start_at)
    ).all()
    already_open = {
        (col, oid, av.slot_id)
        for av in db.scalars(
            select(tables.Availability).where(tables.Availability.round_id == round.id)
        ).all()
        for col, oid in (
            ("student_id", av.student_id),
            ("examiner_id", av.examiner_id),
            ("room_id", av.room_id),
        )
        if oid is not None
    }

    to_add: list[tuple[str, int, int]] = []
    people_to_mark: set[tables.Student | tables.Examiner] = set()
    for row in parsed.rows:
        before = len(errors)
        norm_kind = _KIND_MAP.get(row.values.get("kind", "").lower())
        code = row.values.get("code", "")
        owner = by_code[norm_kind].get(code) if norm_kind else None
        if not norm_kind:
            err(row.line, "kind", "Use 'student', 'examiner', or 'room'.")
        elif owner is None:
            err(row.line, "code", f"Unknown {norm_kind[:-1]} code '{code}'.")
        raw_date, raw_start, raw_end = (row.values.get(k, "") for k in ("date", "start", "end"))
        try:
            day = date.fromisoformat(raw_date) if _ISO_DATE_RE.match(raw_date) else None
        except ValueError:
            day = None
        ms, me = _HHMM_RE.match(raw_start), _HHMM_RE.match(raw_end)
        start_t = time(int(ms[1]), int(ms[2])) if ms else None
        end_t = time(int(me[1]), int(me[2])) if me else None
        if day is None:
            err(row.line, "date", "Use date format YYYY-MM-DD.")
        if start_t is None:
            err(row.line, "start", "Use time format HH:MM (24-hour).")
        if end_t is None:
            err(row.line, "end", "Use time format HH:MM (24-hour).")
        if end_t and start_t and end_t <= start_t:
            err(row.line, "end", "End time must be after start time.")
        if len(errors) > before or not owner or not day or not start_t or not end_t:
            continue

        start_dt, end_dt = datetime.combine(day, start_t, IST), datetime.combine(day, end_t, IST)
        matching = [s.id for s in slots if s.start_at >= start_dt and s.end_at <= end_dt]
        if not matching:
            msg = f"No viva slot fits inside {raw_date} {raw_start}–{raw_end}."
            warnings.append(RowIssue(line=row.line, column="start", message=msg))
        col_name = roster.owner_column(owner)
        if isinstance(owner, (tables.Student, tables.Examiner)):
            people_to_mark.add(owner)
        for sid in matching:
            if (key := (col_name, owner.id, sid)) not in already_open:
                already_open.add(key)
                to_add.append(key)

    saved = not dry_run and not errors
    if saved:
        db.add_all(
            tables.Availability(round_id=round.id, slot_id=sid, **{col: oid})
            for col, oid, sid in to_add
        )
        now = datetime.now(UTC)
        for person in people_to_mark:
            person.submitted_at = now
        db.flush()
    return ImportResult(
        saved=saved, created=len(to_add), updated=0, errors=errors, warnings=warnings
    )


@router.get("/imports/{kind}/template")
def get_template(kind: ImportKind, _visitor: access.Coordinator) -> Response:
    header, example = _TEMPLATES[kind]
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(header)
    writer.writerow(example)
    return Response(
        buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{kind}.csv"'},
    )


@router.post("/rounds/{round_id}/imports/{kind}")
def import_csv(
    kind: ImportKind,
    round: access.CurrentRound,
    db: Db,
    file: Annotated[UploadFile, File()],
    dry_run: bool = Query(default=False),
) -> ImportResult:
    raw = file.file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise AppError(413, "FILE_TOO_LARGE", "Upload a CSV file smaller than 1 MB.")
    parsed = _parse_csv(raw, kind)
    return (
        _import_availability(db, round, parsed, dry_run)
        if kind == "availability"
        else _import_roster(db, round, parsed, dry_run, _ROSTER_SPECS[kind])
    )
