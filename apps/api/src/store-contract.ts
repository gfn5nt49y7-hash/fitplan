import type {
  AuthSession,
  CreateCustomPlanRequest,
  CreateCustomExerciseRequest,
  CreateWorkoutSessionRequest,
  ExerciseSummary,
  GoalSettings,
  KinesiologyModule,
  LoginRequest,
  PlannedExercise,
  PlanSummary,
  Profile,
  RegisterRequest,
  UpdateProfileRequest,
  WeeklyStats,
  WorkoutSession,
  CloudWorkoutDraft,
  WorkoutDraftKind
} from "@fitplan/contracts";

export interface PlanDetail {
  plan: PlanSummary;
  exercises: PlannedExercise[];
}

export interface AppStore {
  registerUser(input: RegisterRequest): Promise<AuthSession | undefined>;
  loginUser(input: LoginRequest): Promise<AuthSession | undefined>;
  getUserByToken(token: string): Promise<Profile | undefined>;
  deleteSession(token: string): Promise<void>;
  getProfile(userId: string): Promise<Profile | undefined>;
  updateProfile(userId: string, input: UpdateProfileRequest): Promise<Profile | undefined>;
  getGoals(userId: string): Promise<GoalSettings>;
  updateGoals(userId: string, input: GoalSettings): Promise<GoalSettings>;
  deleteUser(userId: string): Promise<boolean>;
  listPlans(userId?: string): Promise<PlanSummary[]>;
  getPlan(planId: string, userId?: string): Promise<PlanDetail | undefined>;
  createCustomPlan(userId: string, input: CreateCustomPlanRequest): Promise<PlanDetail>;
  deleteCustomPlan(userId: string, planId: string): Promise<boolean>;
  getExercises(userId?: string): Promise<ExerciseSummary[]>;
  createCustomExercise(userId: string, input: CreateCustomExerciseRequest): Promise<ExerciseSummary>;
  deleteCustomExercise(userId: string, exerciseId: string): Promise<"deleted" | "in_use" | "not_found">;
  getWorkoutDraft(userId: string, kind: WorkoutDraftKind): Promise<CloudWorkoutDraft>;
  putWorkoutDraft(userId: string, kind: WorkoutDraftKind, expectedRevision: number,
    data: unknown | null): Promise<{ draft: CloudWorkoutDraft; conflict: boolean }>;
  getKinesiologyModules(): Promise<KinesiologyModule[]>;
  listWorkouts(userId: string): Promise<WorkoutSession[]>;
  createWorkout(userId: string, input: CreateWorkoutSessionRequest): Promise<WorkoutSession>;
  updateWorkout(
    userId: string,
    workoutId: string,
    input: CreateWorkoutSessionRequest
  ): Promise<WorkoutSession | undefined>;
  deleteWorkout(userId: string, workoutId: string): Promise<boolean>;
  getWeeklyStats(userId: string): Promise<WeeklyStats>;
  close(): Promise<void>;
}
