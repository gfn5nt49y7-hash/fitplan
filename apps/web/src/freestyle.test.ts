import { describe, expect, it } from "vitest";
import type { ExerciseSummary, WorkoutSession } from "@fitplan/contracts";
import { createFreestyleEntry, freestyleDraftKey, lastFreestyleSets, parseFreestyleDraft,
  toFreestyleExercises } from "./freestyle";

const exercise = { id: "bench", name: "卧推", slug: "bench", equipment: "杠铃" } as ExerciseSummary;
const workout = { performedAt: "2026-12-16T10:00:00Z", exercises: [{ exerciseId: "bench",
  exerciseName: "卧推", position: 1, sets: [{ setNumber: 1, setType: "weight_reps", weightKg: 42.5, reps: 8 }] }] } as WorkoutSession;

describe("freestyle workout", () => {
  it("keeps drafts specific to one account and restores the previous set values", () => {
    const entry = createFreestyleEntry(exercise, lastFreestyleSets([workout], exercise));
    expect(entry.sets[0]?.weightKg).toBe("42.5");
    expect(toFreestyleExercises([entry])[0]?.sets[0]?.weightKg).toBe(42.5);
    const raw = JSON.stringify({ version: 1, userId: "alice", entries: [entry],
      durationMinutes: 35, restDurationSeconds: 90, restEndsAt: null });
    expect(parseFreestyleDraft(raw, "alice")?.entries).toHaveLength(1);
    expect(parseFreestyleDraft(raw, "bob")).toBeNull();
    expect(freestyleDraftKey("alice")).not.toBe(freestyleDraftKey("bob"));
  });
});
