ALTER TABLE "exercises" ADD COLUMN "owner_id" TEXT;
ALTER TABLE "exercises" ADD COLUMN "tracking_type" TEXT;

CREATE INDEX "exercises_owner_id_idx" ON "exercises"("owner_id");

ALTER TABLE "exercises" ADD CONSTRAINT "exercises_owner_id_fkey"
  FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
