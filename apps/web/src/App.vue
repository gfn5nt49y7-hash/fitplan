<script setup lang="ts">
import FitIcon from "./FitIcon.vue";
import WorkoutSetEditor from "./WorkoutSetEditor.vue";
import FreestyleWorkout from "./FreestyleWorkout.vue";
import CustomExerciseForm from "./CustomExerciseForm.vue";
import ListPager from "./ListPager.vue";
import { watch, computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import type {
  AuthSession,
  CreateCustomPlanRequest,
  CreateWorkoutSessionRequest,
  ExerciseSummary,
  GoalSettings,
  KinesiologyModule,
  PlannedExercise,
  PlanSummary,
  Profile,
  WeeklyStats,
  WorkoutSession,
  CloudWorkoutDraft,
  WorkoutDraftKind
} from "@fitplan/contracts";
import type { WorkoutSet } from "@fitplan/contracts";
import AuthView from "./AuthView.vue";
import EvidenceSources from "./EvidenceSources.vue";
import MuscleAnatomy from "./MuscleAnatomy.vue";
import TrainingLogic from "./TrainingLogic.vue";
import WarmupGuide from "./WarmupGuide.vue";
import { apiRequest, clearAccessToken, downloadWorkoutExport, getAccessToken } from "./api";
import { createEditableSet, isEditableSet, toWorkoutSets, type EditableSet } from "./workout-draft";
import { exerciseProgress, loggedExercises } from "./exercise-progress";
import { bestForGoal, buildWeeklyReviews } from "./weekly-review";
import { buildTrainingAnalysis } from "./training-analysis";
import { draftSync } from "./draft-sync";
import { warmupFocusForPlan } from "./warmup";

interface PlanDetail {
  plan: PlanSummary;
  exercises: PlannedExercise[];
}

interface DraftEntry {
  sets: EditableSet[];
  replacementExerciseId?: string;
}

interface SavedWorkoutDraft {
  version: 1;
  userId: string;
  planId: string;
  activeDay: number;
  entries: Record<string, DraftEntry>;
  savedAt: number;
  restDurationSeconds: number;
  restEndsAt: number | null;
}

type AppPage = "plans" | "progress" | "library" | "anatomy" | "records" | "profile";

const navPages: AppPage[] = ["plans", "progress", "records", "library", "anatomy", "profile"];
const pageInfo: Record<AppPage, { label: string; title: string }> = {
  plans: { label: "训练计划", title: "训练计划" },
  progress: { label: "训练进度", title: "训练进度" },
  library: { label: "动作库", title: "动作库" },
  anatomy: { label: "肌肉解剖", title: "肌肉解剖" },
  records: { label: "训练记录", title: "训练记录" },
  profile: { label: "账号设置", title: "账号设置" }
};

function pageFromHash(): AppPage {
  const route = window.location.hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  return route && route in pageInfo ? route as AppPage : "plans";
}

function updateDocumentTitle(page: AppPage) {
  document.title = pageInfo[page].title + " | FitPlan";
}

const plans = ref<PlanSummary[]>([]);
const exercises = ref<ExerciseSummary[]>([]);
const kinesiologyModules = ref<KinesiologyModule[]>([]);
const activeKinesiologyId = ref<KinesiologyModule["id"]>("shoulder");
const workouts = ref<WorkoutSession[]>([]);
const stats = ref<WeeklyStats | null>(null);
const goals = ref<GoalSettings>({ weeklyWorkouts: 3, exerciseGoal: null });
const goalWeeklyWorkouts = ref(3);
const goalExerciseKey = ref("");
const goalMetric = ref<"weight" | "reps" | "duration">("weight");
const goalTarget = ref<number | null>(null);
const goalSaving = ref(false);
const currentUser = ref<Profile | null>(null);
const activePage = ref<AppPage>(pageFromHash());
const selectedPlan = ref<PlanDetail | null>(null);
const activeDay = ref(1);
const editingWorkout = ref<WorkoutSession | null>(null);
const freestyleOpen = ref(false);
const customExerciseOpen = ref(false);
const loading = ref(true);
const authLoading = ref(true);
const saving = ref(false);
const profileSaving = ref(false);
const error = ref("");
const notice = ref("");
const profileName = ref("");
const exerciseQuery = ref("");
const selectedMuscle = ref("全部");
const selectedEquipment = ref("全部");
const customPlanOpen = ref(false);
const customPlanName = ref("");
const customPlanFocus = ref<CreateCustomPlanRequest["focus"]>("full_body");
const customPlanMinutes = ref(30);
const customRows = ref([
  { key: crypto.randomUUID(), exerciseId: "exercise-squat", sets: 3, reps: 10 }
]);
const draft = reactive<Record<string, DraftEntry>>({});
const editDraft = reactive<Record<string, DraftEntry>>({});
const storedDraft = ref<SavedWorkoutDraft | null>(null);
const draftStatus = reactive<Record<WorkoutDraftKind, "synced" | "pending" | "conflict">>({ plan: "pending", freestyle: "pending" });
const draftConflict = reactive<Record<WorkoutDraftKind, CloudWorkoutDraft | null>>({ plan: null, freestyle: null });
const draftKinds: WorkoutDraftKind[] = ["plan", "freestyle"];
const restDurationSeconds = ref(90);
const restEndsAt = ref<number | null>(null);
const timerNow = ref(Date.now());
let timerId: number | undefined;
const restRemaining = computed(() => Math.max(0, Math.ceil(((restEndsAt.value ?? 0) - timerNow.value) / 1000)));
function startRestTimer() { restEndsAt.value = Date.now() + restDurationSeconds.value * 1000; timerNow.value = Date.now(); }
function stopRestTimer() { restEndsAt.value = null; }
function setRestDuration(seconds: number) {
  restDurationSeconds.value = Math.max(15, Math.min(600, seconds));
  if (restEndsAt.value) startRestTimer();
}

function draftKey(userId: string) { return `fitplan_workout_draft_v1_${userId}`; }
function readStoredDraft(userId: string): SavedWorkoutDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as SavedWorkoutDraft;
    if (value.version !== 1 || value.userId !== userId || typeof value.planId !== "string"
      || !value.entries || typeof value.entries !== "object" || !Number.isInteger(value.activeDay)) return null;
    for (const entry of Object.values(value.entries)) {
      if (!Array.isArray(entry.sets) || entry.sets.length < 1 || entry.sets.length > 30
        || !entry.sets.every(isEditableSet)
        || (entry.replacementExerciseId !== undefined && typeof entry.replacementExerciseId !== "string")) return null;
    }
    return value;
  } catch { return null; }
}
function persistWorkoutDraft() {
  if (!currentUser.value || !selectedPlan.value) return;
  const value: SavedWorkoutDraft = {
    version: 1, userId: currentUser.value.id, planId: selectedPlan.value.plan.id,
    activeDay: activeDay.value, entries: JSON.parse(JSON.stringify(draft)) as Record<string, DraftEntry>,
    savedAt: Date.now(), restDurationSeconds: restDurationSeconds.value, restEndsAt: restEndsAt.value
  };
  try { window.localStorage.setItem(draftKey(value.userId), JSON.stringify(value)); storedDraft.value = value; }
  catch { /* Storage may be unavailable in private browsing. */ }
  draftSync.save("plan", value);
}
function discardWorkoutDraft() {
  if (currentUser.value) {
    try { window.localStorage.removeItem(draftKey(currentUser.value.id)); } catch { /* Ignore. */ }
  }
  storedDraft.value = null;
  stopRestTimer();
  draftSync.save("plan", null);
}
watch([draft, activeDay, restDurationSeconds, restEndsAt], persistWorkoutDraft, { deep: true });

const activePageInfo = computed(function () {
  return pageInfo[activePage.value];
});

const muscleGroups = computed(function () {
  return ["全部"].concat(
    Array.from(new Set(exercises.value.map((exercise) => exercise.muscleGroup))).sort()
  );
});

const equipmentTypes = computed(function () {
  return ["全部"].concat(
    Array.from(new Set(exercises.value.map((exercise) => exercise.equipment))).sort()
  );
});

const activeKinesiologyModule = computed(function () {
  return (
    kinesiologyModules.value.find((module) => module.id === activeKinesiologyId.value) ??
    kinesiologyModules.value[0] ??
    null
  );
});

const planFocusOptions = [
  { value: "full_body", label: "综合训练" },
  { value: "chest", label: "胸部" },
  { value: "shoulders", label: "肩部" },
  { value: "back", label: "背部" },
  { value: "legs", label: "腿部" },
  { value: "arms", label: "手臂" },
  { value: "core", label: "核心" }
] as const;

const splitPlans = computed(() => ["split-3", "split-4", "split-5"].map(slug =>
  plans.value.find(plan => plan.slug === slug && !plan.isCustom)
));
const chosenSplit = ref("split-3");
const chosenDay = ref(1);
const featuredSplit = computed(() => splitPlans.value.find(plan => plan?.slug === chosenSplit.value));
const featuredWarmupFocus = computed(() => featuredSplit.value
  ? warmupFocusForPlan(featuredSplit.value, chosenDay.value) : null);
watch(chosenSplit, () => { chosenDay.value = 1; });
async function startFeaturedDay() {
  if (!featuredSplit.value) return;
  await choosePlan(featuredSplit.value.id, chosenDay.value);
}
const filteredPlans = computed(() => plans.value.filter(plan => plan.isCustom));
function dayLabel(plan: PlanSummary, day: number) {
  if (plan.slug === "split-3") return ["推 · 胸肩三头", "拉 · 背和二头", "腿"][day - 1];
  return plan.description.split(" / ")[day - 1];
}

const filteredExercises = computed(function () {
  const query = exerciseQuery.value.trim().toLowerCase();
  return exercises.value.filter(function (exercise) {
    const matchesQuery =
      !query ||
      exercise.name.toLowerCase().includes(query) ||
      exercise.muscleGroup.toLowerCase().includes(query) ||
      exercise.equipment.toLowerCase().includes(query) ||
      exercise.instructions.toLowerCase().includes(query);
    const matchesMuscle =
      selectedMuscle.value === "全部" || exercise.muscleGroup === selectedMuscle.value;
    const matchesEquipment =
      selectedEquipment.value === "全部" || exercise.equipment === selectedEquipment.value;
    return matchesQuery && matchesMuscle && matchesEquipment;
  });
});

const showTheory = ref(false);
const page = ref(1);
const viewport = ref(window.innerWidth);
function resizeLists() { viewport.value = window.innerWidth; }
onMounted(() => window.addEventListener("resize", resizeLists));
onBeforeUnmount(() => window.removeEventListener("resize", resizeLists));
const pageSize = computed(() => viewport.value <= 620 ? 3 : viewport.value <= 960 ? 4 : 6);
const offset = computed(() => (page.value - 1) * pageSize.value);
const pages = computed(() => {
  const count = activePage.value === "plans" ? filteredPlans.value.length
    : activePage.value === "library" ? filteredExercises.value.length : workouts.value.length;
  return Math.max(1, Math.ceil(count / pageSize.value));
});
watch(pages, count => { page.value = Math.min(page.value, count); });
watch([activePage, exerciseQuery, selectedMuscle, selectedEquipment], () => { page.value = 1; });
function visibleRows<T>(items: T[]) {
  return items.slice(offset.value, offset.value + pageSize.value);
}

const planDays = computed(function () {
  if (!selectedPlan.value) return [];
  return Array.from(new Set(selectedPlan.value.exercises.map((item) => item.dayNumber))).sort(
    (left, right) => left - right
  );
});

const activePlanExercises = computed(function () {
  return (selectedPlan.value?.exercises ?? []).filter(
    (item) => item.dayNumber === activeDay.value
  ).map((item) => resolvePlannedExercise(item));
});
const activeWarmupFocus = computed(() => selectedPlan.value
  ? warmupFocusForPlan(selectedPlan.value.plan, activeDay.value) : null);

const progressDays = computed(function () {
  const formatter = new Intl.DateTimeFormat("zh-CN", { weekday: "short" });
  return Array.from({ length: 7 }, function (_, index) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
    const dayWorkouts = workouts.value.filter(function (workout) {
      const performed = new Date(workout.performedAt);
      const workoutKey = [
        performed.getFullYear(),
        String(performed.getMonth() + 1).padStart(2, "0"),
        String(performed.getDate()).padStart(2, "0")
      ].join("-");
      return workoutKey === key;
    });
    const setCount = dayWorkouts.reduce(function (total, workout) {
      return total + workout.exercises.reduce(function (inner, exercise) {
        return inner + exercise.sets.length;
      }, 0);
    }, 0);
    return {
      key,
      label: formatter.format(date),
      isToday: index === 6,
      workoutCount: dayWorkouts.length,
      setCount
    };
  });
});

const maxDailySets = computed(function () {
  return Math.max(1, ...progressDays.value.map((day) => day.setCount));
});
const progressExercises = computed(() => loggedExercises(workouts.value));
const selectedProgressExercise = ref("");
watch(progressExercises, (options) => {
  if (!options.some((option) => option.key === selectedProgressExercise.value)) {
    selectedProgressExercise.value = options[0]?.key ?? "";
  }
}, { immediate: true });
const selectedExerciseProgress = computed(() => exerciseProgress(workouts.value, selectedProgressExercise.value));
const progressUnit = computed(() => selectedExerciseProgress.value.metric === "weight" ? "kg"
  : selectedExerciseProgress.value.metric === "duration" ? "秒" : "次");
const progressMetricName = computed(() => selectedExerciseProgress.value.metric === "weight" ? "最高工作重量"
  : selectedExerciseProgress.value.metric === "duration" ? "最长持续时间" : "最多次数");
const recentExercisePoints = computed(() => selectedExerciseProgress.value.points.slice(-8));
const exerciseChartMax = computed(() => Math.max(1, ...recentExercisePoints.value.map((point) => point.value)));
const weeklyReviews = computed(() => buildWeeklyReviews(workouts.value));
const trainingAnalysis = computed(() => buildTrainingAnalysis(workouts.value, exercises.value));
const analysisMaxVolume = computed(() => Math.max(1, ...trainingAnalysis.value.weeks.map((week) => week.volumeKgReps)));
const analysisMaxMuscle = computed(() => Math.max(1, ...trainingAnalysis.value.muscleGroups.map((group) => group.sets)));
const goalExerciseOptions = computed(() => {
  const options = new Map(exercises.value.map((exercise) => [exercise.id, exercise.name]));
  for (const exercise of progressExercises.value) options.set(exercise.key, exercise.name);
  if (goals.value.exerciseGoal) options.set(goals.value.exerciseGoal.key, goals.value.exerciseGoal.name);
  return [...options].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
});
const goalBest = computed(() => goals.value.exerciseGoal ? bestForGoal(workouts.value, goals.value.exerciseGoal) : 0);
const goalUnit = computed(() => goals.value.exerciseGoal?.metric === "weight" ? "kg"
  : goals.value.exerciseGoal?.metric === "duration" ? "秒" : "次");
function weekLabel(start: Date) {
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(start);
}
function openFreestyle() {
  selectedPlan.value = null;
  editingWorkout.value = null;
  customPlanOpen.value = false;
  freestyleOpen.value = true;
  window.location.hash = "#/plans";
  window.setTimeout(() => document.querySelector("#freestyle-workout")?.scrollIntoView({ behavior: "smooth" }), 30);
}
function onCustomExerciseCreated(exercise: ExerciseSummary) {
  exercises.value.push(exercise);
  customExerciseOpen.value = false;
  if (activePage.value === "library") {
    selectedMuscle.value = "全部";
    selectedEquipment.value = "全部";
    exerciseQuery.value = exercise.name;
  }
  showNotice("自定义动作已保存");
}
async function removeCustomExercise(exercise: ExerciseSummary) {
  if (!exercise.isCustom || !window.confirm(`确定删除「${exercise.name}」吗？已有训练记录会保留动作名称。`)) return;
  try {
    await apiRequest<void>("/api/v1/exercises/" + exercise.id, { method: "DELETE" });
    exercises.value = exercises.value.filter((item) => item.id !== exercise.id);
    showNotice("自定义动作已删除");
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "动作删除失败"; }
}
async function onFreestyleSaved(workout: WorkoutSession) {
  workouts.value.unshift(workout);
  freestyleOpen.value = false;
  showNotice("自由训练已保存");
  try { stats.value = await apiRequest<WeeklyStats>("/api/v1/stats/weekly"); }
  catch { /* The workout is already saved. */ }
  window.scrollTo(0, 0);
}
async function saveGoals() {
  const weeklyWorkouts = Number(goalWeeklyWorkouts.value);
  const target = Number(goalTarget.value);
  if (!Number.isInteger(weeklyWorkouts) || weeklyWorkouts < 1 || weeklyWorkouts > 7
    || (goalExerciseKey.value && (!Number.isFinite(target) || target <= 0))) {
    error.value = "请填写有效的训练目标";
    return;
  }
  const selected = goalExerciseOptions.value.find((option) => option.key === goalExerciseKey.value);
  const payload: GoalSettings = {
    weeklyWorkouts,
    exerciseGoal: selected ? { key: selected.key, name: selected.name, metric: goalMetric.value, target } : null
  };
  goalSaving.value = true;
  error.value = "";
  try {
    goals.value = await apiRequest<GoalSettings>("/api/v1/goals", { method: "PUT", body: JSON.stringify(payload) });
    showNotice("训练目标已保存");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "训练目标保存失败";
  } finally { goalSaving.value = false; }
}
function shortProgressDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(new Date(value));
}

async function loadData() {
  loading.value = true;
  error.value = "";
  try {
    const [planData, exerciseData, kinesiologyData, workoutData, weeklyData, goalData] = await Promise.all([
      apiRequest<PlanSummary[]>("/api/v1/plans"),
      apiRequest<ExerciseSummary[]>("/api/v1/exercises"),
      apiRequest<KinesiologyModule[]>("/api/v1/kinesiology"),
      apiRequest<WorkoutSession[]>("/api/v1/workouts"),
      apiRequest<WeeklyStats>("/api/v1/stats/weekly"),
      apiRequest<GoalSettings>("/api/v1/goals")
    ]);
    plans.value = planData;
    exercises.value = exerciseData;
    kinesiologyModules.value = kinesiologyData;
    activeKinesiologyId.value =
      kinesiologyData.find((module) => module.id === activeKinesiologyId.value)?.id ??
      kinesiologyData[0]?.id ??
      "shoulder";
    workouts.value = workoutData;
    stats.value = weeklyData;
    goals.value = goalData;
    goalWeeklyWorkouts.value = goalData.weeklyWorkouts;
    goalExerciseKey.value = goalData.exerciseGoal?.key ?? "";
    goalMetric.value = goalData.exerciseGoal?.metric ?? "weight";
    goalTarget.value = goalData.exerciseGoal?.target ?? null;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "无法加载训练数据";
  } finally {
    loading.value = false;
  }
}

async function startDraftSync(userId: string) {
  draftConflict.plan = null;
  draftConflict.freestyle = null;
  await draftSync.start(userId, {
    updated(kind) {
      if (kind === "plan") {
        storedDraft.value = readStoredDraft(userId);
        if (selectedPlan.value) {
          selectedPlan.value = null;
          showNotice("云端训练草稿已更新，可重新打开继续填写");
        }
      } else if (freestyleOpen.value) {
        freestyleOpen.value = false;
        showNotice("云端自由训练草稿已更新，可重新打开继续填写");
      }
    },
    conflict(kind, remote) { draftConflict[kind] = remote; },
    status(kind, status) { draftStatus[kind] = status; }
  });
}

function resolveDraftConflict(kind: WorkoutDraftKind, choice: "local" | "cloud") {
  if (choice === "cloud") {
    if (kind === "plan") selectedPlan.value = null;
    else freestyleOpen.value = false;
  }
  draftSync.resolve(kind, choice);
  draftConflict[kind] = null;
}

async function restoreSession() {
  authLoading.value = true;
  if (!getAccessToken()) {
    authLoading.value = false;
    loading.value = false;
    return;
  }

  try {
    currentUser.value = await apiRequest<Profile>("/api/v1/auth/me");
    profileName.value = currentUser.value.displayName;
    storedDraft.value = readStoredDraft(currentUser.value.id);
    await Promise.all([loadData(), startDraftSync(currentUser.value.id)]);
  } catch (_cause) {
    clearAccessToken();
    currentUser.value = null;
    loading.value = false;
  } finally {
    authLoading.value = false;
  }
}

async function handleAuthenticated(session: AuthSession) {
  currentUser.value = session.user;
  profileName.value = session.user.displayName;
  storedDraft.value = readStoredDraft(session.user.id);
  authLoading.value = false;
  await Promise.all([loadData(), startDraftSync(session.user.id)]);
}

async function logout() {
  await draftSync.syncNow();
  try {
    await apiRequest<void>("/api/v1/auth/logout", { method: "POST" });
  } catch (_cause) {
    // The local session should still be cleared if the server session expired.
  }
  draftSync.stop();
  clearAccessToken();
  currentUser.value = null;
  plans.value = [];
  exercises.value = [];
  kinesiologyModules.value = [];
  workouts.value = [];
  stats.value = null;
  customPlanOpen.value = false;
  page.value = 1;
  selectedPlan.value = null;
  editingWorkout.value = null;
  freestyleOpen.value = false;
  storedDraft.value = null;
  stopRestTimer();
}

async function updateProfile() {
  if (!currentUser.value) return;
  profileSaving.value = true;
  error.value = "";
  try {
    currentUser.value = await apiRequest<Profile>("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ displayName: profileName.value })
    });
    showNotice("昵称已更新");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "昵称更新失败";
  } finally {
    profileSaving.value = false;
  }
}

async function exportData() {
  try {
    await downloadWorkoutExport();
    showNotice("训练记录已导出");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "训练记录导出失败";
  }
}

async function deleteAccount() {
  if (!window.confirm("确定注销账号并删除全部训练记录吗？此操作不可恢复。")) return;
  try {
    await apiRequest<void>("/api/v1/auth/me", { method: "DELETE" });
    if (currentUser.value) {
      draftSync.stop();
      draftSync.clearLocalForDeletedAccount(currentUser.value.id);
    }
    storedDraft.value = null;
    stopRestTimer();
    clearAccessToken();
    currentUser.value = null;
    plans.value = [];
    exercises.value = [];
    kinesiologyModules.value = [];
    workouts.value = [];
    stats.value = null;
    selectedPlan.value = null;
    editingWorkout.value = null;
    freestyleOpen.value = false;
    showNotice("账号已注销");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "账号注销失败";
  }
}

function plannedSetType(item: PlannedExercise) {
  return item.exercise.trackingType ?? (item.targetSeconds !== undefined ? "time" as const
    : item.exercise.equipment === "无器械" ? "bodyweight" as const : "weight_reps" as const);
}
function resolvePlannedExercise(item: PlannedExercise): PlannedExercise {
  const replacementId = draft[item.id]?.replacementExerciseId;
  const replacement = replacementId && exercises.value.find((exercise) => exercise.id === replacementId);
  if (!replacement) return item;
  return withReplacement(item, replacement);
}
function withReplacement(item: PlannedExercise, replacement: ExerciseSummary): PlannedExercise {
  const type = replacement.trackingType ?? (replacement.slug === "plank" ? "time"
    : replacement.equipment === "无器械" ? "bodyweight" : "weight_reps");
  return { ...item, exercise: replacement,
    targetReps: type === "time" ? undefined : item.targetReps ?? 10,
    targetSeconds: type === "time" ? item.targetSeconds ?? 30 : undefined };
}
function replacePlanExercise(item: PlannedExercise, event: Event) {
  const select = event.target as HTMLSelectElement;
  const original = selectedPlan.value?.exercises.find((entry) => entry.id === item.id);
  if (!original) return;
  const nextId = select.value;
  const currentId = draft[item.id]?.replacementExerciseId ?? original.exercise.id;
  if (nextId === currentId) return;
  if (activePlanExercises.value.some((other) => other.id !== item.id && other.exercise.id === nextId)) {
    error.value = "这个动作已在当天训练中";
    select.value = currentId;
    return;
  }
  if (!window.confirm("替换会清空这个动作当前填写的组数据，继续吗？")) {
    select.value = currentId;
    return;
  }
  const next = exercises.value.find((exercise) => exercise.id === nextId);
  if (!next) { select.value = currentId; return; }
  draft[item.id] = { ...createPlanDraft(nextId === original.exercise.id ? original : withReplacement(original, next)),
    ...(nextId === original.exercise.id ? {} : { replacementExerciseId: nextId }) };
  error.value = "";
}
function lastSetsFor(exerciseId?: string, exerciseName?: string) {
  return workouts.value
    .flatMap((workout) => workout.exercises.map((exercise) => ({ exercise, at: workout.performedAt })))
    .filter(({ exercise }) => (exerciseId && exercise.exerciseId === exerciseId)
      || (exerciseName && exercise.exerciseName === exerciseName))
    .sort((a, b) => b.at.localeCompare(a.at))[0]?.exercise.sets ?? [];
}
function createPlanDraft(item: PlannedExercise): DraftEntry {
  return { sets: Array.from({ length: item.targetSets }, () =>
    createEditableSet(plannedSetType(item), item.targetReps ?? 10, item.targetSeconds ?? 30)) };
}
async function choosePlan(planId: string, day?: number) {
  error.value = "";
  try {
    if (storedDraft.value && storedDraft.value.planId !== planId
      && !window.confirm("开始新计划会替换未完成的训练草稿，继续吗？")) return;
    const detail = await apiRequest<PlanDetail>("/api/v1/plans/" + planId);
    const saved = storedDraft.value?.planId === planId ? storedDraft.value : null;
    Object.keys(draft).forEach(function (key) {
      delete draft[key];
    });
    detail.exercises.forEach(function (item) {
      draft[item.id] = saved?.entries[item.id] ?? createPlanDraft(item);
    });
    selectedPlan.value = detail;
    freestyleOpen.value = false;
    activeDay.value = day ?? saved?.activeDay ?? detail.exercises[0]?.dayNumber ?? 1;
    if (saved) {
      restDurationSeconds.value = Math.max(15, Math.min(600, saved.restDurationSeconds || 90));
      restEndsAt.value = saved.restEndsAt && saved.restEndsAt > Date.now() ? saved.restEndsAt : null;
    } else stopRestTimer();
    persistWorkoutDraft();
    window.setTimeout(function () {
      document.querySelector("#workout-panel")?.scrollIntoView({ behavior: "smooth" });
    }, 30);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "无法读取训练计划";
  }
}

async function saveWorkout() {
  if (!selectedPlan.value) return;
  saving.value = true;
  error.value = "";

  try {
    const exercises = activePlanExercises.value.map(function (item) {
      const entry = draft[item.id] ?? createPlanDraft(item);
      return {
        exerciseId: item.exercise.id,
        exerciseName: item.exercise.name,
        position: item.position,
        targetSets: item.targetSets,
        ...(item.targetReps === undefined ? {} : { targetReps: item.targetReps }),
        targetSeconds: item.targetSeconds,
        sets: toWorkoutSets(entry.sets)
      };
    });

    const payload: CreateWorkoutSessionRequest = {
      planId: selectedPlan.value.plan.id,
      ...(planDays.value.length > 1 ? { planDay: activeDay.value } : {}),
      performedAt: new Date().toISOString(),
      durationMinutes: selectedPlan.value.plan.estimatedMinutes,
      exercises
    };

    const created = await apiRequest<WorkoutSession>("/api/v1/workouts", {
      method: "POST",
      body: JSON.stringify(payload)
    });

    workouts.value.unshift(created);
    selectedPlan.value = null;
    discardWorkoutDraft();
    showNotice("训练记录已保存");
    window.scrollTo(0, 0);
    try { stats.value = await apiRequest<WeeklyStats>("/api/v1/stats/weekly"); }
    catch { /* The workout is saved even if the summary cannot refresh. */ }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "训练记录保存失败";
  } finally {
    saving.value = false;
  }
}

function addCustomRow() {
  customRows.value.push({
    key: crypto.randomUUID(),
    exerciseId: exercises.value[0]?.id ?? "",
    sets: 3,
    reps: 10
  });
}

function removeCustomRow(key: string) {
  if (customRows.value.length === 1) return;
  customRows.value = customRows.value.filter((row) => row.key !== key);
}

function openCustomPlan() {
  customPlanOpen.value = true;
  customPlanName.value = "";
  customPlanFocus.value = "full_body";
  customPlanMinutes.value = 30;
  customRows.value = [
    { key: crypto.randomUUID(), exerciseId: exercises.value[0]?.id ?? "", sets: 3, reps: 10 }
  ];
  window.setTimeout(function () {
    document.querySelector("#custom-plan-panel")?.scrollIntoView({ behavior: "smooth" });
  }, 30);
}

async function saveCustomPlan() {
  const validRows = customRows.value.filter((row) => row.exerciseId);
  if (!customPlanName.value.trim() || validRows.length === 0) {
    error.value = "请填写计划名称并至少选择一个动作";
    return;
  }
  saving.value = true;
  error.value = "";
  try {
    const payload: CreateCustomPlanRequest = {
      name: customPlanName.value,
      focus: customPlanFocus.value,
      estimatedMinutes: customPlanMinutes.value,
      exercises: validRows.map((row) => ({
        exerciseId: row.exerciseId,
        targetSets: row.sets,
        targetReps: row.reps
      }))
    };
    const created = await apiRequest<PlanDetail>("/api/v1/plans", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    plans.value.unshift(created.plan);
    page.value = 1;
    customPlanOpen.value = false;
    showNotice("自定义计划已创建");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "自定义计划创建失败";
  } finally {
    saving.value = false;
  }
}

async function removeCustomPlan(planId: string) {
  if (!window.confirm("确定删除这个自定义计划吗？")) return;
  try {
    await apiRequest<void>("/api/v1/plans/" + planId, { method: "DELETE" });
    plans.value = plans.value.filter((plan) => plan.id !== planId);
    if (selectedPlan.value?.plan.id === planId) selectedPlan.value = null;
    showNotice("自定义计划已删除");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "自定义计划删除失败";
  }
}

async function removeWorkout(workoutId: string) {
  if (!window.confirm("确定删除这条训练记录吗？")) return;
  try {
    await apiRequest<void>("/api/v1/workouts/" + workoutId, { method: "DELETE" });
    workouts.value = workouts.value.filter(function (item) {
      return item.id !== workoutId;
    });
    stats.value = await apiRequest<WeeklyStats>("/api/v1/stats/weekly");
    showNotice("训练记录已删除");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "删除失败";
  }
}

function clearEditDraft() {
  Object.keys(editDraft).forEach(function (key) {
    delete editDraft[key];
  });
}

function openEditWorkout(workout: WorkoutSession) {
  selectedPlan.value = null;
  editingWorkout.value = JSON.parse(JSON.stringify(workout)) as WorkoutSession;
  clearEditDraft();
  editingWorkout.value.exercises.forEach(function (exercise) {
    editDraft[exercise.id ?? String(exercise.position)] = {
      sets: exercise.sets.map((set) => createEditableSet(set.setType, set.reps ?? 10, set.durationSeconds ?? 30, set))
    };
  });
  window.setTimeout(function () {
    document.querySelector("#edit-workout-panel")?.scrollIntoView({ behavior: "smooth" });
  }, 30);
}

async function saveWorkoutEdit() {
  if (!editingWorkout.value) return;
  saving.value = true;
  error.value = "";
  try {
    const exercises = editingWorkout.value.exercises.map(function (item) {
      const key = item.id ?? String(item.position);
      const entry = editDraft[key];
      return {
        exerciseId: item.exerciseId,
        exerciseName: item.exerciseName,
        position: item.position,
        targetSets: item.targetSets,
        targetReps: item.targetReps,
        targetSeconds: item.targetSeconds,
        notes: item.notes,
        sets: entry ? toWorkoutSets(entry.sets) : item.sets.map(({ id: _id, ...set }) => set)
      };
    });

    const payload: CreateWorkoutSessionRequest = {
      planId: editingWorkout.value.planId,
      ...(editingWorkout.value.planDay === undefined
        ? {}
        : { planDay: editingWorkout.value.planDay }),
      performedAt: editingWorkout.value.performedAt,
      durationMinutes: editingWorkout.value.durationMinutes,
      notes: editingWorkout.value.notes,
      exercises
    };
    const updated = await apiRequest<WorkoutSession>(
      "/api/v1/workouts/" + editingWorkout.value.id,
      { method: "PATCH", body: JSON.stringify(payload) }
    );
    workouts.value = workouts.value.map(function (item) {
      return item.id === updated.id ? updated : item;
    });
    editingWorkout.value = null;
    showNotice("训练记录已更新");
    try { stats.value = await apiRequest<WeeklyStats>("/api/v1/stats/weekly"); }
    catch { /* The edited workout is already saved. */ }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "训练记录更新失败";
  } finally {
    saving.value = false;
  }
}

function showNotice(message: string) {
  notice.value = message;
  window.setTimeout(function () {
    notice.value = "";
  }, 2500);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short"
  }).format(new Date(value));
}

function focusLabel(value: PlanSummary["focus"]) {
  const labels: Record<PlanSummary["focus"], string> = {
    full_body: "全身",
    split: "分化训练",
    strength: "基础力量",
    chest: "胸部",
    shoulders: "肩部",
    back: "背部",
    legs: "腿部",
    arms: "手臂",
    core: "核心"
  };
  return labels[value];
}

function formatIndex(index: number) {
  return String(index + 1).padStart(2, "0");
}
function formatSet(set: WorkoutSet) {
  const amount = set.setType === "time" ? `${set.durationSeconds ?? "—"} 秒` : `${set.reps ?? "—"} 次`;
  return `${set.isWarmup ? "热身 " : ""}${set.weightKg === undefined ? "" : `${set.weightKg} kg × `}${amount}`;
}

function syncPageFromHash() {
  const nextPage = pageFromHash();
  if (nextPage !== activePage.value) {
    customPlanOpen.value = false;
    selectedPlan.value = null;
    editingWorkout.value = null;
  }
  activePage.value = nextPage;
  updateDocumentTitle(nextPage);
  window.scrollTo({ top: 0, behavior: "auto" });
}

onMounted(function () {
  timerId = window.setInterval(() => {
    timerNow.value = Date.now();
    if (restEndsAt.value && restEndsAt.value <= timerNow.value) {
      restEndsAt.value = null;
      if (selectedPlan.value) showNotice("休息结束，可以开始下一组");
    }
  }, 1000);
  const initialPage = pageFromHash();
  activePage.value = initialPage;
  if (window.location.hash !== "#/" + initialPage) {
    window.history.replaceState(null, "", "#/" + initialPage);
  }
  updateDocumentTitle(initialPage);
  window.addEventListener("hashchange", syncPageFromHash);
  void restoreSession();
});

onBeforeUnmount(function () {
  window.removeEventListener("hashchange", syncPageFromHash);
  if (timerId !== undefined) window.clearInterval(timerId);
});
</script>

<template>
  <div v-if="authLoading" class="auth-boot" aria-live="polite">
    <span class="auth-boot-mark">F</span>
    <p>正在恢复登录状态…</p>
  </div>

  <AuthView v-else-if="!currentUser" @authenticated="handleAuthenticated" />

  <template v-else>
    <header class="rail">
      <a class="brand" href="#/plans"><FitIcon name="library" />FitPlan</a>
      <nav aria-label="主导航">
        <a v-for="key in navPages" :key="key" :href="'#/' + key" :class="{ active: activePage === key }"
          :aria-current="activePage === key ? 'page' : undefined">
          <FitIcon :name="key" /><span>{{ pageInfo[key].label }}</span>
        </a>
      </nav>
      <div class="identity">
        <a href="#/profile"><b>{{ currentUser.displayName.slice(0,1) }}</b><span>{{ currentUser.displayName }}</span></a>
        <button type="button" @click="logout" aria-label="退出登录" title="退出登录"><FitIcon name="logout" /></button>
      </div>
    </header>
    <div class="workspace">
    <main :class="{ 'standalone-main': activePage !== 'plans' }">
    <section v-if="!selectedPlan && !editingWorkout && !customPlanOpen && !freestyleOpen" class="workspace-title">
      <div class="page-name">
        <h1>{{ activePageInfo.title }}</h1></div>
      <template v-if="activePage === 'plans'">
        <a href="#/progress"><FitIcon name="progress" /> 本周 {{ stats?.workoutCount ?? 0 }} 次 · {{ stats?.totalSets ?? 0 }} 组</a>
      </template>
      <button v-if="activePage === 'library'" class="custom-plan-trigger" @click="showTheory = !showTheory">
        <FitIcon name="book" />{{ showTheory ? '返回动作列表'  : '运动学基础' }}
      </button>
      <button v-if="activePage === 'records'" type="button" class="custom-plan-trigger" @click="openFreestyle">自由训练 →</button>
    </section>

    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <div v-for="kind in draftKinds" :key="kind">
      <div v-if="draftConflict[kind]" class="draft-conflict" role="alert">
        <div><strong>{{ kind === 'plan' ? '计划训练' : '自由训练' }}草稿在另一台设备更新了</strong><p>本机和云端的内容不同。请选择要继续使用的版本；选择前两份内容都会保留。</p></div>
        <div class="draft-conflict-actions">
          <button type="button" @click="resolveDraftConflict(kind, 'cloud')">{{ draftConflict[kind]?.data ? '使用云端草稿' : '接受云端删除' }}</button>
          <button type="button" @click="resolveDraftConflict(kind, 'local')">保留本机草稿</button>
        </div>
      </div>
    </div>

    <section v-if="activePage === 'progress'" class="section progress-section">
      <div class="goals-card">
        <div class="goals-overview">
          <div>
            <p class="studio-kicker">本周目标</p>
            <h2>{{ weeklyReviews[0]?.workoutCount ?? 0 }} <small>/ {{ goals.weeklyWorkouts }} 次训练</small></h2>
            <p v-if="goals.exerciseGoal" class="goals-subtitle">{{ goals.exerciseGoal.name }}：{{ goalBest || '尚无记录' }}{{ goalBest ? ' ' + goalUnit : '' }} / 目标 {{ goals.exerciseGoal.target }} {{ goalUnit }}</p>
            <p v-else class="goals-subtitle">可以再添加一个重点动作目标。</p>
          </div>
          <details class="goals-editor">
            <summary>设置目标</summary>
            <form @submit.prevent="saveGoals">
              <label>每周训练次数
                <input v-model.number="goalWeeklyWorkouts" type="number" min="1" max="7" required />
              </label>
              <label>重点动作
                <select v-model="goalExerciseKey"><option value="">暂不设置</option><option v-for="option in goalExerciseOptions" :key="option.key" :value="option.key">{{ option.name }}</option></select>
              </label>
              <template v-if="goalExerciseKey">
                <label>目标类型
                  <select v-model="goalMetric"><option value="weight">重量（kg）</option><option value="reps">次数</option><option value="duration">持续时间（秒）</option></select>
                </label>
                <label>目标数值
                  <input v-model.number="goalTarget" type="number" :step="goalMetric === 'weight' ? '0.01' : '1'" :min="goalMetric === 'weight' ? 0.01 : 1" :max="goalMetric === 'duration' ? 36000 : 1000" required />
                </label>
              </template>
              <button type="submit" :disabled="goalSaving">{{ goalSaving ? '保存中…' : '保存目标' }}</button>
            </form>
          </details>
        </div>
        <div class="goals-meter" role="progressbar" :aria-valuenow="Math.min(weeklyReviews[0]?.workoutCount ?? 0, goals.weeklyWorkouts)" :aria-valuemin="0" :aria-valuemax="goals.weeklyWorkouts" aria-label="本周训练次数目标进度">
          <span :style="{ width: Math.min(100, (weeklyReviews[0]?.workoutCount ?? 0) / goals.weeklyWorkouts * 100) + '%' }"></span>
        </div>
      </div>
      <div class="weekly-review">
        <div class="weekly-review-title"><p class="studio-kicker">每周回顾</p><h2>最近四周</h2></div>
        <div class="weekly-review-grid">
          <article v-for="(week, index) in weeklyReviews" :key="week.start.toISOString()">
            <span>{{ index === 0 ? '本周' : weekLabel(week.start) + ' 起' }}</span>
            <strong>{{ week.workoutCount }} <small>{{ index === 0 ? '/ ' + goals.weeklyWorkouts + ' 次' : '次训练' }}</small></strong>
            <p>{{ week.workingSets }} 个正式组 · {{ week.durationMinutes }} 分钟</p>
            <p>{{ week.newRecords }} 个新纪录</p>
          </article>
        </div>
        <p class="weekly-review-note">按周一至周日统计；新纪录指超过此前训练中的最佳正式组。</p>
      </div>
      <div class="analysis-card">
        <div class="analysis-heading"><div><p class="studio-kicker">训练分析</p><h2>看清最近四周的积累。</h2></div><strong>{{ trainingAnalysis.totalVolumeKgReps.toLocaleString() }} <small>kg × 次</small></strong></div>
        <p class="analysis-note">训练量按正式组的重量 × 次数计算；自重、计时和热身组不计入训练量。</p>
        <div class="analysis-weeks" aria-label="最近四周训练量">
          <div v-for="(week, index) in trainingAnalysis.weeks" :key="week.start.toISOString()" class="analysis-week">
            <span>{{ index === 0 ? '本周' : weekLabel(week.start) }}</span>
            <div class="analysis-track"><i :style="{ width: Math.max(week.volumeKgReps ? 5 : 0, week.volumeKgReps / analysisMaxVolume * 100) + '%' }"></i></div>
            <strong>{{ Math.round(week.volumeKgReps).toLocaleString() }}</strong>
          </div>
        </div>
        <div class="analysis-bottom">
          <div><h3>肌群正式组</h3><p v-if="!trainingAnalysis.muscleGroups.length" class="analysis-empty">记录训练后会显示各肌群组数。</p>
            <div v-for="group in trainingAnalysis.muscleGroups" :key="group.name" class="analysis-muscle"><span>{{ group.name }}</span><div class="analysis-track"><i :style="{ width: group.sets / analysisMaxMuscle * 100 + '%' }"></i></div><strong>{{ group.sets }} 组</strong></div>
          </div>
          <div><h3>进阶提示</h3><p v-if="!trainingAnalysis.insights.length" class="analysis-empty">同一动作记录两次后，这里会根据你的数据给出提示。</p>
            <p v-for="insight in trainingAnalysis.insights" :key="insight.exerciseName" class="analysis-insight"><strong>{{ insight.exerciseName }}</strong><span>{{ insight.message }}</span></p>
          </div>
        </div>
        <p class="analysis-note">提示仅供参考，训练重量和次数始终由你决定。</p>
      </div>
      <details class="progress-board">
        <summary>更多统计 · 近七天训练组数</summary>
        <div class="progress-summary">
          <article><span>本周训练</span><strong>{{ stats?.workoutCount ?? 0 }}</strong><small>次</small></article>
          <article><span>本周总组数</span><strong>{{ stats?.totalSets ?? 0 }}</strong><small>组</small></article>
          <article><span>训练时长</span><strong>{{ stats?.totalDurationMinutes ?? 0 }}</strong><small>分钟</small></article>
          <article><span>连续训练</span><strong>{{ stats?.streakDays ?? 0 }}</strong><small>天</small></article>
        </div>

        <h2 class="chart-caption">近七天训练组数</h2>
        <div class="progress-chart" aria-label="近七天训练组数">
          <div
            v-for="day in progressDays"
            :key="day.key"
            class="progress-day"
            :class="{ today: day.isToday, active: day.setCount > 0 }"
          >
            <span class="bar-count">{{ day.setCount || "" }}</span>
            <div
              class="progress-bar"
              :style="{ height: Math.max(8, Math.round((day.setCount / maxDailySets) * 140)) + 'px' }"
            ></div>
            <small>{{ day.label }}</small>
          </div>
        </div>
      </details>
      <div class="exercise-progress-card">
        <div class="exercise-progress-heading">
          <div><p class="studio-kicker">动作进步</p><h2>看见每一次积累。</h2></div>
          <label class="exercise-progress-select">选择动作
            <select v-model="selectedProgressExercise" :disabled="!progressExercises.length">
              <option v-for="exercise in progressExercises" :key="exercise.key" :value="exercise.key">{{ exercise.name }}</option>
            </select>
          </label>
        </div>
        <template v-if="selectedExerciseProgress.points.length">
          <div class="exercise-progress-stats">
            <div><span>最近一次 · {{ progressMetricName }}</span><strong>{{ selectedExerciseProgress.latest?.value }} <small>{{ progressUnit }}</small></strong></div>
            <div><span>个人纪录</span><strong>{{ selectedExerciseProgress.record?.value }} <small>{{ progressUnit }}</small></strong><small>{{ shortProgressDate(selectedExerciseProgress.record!.date) }}</small></div>
          </div>
          <p class="exercise-progress-note">按每次训练中的最佳正式组统计；热身组不计入。显示最近 {{ recentExercisePoints.length }} 次训练。</p>
          <div class="exercise-progress-chart" role="img" :aria-label="progressMetricName + '趋势，最近 ' + recentExercisePoints.length + ' 次训练'">
            <div v-for="(point, index) in recentExercisePoints" :key="point.date + index" class="exercise-progress-point">
              <span>{{ point.value }}</span>
              <div class="exercise-progress-column" :style="{ height: Math.max(6, Math.round(point.value / exerciseChartMax * 150)) + 'px' }" :class="{ record: point.value === selectedExerciseProgress.record?.value }"></div>
              <small>{{ shortProgressDate(point.date) }}</small>
            </div>
          </div>
        </template>
        <p v-else class="exercise-progress-empty">保存一次训练后，这里会显示动作趋势和个人纪录。</p>
      </div>
      <EvidenceSources area="progress" />
    </section>

    <section v-if="activePage === 'plans' && !selectedPlan && !freestyleOpen" class="section">
      <template v-if="!customPlanOpen">
        <div v-if="storedDraft" class="draft-resume">
          <div><strong>有一份未完成的训练</strong><span>{{ draftStatus.plan === 'synced' ? '草稿已同步到云端，可以在其他设备继续。' : draftStatus.plan === 'conflict' ? '草稿有版本冲突，请先选择保留的版本。' : '草稿已保存在本机，联网后会同步。' }}</span></div>
          <button type="button" @click="choosePlan(storedDraft.planId)">继续训练</button>
          <button type="button" class="draft-discard" @click="discardWorkoutDraft()">放弃草稿</button>
        </div>

        <div v-if="loading" class="loading-card">正在加载训练计划…</div>
        <div v-else class="plan-studio">
          <div class="studio-intro">
            <div>
              <p class="studio-kicker">开始训练</p>
              <h2>选择适合你的节奏。</h2>
              <p>先选每周训练天数，再查看当天的安排。</p>
            </div>
            <div class="studio-actions">
              <button type="button" class="studio-create" @click="openFreestyle">自由训练 <span aria-hidden="true">→</span></button>
              <button type="button" class="studio-create" @click="openCustomPlan">
                <FitIcon name="create" /> 自己设计 <span aria-hidden="true">↗</span>
              </button>
            </div>
          </div>
          <div class="split-picker" role="group" aria-label="选择训练方式">
            <button v-for="plan in splitPlans" :key="plan?.slug" type="button"
              :aria-pressed="chosenSplit === plan?.slug" :disabled="!plan"
              :class="{ selected: chosenSplit === plan?.slug }"
              @click="chosenSplit = plan!.slug">
              <strong>{{ plan?.name ?? "加载中" }}</strong>
              <span>{{ plan?.daysPerWeek ?? "—" }} 天 / 周</span>
            </button>
          </div>
          <article v-if="featuredSplit" class="split-detail">
            <div class="split-detail-heading">
              <div><p class="studio-kicker">训练安排</p><h3>{{ featuredSplit.name }}</h3></div>
              <p>每次约 {{ featuredSplit.estimatedMinutes }} 分钟</p>
            </div>
            <div class="day-picker" role="group" aria-label="选择训练日">
              <button v-for="day in featuredSplit.daysPerWeek" :key="day" type="button"
                :aria-pressed="chosenDay === day" :class="{ selected: chosenDay === day }"
                @click="chosenDay = day">
                <span>第 {{ day }} 天</span><strong>{{ dayLabel(featuredSplit, day) }}</strong>
              </button>
            </div>
            <div class="split-detail-footer">
              <p>你可以在开始后直接填写重量、次数和组数。</p>
              <button type="button" @click="startFeaturedDay">开始第 {{ chosenDay }} 天训练 <span aria-hidden="true">→</span></button>
            </div>
          </article>
          <WarmupGuide :focus="featuredWarmupFocus" />
        </div>
        <section v-if="filteredPlans.length" class="my-plans">
          <h2>我的计划</h2>
          <article v-for="plan in visibleRows(filteredPlans)" :key="plan.id">
            <div><strong>{{ plan.name }}</strong><small>{{ focusLabel(plan.focus) }} · {{ plan.estimatedMinutes }} 分钟</small></div>
            <button type="button" @click="choosePlan(plan.id)">开始训练</button>
            <button type="button" class="delete-button" :aria-label="'删除' + plan.name" @click="removeCustomPlan(plan.id)">删除</button>
          </article>
          <ListPager v-model="page" :pages="pages" />
        </section>
      <TrainingLogic />
      <EvidenceSources area="plans" />
      </template>
      <section v-if="customPlanOpen" id="custom-plan-panel" class="custom-plan-panel">
        <div class="custom-plan-heading">
          <div>
            <p class="eyebrow">自己设计</p>
            <h3>按自己的器械和目标组合动作</h3>
            <p>设置训练部位、预计时长、动作和组数，保存后会出现在「我的计划」中。</p>
          </div>
          <button type="button" class="close-button" aria-label="关闭自定义计划" @click="customPlanOpen = false">×</button>
        </div>

        <form @submit.prevent="saveCustomPlan">
          <div class="custom-plan-basics">
            <label>
              计划名称
              <input v-model.trim="customPlanName" type="text" minlength="2" maxlength="40" placeholder="例如：我的周一胸肩训练" required />
            </label>
            <label>
              训练部位
              <select v-model="customPlanFocus">
                <option v-for="focus in planFocusOptions" :key="focus.value" :value="focus.value">
                  {{ focus.label }}
                </option>
              </select>
            </label>
            <label>
              预计分钟
              <input v-model.number="customPlanMinutes" type="number" min="5" max="240" required />
            </label>
          </div>

          <div class="custom-exercise-list">
            <div v-for="(row, index) in customRows" :key="row.key" class="custom-exercise-row">
              <span class="custom-row-number">{{ formatIndex(index) }}</span>
              <label>
                动作
                <select v-model="row.exerciseId" required>
                  <option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">
                    {{ exercise.name }} · {{ exercise.muscleGroup }}
                  </option>
                </select>
              </label>
              <label>
                组数
                <CountInput v-model="row.sets" :max="20" />
              </label>
              <label>
                每组次数
                <CountInput v-model="row.reps" :max="100" />
              </label>
              <button
                type="button"
                class="remove-row"
                :disabled="customRows.length === 1"
                aria-label="删除这个动作"
                @click="removeCustomRow(row.key)"
              >
                移除
              </button>
            </div>
          </div>

          <div class="custom-plan-actions">
            <button type="button" class="add-row-button" @click="addCustomRow">＋ 添加动作</button>
            <button type="submit" class="save-button" :disabled="saving">
              {{ saving ? "正在保存…" : "保存自定义计划" }}
            </button>
          </div>
        </form>
      </section>

    </section>

    <FreestyleWorkout v-if="activePage === 'plans' && freestyleOpen && currentUser"
      :user-id="currentUser.id" :exercises="exercises" :workouts="workouts" :sync-status="draftStatus.freestyle"
      @saved="onFreestyleSaved" @close="freestyleOpen = false" @create-exercise="customExerciseOpen = true" />

    <section v-if="activePage === 'library'" class="section library-section">

      <div v-if="showTheory && activeKinesiologyModule" class="kinesiology-panel">
        <div class="kinesiology-heading">
          <div>
            <p class="eyebrow">运动学基础</p>
            <h3>身体怎么动，决定动作怎么选</h3>
          </div>
          <p>关节动作是“功能”，肌肉是执行者。先确定要训练的动作方向，再比较不同器械和动作。</p>
        </div>

        <div class="kinesiology-tabs" role="tablist" aria-label="选择身体部位">
          <button
            v-for="module in kinesiologyModules"
            :key="module.id"
            type="button"
            role="tab"
            :aria-selected="activeKinesiologyId === module.id"
            :class="{ active: activeKinesiologyId === module.id }"
            @click="activeKinesiologyId = module.id"
          >
            {{ module.title }}
          </button>
        </div>

        <article class="kinesiology-card">
          <div class="kinesiology-intro">
            <p class="eyebrow">{{ activeKinesiologyModule.subtitle }}</p>
            <h4>{{ activeKinesiologyModule.title }}</h4>
            <p>{{ activeKinesiologyModule.summary }}</p>
            <div class="function-note">
              <strong>主要功能</strong>
              <span>{{ activeKinesiologyModule.keyFunction }}</span>
            </div>
          </div>

          <div class="movement-grid">
            <div
              v-for="movement in activeKinesiologyModule.movements"
              :key="movement.id"
              class="movement-card"
            >
              <div class="movement-heading">
                <div>
                  <h5>{{ movement.name }}</h5>
                  <span>{{ movement.englishName }}</span>
                </div>
                <b>{{ movement.plane }}</b>
              </div>
              <p>{{ movement.description }}</p>
              <div class="movement-examples">
                <span v-for="example in movement.exerciseExamples" :key="example">{{ example }}</span>
              </div>
            </div>
          </div>

          <div class="kinesiology-logic">
            <section>
              <p class="eyebrow">动作选择逻辑</p>
              <ul>
                <li v-for="item in activeKinesiologyModule.selectionLogic" :key="item">{{ item }}</li>
              </ul>
            </section>
            <aside>
              <strong>安全与边界</strong>
              <p>{{ activeKinesiologyModule.safetyNotes }}</p>
            </aside>
          </div>
        </article>
      </div>

      <template v-else>

      <div class="library-toolbar">
        <label class="search-field">
          <span>搜索动作</span><FitIcon name="search" />
          <input v-model.trim="exerciseQuery" type="search" placeholder="搜索名称、部位或器械" />
        </label>
        <label>
          <span>训练部位</span>
          <select v-model="selectedMuscle">
            <option v-for="group in muscleGroups" :key="group" :value="group">{{ group === "全部" ? "全部部位" : group }}</option>
          </select>
        </label>
        <label>
          <span>器械</span>
          <select v-model="selectedEquipment">
            <option v-for="equipment in equipmentTypes" :key="equipment" :value="equipment">
              {{ equipment === "全部" ? "全部器械" : equipment }}
            </option>
          </select>
        </label>
      </div>

      <div class="results-heading">
        <strong>训练动作 <small>{{ filteredExercises.length }}</small></strong>
        <div class="library-actions"><button v-if="exerciseQuery || selectedMuscle !== '全部' || selectedEquipment !== '全部'"
          @click="exerciseQuery = ''; selectedMuscle = selectedEquipment = '全部'">清空筛选</button>
          <button type="button" class="library-create" @click="customExerciseOpen = true">＋ 创建动作</button></div>
      </div>
      <div v-if="filteredExercises.length" class="exercise-library-grid">
        <article v-for="exercise in visibleRows(filteredExercises)" :key="exercise.id" class="exercise-card">
          <div class="exercise-title">
            <FitIcon :name="exercise.equipment === '无器械' ? 'body' : exercise.equipment.includes('哑铃') ? 'library' : 'machine'" />
            <div><h3>{{ exercise.name }} <span v-if="exercise.isCustom" class="custom-exercise-badge">自定义</span></h3><small>{{ exercise.muscleGroup }} · {{ exercise.equipment }}</small></div>
          </div>
          <p>{{ exercise.instructions || '由你创建的动作，可用于计划和自由训练。' }}</p>
          <details v-if="exercise.movementTags.length || exercise.safetyNotes">
            <summary>要点与安全提示<FitIcon name="down" /></summary>
            <div class="movement-tags">
              <span v-for="tag in exercise.movementTags" :key="tag">{{ tag }}</span>
            </div>
            <div class="safety-note">{{ exercise.safetyNotes }}</div>
          </details>
          <button v-if="exercise.isCustom" type="button" class="exercise-delete" @click="removeCustomExercise(exercise)">删除动作</button>
        </article>
      </div>
      <div v-else class="empty-card">
        <h3>没有找到匹配动作</h3>
        <p>尝试清空搜索词或切换筛选条件。</p>
      </div>
      <ListPager v-model="page" :pages="pages" />
      </template>
      <EvidenceSources area="library" />
    </section>

    <section v-if="activePage === 'anatomy'" class="section anatomy-page">
      <MuscleAnatomy />
      <EvidenceSources area="anatomy" />
    </section>

    <section v-if="activePage === 'plans' && selectedPlan" id="workout-panel" class="workout-panel">
      <div class="workout-header">
        <div>
          <p class="eyebrow">今日训练</p>
          <h2>{{ selectedPlan.plan.name }}</h2>
          <p>逐组填写重量和次数，完成一组即可开始休息计时。保存时会记录表单中的所有组。</p>
          <p class="draft-sync-note">{{ draftStatus.plan === 'synced' ? '草稿已同步到云端' : draftStatus.plan === 'conflict' ? '请先处理草稿版本冲突' : '草稿已存本机，等待同步' }}</p>
        </div>
        <button type="button" class="close-button" aria-label="关闭训练表单" @click="selectedPlan = null">×</button>
      </div>

      <div class="rest-timer" aria-live="polite">
        <div><span>组间休息</span><strong>{{ restEndsAt ? `${Math.floor(restRemaining / 60)}:${String(restRemaining % 60).padStart(2, '0')}` : '准备就绪' }}</strong></div>
        <div class="rest-controls">
          <button v-for="seconds in [60, 90, 120]" :key="seconds" type="button" :aria-pressed="restDurationSeconds === seconds" @click="setRestDuration(seconds)">{{ seconds }} 秒</button>
          <button v-if="restEndsAt" type="button" @click="stopRestTimer">结束休息</button>
        </div>
      </div>

      <div v-if="planDays.length > 1" class="day-tabs" role="tablist" aria-label="选择训练日">
        <span>选择训练日</span>
        <button
          v-for="day in planDays"
          :key="day"
          type="button"
          role="tab"
          :aria-selected="activeDay === day"
          :class="{ active: activeDay === day }"
          @click="activeDay = day"
        >
          第 {{ day }} 天 · {{ dayLabel(selectedPlan.plan, day) }}
        </button>
      </div>

      <WarmupGuide :focus="activeWarmupFocus" start-open />

      <div class="workout-options"><span>本次训练可替换动作，原计划不会改变。</span><button type="button" @click="customExerciseOpen = true">＋ 新建动作</button></div>

      <form @submit.prevent="saveWorkout">
        <fieldset v-for="(item, index) in activePlanExercises" :key="item.id" class="exercise-fieldset">
          <legend><span>{{ formatIndex(index) }}</span>{{ item.exercise.name }}</legend>
          <p>{{ item.exercise.instructions }}</p>
          <label class="workout-replace-label">替换本次动作
            <select :value="item.exercise.id" @change="replacePlanExercise(item, $event)"><option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">{{ exercise.name }} · {{ exercise.muscleGroup }}</option></select>
          </label>
          <WorkoutSetEditor v-model="draft[item.id].sets" :previous-sets="lastSetsFor(item.exercise.id, item.exercise.name)" show-completion @completed="startRestTimer" />
        </fieldset>
        <button class="save-button" type="submit" :disabled="saving">{{ saving ? "正在保存…" : "保存本次训练" }}</button>
      </form>
    </section>

    <section v-if="activePage === 'records' && editingWorkout" id="edit-workout-panel" class="workout-panel">
      <div class="workout-header">
        <div>
          <p class="eyebrow">编辑训练</p>
          <h2>{{ editingWorkout.planName ?? "自由训练" }}</h2>
          <p>修改重量、次数和组数后重新保存。</p>
        </div>
        <button type="button" class="close-button" aria-label="关闭编辑表单" @click="editingWorkout = null">×</button>
      </div>

      <form @submit.prevent="saveWorkoutEdit">
        <fieldset
          v-for="(item, index) in editingWorkout.exercises"
          :key="item.id ?? item.position"
          class="exercise-fieldset"
        >
          <legend><span>{{ formatIndex(index) }}</span>{{ item.exerciseName }}</legend>
          <WorkoutSetEditor v-model="editDraft[item.id ?? String(item.position)].sets" />
        </fieldset>
        <button class="save-button" type="submit" :disabled="saving">
          {{ saving ? "正在保存…" : "保存修改" }}
        </button>
      </form>
    </section>

    <section v-if="activePage === 'records' && !editingWorkout" class="section recent">

      <div v-if="workouts.length === 0" class="empty-card">
        <FitIcon name="records" />
        <h3>还没有训练记录</h3>
        <p>选择一个训练计划，完成你的第一次记录。</p>
      </div>

      <div v-else class="record-list">
        <article v-for="workout in visibleRows(workouts)" :key="workout.id" class="record-card">
          <div class="record-heading">
            <div>
              <p class="eyebrow">{{ formatDate(workout.performedAt) }}</p>
              <h3>{{ workout.planName ?? "自由训练" }}</h3>
            </div>
            <div class="record-actions">
              <button type="button" class="edit-button" @click="openEditWorkout(workout)">编辑</button>
              <button type="button" class="delete-button" @click="removeWorkout(workout.id)">删除</button>
            </div>
          </div>
          <ul>
            <li v-for="exercise in workout.exercises" :key="exercise.id ?? exercise.exerciseName">
              <strong>{{ exercise.exerciseName }}</strong>
              <span>
                {{ exercise.sets.length }} 组 · {{ exercise.sets.map(formatSet).join(" / ") }}
              </span>
            </li>
          </ul>
        </article>
      </div>
      <ListPager v-model="page" :pages="pages" />
      <EvidenceSources area="records" />
    </section>

    <section v-if="activePage === 'profile'" class="section profile-section">

      <div class="settings-card">
        <div class="settings-block">
          <div>
            <h3>个人资料</h3>
            <p>{{ currentUser.email }}</p>
          </div>
          <form class="inline-form" @submit.prevent="updateProfile">
            <label>
              昵称
              <input v-model.trim="profileName" type="text" minlength="2" maxlength="40" required />
            </label>
            <button type="submit" :disabled="profileSaving">
              {{ profileSaving ? "保存中…" : "保存昵称" }}
            </button>
          </form>
        </div>

        <div class="settings-block">
          <div><h3>导出训练记录</h3><p>下载当前账号全部训练组数据为 CSV。</p></div>
          <button class="secondary-button" type="button" @click="exportData">导出 CSV</button>
        </div>

        <div class="settings-block danger-block">
          <div><h3>注销账号</h3><p>永久删除当前账号和全部训练记录。</p></div>
          <button class="danger-button" type="button" @click="deleteAccount">注销账号</button>
        </div>
      </div>
    </section>
    </main>

    <CustomExerciseForm v-if="customExerciseOpen" @created="onCustomExerciseCreated" @close="customExerciseOpen = false" />

    <div v-if="notice" class="toast" role="status">{{ notice }}</div>

    <footer>
      <a class="logo" href="#/plans">FitPlan<span>.</span></a>
      <p>训练内容仅供一般健身参考，不替代医生或专业教练的建议。</p>
      <p>© 2026 FitPlan</p>
    </footer>
    </div>
  </template>
</template>
