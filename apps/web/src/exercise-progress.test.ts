import { describe, expect, it } from "vitest";
import type { WorkoutSession } from "@fitplan/contracts";
import { exerciseProgress, loggedExercises } from "./exercise-progress";

function workout(date: string, weight: number, warmupWeight: number): WorkoutSession {
  return {
    id: date, performedAt: date, createdVia: "web", exercises: [{
      exerciseId: "squat", exerciseName: "深蹲", position: 1,
      sets: [
        { setNumber: 1, setType: "weight_reps", isWarmup: true, weightKg: warmupWeight, reps: 5 },
        { setNumber: 2, setType: "weight_reps", weightKg: weight, reps: 8 }
      ]
    }]
  };
}

describe("exercise progress", () => {
  it("sorts sessions, excludes warmups, and finds the actual personal record", () => {
    const workouts = [workout("2026-02-03T12:00:00Z", 80, 110), workout("2026-02-01T12:00:00Z", 90, 100)];
    expect(loggedExercises(workouts)).toEqual([{ key: "squat", name: "深蹲" }]);
    const progress = exerciseProgress(workouts, "squat");
    expect(progress.metric).toBe("weight");
    expect(progress.points.map((point) => point.value)).toEqual([90, 80]);
    expect(progress.record?.value).toBe(90);
    expect(progress.latest?.value).toBe(80);
  });
});
