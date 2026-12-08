import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { GraphDto } from '@/api/graph'
import HomeBehaviorPanel from './HomeBehaviorPanel.vue'
import prodFixture from './homeBehaviorShapesProdFixture.json'
import devFixture from './homeBehaviorShapesDevFixture.json'

// 延伸應用、常用技術用正式站的資料，整理資料用 develop 的引文資料（S1 的 fixture）
const prod = () => structuredClone(prodFixture) as unknown as GraphDto
const dev = () => structuredClone(devFixture) as unknown as GraphDto

const router = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/articles/:id', name: 'article-detail', component: { template: '<div />' } },
      { path: '/projects', component: { template: '<div />' } },
    ],
  })

let wrappers: VueWrapper[] = []
async function mountShapes(props: { dto: GraphDto | null; loading?: boolean; loadError?: string | null }) {
  const wrapper = mount(HomeBehaviorPanel, {
    props: { dto: props.dto, loading: props.loading ?? false, loadError: props.loadError ?? null },
    global: { plugins: [router()] },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}

/** 打開一個「實例」：jsdom 會在 open 改變後非同步發 toggle 事件，這裡直接補發，不等 */
async function openInstance(w: VueWrapper, key: string) {
  const details = w.find(`[data-shape="${key}"] details`)
  ;(details.element as HTMLDetailsElement).open = true
  await details.trigger('toggle')
  await flushPromises()
  return w.find(`[data-shape="${key}"]`)
}

/** 計數的寫法：阿拉伯數字或中文數字，後面接量詞（篇、個、條、種、項、則、筆、次）。名稱裡的數字（Vite 8、html5）不算 */
const COUNT = /(\d+|[一二兩三四五六七八九十百]+)\s*(篇|個|條|種|項|則|筆|次)/

/** 畫面文字與所有 aria-label（報讀名稱） */
function visibleAndAccessibleText(w: VueWrapper): string[] {
  return [w.text(), ...w.findAll('[aria-label]').map((el) => el.attributes('aria-label') as string)]
}

beforeEach(() => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1072))
afterEach(() => {
  wrappers.forEach((w) => w.unmount())
  wrappers = []
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('HomeBehaviorPanel：每種路徑一個標題、一張抽象圖、一個收合的實例', () => {
  it('它應該依序畫延伸應用、常用技術（正式站資料），名稱是 H3，沒有說明句與副標', async () => {
    const w = await mountShapes({ dto: prod() })
    expect(w.findAll('h3').map((h) => h.text())).toEqual(['延伸應用', '常用技術'])
    // 每種只有：H3、抽象圖、details；沒有說明句（p 只會是實例圖的讀出列，收合時還沒畫）
    for (const block of w.findAll('[data-shape]')) {
      expect(block.findAll('p')).toHaveLength(0)
      expect(block.findAll('svg')).toHaveLength(1)
      expect(block.find('details').attributes('open')).toBeUndefined()
    }
  })

  it('它應該在整理資料的資料裡畫整理資料（develop 的引文資料）', async () => {
    const w = await mountShapes({ dto: dev() })
    expect(w.findAll('h3').map((h) => h.text())).toEqual(['整理資料'])
  })

  it('它應該讓抽象圖不能點：沒有 role="button"、沒有 tabindex，整張圖是一張有名稱的圖', async () => {
    const w = await mountShapes({ dto: prod() })
    const svg = w.find('[data-shape="diverge"] svg')
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toBe(
      '延伸應用的路徑：文件：文章 → 技術：框架；文件：文章 → 技術：語言；文件：文章 → 技術：套件工具；技術：框架 → 實作；技術：語言 → 實作；技術：套件工具 → 實作',
    )
    expect(svg.findAll('[role="button"]')).toHaveLength(0)
    expect(svg.findAll('[tabindex]')).toHaveLength(0)
    // 抽象圖只有次分類，圓後面疊一個空心圓表示「一類」
    expect(svg.findAll('.stack')).toHaveLength(5)
    // 點了也不會標出路
    await svg.find('.node').trigger('click')
    expect(svg.classes()).not.toContain('is-pinned')
  })

  it('它應該讓 summary 只寫「實例」，報讀名稱帶實例名', async () => {
    const w = await mountShapes({ dto: prod() })
    const summaries = w.findAll('summary')
    expect(summaries.map((s) => s.text())).toEqual(['實例', '實例'])
    expect(summaries.map((s) => s.attributes('aria-label'))).toEqual([
      '實例：〈前端建置工具與部署概念問答整理〉',
      '實例：都談 Vue 的文章',
    ])
    const imp = await mountShapes({ dto: dev() })
    expect(imp.find('summary').attributes('aria-label')).toBe('實例：〈前端建置工具與部署概念問答整理〉')
  })

  it('它應該在畫面文字與報讀名稱裡都沒有數量（收合與展開都一樣）；名稱本身帶數字的照常顯示', async () => {
    for (const dto of [prod(), dev()]) {
      // 名稱本身帶數字的真實資料（例如「Vite 8 公告」「html5-qrcode」）不算數量，照常顯示
      const post = dto.nodes.find((n) => n.type === 'documentation' && n.subtype === 'post' && n.active)!
      post.label = 'Vite 8 公告'
      const w = await mountShapes({ dto })
      for (const t of visibleAndAccessibleText(w)) expect(t).not.toMatch(COUNT)
      for (const block of w.findAll('[data-shape]')) await openInstance(w, block.attributes('data-shape')!)
      for (const t of visibleAndAccessibleText(w)) expect(t).not.toMatch(COUNT)
      for (const t of w.findAll('svg text')) expect(t.text()).not.toMatch(COUNT)
    }
  })

  it('它應該讓「數量」的檢查擋得住計數、放得過名稱裡的數字', () => {
    for (const t of ['3 篇文章', '26 個來源', '兩篇文章都談 Vue', '十二個實作', '共 4 條', '2種']) expect(t).toMatch(COUNT)
    for (const t of ['Vite 8 公告', 'html5-qrcode', 'Vue 3', 'Nuxt 3', 'isbn3', '實例：都談 Vue 的文章']) expect(t).not.toMatch(COUNT)
  })

  it('它應該收合時不畫實例圖，展開才畫真名，收起來再拿掉', async () => {
    const w = await mountShapes({ dto: prod() })
    expect(w.find('[data-shape="diverge"] details svg').exists()).toBe(false)
    const block = await openInstance(w, 'diverge')
    const svg = block.find('details svg')
    expect(svg.attributes('role')).toBe('group')
    expect(svg.attributes('aria-label')).toBe('實例：〈前端建置工具與部署概念問答整理〉')
    expect(svg.findAll('[role="button"]').map((b) => b.attributes('aria-label'))).toContain('文章：前端建置工具與部署概念問答整理')
    expect(svg.text()).toContain('github-pages')
    expect(svg.text()).toContain('沒有實作使用')

    const details = block.find('details')
    ;(details.element as HTMLDetailsElement).open = false
    await details.trigger('toggle')
    expect(w.find('[data-shape="diverge"] details svg').exists()).toBe(false)
  })
})

describe('HomeBehaviorPanel：載入中、載入失敗、資料不夠', () => {
  it('它應該在載入中只放佔位框，不畫圖', async () => {
    const w = await mountShapes({ dto: null, loading: true })
    expect(w.find('[data-loading-placeholder]').exists()).toBe(true)
    expect(w.find('h3').exists()).toBe(false)
  })

  it('它應該在載入失敗時只放一句話，不拿退回的示範資料來畫', async () => {
    const w = await mountShapes({ dto: prod(), loadError: '資料載入失敗：GET /graph 回傳 HTTP 500' })
    expect(w.text()).toBe('資料暫時取不到，過一會兒再試一次。')
    expect(w.find('svg').exists()).toBe(false)
  })

  it('它應該在三種都不到門檻時放一句話（不寫數字）；資料是 null 也一樣', async () => {
    const few = prod()
    // 只留一篇文章：三種都不成立
    const keep = few.nodes.find((n) => n.type === 'documentation' && n.subtype === 'post')!.id
    few.nodes = few.nodes.filter((n) => n.type !== 'documentation' || n.id === keep)
    for (const dto of [few, null, { nodes: [], edges: [] } as GraphDto]) {
      const w = await mountShapes({ dto })
      expect(w.text()).toBe('目前還沒有出現在多篇文章的路徑。')
      expect(w.find('h3').exists()).toBe(false)
    }
  })

  it('它應該只畫到門檻的那幾種：正式站資料沒有引文，整理資料那張不出現', async () => {
    const w = await mountShapes({ dto: prod() })
    expect(w.find('[data-shape="import"]').exists()).toBe(false)
    expect(w.text()).not.toContain('目前還沒有')
  })
})
