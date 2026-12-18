CREATE TABLE "workout_drafts" (
  "user_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "payload" JSONB NOT NULL,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "workout_drafts_pkey" PRIMARY KEY ("user_id", "kind")
);

ALTER TABLE "workout_drafts" ADD CONSTRAINT "workout_drafts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
