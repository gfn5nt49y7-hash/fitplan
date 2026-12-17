CREATE TABLE "training_goals" (
  "user_id" TEXT NOT NULL,
  "weekly_workouts" INTEGER NOT NULL DEFAULT 3,
  "exercise_key" TEXT,
  "exercise_name" TEXT,
  "metric" TEXT,
  "target" DECIMAL(8,2),
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "training_goals_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "training_goals" ADD CONSTRAINT "training_goals_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
