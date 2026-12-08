<script setup lang="ts">
import { computed, reactive } from 'vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import type { GraphDto } from '@/api/graph'
import { LOADING_TEXT } from '@/copy/common'
import HomeShapeDiagram from './HomeShapeDiagram.vue'
import { buildBehaviorShapes, type BehaviorShape } from './homeBehaviorShapes'

// 首頁「行為模式」區塊的內容（標題 H2 在 HomeView）：同一種路徑出現在多篇文章裡，才算行為模式。
// 每種路徑一個 H3、一張抽象形狀圖（只有次分類，不能點），下面一個預設收合的「實例」，展開才畫真名的實例圖。
// 資料由首頁取好傳進來，跟同心圓用同一份。名稱、圖上、報讀名稱都不寫數量（站主 12-07）。
// 狀態：
// - 載入中：佔位框
// - 載入失敗（loadError 不是 null）：一句話。退回的示範資料不拿來畫，免得把示範資料當成真的行為模式
// - 三種都不到門檻：一句話；只有某一種不到，那一種不畫（buildBehaviorShapes 不回傳）
const props = defineProps<{
  dto: GraphDto | null
  loading: boolean
  loadError: string | null
}>()

const shapes = computed(() => (props.dto && props.loadError === null ? buildBehaviorShapes(props.dto) : []))

// 實例圖只在展開時才畫：收合的 <details> 裡量不到寬度
const open = reactive<Record<string, boolean>>({})
function onToggle(key: string, ev: Event) {
  open[key] = (ev.target as HTMLDetailsElement).open
}

/** 「實例」的報讀名稱帶實例名：有範例文章的寫文章名，常用技術寫它們都談的技術 */
function instanceName(shape: BehaviorShape): string {
  const nodes = shape.instance.nodes
  if (shape.instance.anchorId) {
    const anchor = nodes.find((n) => n.id === shape.instance.anchorId)
    if (anchor) return `〈${anchor.label}〉`
  }
  const technique = nodes.find((n) => n.type === 'technique')
  return technique ? `都談 ${technique.label} 的文章` : shape.title
}

/** 抽象圖的報讀名稱：形狀名稱加上每一段「次分類 → 次分類」（重複的只念一次） */
function abstractLabel(shape: BehaviorShape): string {
  const labelOf = new Map(shape.abstract.nodes.map((n) => [n.id, n.label]))
  const steps = [
    ...new Set(shape.abstract.edges.map((e) => `${labelOf.get(e.source)} → ${labelOf.get(e.target)}`)),
  ]
  return `${shape.title}的路徑：${steps.join('；')}`
}
</script>

<template>
  <div>
    <!-- 佔位高度約等於三種路徑都收合時的高度（首頁預覽第 5 版：桌機約 685、手機約 655） -->
    <BaseLoadingBlock v-if="loading" height="680px">{{ LOADING_TEXT }}</BaseLoadingBlock>

    <p v-else-if="loadError !== null" class="m-0 text-(length:--type-caption-size) text-(--text-error)">
      資料暫時取不到，過一會兒再試一次。
    </p>

    <p v-else-if="!shapes.length" class="m-0 text-(length:--type-caption-size) text-(--text-ink-muted)">
      目前還沒有出現在多篇文章的路徑。
    </p>

    <template v-else>
      <div
        v-for="shape in shapes"
        :key="shape.key"
        class="mt-5 pt-3.5 border-t border-(--border-shelf)"
        :data-shape="shape.key"
      >
        <h3 class="m-0 text-[17px] leading-[26px] font-bold text-(--text-ink-main)">{{ shape.title }}</h3>
        <div class="mt-1">
          <HomeShapeDiagram :shape="shape" mode="abstract" :label="abstractLabel(shape)" />
        </div>
        <details class="shape-instance mt-1.5" @toggle="onToggle(shape.key, $event)">
          <summary :aria-label="`實例：${instanceName(shape)}`">實例</summary>
          <div class="pt-1 pb-2 pl-3 border-l-2 border-(--border-shelf)">
            <HomeShapeDiagram
              v-if="open[shape.key]"
              :shape="shape"
              mode="instance"
              :label="`實例：${instanceName(shape)}`"
            />
          </div>
        </details>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* 「實例」：預設收合。三角形只是記號，展開時轉 90 度（hover-in 時長、控制項曲線，減少動態時不轉場） */
.shape-instance > summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  cursor: pointer;
  font-size: var(--type-caption-size);
  color: var(--text-accent);
  list-style: none;
}
.shape-instance > summary::-webkit-details-marker {
  display: none;
}
.shape-instance > summary::before {
  content: '▸';
  display: inline-block;
  width: 1em;
  transition: transform var(--transition-duration-hover-in) var(--ease-control);
}
.shape-instance[open] > summary::before {
  transform: rotate(90deg);
}
@media (prefers-reduced-motion: reduce) {
  .shape-instance > summary::before {
    transition: none;
  }
}
/* 焦點框不做動畫 */
.shape-instance > summary:focus-visible {
  outline: 2px solid var(--text-accent);
  outline-offset: 2px;
  border-radius: 4px;
}
</style>
