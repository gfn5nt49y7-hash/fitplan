<script setup lang="ts">
import type { WorkoutSet } from "@fitplan/contracts";
import CountInput from "./CountInput.vue";
import WeightInput from "./WeightInput.vue";
import { createEditableSet, type EditableSet } from "./workout-draft";

const sets = defineModel<EditableSet[]>({ required: true });
const props = withDefaults(defineProps<{
  previousSets?: WorkoutSet[];
  showCompletion?: boolean;
}>(), { previousSets: () => [], showCompletion: false });
const emit = defineEmits<{ completed: [] }>();

function updateSet(index: number, patch: Partial<EditableSet>) {
  sets.value = sets.value.map((set, position) => position === index ? { ...set, ...patch } : set);
}

function addSet() {
  if (sets.value.length >= 30) return;
  const last = sets.value.at(-1);
  if (!last) return;
  sets.value = sets.value.concat({ ...last, key: crypto.randomUUID(), completed: false, isWarmup: false });
}

function removeSet(index: number) {
  if (sets.value.length <= 1) return;
  sets.value = sets.value.filter((_, position) => position !== index);
}

function copyPrevious() {
  if (!props.previousSets.length) return;
  sets.value = sets.value.map((set, index) => {
    const previous = props.previousSets[index];
    if (!previous) return set;
    return { ...createEditableSet(set.setType, set.reps, set.durationSeconds, previous), key: set.key };
  });
}

function toggleComplete(index: number) {
  const next = !sets.value[index]?.completed;
  updateSet(index, { completed: next });
  if (next) emit("completed");
}

function previousLabel(set?: WorkoutSet) {
  if (!set) return "";
  const amount = set.setType === "time" ? `${set.durationSeconds ?? "—"} 秒` : `${set.reps ?? "—"} 次`;
  return `${set.weightKg === undefined ? "" : `${set.weightKg} kg · `}${amount}`;
}
</script>

<template>
  <div class="set-editor">
    <div v-if="previousSets.length" class="set-editor-history">
      <span>上次：{{ previousSets.map(previousLabel).join(" / ") }}</span>
      <button type="button" @click="copyPrevious">沿用数值</button>
    </div>
    <div v-for="(set, index) in sets" :key="set.key" class="set-editor-row" :class="{ done: set.completed }">
      <span class="set-number">{{ index + 1 }}</span>
      <div class="set-values">
        <div v-if="set.setType !== 'bodyweight'" class="set-value"><WeightInput :model-value="set.weightKg" @update:model-value="updateSet(index, { weightKg: $event })" /></div>
        <label v-if="set.setType === 'time'" class="set-value">秒数
          <CountInput :model-value="set.durationSeconds" :max="36000" @update:model-value="updateSet(index, { durationSeconds: $event })" />
        </label>
        <label v-else class="set-value">次数
          <CountInput :model-value="set.reps" :max="1000" @update:model-value="updateSet(index, { reps: $event })" />
        </label>
      </div>
      <label class="warmup-toggle"><input type="checkbox" :checked="set.isWarmup" @change="updateSet(index, { isWarmup: ($event.target as HTMLInputElement).checked })" />热身</label>
      <button v-if="showCompletion" type="button" class="set-complete" :aria-label="`第 ${index + 1} 组${set.completed ? '取消完成' : '完成'}`" :aria-pressed="set.completed" @click="toggleComplete(index)">{{ set.completed ? "✓" : "完成" }}</button>
      <button type="button" class="set-remove" :disabled="sets.length <= 1" :aria-label="`删除第 ${index + 1} 组`" @click="removeSet(index)">×</button>
      <small v-if="previousSets[index]" class="set-previous">上次 {{ previousLabel(previousSets[index]) }}</small>
    </div>
    <button type="button" class="set-add" :disabled="sets.length >= 30" @click="addSet">＋ 添加一组</button>
  </div>
</template>
