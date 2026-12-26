<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import BaseSegmented from '@/components/BaseSegmented.vue'
import LoadFailedNotice from '@/components/LoadFailedNotice.vue'
import GraphLegendDots from './GraphLegendDots.vue'
import { useRoute } from 'vue-router'
import KnowledgeGraphCanvas from './KnowledgeGraphCanvas.vue'
import GraphDetailCard from './GraphDetailCard.vue'
import { buildGraphDetailIndex, nodeSelectionOf } from './graphDetail'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import GraphPoc3D from './GraphPoc3D.vue'
import GraphPathSearch from './GraphPathSearch.vue'
import GraphPathDiagram from './GraphPathDiagram.vue'
import type { GraphPocSelection } from './graphPocData'
import { fetchGraphOrDemo, unifyPathArticles, type GraphDto, type GraphPathDto } from '@/api/graph'
import { LOADING_GRAPH_TEXT } from '@/copy/common'
import { resolveFocusNodeId } from './graphFocus'
import { hideUnpublishedNodes } from './graphVisibility'

const route = useRoute()
const mode = ref<'2d' | '3d'>(route.query.mode === '3d' ? '3d' : '2d')
const MODES = [
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
] as const

// 2026-09-24：跟 Home 頁「知識網路」小工具（KnowledgeGraphPanel.vue）用同一套
// 「載入失敗」訊息慣例——這頁原本連不上後端就直接顯示錯誤，沒有跟著補上 demo
// fallback，見 graphPocData.ts 的說明。2D/3D 只會掛一個（依 mode），各自回報
// 自己那次 fetch 的結果即可，不用互相同步。
const loadError = ref<string | null>(null)

// 2D 是 KnowledgeGraphCanvas（D-87），資料由頁面取（走 fetchGraphOrDemo，失敗時退回示範資料
// 並顯示 loadError）。3D 照舊自己取。
// 2D 用自由排版（D-87 比較過）：這頁是拿來追關係、查路徑的，排版要先讓「誰連到誰」好讀，
// 每份官方文件貼在它說明的技術旁邊，自成一群的專案也看得出來。
const graphData = shallowRef<GraphDto | null>(null)
// 還沒藏起未公開節點的整張圖，只給路徑結果認文章用
const fullGraph = shallowRef<GraphDto | null>(null)
const graphDataError = ref<string | null>(null)
onMounted(async () => {
  const { dto, loadError: error } = await fetchGraphOrDemo()
  graphDataError.value = error
  fullGraph.value = dto
  // 未公開的文件節點與它們的邊先拿掉（開關見 graphVisibility.ts）；focus、詳情卡索引、畫布都吃這份
  graphData.value = hideUnpublishedNodes(dto)
})
watch([mode, graphDataError], () => {
  if (mode.value === '2d') loadError.value = graphDataError.value
})

// 點節點/點連線的詳情——2D/3D 各自把力模擬內部物件解析成同一種形狀再往上 emit
// （見 graphPocData.ts 的 GraphPocSelection 說明），這裡只管顯示，不用管是哪個
// 元件、哪個渲染引擎點出來的。
const selected = ref<GraphPocSelection | null>(null)
// 詳情卡的表格（連到誰、什麼關係）從這份索引查。3D 自己另外取資料，但是同一支 API、同一套
// 節點 id，所以兩種檢視都查這一份（graphData 不管哪種檢視都會在掛載時取）。
const detailIndex = computed(() =>
  graphData.value ? buildGraphDetailIndex(graphData.value) : null,
)
// 2D 畫布顯示設定裡的「間接關聯」開關：打開時詳情卡才列節點的間接關聯。3D 沒有間接關聯
const showIndirect = ref(false)
const canvas = ref<InstanceType<typeof KnowledgeGraphCanvas>>()

// /graph?focus=<節點 id>（例如首頁讀出列的「在圖譜中看」）：2D 畫布選取並置中放大那個節點，詳情卡跟著換，
// 等於讀者在這頁自己點了它。id 不在資料裡（打錯、已下架、舊連結）、focus 不是單一字串、或在 3D 檢視，
// 一律當沒有這個參數，頁面照常打開、不報錯。文章的新舊節點 id 都認（graphFocus.ts）。
// 同一個 focus 值只套用一次：套用過、讀者又切去 3D，切回 2D 時不再把詳情卡跟鏡頭拉回那個節點
// （讀者中間可能已經點了別的）。只有網址上的 focus 值本身換了才會重新套用。
const consumedFocus = ref<string | null>(null)
let appliedFocus: string | null = null
const focusTarget = computed(() => {
  const f = route.query.focus
  if (mode.value !== '2d' || typeof f !== 'string' || !f || !graphData.value) return null
  const id = resolveFocusNodeId(graphData.value.nodes, f)
  return id === consumedFocus.value ? null : id
})
// 離開 2D 時，已經套用過的 focus 記成用掉了；畫布換成 3D 再掛回來時 :focus-node-id 就是 null，不會重新聚焦
watch(mode, (m) => {
  if (m !== '2d' && appliedFocus) consumedFocus.value = appliedFocus
})
watch(
  () => route.query.focus,
  () => {
    consumedFocus.value = null
    appliedFocus = null
  },
)
// 由 focus 帶出來的選取不把詳情卡捲進畫面：讀者是衝著圖來的，圖要留在眼前
let skipDetailScroll = false
watch(
  [focusTarget, detailIndex],
  ([id, index]) => {
    if (!id || !index) return
    const next = nodeSelectionOf(index, id)
    if (!next) return
    skipDetailScroll = true
    appliedFocus = id
    selected.value = next
  },
  { immediate: true },
)

// 詳情卡裡按了某個節點名稱：卡片換成那個節點；2D 畫布也跟著固定選取它、鏡頭移過去
function selectNodeFromCard(id: string) {
  if (!detailIndex.value) return
  const next = nodeSelectionOf(detailIndex.value, id)
  if (!next) return
  selected.value = next
  if (mode.value === '2d') canvas.value?.pinNode(id)
}
// 關閉詳情卡時，2D 畫布的固定選取一起取消，不然卡片關了、圖上還亮著
function closeDetail() {
  selected.value = null
  if (mode.value === '2d') canvas.value?.pinNode(null)
}

// 詳情卡在圖譜跟圖例下面，畫布一個螢幕高，點下去之後卡片常常在畫面外，讀者以為點了沒反應
// （2026-09-30 模擬讀者審查實測）。選中就把卡片捲進畫面；已經看得到就不動（block: 'nearest'），
// 使用者設了減少動態效果就直接跳過去，不做平滑捲動。
const detailCard = ref<HTMLElement>()
watch(selected, async (sel) => {
  if (!sel) return
  if (skipDetailScroll) {
    skipDetailScroll = false
    return
  }
  await nextTick()
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  detailCard.value?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
})

// 路徑查詢結果：null 代表「還沒查/起訖點沒選好」，畫面上不顯示任何路徑相關的東西
// （既不高亮、也不顯示路徑清單或找不到路徑的訊息）。found=false 才是「查過了，
// 但真的沒有路徑」，兩者要分清楚，不能都用 null 表示。
const pathResult = ref<GraphPathDto | null>(null)
// 路徑的回應分不出文章和專案，要對照圖上的節點；圖還沒載入時先照原樣顯示
const shownPath = computed(() =>
  pathResult.value && fullGraph.value ? unifyPathArticles(pathResult.value, fullGraph.value) : pathResult.value,
)
</script>

<template>
  <div class="space-y-4">
    <!-- 全站統一的「幾選一」切換（D-66）；原本選中是藏青實心，深色主題會融進藏青底 -->
    <BaseSegmented v-model="mode" :options="MODES" label="圖譜檢視方式" />

    <GraphPathSearch @result="pathResult = $event" />

    <!-- 2D：畫布元件的 props 決定高度、詳情改用下面的卡片、路徑高亮（D-87） -->
    <template v-if="mode === '2d'">
      <BaseLoadingBlock v-if="!graphData" height="520px">{{ LOADING_GRAPH_TEXT }}</BaseLoadingBlock>
      <KnowledgeGraphCanvas
        v-else
        ref="canvas"
        v-model:show-indirect="showIndirect"
        :data="graphData"
        :height="520"
        details="emit"
        label="知識圖譜"
        :highlight-path="shownPath"
        :focus-node-id="focusTarget"
        @select="selected = $event"
      />
    </template>
    <GraphPoc3D v-else @select="selected = $event" @load-error="loadError = $event" />

    <LoadFailedNotice v-if="loadError !== null" title="圖譜暫時載不到" :message="loadError" />

    <!-- 捷運路線圖式的路徑清單／找不到路徑的誠實空狀態——GraphPathSearch 起訖點都選
         好才會真的查詢，pathResult 是 null 代表還沒查，這裡不用顯示任何東西。 -->
    <GraphPathDiagram v-if="shownPath" :path="shownPath" />

    <!-- 3D 的圖例與操作說明。2D 的圖例、操作說明在畫布元件裡（D-87），這裡不重複 -->
    <div
      v-if="mode === '3d'"
      class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-(length:--type-label-size) text-(--text-ink-muted)"
    >
      <GraphLegendDots />
      <span class="flex items-center gap-1.5"
        ><span class="w-4 h-0 border-t border-(--edge-real)"></span>直接關係</span
      >
      <span class="ml-auto">左鍵拖曳旋轉・滾輪縮放・右鍵平移</span>
    </div>

    <!-- 點節點/點連線的詳情面板——GraphPocSelection 是共同格式（見 graphPocData.ts），
         2D/3D 兩版共用同一個面板,不用各自另外刻一份。
         開合用 panel-open／panel-close（main.css 的 .panel-*）；換選別的節點時卡片已經開著，不會重播 -->
    <Transition name="panel">
      <div v-if="selected" ref="detailCard" class="scroll-mb-4">
        <GraphDetailCard
          :selected="selected"
          :index="detailIndex"
          :show-indirect="mode === '2d' && showIndirect"
          @select-node="selectNodeFromCard"
          @close="closeDetail"
        />
      </div>
    </Transition>

    <!-- 原本這裡有一段給訪客的說明（2026-09-30 起），D-87 第二輪使用者決定拿掉、不放替代文字：
         圖例、操作說明面板、路徑查詢區塊的說明已經講完這頁怎麼用。 -->
  </div>
</template>
