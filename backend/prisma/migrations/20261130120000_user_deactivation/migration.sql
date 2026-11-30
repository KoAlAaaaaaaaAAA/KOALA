-- KOALA-91: ręczna dezaktywacja kont przez administratora
ALTER TABLE "users" ADD COLUMN     "deactivated_at" TIMESTAMP(3),
ADD COLUMN     "deactivation_reason" TEXT;

