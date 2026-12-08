<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { graphNodeLink } from '@/components/graphNodeLink'
import { measureLabelWidth } from '@/features/articles/mindmap/measureLabel'
import { nodeKindLabel } from '@/features/graph/graphTypes'
import type { BehaviorShape } from './homeBehaviorShapes'
import { KIND_GLYPH, KIND_GLYPH_BOX } from './homeKindGlyph'
import {
  SHAPE_LABEL_PX,
  SHAPE_LINE_PX,
  SHAPE_SUB_LINE_PX,
  SHAPE_SUB_PX,
  abstractLayoutInput,
  instanceLayoutInput,
  layoutShape,
  pathThrough,
  type PlacedShapeNode,
} from './homeShapeLayout'

// 行為模式的一張小圖。兩種：
// - abstract（抽象形狀）：只有「類型：次分類」，不能點；線的粗細表示有幾個實例走過這一段，不寫數字
// - instance（實例）：真名。點（或鍵盤按 Enter／空白）一個條目，標出經過它的路，其他淡掉，
//   圖下面一行寫出它的類別、名稱與連結（同首頁同心圓的讀出列）；再點一次、點空白處或按 Esc 取消。
//   Tab 只停在一個條目上，其他條目用方向鍵走訪（同首頁同心圓）
// 排版在 homeShapeLayout.ts；這裡只畫，寬度跟著容器。
const props = defineProps<{
  shape: BehaviorShape
  mode: 'abstract' | 'instance'
  /** 圖的無障礙名稱 */
  label: string
}>()

const interactive = computed(() => props.mode === 'instance')

const host = ref<HTMLDivElement>()
const hostWidth = ref(0)
// 網頁字型載入後名稱寬度會變，重排一次
const fontsVersion = ref(0)
let resizeObserver: ResizeObserver | null = null
onMounted(() => {
  const el = host.value
  if (el) {
    hostWidth.value = el.clientWidth
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        hostWidth.value = el.clientWidth
      })
      resizeObserver.observe(el)
    }
  }
  void document.fonts?.ready.then(() => fontsVersion.value++)
  if (interactive.value) document.addEventListener('keydown', onDocumentKeydown)
})
onUnmounted(() => {
  resizeObserver?.disconnect()
  document.removeEventListener('keydown', onDocumentKeydown)
})

const layout = computed(() => {
  void fontsVersion.value
  const input = interactive.value ? instanceLayoutInput(props.shape) : abstractLayoutInput(props.shape)
  return layoutShape(input, hostWidth.value, (text, weight) =>
    measureLabelWidth(text, { size: SHAPE_LABEL_PX, weight, serif: false }),
  )
})

// 可以點的條目（省略節點不算），依資料順序；方向鍵照這個順序走
const pickable = computed(() => (layout.value?.nodes ?? []).filter((n) => n.role !== 'ellipsis'))

const pinId = ref<string | null>(null)
const hot = computed(() =>
  layout.value ? pathThrough(layout.value.edges, pinId.value, new Set(pickable.value.map((n) => n.id))) : null,
)

const pinned = computed(() => pickable.value.find((n) => n.id === pinId.value) ?? null)
const readout = computed(() => {
  const n = pinned.value
  if (!n) return null
  const source = props.shape.instance.nodes.find((x) => x.id === n.id)
  const isPost = n.type === 'documentation' && source?.subtype === 'post'
  return {
    kind: nodeKindLabel({ domainType: n.type, subtype: source?.subtype ?? null }),
    label: isPost ? `〈${n.label}〉` : n.label,
    link: graphNodeLink({ id: n.id, domainType: n.type, subtype: source?.subtype ?? null, url: source?.url ?? null }),
  }
})

function nodeAria(n: PlacedShapeNode): string {
  const source = props.shape.instance.nodes.find((x) => x.id === n.id)
  return `${nodeKindLabel({ domainType: n.type, subtype: source?.subtype ?? null })}：${n.label}`
}

function toggle(id: string) {
  pinId.value = pinId.value === id ? null : id
}
/** 點名稱：跟點條目一樣，焦點也移到那個條目（下次 Tab 從這裡開始） */
function onLabelClick(id: string) {
  toggle(id)
  lastFocusId.value = id
  host.value?.querySelector<SVGGElement>(`[data-node-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
}
function clear() {
  pinId.value = null
}
function onDocumentKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape' && pinId.value) clear()
}

const lastFocusId = ref<string | null>(null)
const tabStopId = computed(() => {
  const list = pickable.value
  return list.find((n) => n.id === lastFocusId.value)?.id ?? list[0]?.id ?? null
})
async function moveFocus(from: string, step: number | 'first' | 'last') {
  const list = pickable.value
  const i = list.findIndex((n) => n.id === from)
  const j = step === 'first' ? 0 : step === 'last' ? list.length - 1 : (i + step + list.length) % list.length
  const target = list[j]
  if (!target) return
  lastFocusId.value = target.id
  await nextTick()
  host.value?.querySelector<SVGGElement>(`[data-node-id="${CSS.escape(target.id)}"]`)?.focus()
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

/** 圖示：24×24 的路徑縮到圓裡（邊長 1.6r） */
const glyphTransform = (n: PlacedShapeNode) =>
  `translate(${n.x - n.r * 0.8},${n.y - n.r * 0.8}) scale(${(n.r * 1.6) / KIND_GLYPH_BOX})`
</script>

<template>
  <div>
    <div ref="host" class="w-full" @click="clear">
      <svg
        v-if="layout"
        class="shape-map"
        :class="{ 'is-pinned': !!hot }"
        xmlns="http://www.w3.org/2000/svg"
        :viewBox="`0 0 ${layout.width} ${layout.height}`"
        :width="layout.width"
        :height="layout.height"
        :role="interactive ? 'group' : 'img'"
        :aria-label="label"
      >
        <g aria-hidden="true">
          <g v-for="e in layout.edges" :key="e.key" class="edge" :class="{ 'is-hot': hot?.edges.has(e.key) }">
            <path class="edge-line" :class="{ 'is-more': e.ellipsis }" :d="e.d" :style="{ '--sw': `${e.strokeWidth}px` }" />
            <path class="edge-arrow" :d="e.arrow" />
          </g>
        </g>
        <!-- 實例圖：點名稱（含小字）等於點這個條目（手機上圓點小，手指常點在名稱上），焦點也移到那個條目。
             這一層畫在條目下面，就算跟別的條目疊到，點圓點還是點到那個條目；只給指標用，
             鍵盤與報讀照舊走條目本身 -->
        <g v-if="interactive" aria-hidden="true">
          <rect
            v-for="n in pickable"
            :key="n.id"
            class="label-hit"
            :data-label-hit-for="n.id"
            :x="n.box[0] - 3"
            :y="n.box[1] - 1"
            :width="n.box[2] - n.box[0] + 6"
            :height="n.box[3] - n.box[1] + 2"
            @click.stop="onLabelClick(n.id)"
          />
        </g>
        <g :aria-hidden="interactive ? undefined : 'true'">
          <template v-for="n in layout.nodes" :key="n.id">
            <!-- 省略節點：只有刪節號，不能點、不報讀 -->
            <g
              v-if="n.role === 'ellipsis'"
              class="node is-more"
              :class="{ 'is-hot': hot?.nodes.has(n.id) }"
              aria-hidden="true"
            >
              <text class="label more-text" :x="n.x" :y="n.y" text-anchor="middle" dominant-baseline="central">…</text>
            </g>
            <g
              v-else-if="interactive"
              class="node is-pickable"
              :class="{ 'is-hot': hot?.nodes.has(n.id), 'is-selected': n.id === pinId }"
              :tabindex="n.id === tabStopId ? 0 : -1"
              role="button"
              :aria-label="nodeAria(n)"
              :aria-pressed="n.id === pinId ? 'true' : 'false'"
              :data-node-id="n.id"
              @focus="lastFocusId = n.id"
              @click.stop="toggle(n.id)"
              @keydown="onNodeKeydown($event, n.id)"
            >
              <circle class="hit" :cx="n.x" :cy="n.y" :r="Math.max(14, n.r + 3)" />
              <circle class="focus-ring" :cx="n.x" :cy="n.y" :r="n.r + 4" />
              <circle class="disc" :class="`disc-${n.type}`" :cx="n.x" :cy="n.y" :r="n.r" />
              <g :transform="glyphTransform(n)"><path class="glyph" :d="KIND_GLYPH[n.type]" /></g>
              <template v-if="n.deadEnd">
                <path class="dead-stub" :d="`M${n.x + n.r + 2},${n.y}H${n.x + n.r + 24}`" />
                <path class="dead-bar" :d="`M${n.x + n.r + 26},${n.y - 5}V${n.y + 5}`" />
              </template>
            </g>
            <g v-else class="node" :data-node-id="n.id">
              <circle v-if="n.role === 'class'" class="stack" :cx="n.x + 3.5" :cy="n.y - 3.5" :r="n.r" />
              <circle class="disc" :class="`disc-${n.type}`" :cx="n.x" :cy="n.y" :r="n.r" />
              <g :transform="glyphTransform(n)"><path class="glyph" :d="KIND_GLYPH[n.type]" /></g>
            </g>
          </template>
        </g>
        <g aria-hidden="true">
          <g
            v-for="n in layout.nodes"
            :key="n.id"
            class="label-group"
            :class="{ 'is-hot': hot?.nodes.has(n.id) }"
            :data-label-for="n.id"
          >
            <template v-if="n.role !== 'ellipsis'">
              <rect
                v-if="n.plate"
                class="plate"
                :x="n.box[0] - 3"
                :y="n.box[1] - 1"
                :width="n.box[2] - n.box[0] + 6"
                :height="n.box[3] - n.box[1] + 2"
                rx="3"
              />
              <text
                v-for="(t, i) in n.lines"
                :key="i"
                class="label"
                :x="n.textX"
                :y="n.box[1] + SHAPE_LINE_PX * (i + 0.5)"
                :text-anchor="n.textAnchor"
                dominant-baseline="central"
                :font-weight="n.weight"
                :font-size="SHAPE_LABEL_PX"
                >{{ t }}</text
              >
              <text
                v-for="(t, i) in n.subLines"
                :key="`sub-${i}`"
                class="label label-sub"
                :x="n.textX"
                :y="n.box[1] + SHAPE_LINE_PX * n.lines.length + SHAPE_SUB_LINE_PX * (i + 0.5)"
                :text-anchor="n.textAnchor"
                dominant-baseline="central"
                :font-size="SHAPE_SUB_PX"
                >{{ t }}</text
              >
            </template>
          </g>
        </g>
      </svg>
    </div>

    <!-- 讀出列（只有實例圖）：點了的條目的類別、名稱與連結，固定高度，內容變化不推動版面 -->
    <p
      v-if="interactive"
      class="m-0 mt-1 min-h-11 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-(--text-ink-muted)"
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
      </template>
    </p>
  </div>
</template>

<style scoped>
/* 色值全部是 variables.css 的 token。數值照首頁預覽第 5 版。
   顏色分工：--text-accent＝點了的條目與它的路；條目圓的顏色照類別（FAMILY_COLOR 同一組 --node-*） */
.shape-map {
  display: block;
  width: 100%;
  overflow: visible;
  margin-top: 8px;
}
.edge-line {
  fill: none;
  stroke: var(--edge-real);
  stroke-width: var(--sw);
  stroke-opacity: 0.75;
}
.edge-line.is-more {
  stroke-dasharray: 3 4;
  stroke-opacity: 0.5;
}
.edge-arrow {
  fill: var(--edge-real);
  fill-opacity: 0.75;
}
/* 條目圓的外緣是一圈淡淡的頁面底色，圖示用頁面底色「挖空」：淺色主題接近白、深色主題是藏青，
   兩個主題都對得上分類色 */
.disc {
  stroke: var(--bg-page);
  stroke-opacity: 0.38;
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
/* 圖示的線寬是 24×24 原圖裡的 1.6，跟著圓一起縮 */
.glyph {
  fill: none;
  stroke: var(--bg-page);
  stroke-width: 1.6px;
  stroke-linecap: round;
  stroke-linejoin: round;
}
/* 抽象圖：圓後面疊一個空心圓，表示「一類」 */
.stack {
  fill: var(--bg-page);
  stroke: var(--text-ink-muted);
  stroke-width: 1px;
}
.dead-stub {
  fill: none;
  stroke: var(--text-ink-muted);
  stroke-width: 1.2px;
  stroke-dasharray: 3 3;
}
.dead-bar {
  stroke: var(--text-ink-muted);
  stroke-width: 1.6px;
}
.hit {
  fill: transparent;
}
.node {
  cursor: default;
  outline: none;
}
.node.is-pickable {
  cursor: pointer;
}
/* 焦點框不做動畫，鍵盤聚焦時直接出現 */
.focus-ring {
  display: none;
  fill: none;
  stroke: var(--text-accent);
  stroke-width: 2px;
}
.node:focus-visible .focus-ring,
.node.is-selected .focus-ring {
  display: block;
}
.label {
  font-family: var(--font-sans);
  fill: var(--text-ink-main);
  paint-order: stroke;
  stroke: var(--bg-page);
  stroke-width: 3px;
  stroke-linejoin: round;
  pointer-events: none;
  user-select: none;
}
.label-sub {
  fill: var(--text-ink-muted);
}
.more-text {
  font-size: 13px;
  letter-spacing: 2px;
}
.plate {
  fill: var(--bg-page);
  pointer-events: none;
}
/* 名稱的點擊範圍：看不見，蓋住整塊名稱（含小字）。名稱底下墊的底色不接點擊，點擊會穿到下面的條目或這一層 */
.label-hit {
  fill: transparent;
  cursor: pointer;
}
/* 點了一個條目：經過它的路用強調色，其他淡掉（不拿掉） */
.is-pinned .edge:not(.is-hot) {
  opacity: 0.08;
}
.is-pinned .node:not(.is-hot) {
  opacity: 0.18;
}
.is-pinned .label-group:not(.is-hot) {
  opacity: 0.2;
}
.is-pinned .edge.is-hot .edge-line {
  stroke: var(--text-accent);
  stroke-opacity: 1;
  stroke-width: max(2px, var(--sw));
}
.is-pinned .edge.is-hot .edge-arrow {
  fill: var(--text-accent);
  fill-opacity: 1;
}
</style>
