import { describe, expect, it } from "vitest";
import type { WorkoutSession } from "@fitplan/contracts";
import { buildWeeklyReviews } from "./weekly-review";

function session(id: string, performedAt: string, weight: number): WorkoutSession {
  return { id, performedAt, durationMinutes: 30, createdVia: "web", exercises: [{
    exerciseId: "bench", exerciseName: "卧推", position: 1,
    sets: [
      { setNumber: 1, setType: "weight_reps", isWarmup: true, weightKg: 100, reps: 2 },
      { setNumber: 2, setType: "weight_reps", weightKg: weight, reps: 8 }
    ]
  }] };
}

describe("weekly reviews", () => {
  it("groups Monday to Sunday, ignores warmups and counts only improvements as records", () => {
    const reviews = buildWeeklyReviews([
      session("second", "2026-12-14T12:00:00+08:00", 60),
      session("first", "2026-12-13T12:00:00+08:00", 50)
    ], new Date("2026-12-16T12:00:00+08:00"));
    expect(reviews[0]?.workoutCount).toBe(1);
    expect(reviews[0]?.workingSets).toBe(1);
    expect(reviews[0]?.newRecords).toBe(1);
    expect(reviews[1]?.workoutCount).toBe(1);
    expect(reviews[1]?.newRecords).toBe(0);
  });
});
