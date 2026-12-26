import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { unifyArticleNodes, type GraphDto } from '@/api/graph'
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

  // jsdom 沒有 scrollIntoView；選取節點後詳情卡會呼叫它
  const scrollIntoView = vi.fn()
  beforeEach(() => {
    scrollIntoView.mockClear()
    Element.prototype.scrollIntoView = scrollIntoView
  })
  afterEach(() => {
    mockFetch.dto = { nodes: [], edges: [] }
    // @ts-expect-error jsdom 本來沒有這個方法，測完還原
    delete Element.prototype.scrollIntoView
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

  // 未公開的文件在 /graph 藏起來（graphVisibility.ts）：畫布拿到的資料沒有它與它的邊，
  // 指到它的 focus 等於「id 不在資料裡」，照常打開、不選取、不報錯
  const withDraft = () => {
    mockFetch.dto = {
      nodes: [
        node('technique-47', 'technique', 'PHP'),
        { ...node('documentation-1', 'documentation', '某篇文章'), active: true },
        { ...node('documentation-9', 'documentation', '未公開'), active: false },
      ],
      edges: [
        { source: 'documentation-9', target: 'technique-47', predicate: 'about', label: null, relation_id: 1 },
        { source: 'documentation-1', target: 'technique-47', predicate: 'about', label: null, relation_id: 1 },
      ],
    }
  }

  it('它應該只把已公開的節點與它們之間的邊交給畫布', async () => {
    withDraft()
    const wrapper = await mountView(null)

    const data = canvasOf(wrapper).props('data') as { nodes: { id: string }[]; edges: unknown[] }
    expect(data.nodes.map((n) => n.id)).toEqual(['technique-47', 'documentation-1'])
    expect(data.edges).toHaveLength(1)
  })

  it('它應該在 focus 指到被藏起來的節點時照常打開，不選取、不報錯', async () => {
    withDraft()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const wrapper = await mountView(null, '?focus=documentation-9')

    expect(canvasOf(wrapper).exists()).toBe(true)
    expect(canvasOf(wrapper).props('focusNodeId')).toBeNull()
    expect(cardOf(wrapper).exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(errorSpy).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  const otherNode = {
    kind: 'node',
    id: 'documentation-1',
    label: '某篇文章',
    domainType: 'documentation',
  }
  const switchMode = async (wrapper: Awaited<ReturnType<typeof mountView>>, label: '2D' | '3D') => {
    const button = wrapper.findAll('button').find((b) => b.text() === label)
    await button!.trigger('click')
    await flushPromises()
  }

  // 讀者在 /graph?focus=A 點了 B、切 3D 再切回 2D：不能又被拉回 A（詳情卡跟鏡頭都不行）
  it('它應該在切到 3D 再切回 2D 時不再重新套用已經套用過的 focus', async () => {
    withNodes()
    const wrapper = await mountView(null, '?focus=technique-47')
    expect(canvasOf(wrapper).props('focusNodeId')).toBe('technique-47')

    canvasOf(wrapper).vm.$emit('select', otherNode)
    await flushPromises()
    expect(cardOf(wrapper).props('selected')).toMatchObject({ id: 'documentation-1' })

    await switchMode(wrapper, '3D')
    expect(canvasOf(wrapper).exists()).toBe(false)
    await switchMode(wrapper, '2D')

    expect(canvasOf(wrapper).props('focusNodeId')).toBeNull()
    expect(cardOf(wrapper).props('selected')).toMatchObject({ id: 'documentation-1' })
  })

  it('它應該在網址上的 focus 換成別的值時重新套用', async () => {
    withNodes()
    const wrapper = await mountView(null, '?focus=technique-47')
    await switchMode(wrapper, '3D')
    await switchMode(wrapper, '2D')
    expect(canvasOf(wrapper).props('focusNodeId')).toBeNull()

    await wrapper.vm.$router.push('/graph?focus=documentation-1')
    await flushPromises()

    expect(canvasOf(wrapper).props('focusNodeId')).toBe('documentation-1')
    expect(cardOf(wrapper).props('selected')).toMatchObject({ id: 'documentation-1' })
  })

  it('它應該在 3D 先開、第一次切到 2D 時才套用 focus（還沒套用過）', async () => {
    withNodes()
    const wrapper = await mountView(null, '?mode=3d&focus=technique-47')
    await switchMode(wrapper, '2D')

    expect(canvasOf(wrapper).props('focusNodeId')).toBe('technique-47')
    expect(cardOf(wrapper).props('selected')).toMatchObject({ id: 'technique-47' })
  })

  // focus 帶出來的選取不捲詳情卡，但之後讀者自己點別的節點，卡片還是要捲進畫面
  it('它應該在 focus 之後點別的節點時仍把詳情卡捲進畫面', async () => {
    withNodes()
    const wrapper = await mountView(null, '?focus=technique-47')
    expect(scrollIntoView).not.toHaveBeenCalled()

    canvasOf(wrapper).vm.$emit('select', otherNode)
    await flushPromises()

    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest' }))
  })
})

describe('GraphView 遇到搬到 implementations 的文章（2D）', () => {
  const node = (id: string, subtype: string | null, label: string, active = true) => ({
    id,
    type: id.split('-')[0],
    label,
    created_at: null,
    subtype,
    url: null,
    active,
  })
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
    // 登入時的資料：25 是已發布的文章、32 是草稿，14 是跟文章舊編號撞號的專案
    mockFetch.dto = unifyArticleNodes({
      nodes: [
        node('technique-47', 'language', 'PHP'),
        node('implementation-14', null, '專案'),
        node('implementation-25', 'work', '文章'),
        node('implementation-32', 'work', '草稿', false),
      ],
      edges: ['implementation-25', 'implementation-32'].map((id) => ({
        source: 'technique-47',
        target: id,
        predicate: 'techniqueDiscussedBy',
        label: null,
        relation_id: 1,
      })),
    } as GraphDto)
  })
  afterEach(() => {
    mockFetch.dto = { nodes: [], edges: [] }
    // @ts-expect-error jsdom 本來沒有這個方法，測完還原
    delete Element.prototype.scrollIntoView
  })
  const canvasOf = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
    wrapper.findComponent({ name: 'KnowledgeGraphCanvas' })

  it('它應該藏起草稿文章與連到它的邊', async () => {
    const data = canvasOf(await mountView(null)).props('data') as GraphDto

    expect(data.nodes.map((n) => n.id)).toEqual(['implementation-25', 'technique-47', 'implementation-14'])
    expect(data.edges).toHaveLength(1)
  })

  it.each(['documentation-14', 'implementation-25'])('它應該讓 ?focus=%s 選取同一篇文章', async (focus) => {
    const wrapper = await mountView(null, `?focus=${focus}`)

    expect(canvasOf(wrapper).props('focusNodeId')).toBe('implementation-25')
    expect(wrapper.findComponent({ name: 'GraphDetailCard' }).props('selected')).toMatchObject({
      id: 'implementation-25',
      domainType: 'documentation',
      subtype: 'post',
    })
  })

  it.each(['documentation-21', 'implementation-32'])('它應該在 ?focus=%s 指到草稿時不選取', async (focus) => {
    expect(canvasOf(await mountView(null, `?focus=${focus}`)).props('focusNodeId')).toBeNull()
  })

  it('它應該讓用舊 id 套用過的 focus 在切到 3D 再切回來時不再套用', async () => {
    const wrapper = await mountView(null, '?focus=documentation-14')
    for (const label of ['3D', '2D']) {
      await wrapper.findAll('button').find((b) => b.text() === label)!.trigger('click')
      await flushPromises()
    }
    expect(canvasOf(wrapper).props('focusNodeId')).toBeNull()
  })

  it('它應該把路徑結果裡的文章（含草稿）標成文件類，專案不變', async () => {
    const wrapper = await mountView(null)
    wrapper.findComponent({ name: 'GraphPathSearch' }).vm.$emit('result', {
      found: true,
      nodes: ['implementation-14', 'implementation-25', 'implementation-32'].map((id) => ({
        id,
        type: 'implementation',
        label: id,
      })),
      edges: [],
    })
    await flushPromises()

    const types = (path: { nodes: { type: string }[] }) => path.nodes.map((n) => n.type)
    const expected = ['implementation', 'documentation', 'documentation']
    expect(types(wrapper.findComponent({ name: 'GraphPathDiagram' }).props('path'))).toEqual(expected)
    expect(types(canvasOf(wrapper).props('highlightPath'))).toEqual(expected)
  })
})
