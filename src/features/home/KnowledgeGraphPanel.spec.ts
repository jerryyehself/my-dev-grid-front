import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import KnowledgeGraphPanel from './KnowledgeGraphPanel.vue'

// 畫布本身（d3-force、canvas）跟這裡要驗的失敗提示無關，換成空殼
const stubs = { KnowledgeGraphCanvas: true }

const mountPanel = (loadError: string | null) =>
  mount(KnowledgeGraphPanel, {
    props: { dto: { nodes: [], edges: [] }, loading: false, loadError, route: null },
    global: { stubs },
  })

describe('KnowledgeGraphPanel 的載入失敗提示', () => {
  it('它應該在 loadError 是 null 時不顯示提示框', () => {
    expect(mountPanel(null).find('[role="alert"]').exists()).toBe(false)
  })

  it('它應該在 loadError 有白話原因時顯示提示框與細節小字', () => {
    const wrapper = mountPanel('伺服器錯誤（500）')

    expect(wrapper.get('[role="alert"]').text()).toContain('以下是示範資料')
    expect(wrapper.get('[data-test="load-failed-detail"]').text()).toBe('伺服器錯誤（500）')
  })

  // 空字串＝有失敗但沒有白話細節可講（describeLoadError 對內部 Error 回空字串），不等於沒有失敗
  it('它應該在 loadError 是空字串時仍顯示提示框，只是沒有細節小字', () => {
    const wrapper = mountPanel('')

    expect(wrapper.get('[role="alert"]').text()).toContain('以下是示範資料')
    expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
  })
})
