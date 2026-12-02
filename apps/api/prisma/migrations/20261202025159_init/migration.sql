-- Overlap rules need btree_gist (uuid = in a GiST exclusion constraint).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateEnum
CREATE TYPE "lesson_status" AS ENUM ('booked', 'cancelled', 'no_show');

-- CreateEnum
CREATE TYPE "lesson_change_kind" AS ENUM ('booked', 'moved', 'cancelled');

-- CreateTable
CREATE TABLE "tutors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(16) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "subject" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tutor_id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(0) NOT NULL,
    "duration_min" INTEGER NOT NULL,
    "status" "lesson_status" NOT NULL DEFAULT 'booked',
    -- Hand-edited: generated columns (Prisma reads them, never writes them).
    "slot" tsrange GENERATED ALWAYS AS (tsrange("starts_at", "starts_at" + "duration_min" * interval '1 minute', '[)')) STORED,
    "blocks_slot" BOOLEAN GENERATED ALWAYS AS ("status" <> 'cancelled' AND NOT "exempt_from_rules") STORED,
    "source_ref" VARCHAR(32),
    "note" VARCHAR(500),
    "import_issue" VARCHAR(500),
    "exempt_from_rules" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_students" (
    "lesson_id" UUID NOT NULL,
    "seat" SMALLINT NOT NULL,
    "student_id" UUID NOT NULL,
    "slot" tsrange,
    "blocks_slot" BOOLEAN,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_students_pkey" PRIMARY KEY ("lesson_id","seat")
);

-- CreateTable
CREATE TABLE "lesson_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lesson_id" UUID NOT NULL,
    "kind" "lesson_change_kind" NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "after_cutoff" BOOLEAN NOT NULL,
    "reason" VARCHAR(200),
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tutors_code_key" ON "tutors"("code");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_code_key" ON "rooms"("code");

-- CreateIndex
CREATE UNIQUE INDEX "students_full_name_key" ON "students"("full_name");

-- CreateIndex
CREATE INDEX "lessons_starts_at_idx" ON "lessons"("starts_at");

-- CreateIndex
CREATE INDEX "lessons_tutor_id_starts_at_idx" ON "lessons"("tutor_id", "starts_at");

-- CreateIndex
CREATE INDEX "lesson_students_student_id_idx" ON "lesson_students"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_students_lesson_id_student_id_key" ON "lesson_students"("lesson_id", "student_id");

-- CreateIndex
CREATE INDEX "lesson_changes_lesson_id_created_at_idx" ON "lesson_changes"("lesson_id", "created_at");

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_tutor_id_fkey" FOREIGN KEY ("tutor_id") REFERENCES "tutors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_students" ADD CONSTRAINT "lesson_students_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_students" ADD CONSTRAINT "lesson_students_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_changes" ADD CONSTRAINT "lesson_changes_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────────────────────── Centre rules (hand-written; Prisma cannot model these) ─────────────────────────
-- See docs/adr/0001-conflicts-enforced-by-postgres.md. Rows marked exempt_from_rules come only from the
-- seed (history that already broke a rule) and must carry an import_issue saying why.

ALTER TABLE "lessons"
  ADD CONSTRAINT "lessons_duration_check" CHECK ("duration_min" IN (60, 90)),
  ADD CONSTRAINT "lessons_exemption_has_reason" CHECK (NOT "exempt_from_rules" OR "import_issue" IS NOT NULL),
  -- Closed on Monday (ISO weekday 1).
  ADD CONSTRAINT "lessons_open_day" CHECK ("exempt_from_rules" OR extract(isodow FROM "starts_at") <> 1),
  -- Mid-morning to mid-evening: start >= 09:00, end <= 21:30, same day.
  ADD CONSTRAINT "lessons_opening_hours" CHECK (
    "exempt_from_rules" OR (
      "starts_at"::time >= time '09:00'
      AND "starts_at" + "duration_min" * interval '1 minute' <= "starts_at"::date + time '21:30'
    )
  ),
  ADD CONSTRAINT "lessons_revision_positive" CHECK ("revision" >= 1),
  -- A room holds one lesson at a time; a tutor is in one room at a time. Cancelled lessons free the slot,
  -- no-shows do not (blocks_slot).
  ADD CONSTRAINT "lessons_room_free" EXCLUDE USING gist ("room_id" WITH =, "slot" WITH &&) WHERE ("blocks_slot"),
  ADD CONSTRAINT "lessons_tutor_free" EXCLUDE USING gist ("tutor_id" WITH =, "slot" WITH &&) WHERE ("blocks_slot"),
  -- Target for the composite FK below.
  ADD CONSTRAINT "lessons_id_slot_key" UNIQUE ("id", "slot", "blocks_slot");

-- Seat 1 = the student; seat 2 = the second student of an exam pair. Nobody else fits.
ALTER TABLE "lesson_students"
  ADD CONSTRAINT "lesson_students_seat_check" CHECK ("seat" IN (1, 2)),
  -- The seat carries the lesson's slot; ON UPDATE CASCADE keeps it in sync when a lesson moves or its
  -- status changes, which re-checks every student. MATCH FULL forbids a NULL copy that would skip the check.
  ADD CONSTRAINT "lesson_students_lesson_slot_fkey" FOREIGN KEY ("lesson_id", "slot", "blocks_slot")
    REFERENCES "lessons" ("id", "slot", "blocks_slot") MATCH FULL ON UPDATE CASCADE ON DELETE CASCADE,
  -- A student is in one place at a time.
  ADD CONSTRAINT "lesson_students_student_free" EXCLUDE USING gist ("student_id" WITH =, "slot" WITH &&) WHERE ("blocks_slot");
