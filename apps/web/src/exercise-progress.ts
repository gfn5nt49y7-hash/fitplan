import type { WorkoutSession, WorkoutSessionExercise } from "@fitplan/contracts";

export type ProgressMetric = "weight" | "reps" | "duration";

export function exerciseKey(exercise: WorkoutSessionExercise): string {
  return exercise.exerciseId || exercise.exerciseName.trim().toLocaleLowerCase();
}

export function loggedExercises(workouts: WorkoutSession[]) {
  const names = new Map<string, string>();
  for (const workout of workouts) {
    for (const exercise of workout.exercises) {
      if (exercise.sets.some((set) => !set.isWarmup)) {
        names.set(exerciseKey(exercise), exercise.exerciseName);
      }
    }
  }
  return [...names].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
}

export function exerciseProgress(workouts: WorkoutSession[], key: string) {
  const entries = workouts.flatMap((workout) => workout.exercises
    .filter((exercise) => exerciseKey(exercise) === key)
    .map((exercise) => ({ date: workout.performedAt, sets: exercise.sets.filter((set) => !set.isWarmup) })));
  const allSets = entries.flatMap((entry) => entry.sets);
  const metric: ProgressMetric = allSets.some((set) => (set.weightKg ?? 0) > 0)
    ? "weight" : allSets.some((set) => set.setType === "time" && (set.durationSeconds ?? 0) > 0)
      ? "duration" : "reps";
  const valueFor = (set: typeof allSets[number]) => metric === "weight" ? set.weightKg ?? 0
    : metric === "duration" ? set.durationSeconds ?? 0 : set.reps ?? 0;
  const points = entries.map((entry) => ({
    date: entry.date,
    value: Math.max(0, ...entry.sets.map(valueFor))
  })).filter((point) => point.value > 0).sort((a, b) => a.date.localeCompare(b.date));
  const record = points.length ? points.reduce((best, point) => point.value > best.value ? point : best) : null;
  return { metric, points, record, latest: points.at(-1) ?? null };
}
