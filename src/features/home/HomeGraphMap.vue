<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { graphNodeLink } from '@/components/graphNodeLink'
import { measureLabelWidth } from '@/features/articles/mindmap/measureLabel'
import { FAMILY_COLOR } from '@/api/ontology'
import type { GraphNodeType } from '@/api/graph'
import { nodeKindLabel } from '@/features/graph/graphTypes'
import {
  HIT_RADIUS_PX,
  LABEL_PX,
  fitGeometry,
  nearestNode,
  placeNodeLabels,
  placeNodes,
  selectionScope,
  type HomeGraphMap,
} from './homeGraphMap'
import { KIND_GLYPH } from './homeKindGlyph'

// 首頁網路圖：同心圓，只能看。後端排好的座標畫成 SVG，圈是依連結數分的（連結最多的在中心），
// 圈上不標名字、淡淡的線只是位置的參考；節點是什麼類別只靠顏色分，圖下面一行說明三種類別（圖示跟行為模式同一組）。
// 沒有縮放平移、沒有外框、沒有控制項。桌機與手機畫同一張，容器寬度決定縮放（圖裡的單位就是螢幕 px）；
// 節點名稱照優先序一個一個擺，擺不下的不畫（手機上畫得少，點節點看名稱）。
// 互動只有一種：點（或鍵盤按 Enter／空白）一個節點，圖下面一行寫出它的名稱與連結，圖上只留它、
// 它的鄰居與碰到它的線，其他整個拿掉（不是淡化，也沒有動畫）；再點一次、點空白處或按 Esc 回到完整的圖。
// 節點之間用方向鍵走訪，Tab 只停在一個節點上。
const props = defineProps<{
  map: HomeGraphMap
  label: string
}>()

const stage = ref<HTMLDivElement>()
const stageWidth = ref(0)
let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  const el = stage.value
  if (el) {
    stageWidth.value = el.clientWidth
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        stageWidth.value = el.clientWidth
      })
      resizeObserver.observe(el)
    }
  }
  document.addEventListener('keydown', onDocumentKeydown)
})
onUnmounted(() => {
  resizeObserver?.disconnect()
  document.removeEventListener('keydown', onDocumentKeydown)
})

const geo = computed(() => fitGeometry(props.map, stageWidth.value))
const allNodes = computed(() => (geo.value ? placeNodes(props.map, geo.value) : []))
// 圈只是位置的參考線：半徑換成螢幕 px
const orbits = computed(() => (geo.value ? props.map.rings.map((r) => ({ key: r.key, r: r.r * geo.value!.scale })) : []))
const byId = computed(() => new Map(allNodes.value.map((n) => [n.id, n])))

// 選取：點到的節點 id。沒選取＝完整的圖
const selectedId = ref<string | null>(null)
const scope = computed(() => selectionScope(props.map, selectedId.value))
const visibleNodes = computed(() =>
  scope.value ? allNodes.value.filter((n) => scope.value!.nodes.has(n.id)) : allNodes.value,
)
const visibleEdges = computed(() =>
  scope.value ? props.map.edges.filter((e) => scope.value!.edges.has(e.key)) : props.map.edges,
)
const visibleIds = computed(() => new Set(visibleNodes.value.map((n) => n.id)))

// 名稱優先序的第一順位：選取的、滑過的、鍵盤聚焦的節點與它的鄰居（都沒有就是空的）
const hoverId = ref<string | null>(null)
// 只有滑鼠算「滑過」：觸控點節點時瀏覽器會補發 pointerenter、但不一定補 pointerleave，
// 再點一次取消選取後滑過的狀態會一直卡著，那個節點與鄰居的名稱就被強制畫出
function onPointerEnter(ev: PointerEvent, id: string) {
  if (ev.pointerType === 'mouse') hoverId.value = id
}
function onPointerLeave(ev: PointerEvent, id: string) {
  if (ev.pointerType === 'mouse' && hoverId.value === id) hoverId.value = null
}
const focusId = ref<string | null>(null)
const activeIds = computed(() => {
  const id = selectedId.value ?? hoverId.value ?? focusId.value
  const nb = id ? props.map.neighbors.get(id) : null
  return id && nb ? new Set([id, ...nb]) : new Set<string>()
})

const labels = computed(() =>
  geo.value
    ? placeNodeLabels({
        nodes: allNodes.value,
        g: geo.value,
        visibleIds: visibleIds.value,
        activeIds: activeIds.value,
        measure: (text) => measureLabelWidth(text, { size: LABEL_PX, weight: 400, serif: false }),
      })
    : [],
)

const selected = computed(() => (selectedId.value ? (props.map.nodes.find((n) => n.id === selectedId.value) ?? null) : null))
const readout = computed(() => {
  const n = selected.value
  if (!n) return null
  return {
    kind: nodeKindLabel({ domainType: n.type, subtype: n.subtype }),
    label: n.label,
    link: graphNodeLink({ id: n.id, domainType: n.type, subtype: n.subtype, url: n.url }),
    // 每個節點都能到 /graph 看它：技術節點站上沒有自己的頁面，這是它唯一的連結
    graphTo: { path: '/graph', query: { focus: n.id } },
  }
})

function nodeAria(id: string): string {
  const n = props.map.nodes.find((x) => x.id === id)!
  return `${nodeKindLabel({ domainType: n.type, subtype: n.subtype })}：${n.label}`
}

function toggle(id: string) {
  selectedId.value = selectedId.value === id ? null : id
}
function clear() {
  selectedId.value = null
}
function onDocumentKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && selectedId.value) clear()
}

// Tab 只停在一個節點上（最後聚焦過的，沒有就是第一個），其他節點用方向鍵走訪，免得鍵盤使用者要按幾十下 Tab 才離開這張圖
const lastFocusId = ref<string | null>(null)
const tabStopId = computed(() => {
  const ids = visibleNodes.value
  return ids.find((n) => n.id === lastFocusId.value)?.id ?? ids[0]?.id ?? null
})
async function moveFocus(from: string, step: number | 'first' | 'last') {
  const list = visibleNodes.value
  const i = list.findIndex((n) => n.id === from)
  const j = step === 'first' ? 0 : step === 'last' ? list.length - 1 : (i + step + list.length) % list.length
  const target = list[j]
  if (!target) return
  lastFocusId.value = target.id
  await nextTick()
  stage.value?.querySelector<SVGGElement>(`[data-node-id="${CSS.escape(target.id)}"]`)?.focus()
}
// 點擊範圍（看不見的圓，半徑 HIT_RADIUS_PX）會互相蓋住，瀏覽器只會把點擊交給最上面那個。
// 滑鼠或手指點的（detail 大於 0，有座標）改交給圓心離點擊位置最近的節點；沒有座標的（鍵盤、程式觸發）照原本的
function onNodeClick(ev: MouseEvent, id: string) {
  const svg = stage.value?.querySelector('svg')
  const g = geo.value
  if (ev.detail > 0 && svg && g) {
    const rect = svg.getBoundingClientRect()
    const k = rect.width > 0 ? g.size / rect.width : 1
    const near = nearestNode(visibleNodes.value, (ev.clientX - rect.left) * k, (ev.clientY - rect.top) * k, HIT_RADIUS_PX)
    if (near) id = near.id
  }
  // 點之前焦點在圖裡的節點上才需要接住：觸控（例如 iOS Safari 點了不會聚焦）或焦點在圖外時什麼都不做，
  // 免得把焦點硬塞給節點，focusId 會讓它與鄰居的名稱在取消選取後一直亮著
  const hadNodeFocus = focusedNodeInStage()
  toggle(id)
  if (hadNodeFocus) void keepFocusOn(id)
}
function focusedNodeInStage(): boolean {
  const active = document.activeElement
  return active instanceof Element && !!stage.value?.contains(active) && active.hasAttribute('data-node-id')
}
// 選取會把不相鄰的節點整個拿掉。滑鼠點下去時焦點在「瀏覽器交給的那個節點」，上面改挑了最近的別的節點時，
// 原本聚焦的節點可能就在被拿掉的那批裡，焦點會掉到 body，鍵盤使用者得從頭 Tab。
// 更新完之後焦點已經不在圖裡的節點上（被拿掉了），就把焦點交給剛點的節點（點的節點一定還在：選取與取消選取都留著它）
async function keepFocusOn(id: string) {
  await nextTick()
  if (focusedNodeInStage()) return
  stage.value?.querySelector<SVGGElement>(`[data-node-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
}
function onNodeKeydown(ev: KeyboardEvent, id: string) {
  switch (ev.key) {
    case 'Enter':
    case ' ':
      ev.preventDefault()
      toggle(id)
      break
    case 'ArrowRight':
    case 'ArrowDown':
      ev.preventDefault()
      void moveFocus(id, 1)
      break
    case 'ArrowLeft':
    case 'ArrowUp':
      ev.preventDefault()
      void moveFocus(id, -1)
      break
    case 'Home':
      ev.preventDefault()
      void moveFocus(id, 'first')
      break
    case 'End':
      ev.preventDefault()
      void moveFocus(id, 'last')
      break
  }
}

const LEGEND: { type: GraphNodeType; label: string }[] = [
  { type: 'documentation', label: '文件' },
  { type: 'technique', label: '技術' },
  { type: 'implementation', label: '實作' },
]

const edgePos = (source: string, target: string) => {
  const a = byId.value.get(source)!
  const b = byId.value.get(target)!
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
}
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <div ref="stage" class="flex justify-center w-full" role="region" :aria-label="label" @click="clear">
      <svg
        v-if="geo"
        class="home-graph block flex-none"
        xmlns="http://www.w3.org/2000/svg"
        :viewBox="`0 0 ${geo.size} ${geo.height}`"
        :width="geo.size"
        :height="geo.height"
        role="group"
        :aria-label="`${label}：節點與直接關係`"
      >
        <g aria-hidden="true">
          <circle v-for="o in orbits" :key="o.key" class="orbit" :cx="geo.cx" :cy="geo.cy" :r="o.r" />
        </g>
        <g aria-hidden="true">
          <line
            v-for="e in visibleEdges"
            :key="e.key"
            class="edge"
            :class="{ 'is-hot': !!selectedId }"
            v-bind="edgePos(e.source, e.target)"
          />
        </g>
        <g>
          <g
            v-for="n in visibleNodes"
            :key="n.id"
            class="node"
            :class="{ 'is-selected': n.id === selectedId }"
            :tabindex="n.id === tabStopId ? 0 : -1"
            role="button"
            :aria-label="nodeAria(n.id)"
            :aria-pressed="n.id === selectedId ? 'true' : 'false'"
            :data-node-id="n.id"
            @focus="((lastFocusId = n.id), (focusId = n.id))"
            @blur="focusId = null"
            @pointerenter="onPointerEnter($event, n.id)"
            @pointerleave="onPointerLeave($event, n.id)"
            @click.stop="onNodeClick($event, n.id)"
            @keydown="onNodeKeydown($event, n.id)"
          >
            <circle class="hit" :cx="n.x" :cy="n.y" :r="HIT_RADIUS_PX" />
            <circle class="disc" :class="`disc-${n.type}`" :cx="n.x" :cy="n.y" :r="n.r" />
            <circle class="mark-ring" :cx="n.x" :cy="n.y" :r="n.r + 3" />
            <circle class="focus-ring" :cx="n.x" :cy="n.y" :r="n.r + 6" />
          </g>
        </g>
        <g aria-hidden="true">
          <text
            v-for="l in labels"
            :key="l.id"
            class="node-label"
            :data-label-for="l.id"
            :x="l.x"
            :y="l.y"
            :text-anchor="l.anchor"
            :font-size="LABEL_PX"
            dominant-baseline="central"
            >{{ l.text }}</text
          >
        </g>
      </svg>
    </div>

    <!-- 類別說明：節點是什麼類別只靠顏色分。圖示跟下面行為模式圖裡的同一組，顏色照 FAMILY_COLOR（跟節點同一份）。
         /graph 的圖例不改，維持色點 -->
    <p class="m-0 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm text-(--text-ink-muted)">
      <span v-for="k in LEGEND" :key="k.type" class="inline-flex items-center gap-1.5" :data-legend-kind="k.type">
        <svg
          class="legend-icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          aria-hidden="true"
          :style="{ stroke: FAMILY_COLOR[k.type] }"
        >
          <path :d="KIND_GLYPH[k.type]" />
        </svg>
        {{ k.label }}
      </span>
    </p>

    <!-- 讀出列：選取的節點的名稱與連結，固定放在圖下面、固定高度，內容變化不推動版面 -->
    <p
      class="m-0 min-h-11 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-(--text-ink-muted)"
      aria-live="polite"
    >
      <template v-if="readout">
        <span class="font-semibold text-(--text-ink-main)">{{ readout.kind }} · {{ readout.label }}</span>
        <RouterLink
          v-if="readout.link?.kind === 'internal'"
          :to="readout.link.to"
          class="inline-flex items-center min-h-11 text-(--text-accent) underline underline-offset-4"
          >{{ readout.link.text }}</RouterLink
        >
        <a
          v-else-if="readout.link?.kind === 'external'"
          :href="readout.link.href"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center min-h-11 text-(--text-accent) underline underline-offset-4"
          >{{ readout.link.text }}</a
        >
        <RouterLink
          :to="readout.graphTo"
          class="inline-flex items-center min-h-11 text-(--text-accent) underline underline-offset-4"
          data-test="readout-graph-link"
          >在圖譜中看 →</RouterLink
        >
      </template>
    </p>
  </div>
</template>

<style scoped>
/* 色值全部是 variables.css 的 token。沒有框、沒有底色，圖直接放在頁面底色上。
   顏色分工：--text-accent＝選取的節點與它的線。 */
.orbit {
  fill: none;
  stroke: var(--text-ink-muted);
  stroke-width: 1px;
  opacity: 0.22;
}
/* 線細一點、淡一點：圖中心的線很密，太粗的線會從名稱中間穿過去。選取的線照舊是完整的強調色 */
.edge {
  stroke: var(--edge-real);
  stroke-width: 1px;
  stroke-opacity: 0.85;
}
.edge.is-hot {
  stroke: var(--text-accent);
  stroke-width: 1.6px;
  stroke-opacity: 1;
}
.disc {
  stroke: var(--bg-page);
  stroke-width: 1px;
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
.hit {
  fill: transparent;
}
.node {
  cursor: pointer;
  outline: none;
}
/* 選取的外框畫在節點外面（r+3），不壓在節點邊上：壓在節點上時，淺色主題的強調色對文件節點的底色
   對比只有 1.2:1，看不出來 */
.mark-ring {
  display: none;
  fill: none;
  stroke: var(--text-accent);
  stroke-width: 2px;
}
.node.is-selected .mark-ring {
  display: block;
}
/* 焦點框不做動畫，鍵盤聚焦時直接出現 */
.focus-ring {
  display: none;
  fill: none;
  stroke: var(--text-accent);
  stroke-width: 2px;
}
.node:focus-visible .focus-ring {
  display: block;
}
/* 類別說明的線條圖示：16px，線寬 1.8（24×24 原圖單位） */
.legend-icon {
  fill: none;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.node-label {
  font-family: var(--font-sans);
  paint-order: stroke;
  stroke: var(--bg-page);
  stroke-width: 5px;
  stroke-linejoin: round;
  pointer-events: none;
  user-select: none;
  fill: var(--text-ink-main);
}
</style>
