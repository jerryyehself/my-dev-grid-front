import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import GraphView from './GraphView.vue'

const mockFetch = vi.hoisted(() => ({
  loadError: null as string | null,
  dto: { nodes: [], edges: [] } as { nodes: unknown[]; edges: unknown[] },
}))

vi.mock('@/api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/graph')>()),
  fetchGraphOrDemo: () =>
    Promise.resolve({ dto: mockFetch.dto, loadError: mockFetch.loadError }),
}))

// 畫布、3D、路徑搜尋都跟這裡要驗的失敗提示無關（它們各自有自己的資料與依賴），換成空殼
const stubs = {
  KnowledgeGraphCanvas: true,
  GraphPoc3D: true,
  GraphPathSearch: true,
  GraphPathDiagram: true,
  GraphDetailCard: true,
}

async function mountView(loadError: string | null, query = '') {
  mockFetch.loadError = loadError
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/graph', name: 'graph', component: { template: '<div />' } }],
  })
  router.push(`/graph${query}`)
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

describe('GraphView 的 ?focus=<節點 id>（2D）', () => {
  const node = (id: string, type: string, label: string) => ({
    id,
    type,
    label,
    created_at: null,
    subtype: null,
    url: null,
  })
  const withNodes = () => {
    mockFetch.dto = {
      nodes: [node('technique-47', 'technique', 'PHP'), node('documentation-1', 'documentation', '某篇文章')],
      edges: [],
    }
  }
  const canvasOf = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
    wrapper.findComponent({ name: 'KnowledgeGraphCanvas' })
  const cardOf = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
    wrapper.findComponent({ name: 'GraphDetailCard' })

  afterEach(() => {
    mockFetch.dto = { nodes: [], edges: [] }
  })

  it('它應該在 id 存在時把它交給畫布置中放大，並換上那個節點的詳情卡', async () => {
    withNodes()
    const wrapper = await mountView(null, '?focus=technique-47')

    expect(canvasOf(wrapper).props('focusNodeId')).toBe('technique-47')
    expect(cardOf(wrapper).props('selected')).toMatchObject({
      kind: 'node',
      id: 'technique-47',
      label: 'PHP',
      domainType: 'technique',
    })
  })

  // 每一種「讀不出可用節點」的輸入都要照常打開頁面：沒有 focus、空字串、資料裡沒有的 id、
  // 跟有效 id 只差一點的 id、重複的參數（vue-router 會給陣列）
  it.each([
    ['沒有 focus 參數', ''],
    ['focus 是空字串', '?focus='],
    ['id 不在資料裡', '?focus=technique-9999'],
    ['id 只差一個字', '?focus=technique-4'],
    ['id 大小寫不同', '?focus=Technique-47'],
    ['focus 重複給了兩次', '?focus=technique-47&focus=documentation-1'],
  ])('它應該在%s時照常打開，不選取、不報錯', async (caseName, query) => {
    withNodes()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const wrapper = await mountView(null, query)

    expect(canvasOf(wrapper).props('focusNodeId'), caseName).toBeNull()
    expect(cardOf(wrapper).exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(errorSpy).not.toHaveBeenCalled()
    expect(warnSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('它應該在 3D 檢視時忽略 focus', async () => {
    withNodes()
    const wrapper = await mountView(null, '?mode=3d&focus=technique-47')

    expect(canvasOf(wrapper).exists()).toBe(false)
    expect(cardOf(wrapper).exists()).toBe(false)
  })
})
