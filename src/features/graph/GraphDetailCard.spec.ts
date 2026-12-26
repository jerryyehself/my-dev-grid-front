import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import GraphDetailCard from './GraphDetailCard.vue'
import type { GraphDto } from '@/api/graph'
import { DERIVED_EDGE_MIN_SHARED } from './derivedEdges'
import { buildGraphDetailIndex } from './graphDetail'
import type { GraphPocSelection } from './graphPocData'

const original = DERIVED_EDGE_MIN_SHARED.implementation
beforeEach(() => setActivePinia(createPinia()))
afterEach(() => {
  DERIVED_EDGE_MIN_SHARED.implementation = original
})

/** 兩個實作都用到同樣的 count 項技術 */
function captionWith(count: number): string {
  const techniques = Array.from({ length: count }, (empty, i) => `technique-${i}`)
  const graph = {
    nodes: [
      { id: 'implementation-1', label: '甲', type: 'implementation' },
      { id: 'implementation-2', label: '乙', type: 'implementation' },
      ...techniques.map((id) => ({ id, label: id, type: 'technique' })),
    ],
    edges: techniques.flatMap((source) =>
      ['implementation-1', 'implementation-2'].map((target) => ({
        source,
        target,
        predicate: 'usedBy',
      })),
    ),
  } as unknown as GraphDto
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: { template: '<div />' } }],
  })
  const wrapper = mount(GraphDetailCard, {
    props: {
      selected: {
        kind: 'node',
        id: 'implementation-1',
        label: '甲',
        domainType: 'implementation',
      } as unknown as GraphPocSelection,
      index: buildGraphDetailIndex(graph),
      showIndirect: true,
    },
    global: { plugins: [router], stubs: { ArticleEditLink: true } },
  })
  return wrapper.get('caption').text().replace(/\s+/g, ' ')
}

describe('GraphDetailCard 的間接關聯說明', () => {
  it.each([3, 5])('它應該說明實作至少要有幾項相同技術，數字跟推算用的門檻一致（%i）', (min) => {
    DERIVED_EDGE_MIN_SHARED.implementation = min
    expect(captionWith(min)).toBe(
      `間接關聯跟這個條目連到相同技術的同類條目，實作至少要有 ${min} 項相同。`,
    )
  })
})
