<script setup lang="ts">
// 篩選後沒有符合的實作（2026-12-02，站主選定）：把套用中的條件列成可以逐一移除的標籤，
// 再給一個「清除全部篩選」。使用者不用回頭翻篩選面板才知道目前是哪些條件。
// 標籤選取樣式跟 BaseSegmented 同一對（--bg-selected／--text-on-selected）。空不是錯誤：不用錯誤色與驚嘆號。
import { PROJECTS_CLEAR_FILTERS_TEXT, PROJECTS_NO_MATCH_TEXT } from '@/copy/common'
import type { ProjectsFilterChip } from './useProjectsFilter'

defineProps<{ chips: ProjectsFilterChip[] }>()
const emit = defineEmits<{ remove: [label: string]; clear: [] }>()
</script>

<template>
  <div class="px-4 py-6" data-test="projects-no-match">
    <p class="m-0 mb-2.5 text-left text-(length:--type-caption-size) leading-(--type-caption-leading) text-(--text-ink-body)" role="status">
      {{ PROJECTS_NO_MATCH_TEXT }}
    </p>
    <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
      <li
        v-for="chip in chips"
        :key="chip.label"
        class="inline-flex min-h-8 items-center gap-1.5 rounded-[6px] bg-(--bg-selected) py-0 pr-1.5 pl-3 text-(length:--type-label-size) text-(--text-on-selected)"
      >
        <span v-if="chip.group" class="opacity-75">{{ chip.group }}</span>
        <span>{{ chip.label }}</span>
        <button
          type="button"
          :aria-label="`移除 ${chip.label}`"
          class="inline-flex size-7 cursor-pointer items-center justify-center rounded-[6px] text-inherit hover:bg-(--text-on-selected)/15 focus-visible:outline-2 focus-visible:outline-(--text-on-selected)"
          @click="emit('remove', chip.label)"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="size-3" fill="none">
            <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </button>
      </li>
    </ul>
    <button
      type="button"
      class="mt-1.5 inline-flex min-h-11 cursor-pointer items-center text-(length:--type-caption-size) text-(--text-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--text-accent)"
      @click="emit('clear')"
    >
      {{ PROJECTS_CLEAR_FILTERS_TEXT }}
    </button>
  </div>
</template>
