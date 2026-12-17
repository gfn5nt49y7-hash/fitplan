import { describe, expect, it } from "vitest";
import type { ExerciseSummary, WorkoutSession } from "@fitplan/contracts";
import { buildTrainingAnalysis } from "./training-analysis";

const exercises = [{ id: "bench", name: "卧推", muscleGroup: "胸部", equipment: "杠铃",
  slug: "bench", movementTags: [], instructions: "", safetyNotes: "" }] as ExerciseSummary[];
function workout(date: string, reps: number, warmupWeight = 100): WorkoutSession {
  return { id: date, performedAt: date, createdVia: "web", exercises: [{
    exerciseId: "bench", exerciseName: "卧推", position: 1, targetReps: 8,
    sets: [
      { setNumber: 1, setType: "weight_reps", isWarmup: true, weightKg: warmupWeight, reps: 5 },
      { setNumber: 2, setType: "weight_reps", weightKg: 40, reps }
    ]
  }] };
}

describe("training analysis", () => {
  it("excludes warmups, counts muscle sets once, and gives optional progress guidance", () => {
    const analysis = buildTrainingAnalysis([
      workout("2026-12-14T10:00:00+08:00", 8),
      workout("2026-12-16T10:00:00+08:00", 8)
    ], exercises, new Date("2026-12-17T12:00:00+08:00"));
    expect(analysis.totalVolumeKgReps).toBe(640);
    expect(analysis.muscleGroups).toEqual([{ name: "胸部", sets: 2 }]);
    expect(analysis.insights[0]?.message).toContain("自行考虑");
  });
});
