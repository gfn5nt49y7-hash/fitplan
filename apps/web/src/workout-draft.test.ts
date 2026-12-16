import { describe, expect, it } from "vitest";
import { createEditableSet, toWorkoutSets } from "./workout-draft";

describe("set-by-set workout data", () => {
  it("keeps different weights, reps, and warm-up status for each set", () => {
    const first = createEditableSet("weight_reps", 10, 30, {
      setNumber: 1, setType: "weight_reps", isWarmup: true, weightKg: 20, reps: 12
    });
    const second = createEditableSet("weight_reps", 10, 30, {
      setNumber: 2, setType: "weight_reps", weightKg: 42.5, reps: 8, rpe: 8
    });
    expect(toWorkoutSets([first, second])).toEqual([
      { setNumber: 1, setType: "weight_reps", isWarmup: true, weightKg: 20, reps: 12 },
      { setNumber: 2, setType: "weight_reps", isWarmup: false, weightKg: 42.5, reps: 8, rpe: 8 }
    ]);
  });
});
