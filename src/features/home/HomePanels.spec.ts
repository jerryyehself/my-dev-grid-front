import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { GraphDto } from '@/api/graph'
import type { Project } from '@/api/projects'
import HomeView from './HomeView.vue'

const mockGraph = vi.hoisted(() => ({ dto: { nodes: [], edges: [] } as GraphDto }))
vi.mock('@/api/graph', () => ({
  fetchGraphOrDemo: () => Promise.resolve({ dto: mockGraph.dto, loadError: null }),
}))
const mockProjects = vi.hoisted(() => ({ list: [] as Project[] }))
vi.mock('@/api/projects', () => ({
  fetchProjects: () => Promise.resolve(mockProjects.list),
}))
vi.mock('@/api/articles', () => ({
  fetchArticles: () => Promise.resolve([]),
}))
const node = (id: string, type: GraphDto['nodes'][number]['type'], label: string, subtype: string | null = null) => ({
  id,
  type,
  label,
  created_at: null,
  subtype,
  url: null,
})
// 把每個節點排在自己那一圈上（圓心 500,500），加上 layout：首頁網路圖要有座標才畫
const withLayout = (dto: GraphDto): GraphDto => {
  const ringOf = { implementation: 100, technique: 200, documentation: 300 } as const
  const count: Record<string, number> = {}
  return {
    ...dto,
    nodes: dto.nodes.map((n) => {
      const i = (count[n.type] = (count[n.type] ?? -1) + 1)
      const a = i * 1.1
      return { ...n, x: 500 + ringOf[n.type] * Math.sin(a), y: 500 - ringOf[n.type] * Math.cos(a) }
    }),
    layout: {
      width: 640,
      height: 640,
      center: { x: 500, y: 500 },
      rings: [
        { key: 'hub', r: 100 },
        { key: 'middle', r: 200 },
        { key: 'outer', r: 300 },
      ],
    },
  }
}
const edge = (source: string, target: string, predicate: string) => ({
  source,
  target,
  predicate,
  label: null,
  relation_id: null,
})

const router = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/articles', component: { template: '<div />' } },
      { path: '/articles/:id', name: 'article-detail', component: { template: '<div />' } },
      { path: '/projects', component: { template: '<div />' } },
      { path: '/graph', component: { template: '<div />' } },
    ],
  })

const mountHome = async () => {
  mockGraph.dto = withLayout(mockGraph.dto)
  const wrapper = mount(HomeView, { global: { plugins: [router()] } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  // jsdom 沒有版面，圖的容器寬度固定給 390px（手機）
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
  mockProjects.list = []
  mockGraph.dto = { nodes: [], edges: [] }
})

describe('HomeView', () => {
  it('它應該讓 H1 的畫面文字與 aria-label 去掉 <wbr> 和空白後內容一致', async () => {
    const wrapper = await mountHome()
    const h1 = wrapper.find('h1')

    const visible = h1.html().replace(/<wbr\s*\/?>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, '')
    const label = (h1.attributes('aria-label') ?? '').replace(/\s+/g, '')
    expect(label).not.toBe('')
    expect(label).toBe(visible)
  })

  it('它應該用主題句當 H1，下面兩個區塊各一個 H2：知識網路、行為模式（沒有舊的統計句與專案／近期文章欄）', async () => {
    mockGraph.dto = { nodes: [node('technique-1', 'technique', 'Vue 3')], edges: [] }
    const wrapper = await mountHome()

    expect(wrapper.find('h1').text()).toBe('一位圖資背景後端工程師的工作心智模式')
    expect(wrapper.text()).not.toContain('條直接關係')
    expect(wrapper.text()).not.toContain('近期文章')
    expect(wrapper.text()).not.toContain('心智模型')
    // 兩個區塊的 H2 用展示字（跟 H1 同一套），區塊用 aria-labelledby 接到自己的 H2
    const sections = wrapper.findAll('section[aria-labelledby]')
    const titles = sections.map((sec) => wrapper.find(`#${sec.attributes('aria-labelledby')}`))
    expect(titles.map((h) => [h.element.tagName, h.text()])).toEqual([
      ['H2', '知識網路'],
      ['H2', '行為模式'],
    ])
    for (const h of titles) expect(h.classes()).toContain('font-display')
    // 知識網路在行為模式上面；圖在知識網路區塊裡
    expect(sections[0]!.find('[role="region"][aria-label="知識網路圖"]').exists()).toBe(true)
  })

  it('它應該拿掉路線卡：沒有路線標題、換路線按鈕，圖上也沒有亮起的路線', async () => {
    mockGraph.dto = {
      nodes: [
        node('documentation-1', 'documentation', 'Vue SPA 部署', 'post'),
        node('technique-1', 'technique', 'Vue 3'),
        node('implementation-1', 'implementation', 'my-dev-grid-front'),
      ],
      edges: [edge('documentation-1', 'technique-1', 'about'), edge('technique-1', 'implementation-1', 'usedBy')],
    }
    const wrapper = await mountHome()

    expect(wrapper.find('#home-route-title').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/路線/)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.findAll('.is-route')).toHaveLength(0)
  })

  it('它應該把行為模式放在知識網路下面，資料不夠時顯示一句空狀態（不寫數字）', async () => {
    mockGraph.dto = { nodes: [node('documentation-1', 'documentation', '一篇沒有關係的文章', 'post')], edges: [] }
    const wrapper = await mountHome()
    const shapes = wrapper.find('section[aria-labelledby="home-shapes-title"]')

    expect(shapes.text().replace(/\s+/g, '')).toBe('行為模式目前還沒有出現在多篇文章的路徑。')
    expect(shapes.text()).not.toMatch(/\d/)
  })

  it('它應該在最新收錄有資料時顯示「最新收錄」與「新」標記，沒有資料時整列不顯示', async () => {
    const empty = await mountHome()
    expect(empty.text()).not.toContain('最新收錄')

    mockProjects.list = [
      { id: '5', title: 'repo-a', desc: '', tags: [], started: '2026.10', createdDate: '2026-10-04', repo: 'repo-a' },
    ]
    const wrapper = await mountHome()

    expect(wrapper.text()).toContain('最新收錄')
    expect(wrapper.text()).toContain('實作')
    expect(wrapper.text()).toContain('repo-a')
    expect(wrapper.text()).toContain('新')
  })

  it('它應該不在頁底放「全部實作 →」「全部文章 →」連結（導覽列已經有 ARTICLES、PROJECTS）', async () => {
    const wrapper = await mountHome()

    expect(wrapper.text()).not.toContain('全部實作')
    expect(wrapper.text()).not.toContain('全部文章')
    expect(wrapper.find('a[href="/projects"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/articles"]').exists()).toBe(false)
  })
})
