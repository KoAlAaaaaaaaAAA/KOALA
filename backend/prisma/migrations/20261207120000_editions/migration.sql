-- CreateEnum
CREATE TYPE "edition_status" AS ENUM ('DRAFT', 'ACTIVE', 'FINISHED');

-- CreateEnum
CREATE TYPE "edition_stage_kind" AS ENUM ('STAGE_I_SERIES_1', 'STAGE_I_SERIES_2', 'STAGE_II', 'STAGE_III');

-- CreateTable
CREATE TABLE "editions" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "edition_status" NOT NULL DEFAULT 'DRAFT',
    "registration_starts_at" TIMESTAMP(3) NOT NULL,
    "registration_ends_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "activated_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "editions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "edition_stages" (
    "id" UUID NOT NULL,
    "edition_id" UUID NOT NULL,
    "kind" "edition_stage_kind" NOT NULL,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),

    CONSTRAINT "edition_stages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "editions_name_key" ON "editions"("name");

-- CreateIndex
CREATE INDEX "editions_status_idx" ON "editions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "edition_stages_edition_id_kind_key" ON "edition_stages"("edition_id", "kind");

-- AddForeignKey
ALTER TABLE "edition_stages" ADD CONSTRAINT "edition_stages_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "editions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tylko jedna edycja może być aktywna naraz (KOALA-17). Prisma nie obsługuje
-- indeksów częściowych w schemacie, więc indeks jest tylko tutaj.
CREATE UNIQUE INDEX "editions_single_active" ON "editions"("status") WHERE "status" = 'ACTIVE';

-- Spójność dat niezależnie od walidacji w API.
ALTER TABLE "editions" ADD CONSTRAINT "editions_dates_check"
    CHECK ("registration_starts_at" < "registration_ends_at" AND "registration_ends_at" <= "ends_at");
ALTER TABLE "edition_stages" ADD CONSTRAINT "edition_stages_dates_check"
    CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "starts_at" < "ends_at");
