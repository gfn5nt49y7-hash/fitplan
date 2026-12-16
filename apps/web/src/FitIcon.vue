<script setup lang="ts">
defineProps<{ name: string }>();
const paths: Record<string,string> = {
  plans: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18M8 15l3 3 5-5",
  progress: "M3 20h18M6 16v-5m6 5V4m6 12V8",
  records: "M8 4H6a2 2 0 0 0-2 2v14h16V6a2 2 0 0 0-2-2h-2M8 3h8v4H8zM8 12h8m-8 4h5",
  library: "M3 14l7 7M1.5 17l5.5 5.5M14 3l7 7M17 1.5L22.5 7M7 17L17 7M4 15l-2 2m7 3-2 2m8-18 2-2m3 7 2-2",
  anatomy: "M12 21C-5 10 6 0 12 7c6-7 17 3 0 14M3 12h5l2-3 3 6 2-3h6",
  profile: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 6 0 0 1 16 0",
  logout: "M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5",
  book: "M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6",
  down: "M6 9l6 6 6-6",
  create: "M14 5l5 5m-16 11 5-1L21 7l-4-4L4 16z",
  body: "M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M3 8l9 2 9-2m-9 2v5m-5 7 5-7 5 7",
  machine: "M3 21h18M6 21V4h12v4m-3 0h6M9 17h6m-3 0v4M9 8h2m-2 4h2"
};
</script>
<template>
  <svg class="fit-icon" :class="'ic-' + name" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
