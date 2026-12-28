<script setup lang="ts">
// 技術的狀態標籤。
defineProps<{ deprecated: boolean }>()
</script>

<template>
  <span class="ta-tag" :class="deprecated ? 'ta-tag-off' : 'ta-tag-on'">{{
    deprecated ? '已停用' : '啟用中'
  }}</span>
</template>
