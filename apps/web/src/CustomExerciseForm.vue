<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { CreateCustomExerciseRequest, ExerciseSummary } from "@fitplan/contracts";
import { apiRequest } from "./api";

const emit = defineEmits<{ created: [exercise: ExerciseSummary]; close: [] }>();
const name = ref("");
const muscleGroup = ref("");
const equipment = ref("");
const trackingType = ref<CreateCustomExerciseRequest["trackingType"]>("weight_reps");
const instructions = ref("");
const safetyNotes = ref("");
const saving = ref(false);
const error = ref("");
const nameInput = ref<HTMLInputElement | null>(null);
onMounted(() => nameInput.value?.focus());

async function save() {
  if (saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    const exercise = await apiRequest<ExerciseSummary>("/api/v1/exercises", {
      method: "POST",
      body: JSON.stringify({ name: name.value.trim(), muscleGroup: muscleGroup.value.trim(),
        equipment: equipment.value.trim(), trackingType: trackingType.value,
        instructions: instructions.value.trim(), safetyNotes: safetyNotes.value.trim() } satisfies CreateCustomExerciseRequest)
    });
    emit("created", exercise);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "动作保存失败";
  } finally { saving.value = false; }
}
</script>

<template>
  <div class="exercise-modal-backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <section class="exercise-modal" role="dialog" aria-modal="true" aria-labelledby="exercise-modal-title">
      <div class="exercise-modal-heading"><div><p class="studio-kicker">我的动作</p><h2 id="exercise-modal-title">创建自定义动作</h2></div><button type="button" class="close-button" aria-label="关闭创建动作" @click="emit('close')">×</button></div>
      <p>保存后可在计划、自由训练和动作替换中使用。</p>
      <p v-if="error" class="alert" role="alert">{{ error }}</p>
      <form @submit.prevent="save">
        <label>动作名称<input ref="nameInput" v-model.trim="name" required minlength="2" maxlength="80" placeholder="例如：单臂绳索划船" /></label>
        <div class="exercise-modal-grid"><label>主要部位<input v-model.trim="muscleGroup" required maxlength="40" placeholder="例如：背部" /></label><label>器械<input v-model.trim="equipment" required maxlength="40" placeholder="例如：绳索器械" /></label></div>
        <label>记录方式<select v-model="trackingType"><option value="weight_reps">重量和次数</option><option value="bodyweight">自重和次数</option><option value="time">持续时间</option></select></label>
        <label>动作要点（选填）<textarea v-model.trim="instructions" maxlength="500" rows="2" placeholder="写下你想记住的动作要点"></textarea></label>
        <label>注意事项（选填）<textarea v-model.trim="safetyNotes" maxlength="500" rows="2"></textarea></label>
        <div class="exercise-modal-footer"><button type="button" @click="emit('close')">取消</button><button type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存动作' }}</button></div>
      </form>
    </section>
  </div>
</template>
