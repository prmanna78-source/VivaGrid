"""Outbox email sending through Gmail SMTP."""

import contextlib
import smtplib
import time
from datetime import UTC, datetime
from email.message import EmailMessage

from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from vivagrid import access, settings
from vivagrid.database import engine
from vivagrid.errors import AppError
from vivagrid.tables import Examiner, Notice, Round, Student


class SendResult(BaseModel):
    sent: int
    failed: int
    left: int
    stopped: str | None


def require_email_ready(round: Round) -> tuple[str, str]:
    """Ensure this round can send email and Gmail credentials are configured."""
    if round.is_demo:
        raise AppError(403, "DEMO_NO_EMAIL", "Demo rounds can't send email.")
    s = settings.get()
    if not s.gmail_user or not s.gmail_app_password:
        raise AppError(409, "EMAIL_NOT_SET_UP", "Email is not set up on this server.")
    return s.gmail_user, s.gmail_app_password


def waiting_notices_filter(round_id: object, *, include_failed: bool = False) -> list:
    has_email = func.coalesce(Student.email, Examiner.email)
    is_active = func.coalesce(Student.active, Examiner.active)
    clauses = [
        Notice.round_id == round_id,
        Notice.emailed_at.is_(None),
        has_email.is_not(None),
        has_email != "",
        or_(Notice.kind != "invitation", is_active.is_(True)),
    ]
    if not include_failed:
        clauses.append(Notice.email_error.is_(None))
    return clauses


def _decode(raw: bytes | str) -> str:
    return raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else raw


def _smtp_error_details(
    err: smtplib.SMTPRecipientsRefused | smtplib.SMTPDataError | smtplib.SMTPSenderRefused,
    address: str,
) -> tuple[int | None, str]:
    if isinstance(err, smtplib.SMTPRecipientsRefused):
        first = next(iter(err.recipients.values()), None)
        code, raw = first if first is not None else (None, "")
        text = _decode(raw)
    else:
        code = err.smtp_code
        text = _decode(err.smtp_error)
    clean = " ".join(text.replace(address, "[address]").split())
    return code, clean


def _build_message(
    sender: str,
    recipient_email: str,
    recipient_name: str,
    round: Round,
    notice: Notice,
    person: access.Person,
) -> EmailMessage:
    if notice.kind == "invitation":
        raw_subject = f"Your private page for {round.name}"
    else:
        raw_subject = f"Your viva time: {round.name}"
    subject = " ".join(raw_subject.split())

    body = (
        f"Hi {recipient_name},\n\n"
        f"{notice.body}\n\n"
        f"Your private page: {access.page_url(person)}\n"
        "This link is only for you, so please don't forward it."
    )

    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = recipient_email
    msg["Subject"] = subject
    msg.set_content(body, subtype="plain", charset="utf-8")
    return msg


def _collect_waiting_ids(db: Session, round: Round, *, retry_failed: bool, limit: int) -> list[int]:
    stmt = (
        select(Notice.id)
        .outerjoin(Student, Notice.student_id == Student.id)
        .outerjoin(Examiner, Notice.examiner_id == Examiner.id)
        .where(*waiting_notices_filter(round.id, include_failed=retry_failed))
        .order_by(Notice.created_at.asc(), Notice.id.asc())
        .limit(limit)
    )
    return list(db.scalars(stmt))


def _count_left(db: Session, round: Round) -> int:
    stmt = (
        select(func.count(Notice.id))
        .outerjoin(Student, Notice.student_id == Student.id)
        .outerjoin(Examiner, Notice.examiner_id == Examiner.id)
        .where(*waiting_notices_filter(round.id, include_failed=False))
    )
    return db.scalar(stmt) or 0


def send_batch(round: Round, retry_failed: bool = False, limit: int = 20) -> SendResult:
    """Send up to `limit` queued notices for `round`, committing after each email."""
    gmail_user, gmail_password = require_email_ready(round)

    with Session(engine(), expire_on_commit=False) as db:
        with db.begin():
            notice_ids = _collect_waiting_ids(db, round, retry_failed=retry_failed, limit=limit)
            if not notice_ids:
                left = _count_left(db, round)
                return SendResult(sent=0, failed=0, left=left, stopped=None)

        try:
            server = smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=10)
            server.login(gmail_user, gmail_password)
        except (OSError, smtplib.SMTPException):
            raise AppError(
                502, "EMAIL_FAILED", "Couldn't connect to Gmail. Check the email settings."
            ) from None

        sent = 0
        failed = 0
        stopped: str | None = None
        started = time.monotonic()

        try:
            for notice_id in notice_ids:
                if time.monotonic() - started >= 40.0:
                    stopped = "Stopped after 40 seconds. Run again to send the rest."
                    break

                with db.begin():
                    notice = db.scalars(
                        select(Notice)
                        .where(Notice.id == notice_id)
                        .with_for_update(skip_locked=True)
                    ).first()
                    if notice is None or notice.emailed_at is not None:
                        continue
                    if not retry_failed and notice.email_error is not None:
                        continue

                    row = (
                        db.get(Student, notice.student_id)
                        if notice.student_id is not None
                        else db.get(Examiner, notice.examiner_id)
                    )
                    if row is None or not row.email:
                        continue
                    if notice.kind == "invitation" and not row.active:
                        continue

                    person = access.Person.of(row, round)
                    msg = _build_message(gmail_user, row.email, row.name, round, notice, person)

                    try:
                        server.send_message(msg)
                    except (
                        smtplib.SMTPRecipientsRefused,
                        smtplib.SMTPDataError,
                        smtplib.SMTPSenderRefused,
                    ) as err:
                        code, text = _smtp_error_details(err, row.email)
                        if "5.4.5" in text:
                            stopped = "Gmail's daily sending limit was reached. Try again later."
                            break
                        prefix = f"{code} " if code is not None else ""
                        notice.email_error = f"{prefix}{text}".strip()[:200] or "Email refused."
                        failed += 1
                    except (smtplib.SMTPException, OSError):
                        stopped = "Connection to Gmail was lost. Run again to send the rest."
                        break
                    else:
                        notice.emailed_at = datetime.now(UTC)
                        notice.email_error = None
                        sent += 1
        finally:
            with contextlib.suppress(OSError, smtplib.SMTPException):
                server.quit()

        with db.begin():
            left = _count_left(db, round)

    return SendResult(sent=sent, failed=failed, left=left, stopped=stopped)


def create_invitations(db: Session, round: Round) -> int:
    """Create invitation notices for active people with an email who don't have one yet."""
    require_email_ready(round)
    db.refresh(round, with_for_update=True)  # a double click waits here, then finds the first batch
    body = (
        f"You're part of {round.name}. "
        "Use your private page to mark when you're free and to see your viva times."
    )
    created = 0

    students = db.scalars(
        select(Student).where(
            Student.round_id == round.id,
            Student.active.is_(True),
            Student.email.is_not(None),
            Student.email != "",
            ~select(Notice.id)
            .where(Notice.student_id == Student.id, Notice.kind == "invitation")
            .exists(),
        )
    )
    for student in students:
        db.add(
            Notice(
                round_id=round.id,
                kind="invitation",
                timetable_id=None,
                student_id=student.id,
                body=body,
            )
        )
        created += 1

    examiners = db.scalars(
        select(Examiner).where(
            Examiner.round_id == round.id,
            Examiner.active.is_(True),
            Examiner.email.is_not(None),
            Examiner.email != "",
            ~select(Notice.id)
            .where(Notice.examiner_id == Examiner.id, Notice.kind == "invitation")
            .exists(),
        )
    )
    for examiner in examiners:
        db.add(
            Notice(
                round_id=round.id,
                kind="invitation",
                timetable_id=None,
                examiner_id=examiner.id,
                body=body,
            )
        )
        created += 1

    db.flush()
    return created


def email_status(db: Session, round: Round) -> dict[str, object]:
    """Return queue counts, failed rows, and active people without an email address."""
    waiting = _count_left(db, round)
    sent = (
        db.scalar(
            select(func.count(Notice.id))
            .outerjoin(Student, Notice.student_id == Student.id)
            .outerjoin(Examiner, Notice.examiner_id == Examiner.id)
            .where(
                Notice.round_id == round.id,
                Notice.emailed_at.is_not(None),
                func.coalesce(Student.email, Examiner.email).is_not(None),
                func.coalesce(Student.email, Examiner.email) != "",
            )
        )
        or 0
    )

    failed_rows = db.execute(
        select(
            func.coalesce(Student.name, Examiner.name).label("name"),
            Notice.email_error,
        )
        .outerjoin(Student, Notice.student_id == Student.id)
        .outerjoin(Examiner, Notice.examiner_id == Examiner.id)
        .where(
            Notice.round_id == round.id,
            Notice.emailed_at.is_(None),
            Notice.email_error.is_not(None),
            func.coalesce(Student.email, Examiner.email).is_not(None),
            func.coalesce(Student.email, Examiner.email) != "",
        )
        .order_by(Notice.created_at.asc(), Notice.id.asc())
    )
    failed = [{"name": name, "error": error} for name, error in failed_rows]

    no_email_students = db.scalars(
        select(Student.name).where(
            and_(
                Student.round_id == round.id,
                Student.active.is_(True),
                or_(Student.email.is_(None), Student.email == ""),
            )
        )
    )
    no_email_examiners = db.scalars(
        select(Examiner.name).where(
            and_(
                Examiner.round_id == round.id,
                Examiner.active.is_(True),
                or_(Examiner.email.is_(None), Examiner.email == ""),
            )
        )
    )
    no_email = sorted([*no_email_students, *no_email_examiners])
    return {"waiting": waiting, "sent": sent, "failed": failed, "no_email": no_email}
