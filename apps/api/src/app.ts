import Fastify, { type FastifyServerOptions } from "fastify";
import cors from "@fastify/cors";
import { z } from "zod";
import type { ApiError, ApiSuccess, Profile } from "@fitplan/contracts";
import { store } from "./store/index.js";

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
  displayName: z.string().trim().min(2).max(40)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72)
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(40)
});

const goalSettingsSchema = z.object({
  weeklyWorkouts: z.number().int().min(1).max(7),
  exerciseGoal: z.object({
    key: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(80),
    metric: z.enum(["weight", "reps", "duration"]),
    target: z.number().positive().max(36000)
  }).nullable()
}).superRefine((value, context) => {
  const goal = value.exerciseGoal;
  if (!goal) return;
  if (goal.metric !== "duration" && goal.target > 1000) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["exerciseGoal", "target"], message: "目标数值过大" });
  }
  if (goal.metric !== "weight" && !Number.isInteger(goal.target)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["exerciseGoal", "target"], message: "次数和秒数应为整数" });
  }
  if (goal.metric === "weight" && Number(goal.target.toFixed(2)) !== goal.target) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["exerciseGoal", "target"], message: "重量最多保留两位小数" });
  }
});

const workoutSetSchema = z
  .object({
    setNumber: z.number().int().min(1).max(30),
    setType: z.enum(["weight_reps", "bodyweight", "time"]),
    isWarmup: z.boolean().optional(),
    weightKg: z.number().min(0).max(1000).optional(),
    reps: z.number().int().min(1).max(1000).optional(),
    durationSeconds: z.number().int().min(1).max(36000).optional(),
    rpe: z.number().min(1).max(10).optional()
  })
  .superRefine((value, context) => {
    if (value.setType === "time" && value.durationSeconds === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["durationSeconds"],
        message: "计时动作必须填写持续时间"
      });
    }
    if (value.setType !== "time" && value.reps === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reps"],
        message: "力量动作必须填写次数"
      });
    }
  });

const workoutSessionExerciseSchema = z.object({
  exerciseId: z.string().min(1).optional(),
  exerciseName: z.string().min(1).max(80),
  position: z.number().int().min(1).max(100),
  targetSets: z.number().int().min(1).max(30).optional(),
  targetReps: z.number().int().min(1).max(1000).optional(),
  targetSeconds: z.number().int().min(1).max(36000).optional(),
  notes: z.string().max(500).optional(),
  sets: z.array(workoutSetSchema).min(1).max(30)
});

const createWorkoutSchema = z.object({
  planId: z.string().min(1).optional(),
  planDay: z.number().int().min(1).max(14).optional(),
  performedAt: z.string().datetime({ offset: true }),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  notes: z.string().max(500).optional(),
  exercises: z.array(workoutSessionExerciseSchema).min(1).max(50)
});

const createCustomPlanSchema = z.object({
  name: z.string().trim().min(2).max(40),
  focus: z.enum(["full_body", "chest", "shoulders", "back", "legs", "arms", "core"]),
  estimatedMinutes: z.number().int().min(5).max(240),
  exercises: z
    .array(
      z.object({
        exerciseId: z.string().min(1),
        targetSets: z.number().int().min(1).max(20),
        targetReps: z.number().int().min(1).max(100)
      })
    )
    .min(1)
    .max(20)
});

const createCustomExerciseSchema = z.object({
  name: z.string().trim().min(2).max(80),
  muscleGroup: z.string().trim().min(1).max(40),
  equipment: z.string().trim().min(1).max(40),
  trackingType: z.enum(["weight_reps", "bodyweight", "time"]),
  instructions: z.string().trim().max(500).optional(),
  safetyNotes: z.string().trim().max(500).optional()
});

const editableDraftSetSchema = z.object({
  key: z.string().min(1).max(80),
  setType: z.enum(["weight_reps", "bodyweight", "time"]),
  isWarmup: z.boolean(),
  weightKg: z.string().max(40),
  reps: z.number().int().min(1).max(1000),
  durationSeconds: z.number().int().min(1).max(36000),
  rpe: z.number().min(1).max(10).optional(),
  completed: z.boolean()
});
const draftSetsSchema = z.array(editableDraftSetSchema).min(1).max(30);
const planDraftSchema = z.object({
  version: z.literal(1), userId: z.string().min(1), planId: z.string().min(1),
  activeDay: z.number().int().min(1).max(14),
  entries: z.record(z.object({ sets: draftSetsSchema, replacementExerciseId: z.string().optional() }))
    .refine((value) => Object.keys(value).length <= 100),
  savedAt: z.number().finite(),
  restDurationSeconds: z.number().int().min(15).max(600),
  restEndsAt: z.number().finite().nullable()
});
const freestyleDraftSchema = z.object({
  version: z.literal(1), userId: z.string().min(1),
  entries: z.array(z.object({ key: z.string().min(1), exerciseId: z.string().min(1),
    exerciseName: z.string().min(1).max(80), setType: z.enum(["weight_reps", "bodyweight", "time"]),
    sets: draftSetsSchema })).max(50),
  durationMinutes: z.number().int().min(1).max(1440),
  restDurationSeconds: z.number().int().min(15).max(600),
  restEndsAt: z.number().finite().nullable(),
  savedAt: z.number().finite().optional()
});
const putDraftSchema = z.object({ expectedRevision: z.number().int().min(0).max(2147483647), data: z.unknown() });

function success<T>(requestId: string, data: T): ApiSuccess<T> {
  return { data, requestId };
}

function failure(code: string, message: string, requestId: string): ApiError {
  return { error: { code, message }, requestId };
}

function readBearerToken(authorization: string | undefined): string | undefined {
  if (!authorization?.startsWith("Bearer ")) return undefined;
  const token = authorization.slice("Bearer ".length).trim();
  return token || undefined;
}

async function authenticate(
  authorization: string | undefined
): Promise<{ token: string; user: Profile } | undefined> {
  const token = readBearerToken(authorization);
  if (!token) return undefined;
  const user = await store.getUserByToken(token);
  return user ? { token, user } : undefined;
}

export function buildApp(options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  const configuredOrigins = (process.env.WEB_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const allowedOrigins = configuredOrigins.length ? configuredOrigins : ["http://localhost:5173"];

  app.register(cors, {
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true
  });

  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("x-fitplan-data-source", store.kind);
    return payload;
  });

  app.get("/api/v1/health", async () => ({
    status: "ok",
    service: "fitplan-api",
    mode: store.kind,
    persistence: store.kind === "postgres" ? "postgresql"
      : process.env.FITPLAN_PERSISTENCE === "off" ? "memory" : "local-json"
  }));

  app.post("/api/v1/auth/register", async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "注册信息格式不正确", request.id));
    }

    const session = await store.registerUser(parsed.data);
    if (!session) {
      return reply.status(409).send(failure("EMAIL_EXISTS", "该邮箱已经注册", request.id));
    }
    return reply.status(201).send(success(request.id, session));
  });

  app.post("/api/v1/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "邮箱或密码格式不正确", request.id));
    }

    const session = await store.loginUser(parsed.data);
    if (!session) {
      return reply.status(401).send(failure("INVALID_CREDENTIALS", "邮箱或密码错误", request.id));
    }
    return success(request.id, session);
  });

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }
    await store.deleteSession(auth.token);
    return reply.status(204).send();
  });

  app.get("/api/v1/auth/me", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "登录已失效，请重新登录", request.id));
    }
    return success(request.id, auth.user);
  });

  app.patch("/api/v1/auth/me", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "登录已失效，请重新登录", request.id));
    }

    const parsed = updateProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "昵称长度应为 2–40 个字符", request.id));
    }

    const profile = await store.updateProfile(auth.user.id, parsed.data);
    if (!profile) {
      return reply.status(404).send(failure("USER_NOT_FOUND", "用户不存在", request.id));
    }
    return success(request.id, profile);
  });

  app.delete("/api/v1/auth/me", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "登录已失效，请重新登录", request.id));
    }

    const deleted = await store.deleteUser(auth.user.id);
    if (!deleted) {
      return reply.status(404).send(failure("USER_NOT_FOUND", "用户不存在", request.id));
    }
    return reply.status(204).send();
  });

  app.get("/api/v1/me", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "登录已失效，请重新登录", request.id));
    }
    return success(request.id, auth.user);
  });

  app.get("/api/v1/goals", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    return success(request.id, await store.getGoals(auth.user.id));
  });

  app.put("/api/v1/goals", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    const parsed = goalSettingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "训练目标格式不正确", request.id));
    }
    return success(request.id, await store.updateGoals(auth.user.id, parsed.data));
  });

  app.get("/api/v1/plans", async (request) => {
    const auth = await authenticate(request.headers.authorization);
    return success(request.id, await store.listPlans(auth?.user.id));
  });

  app.get<{ Params: { planId: string } }>("/api/v1/plans/:planId", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    const plan = await store.getPlan(request.params.planId, auth?.user.id);
    if (!plan) {
      return reply.status(404).send(failure("PLAN_NOT_FOUND", "训练计划不存在", request.id));
    }
    return success(request.id, plan);
  });

  app.post("/api/v1/plans", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }
    const parsed = createCustomPlanSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "自定义计划格式不正确", request.id));
    }
    try {
      const plan = await store.createCustomPlan(auth.user.id, parsed.data);
      return reply.status(201).send(success(request.id, plan));
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Unknown exercise:")) {
        return reply.status(400).send(failure("EXERCISE_NOT_FOUND", "计划中有不可用的动作", request.id));
      }
      throw error;
    }
  });

  app.delete<{ Params: { planId: string } }>("/api/v1/plans/:planId", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }
    const deleted = await store.deleteCustomPlan(auth.user.id, request.params.planId);
    if (!deleted) {
      return reply.status(404).send(failure("PLAN_NOT_FOUND", "自定义计划不存在", request.id));
    }
    return reply.status(204).send();
  });

  app.get("/api/v1/exercises", async (request) => {
    const auth = await authenticate(request.headers.authorization);
    return success(request.id, await store.getExercises(auth?.user.id));
  });

  app.post("/api/v1/exercises", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    const parsed = createCustomExerciseSchema.safeParse(request.body);
    if (!parsed.success) return reply.status(400).send(failure("VALIDATION_ERROR", "自定义动作格式不正确", request.id));
    const exercise = await store.createCustomExercise(auth.user.id, parsed.data);
    return reply.status(201).send(success(request.id, exercise));
  });

  app.delete<{ Params: { exerciseId: string } }>("/api/v1/exercises/:exerciseId", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    const result = await store.deleteCustomExercise(auth.user.id, request.params.exerciseId);
    if (result === "not_found") return reply.status(404).send(failure("EXERCISE_NOT_FOUND", "自定义动作不存在", request.id));
    if (result === "in_use") return reply.status(409).send(failure("EXERCISE_IN_USE", "该动作已用于自定义计划，请先删除相关计划", request.id));
    return reply.status(204).send();
  });

  app.get<{ Params: { kind: string } }>("/api/v1/drafts/:kind", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    if (request.params.kind !== "plan" && request.params.kind !== "freestyle") {
      return reply.status(404).send(failure("DRAFT_NOT_FOUND", "草稿类型不存在", request.id));
    }
    return success(request.id, await store.getWorkoutDraft(auth.user.id, request.params.kind));
  });

  app.put<{ Params: { kind: string } }>("/api/v1/drafts/:kind", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    const kind = request.params.kind;
    if (kind !== "plan" && kind !== "freestyle") {
      return reply.status(404).send(failure("DRAFT_NOT_FOUND", "草稿类型不存在", request.id));
    }
    const parsed = putDraftSchema.safeParse(request.body);
    if (!parsed.success || !request.body || typeof request.body !== "object" || !("data" in request.body)) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "草稿格式不正确", request.id));
    }
    const data = parsed.data.data;
    const validated = data === null ? null : (kind === "plan" ? planDraftSchema : freestyleDraftSchema).safeParse(data);
    if (validated !== null && (!validated.success || validated.data.userId !== auth.user.id)) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "草稿格式不正确", request.id));
    }
    const result = await store.putWorkoutDraft(auth.user.id, kind, parsed.data.expectedRevision,
      validated === null ? null : validated.data);
    if (result.conflict) return reply.status(409).send({
      ...failure("DRAFT_CONFLICT", "云端草稿已在其他设备更新", request.id), current: result.draft
    });
    return success(request.id, result.draft);
  });

  app.get("/api/v1/kinesiology", async (request) =>
    success(request.id, await store.getKinesiologyModules())
  );

  app.get("/api/v1/workouts", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }
    return success(request.id, await store.listWorkouts(auth.user.id));
  });

  app.get("/api/v1/workouts/export", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }

    const rows = [
      ["date", "plan", "exercise", "set", "type", "weight_kg", "reps", "duration_seconds"]
    ];
    const allWorkouts = await store.listWorkouts(auth.user.id);
    for (const workout of allWorkouts) {
      for (const exercise of workout.exercises) {
        for (const set of exercise.sets) {
          rows.push([
            workout.performedAt,
            workout.planName ?? "",
            exercise.exerciseName,
            String(set.setNumber),
            set.setType,
            set.weightKg === undefined ? "" : String(set.weightKg),
            set.reps === undefined ? "" : String(set.reps),
            set.durationSeconds === undefined ? "" : String(set.durationSeconds)
          ]);
        }
      }
    }

    const csv = rows
      .map((row) => row.map((value) => '"' + value.replaceAll('"', '""') + '"').join(","))
      .join("\r\n");
    return reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", 'attachment; filename="fitplan-workouts.csv"')
      .send("\uFEFF" + csv);
  });

  app.post("/api/v1/workouts", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }

    const parsed = createWorkoutSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "训练记录格式不正确",
          details: { issues: parsed.error.issues }
        },
        requestId: request.id
      } satisfies ApiError);
    }

    const requestedPlan = parsed.data.planId
      ? await store.getPlan(parsed.data.planId, auth.user.id)
      : undefined;
    if (parsed.data.planId && !requestedPlan) {
      return reply.status(400).send(failure("PLAN_NOT_FOUND", "训练计划不存在", request.id));
    }

    const workout = await store.createWorkout(auth.user.id, parsed.data);
    return reply.status(201).send(success(request.id, workout));
  });

  app.patch<{ Params: { workoutId: string } }>("/api/v1/workouts/:workoutId", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }

    const parsed = createWorkoutSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send(failure("VALIDATION_ERROR", "训练记录格式不正确", request.id));
    }

    const requestedPlan = parsed.data.planId
      ? await store.getPlan(parsed.data.planId, auth.user.id)
      : undefined;
    if (parsed.data.planId && !requestedPlan) {
      return reply.status(400).send(failure("PLAN_NOT_FOUND", "训练计划不存在", request.id));
    }

    const workout = await store.updateWorkout(auth.user.id, request.params.workoutId, parsed.data);
    if (!workout) {
      return reply.status(404).send(failure("WORKOUT_NOT_FOUND", "训练记录不存在", request.id));
    }
    return success(request.id, workout);
  });

  app.delete<{ Params: { workoutId: string } }>("/api/v1/workouts/:workoutId", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }

    const deleted = await store.deleteWorkout(auth.user.id, request.params.workoutId);
    if (!deleted) {
      return reply.status(404).send(failure("WORKOUT_NOT_FOUND", "训练记录不存在", request.id));
    }
    return reply.status(204).send();
  });

  app.get("/api/v1/stats/weekly", async (request, reply) => {
    const auth = await authenticate(request.headers.authorization);
    if (!auth) {
      return reply.status(401).send(failure("UNAUTHORIZED", "请先登录", request.id));
    }
    return success(request.id, await store.getWeeklyStats(auth.user.id));
  });

  return app;
}
