<script setup lang="ts">
const count = defineModel<number>({ required: true });
const props = defineProps<{ max: number }>();

function update(event: Event) {
  const input = event.target as HTMLInputElement;
  const value = Number(input.value);
  const valid = /^[0-9]+$/.test(input.value) && value >= 1 && value <= props.max;
  input.setCustomValidity(valid ? "" : "请输入 1 到 " + props.max + " 之间的整数。");
  if (valid) count.value = value;
}
</script>

<template>
  <input :value="count" type="text" inputmode="numeric" autocomplete="off" required
    @input="update" @focus="($event.target as HTMLInputElement).select()" />
</template>
