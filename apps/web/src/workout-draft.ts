import type { WorkoutSet, WorkoutSetType } from "@fitplan/contracts";

export interface EditableSet {
  key: string;
  setType: WorkoutSetType;
  isWarmup: boolean;
  weightKg: string;
  reps: number;
  durationSeconds: number;
  rpe?: number;
  completed: boolean;
}

export function createEditableSet(
  setType: WorkoutSetType,
  reps = 10,
  durationSeconds = 30,
  source?: WorkoutSet
): EditableSet {
  return {
    key: crypto.randomUUID(),
    setType: source?.setType ?? setType,
    isWarmup: source?.isWarmup ?? false,
    weightKg: source?.weightKg === undefined ? "" : String(source.weightKg),
    reps: source?.reps ?? reps,
    durationSeconds: source?.durationSeconds ?? durationSeconds,
    ...(source?.rpe === undefined ? {} : { rpe: source.rpe }),
    completed: false
  };
}

export function toWorkoutSets(sets: EditableSet[]): WorkoutSet[] {
  return sets.map((set, index) => ({
    setNumber: index + 1,
    setType: set.setType,
    isWarmup: set.isWarmup,
    ...(set.rpe === undefined ? {} : { rpe: set.rpe }),
    ...(set.weightKg.trim() === "" ? {} : { weightKg: Number(set.weightKg.replace(",", ".")) }),
    ...(set.setType === "time"
      ? { durationSeconds: set.durationSeconds }
      : { reps: set.reps })
  }));
}

export function isEditableSet(value: unknown): value is EditableSet {
  if (!value || typeof value !== "object") return false;
  const set = value as Partial<EditableSet>;
  return typeof set.key === "string"
    && ["weight_reps", "bodyweight", "time"].includes(set.setType ?? "")
    && typeof set.isWarmup === "boolean"
    && typeof set.weightKg === "string"
    && Number.isInteger(set.reps)
    && Number.isInteger(set.durationSeconds)
    && (set.rpe === undefined || typeof set.rpe === "number")
    && typeof set.completed === "boolean";
}
