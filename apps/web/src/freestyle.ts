import type { ExerciseSummary, WorkoutSession, WorkoutSet, WorkoutSetType } from "@fitplan/contracts";
import { createEditableSet, isEditableSet, toWorkoutSets, type EditableSet } from "./workout-draft";

export interface FreestyleEntry {
  key: string;
  exerciseId: string;
  exerciseName: string;
  setType: WorkoutSetType;
  sets: EditableSet[];
}

export interface FreestyleDraft {
  version: 1;
  userId: string;
  entries: FreestyleEntry[];
  durationMinutes: number;
  restDurationSeconds: number;
  restEndsAt: number | null;
  savedAt?: number;
}

export function freestyleDraftKey(userId: string): string {
  return `fitplan_freestyle_draft_v1_${userId}`;
}

export function parseFreestyleDraft(raw: string | null, userId: string): FreestyleDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as FreestyleDraft;
    if (value.version !== 1 || value.userId !== userId || !Array.isArray(value.entries)
      || value.entries.length > 50 || !Number.isInteger(value.durationMinutes)
      || value.durationMinutes < 1 || value.durationMinutes > 1440) return null;
    if (!value.entries.every((entry) => typeof entry.key === "string"
      && typeof entry.exerciseId === "string" && typeof entry.exerciseName === "string"
      && ["weight_reps", "bodyweight", "time"].includes(entry.setType)
      && Array.isArray(entry.sets) && entry.sets.length >= 1 && entry.sets.length <= 30
      && entry.sets.every(isEditableSet))) return null;
    return value;
  } catch { return null; }
}

export function lastFreestyleSets(workouts: WorkoutSession[], exercise: ExerciseSummary): WorkoutSet[] {
  return workouts.flatMap((workout) => workout.exercises.map((item) => ({ item, date: workout.performedAt })))
    .filter(({ item }) => item.exerciseId === exercise.id || item.exerciseName === exercise.name)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.item.sets ?? [];
}

export function createFreestyleEntry(exercise: ExerciseSummary, previous: WorkoutSet[] = []): FreestyleEntry {
  const setType: WorkoutSetType = exercise.trackingType ?? previous[0]?.setType
    ?? (exercise.slug === "plank" ? "time" : exercise.equipment === "无器械" ? "bodyweight" : "weight_reps");
  return {
    key: crypto.randomUUID(), exerciseId: exercise.id, exerciseName: exercise.name, setType,
    sets: previous.length
      ? previous.slice(0, 30).map((set) => createEditableSet(setType, set.reps ?? 10, set.durationSeconds ?? 30, set))
      : [createEditableSet(setType)]
  };
}

export function toFreestyleExercises(entries: FreestyleEntry[]) {
  return entries.map((entry, index) => ({
    exerciseId: entry.exerciseId, exerciseName: entry.exerciseName, position: index + 1,
    sets: toWorkoutSets(entry.sets)
  }));
}
