<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { warmupRoutines, type WarmupFocus } from "./warmup";

const props = withDefaults(defineProps<{ focus?: WarmupFocus | null; startOpen?: boolean }>(), {
  focus: null,
  startOpen: false
});
const open = ref(props.startOpen);
const selected = ref<WarmupFocus | null>(props.focus);
watch(() => props.focus, (focus) => { selected.value = focus; });
const routine = computed(() => warmupRoutines.find((item) => item.focus === selected.value) ?? null);
</script>

<template>
  <section class="warmup-guide" aria-label="训练前热身建议">
    <div class="warmup-heading">
      <div><p class="studio-kicker">训练前 · 约 5–10 分钟</p><h3>先热身，再开始。</h3><p>轻活动、动态动作、轻负重组，逐步进入今天的训练。</p></div>
      <button type="button" :aria-expanded="open" @click="open = !open">{{ open ? '收起建议' : '查看热身建议' }}</button>
    </div>
    <div v-if="open" class="warmup-body">
      <div class="warmup-tabs" role="group" aria-label="选择热身部位">
        <button v-for="item in warmupRoutines" :key="item.focus" type="button"
          :aria-pressed="selected === item.focus" @click="selected = item.focus">{{ item.label }}</button>
      </div>
      <template v-if="routine">
        <p class="warmup-intro">先轻松步行、骑车或原地踏步约 2–3 分钟，再做下面的动作。保持能正常说话的节奏。</p>
        <ol class="warmup-steps">
          <li v-for="(step, index) in routine.steps" :key="step.name">
            <span class="warmup-number">{{ String(index + 1).padStart(2, '0') }}</span>
            <div><h4>{{ step.name }}</h4><p>{{ step.cue }}</p></div>
            <strong>{{ step.amount }}</strong>
          </li>
        </ol>
        <p class="warmup-note">动作保持轻松、可控；如出现疼痛就停止该动作。热身组不算正式训练组。</p>
      </template>
      <p v-else class="warmup-prompt">选择今天要练的部位，查看对应的热身顺序。</p>
      <p class="warmup-sources">参考：<a href="https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine" target="_blank" rel="noreferrer">NASM 热身与动作模式</a> · <a href="https://www.acefitness.org/resources/everyone/blog/5779/the-common-mistakes-people-make-when-warming-up/" target="_blank" rel="noreferrer">ACE 动态热身</a> · <a href="https://www.acefitness.org/resources/everyone/blog/3789/the-most-effective-warm-up/" target="_blank" rel="noreferrer">ACE 热身动作示例</a></p>
    </div>
  </section>
</template>
