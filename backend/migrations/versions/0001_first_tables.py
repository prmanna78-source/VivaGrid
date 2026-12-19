"""first tables"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rate_limits",
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("key", "window_start", name=op.f("pk_rate_limits")),
    )
    op.create_table(
        "rounds",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("first_day", sa.Date(), nullable=False),
        sa.Column("last_day", sa.Date(), nullable=False),
        sa.Column("day_start", sa.Time(), nullable=False),
        sa.Column("day_end", sa.Time(), nullable=False),
        sa.Column("breaks", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("viva_minutes", sa.Integer(), nullable=False),
        sa.Column("gap_minutes", sa.Integer(), nullable=False),
        sa.Column("daily_limit", sa.Integer(), nullable=False),
        sa.Column("require_subject", sa.Boolean(), nullable=False),
        sa.Column("notice_minutes", sa.Integer(), nullable=False),
        sa.Column("availability_open", sa.Boolean(), nullable=False),
        sa.Column("live_timetable_id", sa.Integer(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("daily_limit BETWEEN 0 AND 20", name=op.f("ck_rounds_daily_limit")),
        sa.CheckConstraint("day_end > day_start", name=op.f("ck_rounds_hours_in_order")),
        sa.CheckConstraint("gap_minutes BETWEEN 0 AND 120", name=op.f("ck_rounds_gap_minutes")),
        sa.CheckConstraint("last_day >= first_day", name=op.f("ck_rounds_days_in_order")),
        sa.CheckConstraint(
            "notice_minutes BETWEEN 0 AND 10080", name=op.f("ck_rounds_notice_minutes")
        ),
        sa.CheckConstraint("viva_minutes BETWEEN 5 AND 240", name=op.f("ck_rounds_viva_minutes")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rounds")),
    )
    op.create_table(
        "examiners",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("subjects", sa.ARRAY(sa.Text()), nullable=False),
        sa.Column("daily_limit", sa.Integer(), nullable=True),
        sa.Column("email", sa.Text(), nullable=True),
        sa.Column("phone", sa.Text(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("link_version", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.CheckConstraint("cardinality(subjects) > 0", name=op.f("ck_examiners_has_subject")),
        sa.CheckConstraint("daily_limit BETWEEN 0 AND 20", name=op.f("ck_examiners_daily_limit")),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_examiners_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_examiners")),
        sa.UniqueConstraint("round_id", "code", name=op.f("uq_examiners_round_id_code")),
        sa.UniqueConstraint("round_id", "id", name=op.f("uq_examiners_round_id_id")),
    )
    op.create_table(
        "rooms",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_rooms_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rooms")),
        sa.UniqueConstraint("round_id", "code", name=op.f("uq_rooms_round_id_code")),
        sa.UniqueConstraint("round_id", "id", name=op.f("uq_rooms_round_id_id")),
    )
    op.create_table(
        "slots",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("end_at > start_at", name=op.f("ck_slots_in_order")),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_slots_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_slots")),
        sa.UniqueConstraint("round_id", "id", name=op.f("uq_slots_round_id_id")),
        sa.UniqueConstraint("round_id", "start_at", name=op.f("uq_slots_round_id_start_at")),
    )
    op.create_table(
        "timetables",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("goal", sa.Text(), nullable=True),
        sa.Column("copied_from_id", sa.Integer(), nullable=True),
        sa.Column("live_when_made_id", sa.Integer(), nullable=True),
        sa.Column("metrics", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("changes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("released_pins", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("edit_number", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("status IN ('draft', 'published')", name=op.f("ck_timetables_status")),
        sa.ForeignKeyConstraint(
            ["copied_from_id"],
            ["timetables.id"],
            name=op.f("fk_timetables_copied_from_id"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["live_when_made_id"],
            ["timetables.id"],
            name=op.f("fk_timetables_live_when_made_id"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_timetables_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_timetables")),
        sa.UniqueConstraint("round_id", "id", name=op.f("uq_timetables_round_id_id")),
        sa.UniqueConstraint("round_id", "number", name=op.f("uq_timetables_round_id_number")),
    )
    op.create_table(
        "students",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("guide_id", sa.Integer(), nullable=False),
        sa.Column("email", sa.Text(), nullable=True),
        sa.Column("phone", sa.Text(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("link_version", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["round_id", "guide_id"],
            ["examiners.round_id", "examiners.id"],
            name=op.f("fk_students_round_id_guide_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_students_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_students")),
        sa.UniqueConstraint("round_id", "code", name=op.f("uq_students_round_id_code")),
        sa.UniqueConstraint("round_id", "id", name=op.f("uq_students_round_id_id")),
    )
    op.create_table(
        "availability",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("slot_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=True),
        sa.Column("examiner_id", sa.Integer(), nullable=True),
        sa.Column("room_id", sa.Integer(), nullable=True),
        sa.CheckConstraint(
            "num_nonnulls(student_id, examiner_id, room_id) = 1",
            name=op.f("ck_availability_one_owner"),
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "examiner_id"],
            ["examiners.round_id", "examiners.id"],
            name=op.f("fk_availability_round_id_examiner_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "room_id"],
            ["rooms.round_id", "rooms.id"],
            name=op.f("fk_availability_round_id_room_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "slot_id"],
            ["slots.round_id", "slots.id"],
            name=op.f("fk_availability_round_id_slot_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "student_id"],
            ["students.round_id", "students.id"],
            name=op.f("fk_availability_round_id_student_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_availability")),
        sa.UniqueConstraint(
            "examiner_id", "slot_id", name=op.f("uq_availability_examiner_id_slot_id")
        ),
        sa.UniqueConstraint("room_id", "slot_id", name=op.f("uq_availability_room_id_slot_id")),
        sa.UniqueConstraint(
            "student_id", "slot_id", name=op.f("uq_availability_student_id_slot_id")
        ),
    )
    op.create_index(op.f("ix_availability_round_id"), "availability", ["round_id"], unique=False)
    op.create_index(op.f("ix_availability_slot_id"), "availability", ["slot_id"], unique=False)
    op.create_table(
        "bookings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("timetable_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("slot_id", sa.Integer(), nullable=False),
        sa.Column("room_id", sa.Integer(), nullable=False),
        sa.Column("pinned", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["round_id", "room_id"],
            ["rooms.round_id", "rooms.id"],
            name=op.f("fk_bookings_round_id_room_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "slot_id"],
            ["slots.round_id", "slots.id"],
            name=op.f("fk_bookings_round_id_slot_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "student_id"],
            ["students.round_id", "students.id"],
            name=op.f("fk_bookings_round_id_student_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "timetable_id"],
            ["timetables.round_id", "timetables.id"],
            name=op.f("fk_bookings_round_id_timetable_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bookings")),
        sa.UniqueConstraint(
            "id",
            "round_id",
            "timetable_id",
            "slot_id",
            name=op.f("uq_bookings_id_round_id_timetable_id_slot_id"),
        ),
        sa.UniqueConstraint(
            "timetable_id",
            "slot_id",
            "room_id",
            name=op.f("uq_bookings_timetable_id_slot_id_room_id"),
        ),
        sa.UniqueConstraint(
            "timetable_id", "student_id", name=op.f("uq_bookings_timetable_id_student_id")
        ),
    )
    op.create_table(
        "notices",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("timetable_id", sa.Integer(), nullable=True),
        sa.Column("student_id", sa.Integer(), nullable=True),
        sa.Column("examiner_id", sa.Integer(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("emailed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("email_error", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "(kind = 'invitation') = (timetable_id IS NULL)", name=op.f("ck_notices_kind")
        ),
        sa.CheckConstraint(
            "num_nonnulls(student_id, examiner_id) = 1", name=op.f("ck_notices_one_person")
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "examiner_id"],
            ["examiners.round_id", "examiners.id"],
            name=op.f("fk_notices_round_id_examiner_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "student_id"],
            ["students.round_id", "students.id"],
            name=op.f("fk_notices_round_id_student_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "timetable_id"],
            ["timetables.round_id", "timetables.id"],
            name=op.f("fk_notices_round_id_timetable_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_notices_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notices")),
        sa.UniqueConstraint(
            "timetable_id", "examiner_id", name=op.f("uq_notices_timetable_id_examiner_id")
        ),
        sa.UniqueConstraint(
            "timetable_id", "student_id", name=op.f("uq_notices_timetable_id_student_id")
        ),
    )
    op.create_index(
        "ix_notices_unsent",
        "notices",
        ["round_id"],
        unique=False,
        postgresql_where=sa.text("emailed_at IS NULL"),
    )
    op.create_index(
        "uq_notices_examiner_invitation",
        "notices",
        ["examiner_id"],
        unique=True,
        postgresql_where=sa.text("kind = 'invitation'"),
    )
    op.create_index(
        "uq_notices_student_invitation",
        "notices",
        ["student_id"],
        unique=True,
        postgresql_where=sa.text("kind = 'invitation'"),
    )
    op.create_table(
        "unscheduled",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("timetable_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("facts", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.ForeignKeyConstraint(
            ["round_id", "student_id"],
            ["students.round_id", "students.id"],
            name=op.f("fk_unscheduled_round_id_student_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "timetable_id"],
            ["timetables.round_id", "timetables.id"],
            name=op.f("fk_unscheduled_round_id_timetable_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_unscheduled")),
        sa.UniqueConstraint(
            "timetable_id", "student_id", name=op.f("uq_unscheduled_timetable_id_student_id")
        ),
    )
    op.create_table(
        "booking_examiners",
        sa.Column("booking_id", sa.Integer(), nullable=False),
        sa.Column("seat", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("timetable_id", sa.Integer(), nullable=False),
        sa.Column("slot_id", sa.Integer(), nullable=False),
        sa.Column("examiner_id", sa.Integer(), nullable=False),
        sa.CheckConstraint("seat IN (1, 2)", name=op.f("ck_booking_examiners_seat")),
        sa.ForeignKeyConstraint(
            ["booking_id", "round_id", "timetable_id", "slot_id"],
            ["bookings.id", "bookings.round_id", "bookings.timetable_id", "bookings.slot_id"],
            name=op.f("fk_booking_examiners_booking_id_round_id_timetable_id_slot_id"),
            onupdate="CASCADE",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "examiner_id"],
            ["examiners.round_id", "examiners.id"],
            name=op.f("fk_booking_examiners_round_id_examiner_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("booking_id", "seat", name=op.f("pk_booking_examiners")),
        sa.UniqueConstraint(
            "timetable_id",
            "slot_id",
            "examiner_id",
            name=op.f("uq_booking_examiners_timetable_id_slot_id_examiner_id"),
        ),
    )
    op.create_table(
        "requests",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("round_id", sa.Uuid(), nullable=False),
        sa.Column("booking_id", sa.Integer(), nullable=False),
        sa.Column("student_id", sa.Integer(), nullable=True),
        sa.Column("examiner_id", sa.Integer(), nullable=True),
        sa.Column("slot_id", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('open', 'closed', 'declined')", name=op.f("ck_requests_status")
        ),
        sa.CheckConstraint(
            "num_nonnulls(student_id, examiner_id) = 1", name=op.f("ck_requests_one_person")
        ),
        sa.ForeignKeyConstraint(
            ["booking_id"], ["bookings.id"], name=op.f("fk_requests_booking_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "examiner_id"],
            ["examiners.round_id", "examiners.id"],
            name=op.f("fk_requests_round_id_examiner_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "slot_id"],
            ["slots.round_id", "slots.id"],
            name=op.f("fk_requests_round_id_slot_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id", "student_id"],
            ["students.round_id", "students.id"],
            name=op.f("fk_requests_round_id_student_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["round_id"], ["rounds.id"], name=op.f("fk_requests_round_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_requests")),
    )
    op.create_index(
        "uq_requests_open_examiner",
        "requests",
        ["examiner_id", "slot_id"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
    )
    op.create_index(
        "uq_requests_open_student",
        "requests",
        ["student_id", "slot_id"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
    )
    # Rounds and timetables point at each other, so this one waits until both exist.
    op.create_foreign_key(
        op.f("fk_rounds_live_timetable_id"),
        "rounds",
        "timetables",
        ["live_timetable_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_rounds_live_timetable_id"), "rounds", type_="foreignkey")
    op.drop_index(
        "uq_requests_open_student",
        table_name="requests",
        postgresql_where=sa.text("status = 'open'"),
    )
    op.drop_index(
        "uq_requests_open_examiner",
        table_name="requests",
        postgresql_where=sa.text("status = 'open'"),
    )
    op.drop_table("requests")
    op.drop_table("booking_examiners")
    op.drop_table("unscheduled")
    op.drop_index(
        "uq_notices_student_invitation",
        table_name="notices",
        postgresql_where=sa.text("kind = 'invitation'"),
    )
    op.drop_index(
        "uq_notices_examiner_invitation",
        table_name="notices",
        postgresql_where=sa.text("kind = 'invitation'"),
    )
    op.drop_index(
        "ix_notices_unsent", table_name="notices", postgresql_where=sa.text("emailed_at IS NULL")
    )
    op.drop_table("notices")
    op.drop_table("bookings")
    op.drop_index(op.f("ix_availability_slot_id"), table_name="availability")
    op.drop_index(op.f("ix_availability_round_id"), table_name="availability")
    op.drop_table("availability")
    op.drop_table("students")
    op.drop_table("timetables")
    op.drop_table("slots")
    op.drop_table("rooms")
    op.drop_table("examiners")
    op.drop_table("rounds")
    op.drop_table("rate_limits")
