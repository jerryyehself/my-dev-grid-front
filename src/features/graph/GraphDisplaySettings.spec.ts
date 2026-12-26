import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import GraphDisplaySettings from './GraphDisplaySettings.vue'
import { DERIVED_EDGE_MIN_SHARED } from './derivedEdges'

const original = DERIVED_EDGE_MIN_SHARED.implementation
afterEach(() => {
  DERIVED_EDGE_MIN_SHARED.implementation = original
})

function note(showIndirect: boolean): string {
  const wrapper = mount(GraphDisplaySettings, {
    props: {
      open: true,
      colorMode: 'type',
      showIndirect,
      typeFilter: { documentation: false, technique: false, implementation: false },
      indirectCount: 47,
    },
  })
  const id = wrapper.get('[role="switch"]').attributes('aria-describedby')
  return wrapper.get(`[id="${id}"]`).text().replace(/\s+/g, ' ')
}

describe('GraphDisplaySettings 的間接關聯說明', () => {
  it('它應該在關著與打開時都說明實作至少要有幾項相同技術', () => {
    expect(note(false)).toBe(
      '以虛線標出連到相同技術的同類節點，實作至少要有 3 項相同。由直接關係推算而來。',
    )
    expect(note(true)).toBe(
      '共 47 條：同類的兩個節點連到相同技術時畫成虛線，實作至少要有 3 項相同；共同技術越多，線越明顯。由直接關係推算而來。',
    )
  })

  it.each([false, true])('它應該跟著推算用的門檻改數字（開關：%s）', (showIndirect) => {
    DERIVED_EDGE_MIN_SHARED.implementation = 5
    expect(note(showIndirect)).toContain('實作至少要有 5 項相同')
  })
})
