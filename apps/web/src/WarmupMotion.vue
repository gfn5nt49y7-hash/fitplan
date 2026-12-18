<script setup lang="ts">
import type { WarmupMotion } from "./warmup-details";
defineProps<{ motion: WarmupMotion; label: string; paused?: boolean }>();
</script>

<template>
  <div class="warmup-motion" :class="[`warmup-motion--${motion}`, { 'is-paused': paused }]" role="img" :aria-label="`${label}的循环动作示意图`">
    <svg viewBox="0 0 200 128" aria-hidden="true" focusable="false">
      <line class="wm-ground" x1="42" y1="116" x2="158" y2="116" />
      <template v-if="motion === 'wallPush'">
        <line class="wm-wall" x1="158" y1="15" x2="158" y2="116" />
        <g class="wm-wall-body">
          <circle class="wm-head" cx="91" cy="32" r="10" />
          <path class="wm-person" d="M91 43 L76 83 L61 111 M76 83 L104 111 M93 51 L155 56 M89 56 L155 64" />
        </g>
      </template>
      <template v-else-if="motion === 'squat'">
        <g class="wm-squat-stand">
          <circle class="wm-head" cx="100" cy="26" r="10" />
          <path class="wm-person" d="M100 38 L100 77 M100 77 L81 111 M100 77 L119 111 M99 51 L80 74 M101 51 L120 74" />
        </g>
        <g class="wm-squat-down">
          <circle class="wm-head" cx="100" cy="46" r="10" />
          <path class="wm-person" d="M100 58 L93 84 M93 84 L71 93 L76 111 M93 84 L121 93 L126 111 M98 66 L73 72 M102 66 L127 72" />
        </g>
      </template>
      <template v-else>
        <circle class="wm-head" cx="100" cy="27" r="10" />
        <path class="wm-person" d="M100 40 L100 84 M100 84 L82 111 M100 84 L118 111" />
        <template v-if="motion === 'circle'">
          <circle class="wm-guide" cx="66" cy="56" r="15" /><circle class="wm-guide" cx="134" cy="56" r="15" />
          <g class="wm-circle-left"><path class="wm-person" d="M88 51 L67 58 L58 72" /></g>
          <g class="wm-circle-right"><path class="wm-person" d="M112 51 L133 58 L142 72" /></g>
        </template>
        <template v-else-if="motion === 'swing'">
          <g class="wm-swing-left"><path class="wm-person" d="M88 51 L58 55 L42 58" /></g>
          <g class="wm-swing-right"><path class="wm-person" d="M112 51 L142 55 L158 58" /></g>
        </template>
        <template v-else-if="motion === 'press'">
          <g class="wm-press-arms"><path class="wm-person" d="M88 52 L72 67 L61 54 M112 52 L128 67 L139 54" /><circle class="wm-weight" cx="61" cy="52" r="5" /><circle class="wm-weight" cx="139" cy="52" r="5" /></g>
        </template>
        <template v-else-if="motion === 'externalRotation'">
          <path class="wm-person" d="M88 52 L81 77 M112 52 L120 78" />
          <circle class="wm-joint" cx="120" cy="78" r="4" />
          <g class="wm-rotate-arm"><path class="wm-person" d="M120 78 L151 79" /></g>
          <line class="wm-band" x1="150" y1="79" x2="180" y2="79" />
          <circle class="wm-guide" cx="181" cy="79" r="4" />
        </template>
        <template v-else-if="motion === 'wallSlide'">
          <path class="wm-wall" d="M54 18 L54 114 M146 18 L146 114" />
          <g class="wm-slide-arms"><path class="wm-person" d="M88 51 L72 62 L69 40 M112 51 L128 62 L131 40" /></g>
        </template>
        <template v-else-if="motion === 'torso'">
          <g class="wm-twist-arms"><path class="wm-person" d="M88 52 L111 63 M112 52 L88 63" /></g>
          <path class="wm-guide" d="M66 88 Q100 68 134 88" />
        </template>
        <template v-else-if="motion === 'scapula'">
          <path class="wm-person" d="M88 52 L72 75 M112 52 L128 75" />
          <ellipse class="wm-scap-left" cx="88" cy="59" rx="7" ry="11" />
          <ellipse class="wm-scap-right" cx="112" cy="59" rx="7" ry="11" />
        </template>
        <template v-else-if="motion === 'row'">
          <g class="wm-row-left"><path class="wm-person" d="M88 52 L66 58 L46 53" /></g>
          <g class="wm-row-right"><path class="wm-person" d="M112 52 L134 58 L154 53" /></g>
        </template>
        <template v-else-if="motion === 'ankle'">
          <path class="wm-person" d="M88 52 L74 76 M112 52 L126 76" />
          <g class="wm-ankle-foot"><path class="wm-person" d="M118 111 L137 111" /><circle class="wm-joint" cx="118" cy="111" r="4" /></g>
          <circle class="wm-guide" cx="127" cy="103" r="12" />
        </template>
        <template v-else-if="motion === 'hip'">
          <path class="wm-person" d="M88 52 L85 75 M112 52 L115 75" />
          <ellipse class="wm-hip-ring" cx="100" cy="84" rx="23" ry="11" />
          <circle class="wm-hip-dot" cx="100" cy="84" r="4" />
        </template>
      </template>
    </svg>
    <span>循环动作示意</span>
  </div>
</template>
