<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import LoadFailedNotice from '@/components/LoadFailedNotice.vue'
import type { GraphDto, GraphPathDto } from '@/api/graph'
import { LOADING_GRAPH_TEXT } from '@/copy/common'
import HomeGraphMap from './HomeGraphMap.vue'
import { buildHomeGraphMap, graphBlockHeight } from './homeGraphMap'

// 首頁的知識網路圖：資料由首頁（HomeView）取好傳進來，路線卡跟這張圖用同一份。
// 桌機與手機畫同一張圖（HomeGraphMap.vue：後端排好座標的同心圓 SVG，只能看）；縮放平移、顯示設定、
// 閱讀方式面板、節點拖曳這些操作留在 /graph。資料沒有版面時不畫圖，頁面其他部分照常：
// - 載入失敗（loadError 不是 null）：退回的示範資料快照沒有版面，用「取不到、沒有示範資料可頂替」的
//   面板樣式說明（站上其他取不到資料的區塊同一種長相），不再另印一句、不寫原因（原因在 console）
// - 載入成功、但後端沒排好版面（舊後端、排版失敗）：一句說明
// 有版面、同時有 loadError（示範資料快照哪天補上版面）時照畫，上面留「以下是示範資料」的提示框。
const props = defineProps<{
  dto: GraphDto | null
  loading: boolean
  loadError: string | null
  /** 路線卡目前這一條；圖上亮起它（沒有路線就是 null） */
  route: GraphPathDto | null
}>()

const map = computed(() => (props.dto ? buildHomeGraphMap(props.dto) : null))

// 載入中的佔位框高度跟畫出來的圖一樣高（手機約等於容器寬度），載入完版面才不會跳
const section = ref<HTMLElement>()
const sectionWidth = ref(0)
let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  const el = section.value
  if (!el) return
  sectionWidth.value = el.clientWidth
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => {
      sectionWidth.value = el.clientWidth
    })
    resizeObserver.observe(el)
  }
})
onUnmounted(() => resizeObserver?.disconnect())
const loadingHeight = computed(() => `${graphBlockHeight(sectionWidth.value) ?? 460}px`)
</script>

<template>
  <section ref="section" class="w-full">
    <BaseLoadingBlock v-if="loading" :height="loadingHeight">{{ LOADING_GRAPH_TEXT }}</BaseLoadingBlock>

    <template v-else-if="map">
      <LoadFailedNotice v-if="loadError !== null" :message="loadError" class="mb-2" />
      <HomeGraphMap :map="map" :route="route" label="知識網路圖" />
    </template>

    <!-- 站主決定（2026-12）：圖載入失敗的卡片文字簡單直接，不寫原因那行灰字（message 給空字串就整行不畫；
         原因 fetchGraphOrDemo 已經 console.warn），標題與說明不重複 -->
    <LoadFailedNotice
      v-else-if="loadError !== null"
      variant="panel"
      title="知識網路圖載入失敗"
      text="請稍後再按重新載入。"
      message=""
    />

    <p v-else class="text-sm text-(--text-ink-muted)">知識網路圖暫時無法顯示：版面還沒排好，過一會兒重新整理再試一次。</p>
  </section>
</template>
