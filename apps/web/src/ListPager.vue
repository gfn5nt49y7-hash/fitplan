<script setup lang="ts">
defineProps<{ pages: number }>();
const page = defineModel<number>({ required: true });
function turn(delta: number) {
  page.value += delta;
  window.scrollTo({ top: 0, behavior: "instant" });
}
</script>

<template>
  <nav v-if="pages > 1" class="pager" aria-label="列表分页">
    <button :disabled="page === 1" @click="turn(-1)">上一页</button>
    <span aria-live="polite">{{ page }} / {{ pages }}</span>
    <button :disabled="page === pages" @click="turn(1)">下一页</button>
  </nav>
</template>
