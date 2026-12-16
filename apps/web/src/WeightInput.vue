<script setup lang="ts">
const weight = defineModel<string>({ required: true });

function validate(event: Event) {
  const input = event.target as HTMLInputElement;
  const value = input.value.replace(",", ".");
  input.setCustomValidity(
    value && (!/^(?:[0-9]+(?:[.][0-9]{0,2})?|[.][0-9]{1,2})$/.test(value) || Number(value) > 1000)
      ? "请输入 0 到 1000 之间的重量，最多两位小数。"
      : ""
  );
}
</script>

<template>
  <label>
    重量（kg）
    <input v-model="weight" type="text" inputmode="decimal" placeholder="选填"
      autocomplete="off" @input="validate" />
  </label>
</template>
