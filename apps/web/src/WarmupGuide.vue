<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from "vue";
import { warmupRoutines, type WarmupFocus } from "./warmup";
import { warmupDetails } from "./warmup-details";
const Warmup3D = defineAsyncComponent(() => import("./Warmup3D.vue"));

const props = withDefaults(defineProps<{ focus?: WarmupFocus | null; startOpen?: boolean }>(), {
  focus: null,
  startOpen: false
});
const open = ref(props.startOpen);
const selected = ref<WarmupFocus | null>(props.focus);
const selectedStep = ref(0);
const playing = ref(true);
watch(() => props.focus, (focus) => { selected.value = focus; });
watch(selected, () => { selectedStep.value = 0; });
const routine = computed(() => warmupRoutines.find((item) => item.focus === selected.value) ?? null);
const detail = computed(() => selected.value ? warmupDetails[selected.value] : null);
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
      <template v-if="routine && detail">
        <div class="warmup-muscles">
          <div class="warmup-section-head"><div><span>今天要准备的肌群</span><h4>{{ routine.label }}前，先让这些部位进入状态</h4></div><button type="button" :aria-pressed="!playing" @click="playing = !playing">{{ playing ? '暂停动画' : '播放动画' }}</button></div>
          <div class="warmup-muscle-list"><div v-for="muscle in detail.muscles" :key="muscle.name"><strong>{{ muscle.name }}</strong><p>{{ muscle.role }}</p></div></div>
        </div>
        <p class="warmup-intro">先轻松步行、骑车或原地踏步约 2–3 分钟，再做下面的动作。保持能正常说话的节奏。</p>
        <div class="warmup-demo-layout">
          <Warmup3D :motion="detail.steps[selectedStep].motion" :focus="routine.focus" :paused="!playing" :label="routine.steps[selectedStep].name" />
          <ol class="warmup-steps">
            <li v-for="(step, index) in routine.steps" :key="step.name">
              <span class="warmup-number">{{ String(index + 1).padStart(2, '0') }}</span>
              <div class="warmup-step-copy">
                <div class="warmup-step-title"><h4>{{ step.name }}</h4><strong>{{ step.amount }}</strong></div>
                <span class="warmup-target">准备：{{ detail.steps[index].target }}</span>
                <p>{{ step.cue }}</p>
                <button type="button" class="warmup-show-3d" :aria-pressed="selectedStep === index" @click="selectedStep = index">{{ selectedStep === index ? '正在演示' : '查看 3D 演示' }}</button>
                <details><summary>查看动作做法与注意点</summary><p><b>起始：</b>{{ detail.steps[index].setup }}</p><p><b>动作：</b>{{ detail.steps[index].action }}</p><p><b>留意：</b>{{ detail.steps[index].check }}</p></details>
              </div>
            </li>
          </ol>
        </div>
        <p class="warmup-note">3D 模型展示动作方向和参与肌群，请按文字提示在舒适范围内缓慢完成。出现疼痛就停止该动作；热身组不算正式训练组。</p>
      </template>
      <p v-else class="warmup-prompt">选择今天要练的部位，查看对应的热身顺序。</p>
      <p class="warmup-sources">参考：<a href="https://www.nasm.org/resource-center/blog/training/beginner-fitness-routine" target="_blank" rel="noreferrer">NASM 热身原则</a> · <a href="https://www.acefitness.org/continuing-education/certified/september-2025/8951/a-pro-s-guide-to-muscle-mechanics-the-shoulders/" target="_blank" rel="noreferrer">ACE 肩部肌群</a> · <a href="https://www.nasm.org/resource-center/blog/recovery/active-recovery" target="_blank" rel="noreferrer">NASM 肩外旋</a> · <a href="https://www.acefitness.org/resources/everyone/blog/3789/the-most-effective-warm-up/" target="_blank" rel="noreferrer">ACE 热身动作</a></p>
      <p class="warmup-sources">3D 模型：<a href="https://github.com/robin38n/human-muscle-rig" target="_blank" rel="noreferrer">human-muscle-rig © 2026 Robin Neubauer</a>，改编自 BodyParts3D © The Database Center for Life Science，采用 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> 授权；FitPlan 添加动作演示和蓝色标记。</p>
    </div>
  </section>
</template>
