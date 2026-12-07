<script setup lang="ts">
import { computed } from 'vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import LoadFailedNotice from '@/components/LoadFailedNotice.vue'
import type { GraphDto, GraphPathDto } from '@/api/graph'
import { LOADING_GRAPH_TEXT } from '@/copy/common'
import HomeGraphMap from './HomeGraphMap.vue'
import { buildHomeGraphMap } from './homeGraphMap'

// 首頁的知識網路圖：資料由首頁（HomeView）取好傳進來，路線卡跟這張圖用同一份。
// 桌機與手機畫同一張圖（HomeGraphMap.vue：後端排好座標的同心圓 SVG，只能看）；縮放平移、顯示設定、
// 閱讀方式面板、節點拖曳這些操作留在 /graph。資料沒有版面（舊後端、載入失敗退回的示範資料快照、
// 後端排版失敗）時不畫圖，顯示一句說明，頁面其他部分照常。
const props = defineProps<{
  dto: GraphDto | null
  loading: boolean
  loadError: string | null
  /** 路線卡目前這一條；圖上亮起它（沒有路線就是 null） */
  route: GraphPathDto | null
}>()

const map = computed(() => (props.dto ? buildHomeGraphMap(props.dto) : null))
</script>

<template>
  <section class="w-full">
    <LoadFailedNotice v-if="!loading && loadError !== null" :message="loadError" class="mb-2" />

    <BaseLoadingBlock v-if="loading" height="460px">{{ LOADING_GRAPH_TEXT }}</BaseLoadingBlock>

    <HomeGraphMap v-else-if="map" :map="map" :route="route" label="知識網路圖" />

    <p v-else class="text-sm text-(--text-ink-muted)">知識網路圖暫時無法顯示，稍後重新整理再試一次。</p>
  </section>
</template>
