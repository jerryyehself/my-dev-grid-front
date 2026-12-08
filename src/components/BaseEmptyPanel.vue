<script setup lang="ts">
// 「本來就沒有」的空狀態面板（2026-12-02，站主選定）：面板裡把 `0` 當資料明寫出來
// （visual-design-language「0 就寫 0」，等寬字、tabular-nums），下面是這個 0 數的是什麼、
// 之後會有什麼、一個去處（slot）。空不是錯誤：不用錯誤色、不用驚嘆號。
// 外形跟 BaseLoadingBlock 一樣（rounded-xl、框線），載入中、載入失敗、沒有東西三種狀態版面不跳。
// 放在已經有框的容器裡（例如專案頁左欄）時給 framed=false，不要框中框。
withDefaults(
  defineProps<{
    /** 這個 0 數的是什麼，例如「已發布的文章」 */
    label: string
    /** 為什麼空、之後會有什麼 */
    hint?: string
    framed?: boolean
  }>(),
  { hint: '', framed: true },
)
</script>

<template>
  <div
    class="flex flex-col items-center justify-center px-6 py-8 text-center"
    :class="framed && 'min-h-[220px] w-full rounded-xl border border-(--border-shelf) bg-(--bg-paper-light)'"
  >
    <span class="font-mono text-[2rem] leading-10 font-bold tabular-nums text-(--text-ink-main)" data-test="empty-count">0</span>
    <p class="m-0 mt-0.5 text-center text-(length:--type-label-size) leading-(--type-label-leading) tracking-[0.05em] text-(--text-ink-muted)">{{ label }}</p>
    <p v-if="hint" class="m-0 mt-2 max-w-[36ch] text-center text-(length:--type-caption-size) leading-(--type-caption-leading) text-(--text-ink-body)">{{ hint }}</p>
    <slot />
  </div>
</template>
