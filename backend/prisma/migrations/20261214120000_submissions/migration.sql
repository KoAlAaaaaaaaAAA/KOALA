-- CreateEnum
CREATE TYPE "submission_status" AS ENUM ('SUBMITTED', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "submitted_by_id" UUID,
    "version" INTEGER NOT NULL,
    "status" "submission_status" NOT NULL DEFAULT 'SUBMITTED',
    "answer_text" TEXT,
    "file_name" TEXT,
    "file_type" TEXT,
    "file_size" INTEGER,
    "file_sha256" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_files" (
    "submission_id" UUID NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "submission_files_pkey" PRIMARY KEY ("submission_id")
);

-- CreateIndex
CREATE INDEX "submissions_team_id_idx" ON "submissions"("team_id");

-- CreateIndex
CREATE INDEX "submissions_submitted_by_id_idx" ON "submissions"("submitted_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_task_id_team_id_version_key" ON "submissions"("task_id", "team_id", "version");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_files" ADD CONSTRAINT "submission_files_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Numer wersji zaczyna się od 1, a zgłoszenie musi mieć tekst albo plik (KOALA-103).
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_version_check" CHECK ("version" >= 1);
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_content_check" CHECK ("answer_text" IS NOT NULL OR "file_name" IS NOT NULL);
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_file_size_check" CHECK ("file_size" IS NULL OR "file_size" > 0);
