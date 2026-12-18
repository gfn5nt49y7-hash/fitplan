import { describe, expect, it } from "vitest";
import { warmupFocusForMuscleGroup, warmupFocusForPlan, warmupRoutines } from "./warmup";
import { warmupDetails } from "./warmup-details";

describe("warm-up recommendations", () => {
  it("covers the four requested areas and selects the matching split day", () => {
    expect(warmupRoutines.map((routine) => routine.focus)).toEqual(["chest", "shoulders", "back", "legs"]);
    expect(warmupFocusForPlan({ slug: "split-3", focus: "split" }, 2)).toBe("back");
    expect(warmupFocusForPlan({ slug: "split-4", focus: "split" }, 4)).toBe("shoulders");
    expect(warmupFocusForPlan({ slug: "split-5", focus: "split" }, 5)).toBeNull();
    expect(warmupFocusForMuscleGroup("腿部与臀部")).toBe("legs");
    for (const routine of warmupRoutines) {
      expect(warmupDetails[routine.focus].muscles.length).toBeGreaterThanOrEqual(3);
      expect(warmupDetails[routine.focus].steps).toHaveLength(routine.steps.length);
      expect(warmupDetails[routine.focus].steps.every((step) => step.setup && step.action && step.check && step.motion)).toBe(true);
    }
  });
});
