import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  ApiSuccess,
  AuthSession,
  CloudWorkoutDraft,
  ExerciseSummary,
  GoalSettings,
  KinesiologyModule,
  PlannedExercise,
  PlanSummary,
  Profile,
  WorkoutSession
} from "@fitplan/contracts";
import { buildApp } from "./app.js";

type TestApp = ReturnType<typeof buildApp>;

let app: TestApp;
let accessToken: string;

async function registerUser(name = "测试用户") {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    payload: {
      email: "user-" + randomUUID() + "@example.com",
      password: "FitPlan123!",
      displayName: name
    }
  });
  expect(response.statusCode).toBe(201);
  return response.json<ApiSuccess<AuthSession>>().data;
}

beforeEach(async function () {
  app = buildApp();
  accessToken = (await registerUser()).accessToken;
});

afterEach(async function () {
  await app.close();
});

describe("FitPlan API", function () {
  it("syncs account drafts with revisions and protects newer edits and deletions", async function () {
    const auth = { authorization: "Bearer " + accessToken };
    const profile = (await app.inject({ method: "GET", url: "/api/v1/auth/me", headers: auth }))
      .json<ApiSuccess<Profile>>().data;
    const set = { key: randomUUID(), setType: "weight_reps", isWarmup: false, weightKg: "42.5",
      reps: 8, durationSeconds: 30, completed: false };
    const data = { version: 1, userId: profile.id, planId: "plan-three-days", activeDay: 1,
      entries: { "plan-exercise": { sets: [set] } }, savedAt: Date.now(),
      restDurationSeconds: 90, restEndsAt: null };
    expect((await app.inject({ method: "GET", url: "/api/v1/drafts/plan" })).statusCode).toBe(401);
    const empty = await app.inject({ method: "GET", url: "/api/v1/drafts/plan", headers: auth });
    expect(empty.json<ApiSuccess<CloudWorkoutDraft>>().data).toMatchObject({ revision: 0, data: null });
    const first = await app.inject({ method: "PUT", url: "/api/v1/drafts/plan", headers: auth,
      payload: { expectedRevision: 0, data } });
    expect(first.statusCode).toBe(200);
    expect(first.json<ApiSuccess<CloudWorkoutDraft>>().data.revision).toBe(1);
    const other = await registerUser("另一个草稿用户");
    const otherAuth = { authorization: "Bearer " + other.accessToken };
    const privateRead = await app.inject({ method: "GET", url: "/api/v1/drafts/plan", headers: otherAuth });
    expect(privateRead.json<ApiSuccess<CloudWorkoutDraft>>().data.data).toBeNull();
    expect((await app.inject({ method: "PUT", url: "/api/v1/drafts/plan", headers: otherAuth,
      payload: { expectedRevision: 0, data } })).statusCode).toBe(400);
    const stale = await app.inject({ method: "PUT", url: "/api/v1/drafts/plan", headers: auth,
      payload: { expectedRevision: 0, data: { ...data, savedAt: data.savedAt + 1 } } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json<{ current: CloudWorkoutDraft }>().current.revision).toBe(1);
    const clear = await app.inject({ method: "PUT", url: "/api/v1/drafts/plan", headers: auth,
      payload: { expectedRevision: 1, data: null } });
    expect(clear.statusCode).toBe(200);
    expect(clear.json<ApiSuccess<CloudWorkoutDraft>>().data).toMatchObject({ revision: 2, data: null });
    expect((await app.inject({ method: "PUT", url: "/api/v1/drafts/plan", headers: auth,
      payload: { expectedRevision: 1, data } })).statusCode).toBe(409);
    const freestyle = { version: 1, userId: profile.id, entries: [{ key: randomUUID(),
      exerciseId: "exercise-bench", exerciseName: "哑铃卧推", setType: "weight_reps", sets: [set] }],
      durationMinutes: 30, restDurationSeconds: 90, restEndsAt: null, savedAt: Date.now() };
    expect((await app.inject({ method: "PUT", url: "/api/v1/drafts/freestyle", headers: auth,
      payload: { expectedRevision: 0, data: freestyle } })).statusCode).toBe(200);
    const freeRead = await app.inject({ method: "GET", url: "/api/v1/drafts/freestyle", headers: auth });
    expect(freeRead.json<ApiSuccess<CloudWorkoutDraft>>().data.data).toMatchObject(freestyle);
  });
  it("keeps custom exercises private and preserves workout names after deletion", async function () {
    const auth = { authorization: "Bearer " + accessToken };
    const payload = { name: "我的绳索划船", muscleGroup: "背部", equipment: "绳索器械",
      trackingType: "weight_reps", instructions: "稳定收肩胛" };
    expect((await app.inject({ method: "POST", url: "/api/v1/exercises", payload })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/v1/exercises", headers: auth,
      payload: { ...payload, name: "" } })).statusCode).toBe(400);
    const created = await app.inject({ method: "POST", url: "/api/v1/exercises", headers: auth, payload });
    expect(created.statusCode).toBe(201);
    const exercise = created.json<ApiSuccess<ExerciseSummary>>().data;
    expect(exercise).toMatchObject({ name: payload.name, trackingType: "weight_reps", isCustom: true });
    const mine = await app.inject({ method: "GET", url: "/api/v1/exercises", headers: auth });
    expect(mine.json<ApiSuccess<ExerciseSummary[]>>().data.some((item) => item.id === exercise.id)).toBe(true);
    const other = await registerUser("其他动作用户");
    for (const headers of [{}, { authorization: "Bearer " + other.accessToken }]) {
      const list = await app.inject({ method: "GET", url: "/api/v1/exercises", headers });
      expect(list.json<ApiSuccess<ExerciseSummary[]>>().data.some((item) => item.id === exercise.id)).toBe(false);
    }
    const otherPlan = await app.inject({ method: "POST", url: "/api/v1/plans",
      headers: { authorization: "Bearer " + other.accessToken }, payload: {
        name: "不能引用别人的动作", focus: "back", estimatedMinutes: 30,
        exercises: [{ exerciseId: exercise.id, targetSets: 3, targetReps: 8 }]
      } });
    expect(otherPlan.statusCode).toBe(400);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/exercises/" + exercise.id,
      headers: { authorization: "Bearer " + other.accessToken } })).statusCode).toBe(404);

    const workout = await app.inject({ method: "POST", url: "/api/v1/workouts", headers: auth,
      payload: { performedAt: new Date().toISOString(), exercises: [{ exerciseId: exercise.id,
        exerciseName: exercise.name, position: 1,
        sets: [{ setNumber: 1, setType: "weight_reps", weightKg: 32.5, reps: 10 }] }] } });
    expect(workout.statusCode).toBe(201);
    expect(workout.json<ApiSuccess<WorkoutSession>>().data.exercises[0]?.exerciseId).toBe(exercise.id);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/exercises/" + exercise.id,
      headers: auth })).statusCode).toBe(204);
    const history = await app.inject({ method: "GET", url: "/api/v1/workouts", headers: auth });
    expect(history.json<ApiSuccess<WorkoutSession[]>>().data[0]?.exercises[0]?.exerciseName).toBe(exercise.name);
  });
  it("prevents deleting an exercise still used by a saved custom plan", async function () {
    const auth = { authorization: "Bearer " + accessToken };
    const created = await app.inject({ method: "POST", url: "/api/v1/exercises", headers: auth,
      payload: { name: "个人深蹲", muscleGroup: "腿部", equipment: "杠铃", trackingType: "weight_reps" } });
    const exerciseId = created.json<ApiSuccess<ExerciseSummary>>().data.id;
    const plan = await app.inject({ method: "POST", url: "/api/v1/plans", headers: auth,
      payload: { name: "自定义腿部训练", focus: "legs", estimatedMinutes: 30,
        exercises: [{ exerciseId, targetSets: 3, targetReps: 8 }] } });
    expect(plan.statusCode).toBe(201);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/exercises/" + exerciseId,
      headers: auth })).statusCode).toBe(409);
    const planId = plan.json<ApiSuccess<{ plan: PlanSummary }>>().data.plan.id;
    expect((await app.inject({ method: "DELETE", url: "/api/v1/plans/" + planId,
      headers: auth })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url: "/api/v1/exercises/" + exerciseId,
      headers: auth })).statusCode).toBe(204);
  });
  it("saves goals per user and rejects invalid or unauthenticated changes", async function () {
    const auth = { authorization: "Bearer " + accessToken };
    const initial = await app.inject({ method: "GET", url: "/api/v1/goals", headers: auth });
    expect(initial.json<ApiSuccess<GoalSettings>>().data).toEqual({ weeklyWorkouts: 3, exerciseGoal: null });

    const settings: GoalSettings = {
      weeklyWorkouts: 4,
      exerciseGoal: { key: "exercise-bench", name: "哑铃卧推", metric: "weight", target: 22.5 }
    };
    const saved = await app.inject({ method: "PUT", url: "/api/v1/goals", headers: auth, payload: settings });
    expect(saved.statusCode).toBe(200);
    const reloaded = await app.inject({ method: "GET", url: "/api/v1/goals", headers: auth });
    expect(reloaded.json<ApiSuccess<GoalSettings>>().data).toEqual(settings);

    const another = await registerUser("目标测试用户");
    const privateGoals = await app.inject({ method: "GET", url: "/api/v1/goals",
      headers: { authorization: "Bearer " + another.accessToken } });
    expect(privateGoals.json<ApiSuccess<GoalSettings>>().data.exerciseGoal).toBeNull();
    expect((await app.inject({ method: "PUT", url: "/api/v1/goals", payload: settings })).statusCode).toBe(401);
    expect((await app.inject({ method: "PUT", url: "/api/v1/goals", headers: auth,
      payload: { ...settings, weeklyWorkouts: 8 } })).statusCode).toBe(400);
  });

  it("returns the published training plans", async function () {
    const response = await app.inject({ method: "GET", url: "/api/v1/plans" });
    expect(response.statusCode).toBe(200);

    const body = response.json<ApiSuccess<PlanSummary[]>>();
    expect(body.data).toHaveLength(12);
    expect(body.data[0]?.name).toBe("全身两练");
    expect(body.data.some((plan) => plan.focus === "chest")).toBe(true);
  });

  it("creates a private custom plan and removes it", async function () {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/plans",
      headers: { authorization: "Bearer " + accessToken },
      payload: {
        name: "我的胸肩训练",
        focus: "chest",
        estimatedMinutes: 40,
        exercises: [
          { exerciseId: "exercise-bench", targetSets: 4, targetReps: 8 },
          { exerciseId: "exercise-lateral-raise", targetSets: 3, targetReps: 12 }
        ]
      }
    });
    expect(createResponse.statusCode).toBe(201);
    const created = createResponse.json<
      ApiSuccess<{ plan: PlanSummary; exercises: PlannedExercise[] }>
    >().data;
    expect(created.plan.isCustom).toBe(true);
    expect(created.plan.focus).toBe("chest");

    const listResponse = await app.inject({
      method: "GET",
      url: "/api/v1/plans",
      headers: { authorization: "Bearer " + accessToken }
    });
    expect(listResponse.json<ApiSuccess<PlanSummary[]>>().data).toHaveLength(13);

    const publicList = await app.inject({ method: "GET", url: "/api/v1/plans" });
    expect(publicList.json<ApiSuccess<PlanSummary[]>>().data).toHaveLength(12);

    const otherUser = await registerUser("另一个计划用户");
    const deleteByOther = await app.inject({
      method: "DELETE",
      url: "/api/v1/plans/" + created.plan.id,
      headers: { authorization: "Bearer " + otherUser.accessToken }
    });
    expect(deleteByOther.statusCode).toBe(404);

    const deleteResponse = await app.inject({
      method: "DELETE",
      url: "/api/v1/plans/" + created.plan.id,
      headers: { authorization: "Bearer " + accessToken }
    });
    expect(deleteResponse.statusCode).toBe(204);
  });

  it("returns the four training days for the upper-lower plan", async function () {
    const response = await app.inject({ method: "GET", url: "/api/v1/plans/plan-upper-lower" });
    expect(response.statusCode).toBe(200);
    const detail = response.json<
      ApiSuccess<{ plan: PlanSummary; exercises: PlannedExercise[] }>
    >().data;
    expect(Array.from(new Set(detail.exercises.map((item) => item.dayNumber)))).toEqual([
      1,
      2,
      3,
      4
    ]);
  });

  it("returns the foundational kinesiology modules", async function () {
    const response = await app.inject({ method: "GET", url: "/api/v1/kinesiology" });
    expect(response.statusCode).toBe(200);
    const modules = response.json<ApiSuccess<KinesiologyModule[]>>().data;
    expect(modules).toHaveLength(6);
    const shoulder = modules.find((module) => module.id === "shoulder");
    expect(shoulder?.movements.map((movement) => movement.name)).toContain("肩屈");
    expect(shoulder?.movements.map((movement) => movement.name)).toContain("肩伸");
    expect(shoulder?.selectionLogic.length).toBeGreaterThan(2);
  });

  it("creates and deletes a workout record", async function () {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/workouts",
      headers: { authorization: "Bearer " + accessToken },
      payload: {
        planId: "plan-three-days",
        performedAt: new Date().toISOString(),
        durationMinutes: 35,
        exercises: [
          {
            exerciseId: "exercise-squat",
            exerciseName: "徒手深蹲",
            position: 1,
            targetSets: 3,
            targetReps: 10,
            sets: [
              { setNumber: 1, setType: "bodyweight", reps: 10 },
              { setNumber: 2, setType: "bodyweight", reps: 10 },
              { setNumber: 3, setType: "bodyweight", reps: 10 }
            ]
          }
        ]
      }
    });

    expect(response.statusCode).toBe(201);
    const body = response.json<ApiSuccess<WorkoutSession>>();
    expect(body.data.planName).toBe("全身三练");
    expect(body.data.createdVia).toBe("web");

    const deleteResponse = await app.inject({
      method: "DELETE",
      url: "/api/v1/workouts/" + body.data.id,
      headers: { authorization: "Bearer " + accessToken }
    });
    expect(deleteResponse.statusCode).toBe(204);
  });

  it("rejects a workout without exercise data", async function () {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/workouts",
      headers: { authorization: "Bearer " + accessToken },
      payload: {
        performedAt: new Date().toISOString(),
        exercises: []
      }
    });

    expect(response.statusCode).toBe(400);
  });

  it("rejects workout access without a session", async function () {
    const response = await app.inject({ method: "GET", url: "/api/v1/workouts" });
    expect(response.statusCode).toBe(401);
  });

  it("updates and deletes the current profile", async function () {
    const updateResponse = await app.inject({
      method: "PATCH",
      url: "/api/v1/auth/me",
      headers: { authorization: "Bearer " + accessToken },
      payload: { displayName: "新的昵称" }
    });
    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.json<ApiSuccess<Profile>>().data.displayName).toBe("新的昵称");

    const deleteResponse = await app.inject({
      method: "DELETE",
      url: "/api/v1/auth/me",
      headers: { authorization: "Bearer " + accessToken }
    });
    expect(deleteResponse.statusCode).toBe(204);

    const meResponse = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: "Bearer " + accessToken }
    });
    expect(meResponse.statusCode).toBe(401);
  });

  it("keeps workout data isolated between users", async function () {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/workouts",
      headers: { authorization: "Bearer " + accessToken },
      payload: {
        planId: "plan-three-days",
        performedAt: new Date().toISOString(),
        exercises: [
          {
            exerciseName: "徒手深蹲",
            position: 1,
            sets: [{ setNumber: 1, setType: "bodyweight", reps: 10 }]
          }
        ]
      }
    });
    expect(createResponse.statusCode).toBe(201);

    const otherUser = await registerUser("另一个用户");
    const otherList = await app.inject({
      method: "GET",
      url: "/api/v1/workouts",
      headers: { authorization: "Bearer " + otherUser.accessToken }
    });
    expect(otherList.statusCode).toBe(200);
    expect(otherList.json<ApiSuccess<WorkoutSession[]>>().data).toHaveLength(0);
  });

  it("updates an existing workout", async function () {
    const createResponse = await app.inject({
      method: "POST",
      url: "/api/v1/workouts",
      headers: { authorization: "Bearer " + accessToken },
      payload: {
        planId: "plan-three-days",
        performedAt: new Date().toISOString(),
        exercises: [
          {
            exerciseName: "徒手深蹲",
            position: 1,
            sets: [{ setNumber: 1, setType: "bodyweight", reps: 10 }]
          }
        ]
      }
    });
    const created = createResponse.json<ApiSuccess<WorkoutSession>>().data;

    const updateResponse = await app.inject({
      method: "PATCH",
      url: "/api/v1/workouts/" + created.id,
      headers: { authorization: "Bearer " + accessToken },
      payload: {
        planId: "plan-three-days",
        performedAt: created.performedAt,
        exercises: [
          {
            exerciseName: "徒手深蹲",
            position: 1,
            sets: [{ setNumber: 1, setType: "bodyweight", reps: 12 }]
          }
        ]
      }
    });
    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.json<ApiSuccess<WorkoutSession>>().data.exercises[0]?.sets[0]?.reps).toBe(12);
  });

  it("keeps distinct sets and warm-up status when editing a workout", async function () {
    const performedAt = new Date().toISOString();
    const exercises = [{
      exerciseName: "杠铃深蹲", position: 1, sets: [
        { setNumber: 1, setType: "weight_reps", isWarmup: true, weightKg: 20, reps: 12 },
        { setNumber: 2, setType: "weight_reps", isWarmup: false, weightKg: 40, reps: 8 }
      ]
    }];
    const created = await app.inject({ method: "POST", url: "/api/v1/workouts",
      headers: { authorization: "Bearer " + accessToken },
      payload: { performedAt, exercises }
    });
    expect(created.statusCode).toBe(201);
    const id = created.json<ApiSuccess<WorkoutSession>>().data.id;
    const edited = await app.inject({ method: "PATCH", url: "/api/v1/workouts/" + id,
      headers: { authorization: "Bearer " + accessToken },
      payload: { performedAt, exercises: [{ ...exercises[0], sets: [
        exercises[0]!.sets[0],
        { setNumber: 2, setType: "weight_reps", isWarmup: false, weightKg: 42.5, reps: 7 }
      ] }] }
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json<ApiSuccess<WorkoutSession>>().data.exercises[0]?.sets).toMatchObject([
      { isWarmup: true, weightKg: 20, reps: 12 },
      { isWarmup: false, weightKg: 42.5, reps: 7 }
    ]);
  });
});
