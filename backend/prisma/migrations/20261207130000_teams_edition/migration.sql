-- Drużyny przypisane do edycji konkursu (KOALA-17). Istniejące drużyny
-- zostają bez edycji (NULL) i dołączą do pierwszej aktywowanej edycji.
ALTER TABLE "teams" ADD COLUMN "edition_id" UUID;

-- DropIndex
DROP INDEX "teams_teacher_id_category_id_name_key";

-- Nazwa unikalna u nauczyciela w kategorii w ramach edycji. NULLS NOT
-- DISTINCT (PostgreSQL 15+), żeby drużyny bez edycji też nie miały duplikatów.
CREATE UNIQUE INDEX "teams_edition_id_teacher_id_category_id_name_key" ON "teams"("edition_id", "teacher_id", "category_id", "name") NULLS NOT DISTINCT;

-- CreateIndex
CREATE INDEX "teams_edition_id_idx" ON "teams"("edition_id");

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_edition_id_fkey" FOREIGN KEY ("edition_id") REFERENCES "editions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
