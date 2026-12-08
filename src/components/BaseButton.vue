<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

// solid（2026-12-02，站主同意新增）：實心主按鈕，深色實心、6px 圓角、44px 高，
// 只用在一個狀態裡唯一最重要的那個動作（404 的「回上一頁」、載入失敗的「重新載入」、登入被拒的「回首頁」）。
// 同一個畫面不放第二顆；次要動作用文字連結。顏色用 --bg-selected／--text-on-selected（跟 BaseSegmented
// 的選中狀態同一對：淺色是藏青、深色是黃銅，深色主題的頁面底本身就是藏青，所以不能寫死藏青）。
// 給 `to` 時畫成 RouterLink（站內導覽用 <a>，不是 <button>），外觀一樣；只有 solid 該用 `to`。
withDefaults(
  defineProps<{
    variant?: 'primary' | 'ghost' | 'tab' | 'page' | 'add' | 'solid'
    active?: boolean
    to?: RouteLocationRaw
  }>(),
  { variant: 'primary', active: false, to: undefined },
)
</script>

<template>
  <component
    :is="to ? RouterLink : 'button'"
    :to="to"
    :class="[
      'transition-[color,background-color,border-color,opacity] duration-hover-out hover:duration-hover-in disabled:opacity-40 disabled:pointer-events-none',
      // solid 用無襯線的中文字級，不套其他變體的等寬字
      variant !== 'solid' && 'font-mono',
      variant === 'solid' &&
        'inline-flex min-h-11 items-center justify-center rounded-[6px] border border-(--bg-selected) bg-(--bg-selected) px-4 font-sans text-(length:--type-caption-size) font-bold text-(--text-on-selected) hover:bg-(--bg-selected)/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--text-accent)',
      variant === 'primary' &&
        'rounded-full border border-(--border-shelf) px-2.5 py-1 text-(length:--type-mono-size) tracking-[0.3em] text-(--text-ink-body) opacity-70 hover:opacity-100 hover:text-(--text-accent)',
      variant === 'ghost' &&
        'px-1 py-1 text-(length:--type-mono-size) tracking-[0.3em] text-(--text-ink-muted) hover:text-(--text-ink-main)',
      variant === 'tab' && [
        'h-[34px] flex items-center px-4 rounded-t border font-sans normal-case text-(length:--type-label-size) tracking-[0.05em] cursor-pointer',
        active
          ? 'text-(--text-accent) border-(--border-shelf) border-b-transparent font-bold bg-(--bg-paper-light) pt-2.5 pb-2'
          : 'text-(--text-ink-muted) font-medium border-transparent bg-(--bg-folder) hover:text-(--text-ink-main) hover:bg-(--bg-folder)/70 pt-2 pb-2',
      ],
      // 虛線外框的「新增一個」按鈕。虛線本身就是 signifier:這裡還沒有東西,
      // 按下去才會長出來——跟實線的既有項目一眼可以分開
      variant === 'add' &&
        'flex items-center gap-2.5 border border-dashed border-(--border-shelf) rounded-[6px] px-3.5 py-3 text-(length:--type-mono-size) tracking-[0.18em] uppercase text-(--text-ink-muted) hover:text-(--text-ink-main) hover:border-(--text-accent)/40',
      variant === 'page' && [
        'rounded-xs px-2.5 py-1 text-(length:--type-mono-size)',
        active
          ? 'font-bold text-(--bg-paper-light) bg-(--text-ink-main)'
          : 'text-(--text-ink-body)/60 hover:bg-(--text-ink-main)/[0.04]',
      ],
    ]"
  >
    <slot />
  </component>
</template>
