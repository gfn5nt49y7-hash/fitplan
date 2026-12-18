<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ExerciseSummary, WorkoutSession, WorkoutSetType } from "@fitplan/contracts";
import WorkoutSetEditor from "./WorkoutSetEditor.vue";
import { apiRequest } from "./api";
import { draftSync } from "./draft-sync";
import WarmupGuide from "./WarmupGuide.vue";
import { warmupFocusForMuscleGroup } from "./warmup";
import { createFreestyleEntry, freestyleDraftKey, lastFreestyleSets, parseFreestyleDraft,
  toFreestyleExercises, type FreestyleEntry } from "./freestyle";

const props = defineProps<{ userId: string; exercises: ExerciseSummary[]; workouts: WorkoutSession[];
  syncStatus: "synced" | "pending" | "conflict" }>();
const emit = defineEmits<{ saved: [workout: WorkoutSession]; close: []; createExercise: [] }>();
let savedDraft: string | null = null;
try { savedDraft = window.localStorage.getItem(freestyleDraftKey(props.userId)); } catch { /* Storage may be unavailable. */ }
const stored = parseFreestyleDraft(savedDraft, props.userId);
const entries = ref<FreestyleEntry[]>(stored?.entries ?? []);
const durationMinutes = ref(stored?.durationMinutes ?? 30);
const restDurationSeconds = ref(stored?.restDurationSeconds ?? 90);
const restEndsAt = ref(stored?.restEndsAt ?? null);
const now = ref(Date.now());
const selectedExerciseId = ref(props.exercises[0]?.id ?? "");
const error = ref("");
const saving = ref(false);
let timer: number | undefined;
let discarding = false;
const restRemaining = computed(() => Math.max(0, Math.ceil(((restEndsAt.value ?? 0) - now.value) / 1000)));
const warmupFocus = computed(() => warmupFocusForMuscleGroup(
  props.exercises.find((exercise) => exercise.id === entries.value[0]?.exerciseId)?.muscleGroup));

function persist() {
  if (discarding) return;
  const value = { version: 1 as const, userId: props.userId, entries: entries.value,
    durationMinutes: durationMinutes.value, restDurationSeconds: restDurationSeconds.value,
    restEndsAt: restEndsAt.value, savedAt: Date.now() };
  try {
    window.localStorage.setItem(freestyleDraftKey(props.userId), JSON.stringify(value));
  } catch { /* Local storage may be unavailable. */ }
  draftSync.save("freestyle", value);
}
watch([entries, durationMinutes, restDurationSeconds, restEndsAt], persist, { deep: true });
onMounted(() => { timer = window.setInterval(() => {
  now.value = Date.now();
  if (restEndsAt.value && restEndsAt.value <= now.value) restEndsAt.value = null;
}, 1000); });
onBeforeUnmount(() => { if (timer !== undefined) window.clearInterval(timer); });

function addExercise() {
  const exercise = props.exercises.find((item) => item.id === selectedExerciseId.value);
  if (!exercise) return;
  if (entries.value.some((entry) => entry.exerciseId === exercise.id)) {
    error.value = "这个动作已添加到本次训练";
    return;
  }
  if (entries.value.length >= 50) return;
  entries.value.push(createFreestyleEntry(exercise, lastFreestyleSets(props.workouts, exercise)));
  error.value = "";
}
function changeSetType(entry: FreestyleEntry, type: WorkoutSetType) {
  entry.setType = type;
  entry.sets = entry.sets.map((set) => ({ ...set, setType: type,
    weightKg: type === "bodyweight" ? "" : set.weightKg }));
}
function replaceExercise(entry: FreestyleEntry, event: Event) {
  const select = event.target as HTMLSelectElement;
  const nextId = select.value;
  if (nextId === entry.exerciseId) return;
  if (entries.value.some((other) => other.key !== entry.key && other.exerciseId === nextId)) {
    error.value = "这个动作已在本次训练中";
    select.value = entry.exerciseId;
    return;
  }
  if (!window.confirm("替换会清空这个动作当前填写的组数据，继续吗？")) {
    select.value = entry.exerciseId;
    return;
  }
  const exercise = props.exercises.find((item) => item.id === nextId);
  if (!exercise) { select.value = entry.exerciseId; return; }
  Object.assign(entry, createFreestyleEntry(exercise, lastFreestyleSets(props.workouts, exercise)), { key: entry.key });
  error.value = "";
}
function startRestTimer() { restEndsAt.value = Date.now() + restDurationSeconds.value * 1000; now.value = Date.now(); }
function setRestDuration(seconds: number) { restDurationSeconds.value = seconds; if (restEndsAt.value) startRestTimer(); }
function previousSets(entry: FreestyleEntry) {
  const exercise = props.exercises.find((item) => item.id === entry.exerciseId);
  return exercise ? lastFreestyleSets(props.workouts, exercise) : [];
}
function discardDraft() {
  if (!window.confirm("确定放弃这份自由训练草稿吗？")) return;
  discarding = true;
  try { window.localStorage.removeItem(freestyleDraftKey(props.userId)); } catch { /* Storage may be unavailable. */ }
  draftSync.save("freestyle", null);
  entries.value = [];
  emit("close");
}
async function saveWorkout() {
  if (!entries.value.length) { error.value = "请先添加至少一个动作"; return; }
  if (!Number.isInteger(durationMinutes.value) || durationMinutes.value < 1 || durationMinutes.value > 1440) {
    error.value = "训练时长应为 1–1440 分钟"; return;
  }
  const exercises = toFreestyleExercises(entries.value);
  if (exercises.some((exercise) => exercise.sets.some((set) =>
    (set.setType === "time" ? !Number.isInteger(set.durationSeconds) || set.durationSeconds! < 1 || set.durationSeconds! > 36000
      : !Number.isInteger(set.reps) || set.reps! < 1 || set.reps! > 1000)
    || (set.weightKg !== undefined && (!Number.isFinite(set.weightKg) || set.weightKg < 0 || set.weightKg > 1000))))) {
    error.value = "请检查每组的重量、次数或秒数"; return;
  }
  saving.value = true;
  error.value = "";
  try {
    const workout = await apiRequest<WorkoutSession>("/api/v1/workouts", {
      method: "POST", body: JSON.stringify({ performedAt: new Date().toISOString(),
        durationMinutes: durationMinutes.value, exercises })
    });
    try { window.localStorage.removeItem(freestyleDraftKey(props.userId)); } catch { /* Storage may be unavailable. */ }
    draftSync.save("freestyle", null);
    emit("saved", workout);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "自由训练保存失败";
  } finally { saving.value = false; }
}
</script>

<template>
  <section id="freestyle-workout" class="workout-panel freestyle-panel">
    <div class="workout-header">
      <div><p class="eyebrow">自由训练</p><h2>今天练什么，你来决定。</h2><p>随时添加或移除动作。{{ syncStatus === 'synced' ? '草稿已同步到云端。' : syncStatus === 'conflict' ? '草稿有版本冲突，请选择保留的版本。' : '草稿先保存在本机，联网后会同步。' }}</p></div>
      <button type="button" class="close-button" aria-label="关闭自由训练" @click="emit('close')">×</button>
    </div>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <div class="freestyle-toolbar">
      <label>选择动作<select v-model="selectedExerciseId"><option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">{{ exercise.name }} · {{ exercise.muscleGroup }}</option></select></label>
      <button type="button" :disabled="entries.length >= 50 || !selectedExerciseId" @click="addExercise">＋ 添加动作</button>
      <label>训练时长（分钟）<input v-model.number="durationMinutes" type="number" min="1" max="1440" /></label>
    </div>
    <button type="button" class="freestyle-create-exercise" @click="emit('createExercise')">动作不在列表？创建自己的动作</button>
    <WarmupGuide :focus="warmupFocus" start-open />
    <div v-if="entries.length" class="rest-timer" aria-live="polite">
      <div><span>组间休息</span><strong>{{ restEndsAt ? `${Math.floor(restRemaining / 60)}:${String(restRemaining % 60).padStart(2, '0')}` : '准备就绪' }}</strong></div>
      <div class="rest-controls"><button v-for="seconds in [60, 90, 120]" :key="seconds" type="button" :aria-pressed="restDurationSeconds === seconds" @click="setRestDuration(seconds)">{{ seconds }} 秒</button><button v-if="restEndsAt" type="button" @click="restEndsAt = null">结束休息</button></div>
    </div>
    <div v-if="!entries.length" class="freestyle-empty">先添加一个动作，再填写每组的重量、次数或秒数。</div>
    <form v-else @submit.prevent="saveWorkout">
      <fieldset v-for="(entry, index) in entries" :key="entry.key" class="exercise-fieldset">
        <legend><span>{{ String(index + 1).padStart(2, '0') }}</span>{{ entry.exerciseName }}</legend>
        <div class="freestyle-exercise-actions">
          <label>替换本次动作<select :value="entry.exerciseId" @change="replaceExercise(entry, $event)"><option v-for="exercise in exercises" :key="exercise.id" :value="exercise.id">{{ exercise.name }} · {{ exercise.muscleGroup }}</option></select></label>
          <label>记录方式<select :value="entry.setType" @change="changeSetType(entry, ($event.target as HTMLSelectElement).value as WorkoutSetType)"><option value="weight_reps">重量和次数</option><option value="bodyweight">自重和次数</option><option value="time">持续时间</option></select></label>
          <button type="button" @click="entries.splice(index, 1)">移除动作</button>
        </div>
        <WorkoutSetEditor v-model="entry.sets" :previous-sets="previousSets(entry)" show-completion @completed="startRestTimer" />
      </fieldset>
      <div class="freestyle-footer"><button type="button" class="draft-discard" @click="discardDraft">放弃草稿</button><button type="submit" class="save-button" :disabled="saving">{{ saving ? '正在保存…' : '保存本次训练' }}</button></div>
    </form>
  </section>
</template>
