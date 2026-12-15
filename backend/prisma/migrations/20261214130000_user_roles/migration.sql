-- AlterTable
ALTER TABLE "users" ADD COLUMN     "roles" "role"[] DEFAULT ARRAY[]::"role"[];

-- Konto może mieć kilka ról (KOALA-147/149). Istniejące konta dostają swoją
-- dotychczasową rolę.
UPDATE "users" SET "roles" = ARRAY["role"];

-- Przy zakładaniu konta (rejestracja nauczyciela, konta uczniów, skrypty)
-- wystarczy podać rolę główną – lista ról uzupełnia się sama.
CREATE FUNCTION "users_default_roles"() RETURNS trigger AS $$
BEGIN
  IF NEW."roles" IS NULL OR cardinality(NEW."roles") = 0 THEN
    NEW."roles" := ARRAY[NEW."role"];
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_default_roles"
  BEFORE INSERT OR UPDATE OF "role", "roles" ON "users"
  FOR EACH ROW EXECUTE FUNCTION "users_default_roles"();

-- Rola główna zawsze należy do listy ról.
ALTER TABLE "users" ADD CONSTRAINT "users_role_in_roles" CHECK ("roles" IS NOT NULL AND "role" = ANY("roles"));

-- Filtrowanie listy użytkowników po roli (KOALA-148).
CREATE INDEX "users_roles_idx" ON "users" USING GIN ("roles");
