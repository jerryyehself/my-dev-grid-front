<script setup lang="ts">
import { computed } from 'vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import LoadFailedNotice from '@/components/LoadFailedNotice.vue'
import KnowledgeGraphCanvas from '@/features/graph/KnowledgeGraphCanvas.vue'
import type { GraphDto, GraphPathDto } from '@/api/graph'
import { LOADING_GRAPH_TEXT } from '@/copy/common'
import { useIsDesktop } from '@/composables/useIsDesktop'
import HomeGraphMap from './HomeGraphMap.vue'
import { buildHomeGraphMap } from './homeGraphMap'

// 首頁的知識網路圖：資料由首頁（HomeView）取好傳進來，路線卡跟這張圖用同一份。畫哪一種：
// - 桌機（md 以上）而且資料有座標：HomeGraphMap.vue，後端排好的座標畫成 SVG。只有圖例與滑過／聚焦的讀出列，
//   沒有顯示設定、縮放控制、「?」閱讀方式面板。
// - 手機，或資料沒有座標（舊後端、後端從來沒排好過版面）：共用元件 KnowledgeGraphCanvas.vue（跟 /graph 頁共用；
//   圖例、顯示設定、縮放控制、「?」說明都在畫布元件裡，首頁用 home-mode：圖例帶數量與「目前路線」、
//   「?」打開閱讀方式）。C 版（路線當主角）把這裡的標題、統計句、「怎麼看這張圖」都拿掉了：統計併進圖例，
//   讀法收進「?」面板——這段只對畫布成立。三層疊圖排版的沿革見 features/graph/layeredLayout.ts。
const props = defineProps<{
  dto: GraphDto | null
  loading: boolean
  loadError: string | null
  /** 路線卡目前這一條；圖上亮起它（沒有路線就是 null） */
  route: GraphPathDto | null
}>()

// 首頁維持三層疊圖。「?」面板裡的圓框說明跟著這個值：哪天改成 'free'，那句說明也會一起消失。
const GRAPH_LAYOUT: 'layered' | 'free' = 'layered'

// 桌機（md 以上）改畫後端排好的座標（HomeGraphMap.vue，SVG，不跑力模擬）。
// 手機維持原本的力導向畫布，手機版的形式另外決定。資料沒有座標（舊後端、後端從來沒排好過版面）時
// buildHomeGraphMap 回 null，桌機也退回原本的畫布。「新收錄」以載入資料當下的時間算。
const isDesktop = useIsDesktop()
const map = computed(() => (props.dto ? buildHomeGraphMap(props.dto, Date.now()) : null))
</script>

<template>
  <section class="w-full">
    <LoadFailedNotice v-if="!loading && loadError" :message="loadError" class="mb-2" />

    <BaseLoadingBlock v-if="loading" height="460px">{{ LOADING_GRAPH_TEXT }}</BaseLoadingBlock>

    <HomeGraphMap v-if="!loading && isDesktop && map" :map="map" :route="route" label="知識網路圖" />

    <!-- 節點顏色、顯示層、間接關聯收進畫布左上角的「顯示設定」 -->
    <KnowledgeGraphCanvas
      v-else-if="!loading && dto"
      :data="dto"
      :layout="GRAPH_LAYOUT"
      :highlight-path="route"
      home-mode
      label="知識網路圖"
    />
  </section>
</template>
