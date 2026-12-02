import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import GraphView from './GraphView.vue'

const mockFetch = vi.hoisted(() => ({ loadError: null as string | null }))

vi.mock('@/api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/graph')>()),
  fetchGraphOrDemo: () =>
    Promise.resolve({ dto: { nodes: [], edges: [] }, loadError: mockFetch.loadError }),
}))

// 畫布、3D、路徑搜尋都跟這裡要驗的失敗提示無關（它們各自有自己的資料與依賴），換成空殼
const stubs = {
  KnowledgeGraphCanvas: true,
  GraphPoc3D: true,
  GraphPathSearch: true,
  GraphPathDiagram: true,
  GraphDetailCard: true,
}

async function mountView(loadError: string | null) {
  mockFetch.loadError = loadError
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/graph', name: 'graph', component: { template: '<div />' } }],
  })
  router.push('/graph')
  await router.isReady()
  const wrapper = mount(GraphView, { global: { plugins: [router], stubs } })
  await flushPromises()
  return wrapper
}

describe('GraphView 的載入失敗提示（2D）', () => {
  it('它應該在 loadError 是 null 時不顯示提示框', async () => {
    const wrapper = await mountView(null)

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('它應該在 loadError 有白話原因時顯示標題與細節小字', async () => {
    const wrapper = await mountView('伺服器錯誤（500）')

    expect(wrapper.get('[role="alert"]').text()).toContain('圖譜暫時載不到')
    expect(wrapper.get('[data-test="load-failed-detail"]').text()).toBe('伺服器錯誤（500）')
  })

  // 空字串＝有失敗但沒有白話細節可講，不等於沒有失敗：提示框要在，只是少一行細節
  it('它應該在 loadError 是空字串時仍顯示提示框，只是沒有細節小字', async () => {
    const wrapper = await mountView('')

    expect(wrapper.get('[role="alert"]').text()).toContain('圖譜暫時載不到')
    expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
  })
})
