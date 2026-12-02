import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { GraphDto, GraphNodeDto, GraphPathDto } from '@/api/graph'
import KnowledgeGraphPanel from './KnowledgeGraphPanel.vue'
import { FRAME_PAD_PT } from './homeGraphMap'

// 力導向畫布換成替身：只看首頁畫的是哪一個，不去跑力模擬
vi.mock('@/features/graph/KnowledgeGraphCanvas.vue', () => ({
  default: { props: ['label', 'homeMode', 'layout'], template: '<div class="canvas" :data-layout="layout" />' },
}))

const node = (id: string, x: number | null, y: number | null, extra: Partial<GraphNodeDto> = {}): GraphNodeDto => ({
  id,
  type: id.split('-')[0] as GraphNodeDto['type'],
  label: `名稱 ${id}`,
  created_at: null,
  subtype: null,
  url: null,
  added_at: '2026-10-02 00:00:00',
  active: true,
  x,
  y,
  ...extra,
})
// 舊後端的節點：沒有 x、y 欄位（不是 null，是整個沒有）
const withoutCoords = (n: GraphNodeDto): GraphNodeDto =>
  Object.fromEntries(Object.entries(n).filter(([k]) => k !== 'x' && k !== 'y')) as unknown as GraphNodeDto
const edge = (source: string, target: string, predicate = 'usedBy', addedAt: string | null = null) => ({
  source,
  target,
  predicate,
  label: null,
  relation_id: null,
  added_at: addedAt,
})
const P = FRAME_PAD_PT
const withLayout = (): GraphDto => ({
  nodes: [
    node('technique-1', 50, 50),
    node('implementation-2', 150, 50),
    node('documentation-3', 100, 120, { subtype: 'post', added_at: '2026-11-28 00:00:00' }),
    node('documentation-4', 20, 120, { subtype: 'sourcesite', url: 'https://example.com/docs' }),
    // 未公開與排版之後才加入的節點：後端給 null，首頁不畫
    node('documentation-5', null, null, { active: false, label: '未公開' }),
  ],
  edges: [
    edge('implementation-2', 'technique-1', 'subjectOfProject', '2026-11-20 00:00:00'),
    edge('documentation-3', 'technique-1', 'about'),
    edge('documentation-5', 'technique-1', 'specs'),
  ],
  layout: { width: 200, height: 150 },
})

const router = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/articles/:id', name: 'article-detail', component: { template: '<div />' } },
      { path: '/projects', component: { template: '<div />' } },
    ],
  })

function stubViewport(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      // md 斷點交給參數決定；hover 一律當作有滑鼠
      matches: query === '(min-width: 768px)' ? desktop : true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

const mountPanel = async (dto: GraphDto, route: GraphPathDto | null = null) => {
  const r = router()
  const wrapper = mount(KnowledgeGraphPanel, {
    props: { dto, loading: false, loadError: null, route },
    global: { plugins: [r] },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router: r }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
  // jsdom 沒有版面，畫布寬度固定給 1000px
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('KnowledgeGraphPanel 桌機與手機的分流', () => {
  it('它應該在桌機寬度、資料有座標時畫 SVG 網路圖，不掛力導向畫布', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())

    expect(wrapper.find('.canvas').exists()).toBe(false)
    expect(wrapper.find('svg').exists()).toBe(true)
    expect(wrapper.findAll('.disc')).toHaveLength(4)
  })

  // 舊後端（沒有 layout、節點沒有 x／y）與後端從來沒排好過版面（layout 為 null）：退回原本的畫布
  it.each([
    ['舊後端：沒有 layout 也沒有座標', (d: GraphDto) => ({ nodes: d.nodes.map(withoutCoords), edges: d.edges })],
    ['layout 是 null、座標都是 null', (d: GraphDto) => ({ ...d, layout: null, nodes: d.nodes.map((n) => ({ ...n, x: null, y: null })) })],
    ['有 layout 但所有座標都是 null', (d: GraphDto) => ({ ...d, nodes: d.nodes.map((n) => ({ ...n, x: null, y: null })) })],
  ])('它應該在%s時退回原本的力導向畫布', async (name, change) => {
    stubViewport(true)
    const { wrapper } = await mountPanel(change(withLayout()))

    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.find('.canvas').exists()).toBe(true)
    expect(wrapper.find('.canvas').attributes('data-layout')).toBe('layered')
  })

  it('它應該在手機寬度（md 以下）一律畫原本的力導向畫布，就算資料有座標', async () => {
    stubViewport(false)
    const { wrapper } = await mountPanel(withLayout())

    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.find('.canvas').exists()).toBe(true)
  })
})

describe('HomeGraphMap（首頁桌機版網路圖）', () => {
  it('它應該把後端外框（四邊加留白）當 viewBox、座標只平移不改，依畫布寬度等比縮放、最高 600px', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const svg = wrapper.find('svg')
    const w = 200 + 2 * P
    const h = 150 + 2 * P

    expect(svg.attributes('viewBox')).toBe(`0 0 ${w} ${h}`)
    // 寬度吃滿（1000 / w）會讓高度超過 600，改由高度決定：600 / h
    const s = 600 / h
    expect(1000 / w).toBeGreaterThan(s)
    expect(Number(svg.attributes('width'))).toBeCloseTo(w * s)
    expect(Number(svg.attributes('height'))).toBeCloseTo(600)
    const tech = wrapper.find('[data-node-id="technique-1"] .disc')
    expect([Number(tech.attributes('cx')) - P, Number(tech.attributes('cy')) - P]).toEqual([50, 50])
  })

  it('它應該只畫有座標的節點與兩端都在圖上的邊，「關於」的線中間有圈', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())

    expect(wrapper.find('[data-node-id="documentation-5"]').exists()).toBe(false)
    expect(wrapper.findAll('.edge')).toHaveLength(2)
    expect(wrapper.findAll('.about-mark')).toHaveLength(1)
  })

  it('它應該在圖例列出畫出來的數量、「關於」與近 30 天新收錄', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const legend = wrapper.text().replace(/\s+/g, '')

    expect(legend).toContain('文件2')
    expect(legend).toContain('技術1')
    expect(legend).toContain('實作1')
    expect(legend).toContain('直接關係2')
    expect(legend).toContain('關於')
    expect(legend).toContain('近30天新收錄節點1、關係1')
    expect(wrapper.findAll('.new-ring')).toHaveLength(1)
  })

  it('它應該把新收錄的關係畫成另一種顏色的線，跟亮起（強調色）分開', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const newEdge = wrapper.find('line.edge.is-new')

    expect(wrapper.findAll('line.edge.is-new')).toHaveLength(1)
    expect(newEdge.attributes('data-edge-key')).toBe('implementation-2|technique-1')
    // 新收錄的線畫在一般的線上面（DOM 順序在後）
    const keys = wrapper.findAll('line.edge').map((l) => l.attributes('data-edge-key'))
    expect(keys.at(-1)).toBe('implementation-2|technique-1')
    // 它是「關於」的線，中點的圈也一起換色
    expect(wrapper.find('.about-mark').classes()).toContain('is-new')
  })

  it('它應該在節點的說明與讀出列寫出連著幾條新收錄的關係', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const project = wrapper.find('a[data-node-id="implementation-2"]')

    expect(project.attributes('aria-label')).toBe(
      '實作：名稱 implementation-2，共 1 條直接關係，其中 1 條近 30 天新收錄，看這個專案',
    )
    await project.trigger('focus')
    expect(wrapper.find('[aria-live="polite"]').text().replace(/\s+/g, '')).toBe(
      '實作·名稱implementation-2共1條直接關係，其中1條近30天新收錄看這個專案→',
    )
  })

  it('它應該讓有頁面的節點本身是連結，技術沒有頁面所以是按鈕', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())

    const article = wrapper.find('a[data-node-id="documentation-3"]')
    expect(article.attributes('href')).toBe('/articles/3')
    expect(article.attributes('aria-label')).toBe('文章：名稱 documentation-3，近 30 天新收錄，共 1 條直接關係，閱讀這篇文章')
    expect(wrapper.find('a[data-node-id="implementation-2"]').attributes('href')).toBe('/projects?implementation=2')
    const external = wrapper.find('a[data-node-id="documentation-4"]')
    expect(external.attributes('href')).toBe('https://example.com/docs')
    expect(external.attributes('target')).toBe('_blank')
    expect(external.attributes('rel')).toBe('noopener noreferrer')

    const tech = wrapper.find('[data-node-id="technique-1"]')
    expect(tech.element.tagName.toLowerCase()).toBe('g')
    expect(tech.attributes('role')).toBe('button')
    expect(tech.attributes('href')).toBeUndefined()
  })

  it('它應該在點技術節點時固定選取、淡化沒關聯的，再點一次取消', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const tech = wrapper.find('[data-node-id="technique-1"]')

    await tech.trigger('click')
    expect(tech.attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('svg').classes()).toContain('has-focus')
    expect(wrapper.find('[data-node-id="documentation-4"]').classes()).not.toContain('is-nb')
    expect(wrapper.find('[data-node-id="documentation-3"]').classes()).toContain('is-nb')
    expect(wrapper.findAll('.edge.is-hot')).toHaveLength(2)
    expect(wrapper.find('[aria-live="polite"]').text().replace(/\s+/g, '')).toBe('技術·名稱technique-1共2條直接關係，其中1條近30天新收錄')

    await tech.trigger('click')
    expect(tech.attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('svg').classes()).not.toContain('has-focus')
  })

  it.each([
    ['Enter', 'Enter'],
    ['空白鍵', ' '],
  ])('它應該讓技術節點按 %s 切換固定選取', async (name, key) => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const tech = wrapper.find('[data-node-id="technique-1"]')

    await tech.trigger('keydown', { key })
    expect(tech.attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('svg').classes()).toContain('has-focus')

    await tech.trigger('keydown', { key })
    expect(tech.attributes('aria-pressed')).toBe('false')
  })

  it('它應該在鍵盤聚焦節點時在讀出列寫出它，失焦時清掉', async () => {
    stubViewport(true)
    const { wrapper } = await mountPanel(withLayout())
    const article = wrapper.find('a[data-node-id="documentation-3"]')

    await article.trigger('focus')
    const readout = wrapper.find('[aria-live="polite"]').text().replace(/\s+/g, '')
    expect(readout).toBe('文章·名稱documentation-3近30天新收錄共1條直接關係閱讀這篇文章→')

    await article.trigger('blur')
    expect(wrapper.find('[aria-live="polite"]').text()).toBe('')
  })

  it('它應該讓站內節點的一般點擊交給 router 換頁', async () => {
    stubViewport(true)
    const { wrapper, router } = await mountPanel(withLayout())

    await wrapper.find('a[data-node-id="implementation-2"]').trigger('click', { button: 0 })
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/projects?implementation=2')
  })

  it('它應該在沒有聚焦時亮起路線卡那一條，但不淡化其他節點', async () => {
    stubViewport(true)
    const route: GraphPathDto = {
      found: true,
      nodes: [
        { id: 'documentation-3', type: 'documentation', label: 'd' },
        { id: 'technique-1', type: 'technique', label: 't' },
      ],
      edges: [
        {
          source: 'documentation-3',
          target: 'technique-1',
          predicate: 'about',
          label: null,
          relation_id: null,
          storedDirection: 'forward',
          hasDefinedReverse: true,
        },
      ],
    }
    const { wrapper } = await mountPanel(withLayout(), route)
    const svg = wrapper.find('svg')

    expect(svg.classes()).toContain('has-route')
    expect(svg.classes()).not.toContain('has-focus')
    expect(wrapper.find('[data-node-id="documentation-3"]').classes()).toContain('is-route')
    expect(wrapper.find('[data-node-id="implementation-2"]').classes()).not.toContain('is-route')
    expect(wrapper.findAll('.edge.is-hot')).toHaveLength(1)
    expect(wrapper.text()).toContain('目前路線')

    // 聚焦別的節點時路線讓開
    await wrapper.find('a[data-node-id="implementation-2"]').trigger('focus')
    expect(svg.classes()).not.toContain('has-route')
    expect(svg.classes()).toContain('has-focus')
  })
})
