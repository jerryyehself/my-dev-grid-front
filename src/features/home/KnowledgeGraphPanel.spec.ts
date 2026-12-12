import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { GraphDto, GraphNodeDto } from '@/api/graph'
import graphDemoFixture from '@/data/graphDemoFixture.json'
import KnowledgeGraphPanel from './KnowledgeGraphPanel.vue'
import { KIND_GLYPH } from './homeKindGlyph'

const CX = 500
const CY = 500
const at = (r: number, deg: number) => ({
  x: CX + r * Math.sin((deg * Math.PI) / 180),
  y: CY - r * Math.cos((deg * Math.PI) / 180),
})
const node = (id: string, pos: { x: number | null; y: number | null }, extra: Partial<GraphNodeDto> = {}): GraphNodeDto => ({
  id,
  type: id.split('-')[0] as GraphNodeDto['type'],
  label: `名稱 ${id}`,
  created_at: null,
  subtype: null,
  url: null,
  active: true,
  ...pos,
  ...extra,
})
const edge = (source: string, target: string) => ({ source, target, predicate: 'uses', label: null, relation_id: null })

const withLayout = (): GraphDto => ({
  nodes: [
    node('implementation-1', at(100, 0)),
    node('implementation-2', at(100, 180)),
    node('technique-1', at(200, 90)),
    node('technique-2', at(200, 270)),
    node('documentation-3', at(300, 45), { subtype: 'post' }),
    node('documentation-4', at(300, 225), { subtype: 'sourcesite', url: 'https://example.com/docs' }),
    // 引用文件：後端給 null，首頁不畫
    node('documentation-5', { x: null, y: null }, { subtype: 'sourcesite', url: 'https://example.com/cite' }),
  ],
  edges: [
    edge('implementation-1', 'technique-1'),
    edge('implementation-2', 'technique-2'),
    edge('documentation-3', 'technique-1'),
    edge('documentation-4', 'technique-2'),
    edge('documentation-3', 'implementation-1'),
    edge('documentation-5', 'technique-1'),
  ],
  layout: {
    width: 640,
    height: 640,
    center: { x: CX, y: CY },
    rings: [
      { key: 'hub', r: 100 },
      { key: 'middle', r: 200 },
      { key: 'outer', r: 300 },
    ],
  },
})

const router = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/articles/:id', name: 'article-detail', component: { template: '<div />' } },
      { path: '/projects', component: { template: '<div />' } },
      { path: '/graph', name: 'graph', component: { template: '<div />' } },
    ],
  })

let wrappers: VueWrapper[] = []
const mountPanel = async (dto: GraphDto | null, extra: { loading?: boolean; loadError?: string | null } = {}) => {
  const r = router()
  const wrapper = mount(KnowledgeGraphPanel, {
    props: { dto, loading: extra.loading ?? false, loadError: extra.loadError ?? null },
    global: { plugins: [r] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  return { wrapper, router: r }
}
const setWidth = (w: number) => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(w)
const NODE_COUNT = 6

beforeEach(() => setWidth(390))
afterEach(() => {
  wrappers.forEach((w) => w.unmount())
  wrappers = []
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('首頁網路圖：同心圓、只能看', () => {
  it('它應該用同一張圖畫手機寬度（390px）：三圈、沒有圈名、畫得出來的節點與邊', async () => {
    const { wrapper } = await mountPanel(withLayout())

    expect(wrapper.find('svg').attributes('viewBox')).toMatch(/^0 0 390 (390|389\.\d+|390\.\d+)$/)
    expect(wrapper.findAll('.orbit')).toHaveLength(3)
    // 圈上不標名字，圖裡的文字只有節點名稱
    expect(wrapper.findAll('.ring-label')).toHaveLength(0)
    expect(wrapper.findAll('svg text').every((t) => t.classes().includes('node-label'))).toBe(true)
    expect(wrapper.findAll('.node')).toHaveLength(NODE_COUNT)
    expect(wrapper.findAll('.edge')).toHaveLength(5)
    // 手機寬度也畫節點名稱（照優先序擺，擺不下的不畫），不是只在桌機
    expect(wrapper.findAll('.node-label').length).toBeGreaterThan(0)
  })

  it('它應該在桌機寬度畫朝外的節點名稱，viewBox 跟著容器寬度（最高 800）', async () => {
    setWidth(1120)
    const { wrapper } = await mountPanel(withLayout())

    expect(wrapper.find('svg').attributes('viewBox')).toMatch(/^0 0 800 \d+(\.\d+)?$/)
    expect(wrapper.findAll('.node-label')).toHaveLength(NODE_COUNT)
  })

  it('它應該圖下面只有一行類別說明：只寫文件、技術、實作，配跟行為模式同一組的圖示，顏色照節點', async () => {
    const { wrapper } = await mountPanel(withLayout())
    const legend = wrapper.findAll('p').find((p) => p.find('[data-legend-kind]').exists())!
    expect(legend.text().replace(/\s+/g, '')).toBe('文件技術實作')
    expect(wrapper.text()).not.toContain('節點顏色代表類別')
    const items = legend.findAll('[data-legend-kind]')
    expect(items.map((i) => i.attributes('data-legend-kind'))).toEqual(['documentation', 'technique', 'implementation'])
    // 圖示是線條圖（跟行為模式圖裡的同一組路徑），線的顏色用節點同一份 token
    expect(items.map((i) => i.find('svg').attributes('style'))).toEqual([
      expect.stringContaining('var(--node-doc)'),
      expect.stringContaining('var(--node-tech)'),
      expect.stringContaining('var(--node-impl)'),
    ])
    expect(items.map((i) => i.find('path').attributes('d'))).toEqual([
      KIND_GLYPH.documentation,
      KIND_GLYPH.technique,
      KIND_GLYPH.implementation,
    ])
    // 圖示不報讀，只念類別名稱
    expect(items.every((i) => i.find('svg').attributes('aria-hidden') === 'true')).toBe(true)
    // 節點的顏色用同一份 token，只靠顏色分類別
    expect(wrapper.find('.disc-documentation').exists()).toBe(true)
  })

  it('它應該沒有縮放控制、顯示設定、閱讀方式面板、彈窗與外框', async () => {
    setWidth(1120)
    const { wrapper } = await mountPanel(withLayout())

    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/顯示設定|間接關聯|新收錄|縮放|\?/)
    // 圖本身沒有框、底色、陰影
    expect(wrapper.find('svg').html()).not.toMatch(/border|shadow|rounded/)
  })

  it('它應該沒有座標的引用文件不畫', async () => {
    const { wrapper } = await mountPanel(withLayout())
    expect(wrapper.find('[data-node-id="documentation-5"]').exists()).toBe(false)
  })

  it('它應該在載入中顯示載入區塊、不畫圖', async () => {
    const { wrapper } = await mountPanel(null, { loading: true })
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.text()).toContain('圖譜載入中')
  })
})

describe('首頁網路圖：沒有版面時', () => {
  // 載入成功、但後端沒排好版面（loadError 是 null）：一句說明，有原因、有怎麼辦
  it.each([
    ['layout 是 null', (d: GraphDto) => (d.layout = null)],
    ['舊後端沒有 layout', (d: GraphDto) => delete d.layout],
    ['沒有圈', (d: GraphDto) => (d.layout!.rings = [])],
  ])('它應該在%s、沒有載入錯誤時不畫圖、只顯示一句說明、沒有錯誤提示框', async (caseName, mutate) => {
    const d = withLayout()
    mutate(d)
    const { wrapper } = await mountPanel(d)
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('知識網路圖暫時無法顯示：版面還沒排好，過一會兒重新整理再試一次。')
  })

  // 載入失敗的真實組合：fetchGraphOrDemo 退回的示範資料快照沒有 layout，loadError 是 describeLoadError() 的白話句。
  // 站主決定：卡片文字簡單直接、不寫原因那行灰字，標題與說明不重複
  it.each([['伺服器錯誤（500）'], ['連不上網路'], ['']])(
    '它應該在載入失敗（%s）退回示範資料快照（沒有 layout）時用面板樣式的失敗卡片：簡單的標題與說明、沒有原因灰字、不說示範資料',
    async (loadError) => {
      expect((graphDemoFixture as GraphDto).layout).toBeUndefined()
      const { wrapper } = await mountPanel(graphDemoFixture as GraphDto, { loadError })

      expect(wrapper.find('svg').exists()).toBe(false)
      expect(wrapper.findAll('[role="alert"]')).toHaveLength(1)
      const alert = wrapper.get('[role="alert"]')
      expect(alert.findAll('p').map((p) => p.text())).toEqual(['知識網路圖載入失敗', '請稍後再按重新載入。'])
      expect(alert.get('button').text()).toBe('重新載入')
      // 原因不顯示在畫面上（console 裡有）
      expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain(loadError || '伺服器')
      expect(wrapper.text()).not.toContain('以下是示範資料')
      expect(wrapper.text()).not.toContain('暫時無法顯示')
      expect(wrapper.text()).not.toContain('暫時載不到')
    },
  )

  it('它應該在 dto 是 null 時也不壞', async () => {
    const { wrapper } = await mountPanel(null)
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.text()).toContain('暫時無法顯示')
  })

  it('它應該在 dto 是 null 又有載入錯誤時也用同一張失敗卡片', async () => {
    const { wrapper } = await mountPanel(null, { loadError: '連不上網路' })
    expect(wrapper.get('[role="alert"]').text()).toContain('知識網路圖載入失敗')
    expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
  })
})

describe('首頁網路圖：點節點', () => {
  const readout = (w: VueWrapper) => w.find('p[aria-live]').text()
  const click = async (w: VueWrapper, id: string) => {
    await w.find(`[data-node-id="${id}"]`).trigger('click')
  }

  it('它應該點一個文章節點時寫出類別與名稱、給站內連結，圖上只留它、鄰居與碰到它的線', async () => {
    const { wrapper } = await mountPanel(withLayout())
    await click(wrapper, 'documentation-3')

    expect(readout(wrapper)).toContain('文章 · 名稱 documentation-3')
    const a = wrapper.find('p[aria-live] a')
    expect(a.text()).toBe('閱讀這篇文章 →')
    expect(a.attributes('href')).toBe('/articles/3')
    // documentation-3 連到 technique-1 與 implementation-1
    expect(wrapper.findAll('.node').map((n) => n.attributes('data-node-id')).sort()).toEqual([
      'documentation-3',
      'implementation-1',
      'technique-1',
    ])
    expect(wrapper.findAll('.edge')).toHaveLength(2)
    expect(wrapper.find('.node.is-selected').attributes('data-node-id')).toBe('documentation-3')
    // 圈還在，仍然沒有圈名
    expect(wrapper.findAll('.orbit')).toHaveLength(3)
    expect(wrapper.findAll('.ring-label')).toHaveLength(0)
  })

  it('它應該把沒關聯的節點拿掉，不是淡化：沒有 opacity 的樣式或 class', async () => {
    const { wrapper } = await mountPanel(withLayout())
    await click(wrapper, 'documentation-3')
    expect(wrapper.find('[data-node-id="implementation-2"]').exists()).toBe(false)
    expect(wrapper.html()).not.toMatch(/opacity|dim|transition/)
  })

  it('它應該官方文件節點給外部連結（新分頁、noopener）', async () => {
    const { wrapper } = await mountPanel(withLayout())
    await click(wrapper, 'documentation-4')
    expect(readout(wrapper)).toContain('官方文件 · 名稱 documentation-4')
    const a = wrapper.find('p[aria-live] a')
    expect(a.attributes('href')).toBe('https://example.com/docs')
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toContain('noopener')
  })

  it('它應該實作節點連到專案頁、技術節點只有名稱沒有連結', async () => {
    const { wrapper } = await mountPanel(withLayout())
    await click(wrapper, 'implementation-1')
    expect(wrapper.find('p[aria-live] a').attributes('href')).toBe('/projects?implementation=1')
    await click(wrapper, 'implementation-1')
    await click(wrapper, 'technique-2')
    expect(readout(wrapper)).toContain('技術 · 名稱 technique-2')
    // 技術節點站上沒有自己的頁面，讀出列只有「在圖譜中看 →」這一個連結
    const links = wrapper.findAll('p[aria-live] a')
    expect(links.map((l) => l.text())).toEqual(['在圖譜中看 →'])
  })

  describe('「在圖譜中看」', () => {
    const graphLink = (w: VueWrapper) => w.find('[data-test="readout-graph-link"]')

    it('它應該沒選節點時不出現', async () => {
      const { wrapper } = await mountPanel(withLayout())
      expect(graphLink(wrapper).exists()).toBe(false)
    })

    it.each([
      ['技術', 'technique-2', []],
      ['文章', 'documentation-3', ['閱讀這篇文章 →']],
      ['官方文件', 'documentation-4', ['前往原始網站 ↗']],
      ['實作', 'implementation-1', ['看這個實作 →']],
    ])('它應該在選到%s（%s）時指向 /graph?focus=<id>，並保留原本的連結', async (kindName, id, existing) => {
      const { wrapper } = await mountPanel(withLayout())
      await click(wrapper, id)

      expect(graphLink(wrapper).text(), kindName).toBe('在圖譜中看 →')
      expect(graphLink(wrapper).attributes('href')).toBe(`/graph?focus=${id}`)
      expect(wrapper.findAll('p[aria-live] a').map((l) => l.text())).toEqual([...existing, '在圖譜中看 →'])
    })

    it('它應該點下去以後真的導到 /graph?focus=<id>', async () => {
      const { wrapper, router: r } = await mountPanel(withLayout())
      await r.push('/')
      await click(wrapper, 'technique-1')
      await graphLink(wrapper).trigger('click')
      await flushPromises()

      expect(r.currentRoute.value.path).toBe('/graph')
      expect(r.currentRoute.value.query).toEqual({ focus: 'technique-1' })
    })

    it('它應該只靠鍵盤就走得到：Enter 選節點，Tab 停的下一個是連結（節點只有一個 Tab 停靠點）', async () => {
      const { wrapper } = await mountPanel(withLayout())
      await wrapper.find('[data-node-id="technique-1"]').trigger('keydown', { key: 'Enter' })

      expect(wrapper.find('.node.is-selected').attributes('data-node-id')).toBe('technique-1')
      // 圖裡的節點只有一個 tabindex=0，其餘 -1；讀出列的連結是原生 <a>，沒有 tabindex 就在 Tab 順序裡
      const tabbable = wrapper.findAll('[tabindex="0"]')
      expect(tabbable.length).toBeLessThanOrEqual(1)
      expect(graphLink(wrapper).attributes('tabindex')).toBeUndefined()
      expect(graphLink(wrapper).element.tagName).toBe('A')
      // 連結在圖的 DOM 順序之後
      const all = Array.from(wrapper.element.querySelectorAll('[data-node-id], [data-test="readout-graph-link"]'))
      expect(all[all.length - 1]).toBe(graphLink(wrapper).element)
    })
  })

  it('它應該再點同一個節點、點空白處、按 Esc 都回到完整的圖', async () => {
    const { wrapper } = await mountPanel(withLayout())

    await click(wrapper, 'technique-1')
    expect(wrapper.findAll('.node').length).toBeLessThan(NODE_COUNT)
    await click(wrapper, 'technique-1')
    expect(wrapper.findAll('.node')).toHaveLength(NODE_COUNT)
    expect(readout(wrapper)).toBe('')

    await click(wrapper, 'technique-1')
    await wrapper.find('[role="region"]').trigger('click')
    expect(wrapper.findAll('.node')).toHaveLength(NODE_COUNT)

    await click(wrapper, 'technique-1')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.findAll('.node')).toHaveLength(NODE_COUNT)
    expect(readout(wrapper)).toBe('')
  })

  it('它應該在 Esc 以外的鍵、沒有選取時按 Esc 都不動', async () => {
    const { wrapper } = await mountPanel(withLayout())
    await click(wrapper, 'technique-1')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()
    expect(wrapper.findAll('.node').length).toBeLessThan(NODE_COUNT)
    await click(wrapper, 'technique-1')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.findAll('.node')).toHaveLength(NODE_COUNT)
  })

  it('它應該在桌機寬度選取後只留被選的那幾個節點的名稱', async () => {
    setWidth(1120)
    const { wrapper } = await mountPanel(withLayout())
    await click(wrapper, 'documentation-3')
    expect(wrapper.findAll('.node-label')).toHaveLength(3)
  })

  // 兩個外圈節點相隔 2 度、名稱會撞在一起：連結多的先標，另一個的名稱被略過
  const crowded = (): GraphDto => {
    const d = withLayout()
    d.nodes.push(node('technique-8', at(300, 80)), node('technique-9', at(300, 82)))
    d.edges.push(edge('technique-8', 'implementation-1'), edge('technique-8', 'implementation-2'), edge('technique-9', 'technique-1'))
    return d
  }
  const hasLabel = (w: VueWrapper, id: string) => w.find(`[data-label-for="${id}"]`).exists()

  it('它應該滑鼠滑過的節點一定有名稱，離開後回到原本擺好的名稱', async () => {
    setWidth(1120)
    const { wrapper } = await mountPanel(crowded())
    expect(hasLabel(wrapper, 'technique-8')).toBe(true)
    expect(hasLabel(wrapper, 'technique-9')).toBe(false)

    const n = wrapper.find('[data-node-id="technique-9"]')
    await n.trigger('pointerenter', { pointerType: 'mouse' })
    expect(hasLabel(wrapper, 'technique-9')).toBe(true)
    await n.trigger('pointerleave', { pointerType: 'mouse' })
    expect(hasLabel(wrapper, 'technique-9')).toBe(false)
    // 滑過不改選取、不出現讀出列
    expect(readout(wrapper)).toBe('')
  })

  it('它應該觸控（pointerType 是 touch 或 pen）時不當成滑過，不會卡著強制畫名稱', async () => {
    setWidth(1120)
    const { wrapper } = await mountPanel(crowded())
    const n = wrapper.find('[data-node-id="technique-9"]')
    for (const pointerType of ['touch', 'pen', '']) {
      await n.trigger('pointerenter', { pointerType })
      expect(hasLabel(wrapper, 'technique-9')).toBe(false)
    }
  })

  it('它應該聚焦的節點一定有名稱，失焦後回到原本擺好的名稱', async () => {
    setWidth(1120)
    const { wrapper } = await mountPanel(crowded())
    const n = wrapper.find('[data-node-id="technique-9"]')
    await n.trigger('focus')
    expect(hasLabel(wrapper, 'technique-9')).toBe(true)
    await n.trigger('blur')
    expect(hasLabel(wrapper, 'technique-9')).toBe(false)
  })

  describe('點擊範圍：24px、重疊處挑最近的', () => {
    const centre = (w: VueWrapper, id: string) => {
      const c = w.find(`[data-node-id="${id}"] .disc`)
      return { x: Number(c.attributes('cx')), y: Number(c.attributes('cy')) }
    }
    // VTU 的 trigger 設不了 detail（滑鼠點擊 detail 是 1、鍵盤與程式觸發是 0），直接送 MouseEvent
    const clickAt = async (w: VueWrapper, id: string, pos: { x: number; y: number } | null, detail = 1) => {
      const el = w.get(`[data-node-id="${id}"]`).element
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail, clientX: pos?.x ?? 0, clientY: pos?.y ?? 0 }))
      await flushPromises()
    }
    it('它應該每個節點有直徑 24px 的看不見的點擊範圍，不改節點本身的大小', async () => {
      const { wrapper } = await mountPanel(withLayout())
      for (const g of wrapper.findAll('.node')) {
        expect(Number(g.get('.hit').attributes('r'))).toBeGreaterThanOrEqual(12)
        expect(g.get('.hit').attributes('fill')).toBeUndefined() // 透明靠 CSS
      }
      expect(Number(wrapper.get('.disc').attributes('r'))).toBeLessThan(8)
    })

    it('它應該點擊範圍重疊時交給圓心離點擊位置最近的節點，不是 DOM 裡最上面那個', async () => {
      setWidth(1120)
      const { wrapper } = await mountPanel(crowded())
      const a = centre(wrapper, 'technique-8')
      const b = centre(wrapper, 'technique-9')
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(12)
      // 瀏覽器把點擊交給 technique-8 的 g（上面那個），座標卻貼著 technique-9
      await clickAt(wrapper, 'technique-8', b)
      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('technique-9')
      // 取消後，點 technique-9 的範圍裡貼著 technique-8 的位置，選到的是 technique-8
      await clickAt(wrapper, 'technique-9', b)
      expect(wrapper.find('.node.is-selected').exists()).toBe(false)
      await clickAt(wrapper, 'technique-9', a)
      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('technique-8')
    })

    it('它應該在點擊座標離所有節點都超過範圍，或沒有座標（鍵盤、程式觸發）時照事件落在哪個節點算', async () => {
      setWidth(1120)
      const { wrapper } = await mountPanel(crowded())
      const b = centre(wrapper, 'technique-9')
      // 沒有 detail：跟鍵盤 Enter 一樣，不重新挑
      await clickAt(wrapper, 'technique-8', b, 0)
      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('technique-8')
      await clickAt(wrapper, 'technique-8', b, 0)
      expect(wrapper.find('.node.is-selected').exists()).toBe(false)
      // 座標離兩個都很遠：算落在哪個節點的 g
      await clickAt(wrapper, 'technique-8', { x: 5, y: 5 })
      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('technique-8')
    })

    it('它應該鍵盤選取不受影響：Enter 選自己', async () => {
      setWidth(1120)
      const { wrapper } = await mountPanel(crowded())
      await wrapper.get('[data-node-id="technique-9"]').trigger('keydown', { key: 'Enter' })
      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('technique-9')
    })
  })

  it('它應該移掉元件後不再聽 Esc', async () => {
    const { wrapper } = await mountPanel(withLayout())
    const spy = vi.spyOn(document, 'removeEventListener')
    wrapper.unmount()
    expect(spy).toHaveBeenCalledWith('keydown', expect.any(Function))
    wrappers = []
  })
})

describe('首頁網路圖：鍵盤', () => {
  it('它應該只有一個節點在 Tab 順序裡，其他用方向鍵走訪', async () => {
    const { wrapper } = await mountPanel(withLayout())
    const stops = wrapper.findAll('.node').filter((n) => n.attributes('tabindex') === '0')
    expect(stops).toHaveLength(1)
    expect(wrapper.findAll('.node').every((n) => n.attributes('role') === 'button')).toBe(true)

    const first = stops[0]!
    await first.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    const active = document.activeElement as HTMLElement
    expect(active.getAttribute('data-node-id')).toBe('implementation-2')
    expect(active.getAttribute('tabindex')).toBe('0')
    await wrapper.find('[data-node-id="implementation-2"]').trigger('keydown', { key: 'ArrowLeft' })
    await flushPromises()
    expect((document.activeElement as HTMLElement).getAttribute('data-node-id')).toBe('implementation-1')
    await wrapper.find('[data-node-id="implementation-1"]').trigger('keydown', { key: 'End' })
    await flushPromises()
    expect((document.activeElement as HTMLElement).getAttribute('data-node-id')).toBe('documentation-4')
    await wrapper.find('[data-node-id="documentation-4"]').trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect((document.activeElement as HTMLElement).getAttribute('data-node-id')).toBe('implementation-1')
  })

  it('它應該 Enter 與空白鍵選取、再按取消', async () => {
    const { wrapper } = await mountPanel(withLayout())
    const n = () => wrapper.find('[data-node-id="technique-1"]')
    await n().trigger('keydown', { key: 'Enter' })
    expect(n().attributes('aria-pressed')).toBe('true')
    await n().trigger('keydown', { key: ' ' })
    expect(n().attributes('aria-pressed')).toBe('false')
  })

  it('它應該在選取後方向鍵只在留下的節點之間走', async () => {
    const { wrapper } = await mountPanel(withLayout())
    await wrapper.find('[data-node-id="documentation-3"]').trigger('click')
    // 留下 implementation-1、technique-1、documentation-3
    await wrapper.find('[data-node-id="documentation-3"]').trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect((document.activeElement as HTMLElement).getAttribute('data-node-id')).toBe('implementation-1')
  })

  describe('點了不相鄰的節點、原本聚焦的節點被拿掉時', () => {
    const centre = (w: VueWrapper, id: string) => {
      const c = w.get(`[data-node-id="${id}"] .disc`)
      return { x: Number(c.attributes('cx')), y: Number(c.attributes('cy')) }
    }
    // 瀏覽器把點擊交給 from 的 g（焦點也跟著過去），座標卻貼著 to，所以實際選到的是 to
    const clickFocused = async (w: VueWrapper, from: string, to: string) => {
      const fromEl = w.get(`[data-node-id="${from}"]`).element as SVGGElement
      fromEl.focus()
      const pos = centre(w, to)
      fromEl.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: pos.x, clientY: pos.y }))
      await flushPromises()
    }

    it('它應該讓焦點留在剛點的節點上，不是掉到 body', async () => {
      const { wrapper } = await mountPanel(withLayout())
      // implementation-2 與 documentation-3 不相鄰：選了 documentation-3 之後 implementation-2 會被拿掉
      await clickFocused(wrapper, 'implementation-2', 'documentation-3')

      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('documentation-3')
      expect(wrapper.find('[data-node-id="implementation-2"]').exists()).toBe(false)
      expect(document.activeElement).not.toBe(document.body)
      expect((document.activeElement as HTMLElement).getAttribute('data-node-id')).toBe('documentation-3')
    })

    it('它應該在焦點節點還在（相鄰）時不搶焦點', async () => {
      const { wrapper } = await mountPanel(withLayout())
      // implementation-1 與 documentation-3 相鄰：選了 documentation-3 之後 implementation-1 還在
      await clickFocused(wrapper, 'implementation-1', 'documentation-3')

      expect(wrapper.find('[data-node-id="implementation-1"]').exists()).toBe(true)
      expect((document.activeElement as HTMLElement).getAttribute('data-node-id')).toBe('implementation-1')
    })

    it('它應該在焦點不在圖裡時（觸控、點圖外的東西後）不動焦點，取消選取後也不留下聚焦高亮', async () => {
      const outside = document.createElement('button')
      document.body.append(outside)
      const { wrapper } = await mountPanel(withLayout())
      outside.focus()
      const pos = centre(wrapper, 'technique-2')
      const el = wrapper.get('[data-node-id="technique-2"]').element
      const click = async () => {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: pos.x, clientY: pos.y }))
        await flushPromises()
      }
      await click()
      expect(wrapper.get('.node.is-selected').attributes('data-node-id')).toBe('technique-2')
      expect(document.activeElement).toBe(outside)

      // 再點一次取消選取：節點全部回來，焦點還在原處（沒有節點被塞進聚焦狀態）
      await click()
      expect(wrapper.find('.node.is-selected').exists()).toBe(false)
      expect(document.activeElement).toBe(outside)
      outside.remove()
    })
  })

  it('它應該給每個節點含類別與名稱的無障礙名稱', async () => {
    const { wrapper } = await mountPanel(withLayout())
    expect(wrapper.find('[data-node-id="documentation-4"]').attributes('aria-label')).toBe('官方文件：名稱 documentation-4')
  })
})

// 從 develop 併進來的載入失敗提示測試（錯誤狀態頁），改用這裡的 mountPanel
describe('KnowledgeGraphPanel 的載入失敗提示', () => {
  it('它應該在 loadError 是 null 時不顯示提示框', async () => {
    const { wrapper } = await mountPanel(withLayout(), { loadError: null })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  // 目前出錯時退回的快照沒有 layout（見上面），這是快照哪天補上版面時的情形：照畫，上面留「示範資料」提示框
  it('它應該在 loadError 有白話原因時顯示提示框與細節小字', async () => {
    const { wrapper } = await mountPanel(withLayout(), { loadError: '伺服器錯誤（500）' })

    expect(wrapper.get('[role="alert"]').text()).toContain('以下是示範資料')
    expect(wrapper.get('[data-test="load-failed-detail"]').text()).toBe('伺服器錯誤（500）')
  })

  // 空字串＝有失敗但沒有白話細節可講（describeLoadError 對內部 Error 回空字串），不等於沒有失敗
  it('它應該在 loadError 是空字串時仍顯示提示框，只是沒有細節小字', async () => {
    const { wrapper } = await mountPanel(withLayout(), { loadError: '' })

    expect(wrapper.get('[role="alert"]').text()).toContain('以下是示範資料')
    expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
  })
})
