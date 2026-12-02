<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { GraphPathDto } from '@/api/graph'
import { graphNodeLink, type GraphNodeLink } from '@/components/graphNodeLink'
import { useTheme } from '@/composables/useTheme'
import GraphLegend from '@/features/graph/GraphLegend.vue'
import { nodeKindLabel } from '@/features/graph/graphTypes'
import {
  ABOUT_MARKER_RADIUS,
  LINK_DIM_ALPHA,
  LINK_FOCUS_WIDTH,
  LINK_WIDTH,
  NODE_DIM_ALPHA,
  NODE_FOCUS_OUTLINE_WIDTH,
  NODE_OUTLINE_DARK,
  NODE_OUTLINE_LIGHT,
  NODE_OUTLINE_WIDTH,
  NODE_PATH_OUTLINE_WIDTH,
} from '@/features/graph/linkStyle'
import { measureLabelWidth } from '@/features/articles/mindmap/measureLabel'
import {
  HIT_RADIUS_PT,
  LABEL_PX,
  NEW_DAYS,
  fitScale,
  placeMapLabels,
  routeHighlight,
  type HomeGraphMap,
  type MapEdge,
  type MapNode,
} from './homeGraphMap'

// 首頁網路圖的桌機版（md 以上）：用後端排好的座標畫 SVG，不跑力模擬、沒有縮放平移。
// 整張圖等比縮放進畫布（寬度吃滿、最高 600px），座標換算只有一個比例 scale。
// 互動：滑鼠移到節點上或鍵盤聚焦時，沒關聯的淡化、碰到的線變強調色，畫布下方的讀出列寫出這個節點；
// 有頁面的節點（文章、官方文件、實作）本身就是連結，技術沒有頁面，點一下固定選取、再點一下取消。
// 沒有聚焦時，路線卡目前那一條在圖上亮起。
// 「新收錄」（近 NEW_DAYS 天加入的節點與關係）用第二強調色 --accent-secondary：節點外多一圈、關係的線換色。
// 聚焦、滑過、路線一律用 --text-accent，兩種意思不共用同一個顏色。
// 手機（md 以下）與沒有座標的資料不走這裡，見 KnowledgeGraphPanel.vue。
const props = defineProps<{
  map: HomeGraphMap
  /** 路線卡目前這一條（沒有路線就是 null） */
  route: GraphPathDto | null
  label: string
}>()

const router = useRouter()
const { theme } = useTheme()

const stage = ref<HTMLDivElement>()
const stageWidth = ref(0)
let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  const el = stage.value
  if (!el) return
  stageWidth.value = el.clientWidth
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => {
      stageWidth.value = el.clientWidth
    })
    resizeObserver.observe(el)
  }
})
onUnmounted(() => resizeObserver?.disconnect())

/** 每個 pt 換成幾個 CSS px */
const scale = computed(() => fitScale(stageWidth.value, props.map.width, props.map.height))
/** 每個 CSS px 換成幾個 pt：線寬、字級這類要固定螢幕大小的東西用它換回 SVG 單位 */
const unit = computed(() => (scale.value > 0 ? 1 / scale.value : 1))

const counts = computed(() => {
  const by = (t: MapNode['type']) => props.map.nodes.filter((n) => n.type === t).length
  return {
    documentation: by('documentation'),
    technique: by('technique'),
    implementation: by('implementation'),
    edges: props.map.relationCount,
  }
})
const newNodeCount = computed(() => props.map.nodes.filter((n) => n.isNew).length)
const hasNew = computed(() => newNodeCount.value > 0 || props.map.newRelationCount > 0)
const hasAbout = computed(() => props.map.edges.some((e) => e.about))

type NodeView = MapNode & { link: GraphNodeLink | null; href: string | null; kind: string; aria: string }
const nodeViews = computed<NodeView[]>(() =>
  props.map.nodes.map((n) => {
    const link = graphNodeLink({ id: n.id, domainType: n.type, subtype: n.subtype, url: n.url })
    const kind = nodeKindLabel({ domainType: n.type, subtype: n.subtype })
    const href = !link ? null : link.kind === 'internal' ? router.resolve(link.to).href : link.href
    const aria =
      `${kind}：${n.label}` +
      (n.isNew ? `，近 ${NEW_DAYS} 天新收錄` : '') +
      `，共 ${n.degree} 條直接關係` +
      (n.newDegree ? `，其中 ${n.newDegree} 條近 ${NEW_DAYS} 天新收錄` : '') +
      (link ? `，${link.text.replace(/ [→↗]$/, '')}` : '')
    return { ...n, link, href, kind, aria }
  }),
)
const viewById = computed(() => new Map(nodeViews.value.map((n) => [n.id, n])))

// 聚焦：滑鼠停留或鍵盤焦點（focusId）優先，其次是點過的技術節點（pinnedId）
const focusId = ref<string | null>(null)
const pinnedId = ref<string | null>(null)
const activeId = computed(() => focusId.value ?? pinnedId.value)
const activeNeighbors = computed(() => (activeId.value ? (props.map.neighbors.get(activeId.value) ?? null) : null))
// 路線跟聚焦的取捨（跟 KnowledgeGraphCanvas 刻意不同）：
// - 聚焦優先：滑過或鍵盤聚焦節點時路線先讓開，要看的是那個節點的關係。畫布是路線優先、
//   路線亮著時 hover 沒有作用；首頁幾乎一直有路線，照畫布的做法 hover 等於永遠沒用。
// - 路線不淡化其他節點：只把路線上的線與節點外框換成強調色。畫布路線一亮其他都淡到 0.22，
//   首頁照做的話整張圖平常就只剩路線看得清楚，看不到整體的形狀。
const routeLit = computed(() => routeHighlight(props.route, props.map))
const showRoute = computed(() => !activeId.value && !!routeLit.value)

function nodeClass(id: string) {
  if (activeId.value) {
    return { 'is-focus': id === activeId.value, 'is-nb': !!activeNeighbors.value?.has(id) }
  }
  if (showRoute.value) return { 'is-route': !!routeLit.value?.nodes.has(id) }
  return {}
}
function edgeHot(e: { key: string; source: string; target: string }): boolean {
  if (activeId.value) return e.source === activeId.value || e.target === activeId.value
  if (showRoute.value) return !!routeLit.value?.edges.has(e.key)
  return false
}
// 畫的順序（後畫的在上面）：一般的線 → 新收錄的線 → 亮起的線，交叉時要看的那條不會被蓋住
const edgeLayers = computed<{ edge: MapEdge; hot: boolean }[]>(() => {
  const rank = (x: { edge: MapEdge; hot: boolean }) => (x.hot ? 2 : x.edge.isNew ? 1 : 0)
  return props.map.edges.map((edge) => ({ edge, hot: edgeHot(edge) })).sort((a, b) => rank(a) - rank(b))
})

const labels = computed(() =>
  placeMapLabels({
    map: props.map,
    scale: scale.value,
    activeId: activeId.value,
    priorityIds: activeId.value
      ? (activeNeighbors.value ?? [])
      : showRoute.value
        ? (routeLit.value?.nodes ?? [])
        : [],
    measure: (text) => measureLabelWidth(text, { size: LABEL_PX, weight: 400, serif: false }),
  }),
)

const readout = computed(() => (activeId.value ? (viewById.value.get(activeId.value) ?? null) : null))

// 滑鼠才用 hover（觸控的 pointerenter 會在點擊前觸發，跟固定選取打架）
const canHover = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches
function onEnter(ev: PointerEvent, id: string) {
  if (canHover && ev.pointerType === 'mouse') focusId.value = id
}
function onLeave(ev: PointerEvent) {
  if (canHover && ev.pointerType === 'mouse') focusId.value = null
}
function togglePin(id: string) {
  pinnedId.value = pinnedId.value === id ? null : id
}
function onStageClick() {
  pinnedId.value = null
}
// 站內連結：一般左鍵交給 router 換頁；按著修飾鍵（新分頁、新視窗）就照瀏覽器原本的做法
function onLinkClick(ev: MouseEvent, n: NodeView) {
  if (n.link?.kind !== 'internal') return
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
  ev.preventDefault()
  void router.push(n.link.to)
}

// 線寬、淡化、節點外框跟 KnowledgeGraphCanvas 用同一組數字（linkStyle.ts），用 CSS 變數交給下面的樣式
const styleVars = computed(() => ({
  '--graph-node-outline': theme.value === 'dark' ? NODE_OUTLINE_DARK : NODE_OUTLINE_LIGHT,
  '--graph-node-outline-width': `${NODE_OUTLINE_WIDTH}px`,
  '--graph-node-focus-width': `${NODE_FOCUS_OUTLINE_WIDTH}px`,
  '--graph-node-path-width': `${NODE_PATH_OUTLINE_WIDTH}px`,
  '--graph-node-dim': String(NODE_DIM_ALPHA),
  '--graph-link-width': `${LINK_WIDTH}px`,
  '--graph-link-focus-width': `${LINK_FOCUS_WIDTH}px`,
  '--graph-link-dim': String(LINK_DIM_ALPHA),
}))
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <GraphLegend
      color-mode="type"
      :show-indirect="false"
      :counts="counts"
      :route-lit="!!routeLit"
      :has-about="hasAbout"
    >
      <!-- 近 30 天新收錄：外圈＝新節點、色線＝新關係，兩個數字都列（是 0 就寫 0） -->
      <span v-if="hasNew" class="flex items-center gap-1.5"
        ><span class="flex items-center justify-center w-3.5 h-3.5 rounded-full border-[1.5px] border-(--accent-secondary)"
          ><span class="w-2 h-2 rounded-full bg-(--node-tech)"></span></span
        ><span class="w-4 h-0 border-t-[1.5px] border-(--accent-secondary)"></span>近 {{ NEW_DAYS }} 天新收錄　節點<b
          class="font-semibold text-(--text-ink-main) tabular-nums"
          >{{ newNodeCount }}</b
        >、關係<b class="font-semibold text-(--text-ink-main) tabular-nums">{{ map.newRelationCount }}</b></span
      >
    </GraphLegend>

    <div
      ref="stage"
      class="home-graph-stage relative isolate flex justify-center w-full rounded-xl border border-(--border-shelf) shadow-[0_12px_32px_color-mix(in_srgb,var(--bg-nav-footer)_14%,transparent)] overflow-hidden"
      :style="{ height: scale > 0 ? `${map.height * scale + 2}px` : undefined, ...styleVars }"
      role="region"
      :aria-label="label"
      @click="onStageClick"
    >
      <svg
        v-if="scale > 0"
        class="graph block flex-none overflow-visible"
        :class="{ 'has-focus': !!activeId, 'has-route': showRoute }"
        xmlns="http://www.w3.org/2000/svg"
        :viewBox="`0 0 ${map.width} ${map.height}`"
        :width="map.width * scale"
        :height="map.height * scale"
        role="group"
        :aria-label="`${label}：節點與直接關係`"
      >
        <g>
          <template v-for="{ edge: e, hot } in edgeLayers" :key="e.key">
            <line
              class="edge"
              :class="{ 'is-hot': hot, 'is-new': e.isNew }"
              :data-edge-key="e.key"
              :x1="viewById.get(e.source)!.x"
              :y1="viewById.get(e.source)!.y"
              :x2="viewById.get(e.target)!.x"
              :y2="viewById.get(e.target)!.y"
            />
            <circle
              v-if="e.about"
              class="about-mark"
              :class="{ 'is-hot': hot, 'is-new': e.isNew }"
              :cx="(viewById.get(e.source)!.x + viewById.get(e.target)!.x) / 2"
              :cy="(viewById.get(e.source)!.y + viewById.get(e.target)!.y) / 2"
              :r="ABOUT_MARKER_RADIUS * unit"
            />
          </template>
        </g>
        <g>
          <template v-for="n in nodeViews" :key="n.id">
            <a
              v-if="n.link"
              class="node is-link"
              :class="nodeClass(n.id)"
              :href="n.href ?? undefined"
              :aria-label="n.aria"
              :target="n.link.kind === 'external' ? '_blank' : undefined"
              :rel="n.link.kind === 'external' ? 'noopener noreferrer' : undefined"
              :data-node-id="n.id"
              @pointerenter="onEnter($event, n.id)"
              @pointerleave="onLeave($event)"
              @focus="focusId = n.id"
              @blur="focusId = null"
              @click.stop="onLinkClick($event, n)"
            >
              <circle class="hit" :cx="n.x" :cy="n.y" :r="HIT_RADIUS_PT" />
              <circle v-if="n.isNew" class="new-ring" :cx="n.x" :cy="n.y" :r="n.r + 3" />
              <circle class="disc" :class="`disc-${n.type}`" :cx="n.x" :cy="n.y" :r="n.r" />
              <circle class="focus-ring" :cx="n.x" :cy="n.y" :r="n.r + 6" />
            </a>
            <g
              v-else
              class="node"
              :class="nodeClass(n.id)"
              tabindex="0"
              role="button"
              :aria-label="n.aria"
              :aria-pressed="pinnedId === n.id ? 'true' : 'false'"
              :data-node-id="n.id"
              @pointerenter="onEnter($event, n.id)"
              @pointerleave="onLeave($event)"
              @focus="focusId = n.id"
              @blur="focusId = null"
              @click.stop="togglePin(n.id)"
              @keydown.enter.prevent="togglePin(n.id)"
              @keydown.space.prevent="togglePin(n.id)"
            >
              <circle class="hit" :cx="n.x" :cy="n.y" :r="HIT_RADIUS_PT" />
              <circle v-if="n.isNew" class="new-ring" :cx="n.x" :cy="n.y" :r="n.r + 3" />
              <circle class="disc" :class="`disc-${n.type}`" :cx="n.x" :cy="n.y" :r="n.r" />
              <circle class="focus-ring" :cx="n.x" :cy="n.y" :r="n.r + 6" />
            </g>
          </template>
        </g>
        <g aria-hidden="true">
          <text v-for="l in labels" :key="l.id" class="label" :class="{ 'is-act': l.role === 'act', 'is-nb': l.role === 'nb' }" :x="l.x" :y="l.y" :text-anchor="l.anchor" :font-size="LABEL_PX * unit" :stroke-width="3 * unit">{{ l.text }}</text>
        </g>
      </svg>
    </div>

    <!-- 讀出列：目前聚焦的節點，固定放在畫布下面、固定高度（兩行），內容變化不推動版面。
         不用浮在節點旁的提示框：樞紐節點四面都有鄰居，浮框一定蓋到被亮起的東西 -->
    <p
      class="min-h-11 text-(length:--type-label-size) leading-(--type-label-leading) text-(--text-ink-muted)"
      aria-live="polite"
    >
      <template v-if="readout">
        <span class="block"
          ><span class="mr-3 text-sm font-semibold text-(--text-ink-main)">{{ readout.kind }} · {{ readout.label }}</span
          ><span v-if="readout.isNew" class="text-(--accent-secondary)">近 {{ NEW_DAYS }} 天新收錄</span></span
        >
        <span class="block"
          >共 <span class="font-semibold text-(--text-ink-main) tabular-nums">{{ readout.degree }}</span> 條直接關係<template
            v-if="readout.newDegree"
            >，其中 <span class="font-semibold text-(--text-ink-main) tabular-nums">{{ readout.newDegree }}</span> 條近
            {{ NEW_DAYS }} 天新收錄</template
          ><template v-if="readout.link">　{{ readout.link.text }}</template></span
        >
      </template>
    </p>
  </div>
</template>

<style scoped>
/* 色值全部是 variables.css 的 token；線寬、淡化、節點外框的數字來自 linkStyle.ts（見 styleVars）。
   線寬、描邊是螢幕 px（non-scaling-stroke），不跟著整張圖縮放。
   顏色分工：--text-accent＝聚焦、滑過、路線；--accent-secondary＝近 30 天新收錄（節點外圈、關係的線）。 */
.home-graph-stage {
  background-color: var(--canvas-bg);
  background-image: radial-gradient(var(--canvas-dot) 1.3px, transparent 1.3px);
  background-size: 22px 22px;
}
.edge {
  stroke: var(--edge-real);
  stroke-width: var(--graph-link-width);
  fill: none;
  vector-effect: non-scaling-stroke;
}
.about-mark {
  fill: var(--canvas-bg);
  stroke: var(--edge-real);
  stroke-width: var(--graph-link-width);
  vector-effect: non-scaling-stroke;
}
.edge.is-new,
.about-mark.is-new {
  stroke: var(--accent-secondary);
}
.disc {
  stroke: var(--graph-node-outline);
  stroke-width: var(--graph-node-outline-width);
  vector-effect: non-scaling-stroke;
}
.disc-documentation {
  fill: var(--node-doc);
}
.disc-technique {
  fill: var(--node-tech);
}
.disc-implementation {
  fill: var(--node-impl);
}
.new-ring {
  fill: none;
  stroke: var(--accent-secondary);
  stroke-width: 1.5px;
  vector-effect: non-scaling-stroke;
}
.hit {
  fill: transparent;
}
/* 焦點框不做動畫，鍵盤聚焦時直接出現 */
.focus-ring {
  display: none;
  fill: none;
  stroke: var(--text-accent);
  stroke-width: 2px;
  vector-effect: non-scaling-stroke;
}
.node {
  outline: none;
}
.node.is-link {
  cursor: pointer;
}
.node:focus-visible .focus-ring {
  display: block;
}
.label {
  font-family: var(--font-sans);
  fill: var(--text-ink-main);
  paint-order: stroke;
  stroke: var(--canvas-bg);
  stroke-linejoin: round;
  pointer-events: none;
  user-select: none;
}

/* 聚焦：沒關聯的節點與線淡化，碰到的線變強調色（新收錄的線也一樣，聚焦優先）；
   路線亮起：路線上的線同樣變強調色，其他不淡化（理由見 script 裡 routeLit 上面的註解） */
.graph.has-focus .node:not(.is-focus):not(.is-nb) {
  opacity: var(--graph-node-dim);
}
.graph.has-focus .edge:not(.is-hot),
.graph.has-focus .about-mark:not(.is-hot) {
  opacity: var(--graph-link-dim);
}
.graph.has-focus .edge.is-hot,
.graph.has-focus .about-mark.is-hot,
.graph.has-route .edge.is-hot,
.graph.has-route .about-mark.is-hot {
  stroke: var(--text-accent);
  stroke-width: var(--graph-link-focus-width);
}
.graph.has-focus .node.is-focus .disc {
  stroke: var(--text-accent);
  stroke-width: var(--graph-node-focus-width);
}
.graph.has-route .node.is-route .disc {
  stroke: var(--text-accent);
  stroke-width: var(--graph-node-path-width);
}
.graph.has-focus .label:not(.is-nb):not(.is-act) {
  opacity: 0.35;
}
@media (prefers-reduced-motion: no-preference) {
  .node,
  .edge,
  .about-mark {
    transition: opacity var(--transition-duration-hover-out) var(--ease-control);
  }
  .graph.has-focus .node,
  .graph.has-focus .edge,
  .graph.has-focus .about-mark {
    transition-duration: var(--transition-duration-hover-in);
  }
}
</style>
