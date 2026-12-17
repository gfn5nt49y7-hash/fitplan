import type { ExerciseGoal, WorkoutSession, WorkoutSessionExercise } from "@fitplan/contracts";
import { exerciseKey } from "./exercise-progress";

export interface WeekReview {
  start: Date;
  end: Date;
  workoutCount: number;
  workingSets: number;
  durationMinutes: number;
  newRecords: number;
}

function monday(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function bestWorkingValue(exercise: WorkoutSessionExercise): { metric: ExerciseGoal["metric"]; value: number } {
  const sets = exercise.sets.filter((set) => !set.isWarmup);
  if (sets.some((set) => (set.weightKg ?? 0) > 0)) {
    return { metric: "weight", value: Math.max(0, ...sets.map((set) => set.weightKg ?? 0)) };
  }
  if (sets.some((set) => set.setType === "time")) {
    return { metric: "duration", value: Math.max(0, ...sets.map((set) => set.durationSeconds ?? 0)) };
  }
  return { metric: "reps", value: Math.max(0, ...sets.map((set) => set.reps ?? 0)) };
}

export function bestForGoal(workouts: WorkoutSession[], goal: ExerciseGoal): number {
  let best = 0;
  for (const workout of workouts) {
    for (const exercise of workout.exercises) {
      if (exerciseKey(exercise) !== goal.key) continue;
      for (const set of exercise.sets) {
        if (set.isWarmup) continue;
        const value = goal.metric === "weight" ? set.weightKg ?? 0
          : goal.metric === "duration" ? set.durationSeconds ?? 0 : set.reps ?? 0;
        best = Math.max(best, value);
      }
    }
  }
  return best;
}

export function buildWeeklyReviews(workouts: WorkoutSession[], today = new Date()): WeekReview[] {
  const currentStart = monday(today);
  const weeks = Array.from({ length: 4 }, (_, index) => {
    const start = new Date(currentStart);
    start.setDate(start.getDate() - (3 - index) * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { start, end, workoutCount: 0, workingSets: 0, durationMinutes: 0, newRecords: 0 };
  });
  const best = new Map<string, number>();
  for (const workout of [...workouts].sort((a, b) => a.performedAt.localeCompare(b.performedAt))) {
    const date = new Date(workout.performedAt);
    if (!Number.isFinite(date.getTime()) || date > today) continue;
    const week = weeks.find((item) => date >= item.start && date < item.end);
    if (week) {
      week.workoutCount += 1;
      week.durationMinutes += workout.durationMinutes ?? 0;
    }
    for (const exercise of workout.exercises) {
      const workingSets = exercise.sets.filter((set) => !set.isWarmup);
      if (week) week.workingSets += workingSets.length;
      const { metric, value } = bestWorkingValue(exercise);
      if (!value) continue;
      const key = exerciseKey(exercise) + ":" + metric;
      const previous = best.get(key);
      if (week && previous !== undefined && value > previous) week.newRecords += 1;
      best.set(key, Math.max(previous ?? 0, value));
    }
  }
  return weeks.reverse();
}
