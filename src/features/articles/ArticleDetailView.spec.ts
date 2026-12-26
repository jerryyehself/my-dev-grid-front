import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import ArticleDetailView from './ArticleDetailView.vue'
import { STICKY_TOP_PX } from '@/layouts/stickyOffset'
import { pageTitleOverride } from '@/siteMeta'
import { ApiHttpError } from '@/api/client'
import type { ArticleDto } from '@/api/articles'
import { resolveType } from '@/test/cssTokens'
import mindmapFixture from './mindmap/articleMindmapFixture.json'
import { loadArticleMindmap } from './mindmap/articleMindmapSource'

function article(id: number, title: string, creationDate: string, body = `${title} 的內文`): ArticleDto {
  return {
    id,
    type: 3,
    title,
    body,
    status: 1,
    creation_date: creationDate,
    created_at: null,
    updated_at: null,
    scope: null,
    techniques: [],
    implementations: [],
  }
}

// API 依 title 排序回傳，順序跟日期不一致：日期由新到舊應該是 B（11 月）、C（10 月）、A（9 月）
const LIST = [
  article(1, 'A 舊文', '2026-09-01'),
  article(2, 'B 新文', '2026-11-01'),
  article(3, 'C 中間', '2026-10-01', '## 小節\n\n內文'),
]

const fetchArticleOrDemo = vi.fn()
vi.mock('@/api/articles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/articles')>()),
  fetchArticleOrDemo: (id: number) => fetchArticleOrDemo(id),
  fetchArticlesOrDemo: () => Promise.resolve({ articles: LIST, loadError: null }),
}))

const Stub = { template: '<div />' }

async function mountAt(id: number) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/articles', name: 'articles', component: Stub },
      { path: '/articles/:id', name: 'article-detail', component: ArticleDetailView },
      { path: '/articles/:id/edit', name: 'article-editor', component: Stub },
    ],
  })
  router.push(`/articles/${id}`)
  await router.isReady()
  const wrapper = mount(ArticleDetailView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('ArticleDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    fetchArticleOrDemo.mockReset()
  })

  it('它應該讓上一篇是日期較早的、下一篇是日期較晚的（跟文章列表同一個日期排序）', async () => {
    fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: null })
    const wrapper = await mountAt(3)
    const prev = wrapper.findAll('a').find((a) => a.text().includes('PREV'))!
    const next = wrapper.findAll('a').find((a) => a.text().includes('NEXT'))!

    // 日期 A（09-01）、C（10-01）、B（11-01）：C 的上一篇是 A（較早），下一篇是 B（較晚）
    expect(prev.attributes('href')).toBe('/articles/1')
    expect(next.attributes('href')).toBe('/articles/2')
  })

  it('它應該讓最舊的一篇只有下一篇、沒有上一篇', async () => {
    fetchArticleOrDemo.mockResolvedValue({ article: LIST[0], loadError: null })
    const wrapper = await mountAt(1)
    const links = wrapper.findAll('a').map((a) => a.text())

    expect(links.some((t) => t.includes('PREV'))).toBe(false)
    expect(wrapper.findAll('a').find((a) => a.text().includes('NEXT'))!.attributes('href')).toBe('/articles/3')
  })

  it('它應該讓邊欄用共用的 STICKY_TOP_PX 當 sticky 的 top', async () => {
    fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: null })
    const wrapper = await mountAt(3)
    const sidebar = wrapper.find('.min-\\[1240px\\]\\:sticky')

    expect((sidebar.element as HTMLElement).style.top).toBe(`${STICKY_TOP_PX}px`)
  })

  it('它應該把正文欄寬限制在 40em，段落是 16px／行高 28px', async () => {
    fetchArticleOrDemo.mockResolvedValue({
      article: article(4, 'D 排版', '2026-08-01', '段落一\n\n- 清單項目'),
      loadError: null,
    })
    const wrapper = await mountAt(4)

    expect(wrapper.find('.max-w-\\[40em\\]').exists()).toBe(true)
    expect(wrapper.find('.max-w-prose').exists()).toBe(false)
    for (const el of [wrapper.find('.max-w-\\[40em\\] p'), wrapper.find('.max-w-\\[40em\\] li')]) {
      expect(resolveType(el.classes())).toMatchObject({ size: 16, leading: 28 })
      expect(el.classes()).not.toContain('leading-[1.6]')
    }
  })

  it('它應該把文章標題設成 36／48，二級標題 24／36，段距 24', async () => {
    fetchArticleOrDemo.mockResolvedValue({
      article: article(4, 'D 排版', '2026-08-01', '段落一\n\n## 小節\n\n段落二\n\n### 小小節'),
      loadError: null,
    })
    const wrapper = await mountAt(4)

    expect(resolveType(wrapper.find('h1').classes())).toMatchObject({ size: 36, leading: 48 })
    // 二級標題在頁面裡是 h3（h1 是文章標題），三級標題 16 加粗
    const [h2, h3] = wrapper.findAll('.max-w-\\[40em\\] h3[id]')
    expect(resolveType(h2!.classes())).toMatchObject({ size: 24, leading: 36 })
    expect(resolveType(h3!.classes()).size).toBe(16)
    expect(h3!.classes()).toContain('font-bold')
    for (const p of wrapper.findAll('.max-w-\\[40em\\] p').filter((p) => p.text().startsWith('段落'))) {
      expect(resolveType(p.classes()).marginBottom).toBe(24)
    }
  })

  it('它應該把文末註釋清單設成 14／24', async () => {
    fetchArticleOrDemo.mockResolvedValue({
      article: article(4, 'D 有註腳', '2026-08-01', '內文[^1]\n\n[^1]: 註釋內容'),
      loadError: null,
    })
    const wrapper = await mountAt(4)

    const list = wrapper.find('section ol')
    expect(resolveType(list.classes())).toMatchObject({ size: 14, leading: 24 })
    expect(list.classes()).not.toContain('leading-[1.5]')
  })

  it('它應該把日期與分類設成標籤 13／20，字距不超過 0.05em（不再是 11px、0.24em）', async () => {
    fetchArticleOrDemo.mockResolvedValue({
      article: {
        ...article(4, 'D 標籤', '2026-08-01', '內文'),
        techniques: [{ id: 1, title: 'Vue', relation_id: 1 }],
      },
      loadError: null,
    })
    const wrapper = await mountAt(4)

    const label = wrapper.findAll('div').find((d) => d.text().includes('Vue') && d.text().includes('2026-08-01') && d.classes().includes('uppercase'))!
    const t = resolveType(label.classes())
    expect([t.size, t.leading]).toEqual([13, 20])
    expect(parseFloat(t.tracking!)).toBeLessThanOrEqual(0.05)
    expect(label.classes().join(' ')).not.toContain('tracking-[0.24em]')
    expect(label.classes()).not.toContain('text-[11px]')
  })

  it('它應該把註腳渲染成註釋清單，並收起的目錄（窄螢幕用）與左欄目錄指向同一組標題', async () => {
    fetchArticleOrDemo.mockResolvedValue({
      article: article(4, 'D 有註腳', '2026-08-01', '## 小節\n\n內文[^1]\n\n[^1]: 註釋內容'),
      loadError: null,
    })
    const wrapper = await mountAt(4)

    expect(wrapper.find('section h3').text()).toBe('註釋')
    expect(wrapper.find('button[data-fn-number="1"]').exists()).toBe(true)
    // 目錄有兩份：≥1240px 的左欄、較窄時正文上方的 <details>；內容必須一樣
    const hrefs = (root: ReturnType<typeof wrapper.findAll>) => root.map((a) => a.attributes('href'))
    expect(hrefs(wrapper.findAll('details a'))).toEqual(['#小節'])
    expect(hrefs(wrapper.findAll('.min-\\[1240px\\]\\:sticky a'))).toEqual(['#小節'])
    expect(wrapper.find('details summary').text()).toContain('1 節')
  })

  describe('版面順序（DOM 順序要等於畫面順序）', () => {
    const withProjects = (id: number) => ({
      ...article(id, 'E 有專案', '2026-08-02', '## 小節\n\n內文'),
      implementations: [{ id: 7, title: '專案甲', relation_id: 1 }],
    })
    const before = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

    it('它應該讓左欄（目錄、相關專案）在正文前面，正文在窄版的相關專案前面', async () => {
      fetchArticleOrDemo.mockResolvedValue({ article: withProjects(5), loadError: null })
      const wrapper = await mountAt(5)
      const root = wrapper.element as HTMLElement
      const left = root.querySelector('.min-\\[1240px\\]\\:sticky')!
      const body = root.querySelector('.markdown-body')!
      const narrowRelated = root.querySelector('.min-\\[1240px\\]\\:hidden:not(details)')!

      // 目錄連結（≥1240px 時鍵盤焦點會經過）在正文的第一個可聚焦元素前面
      expect(before(left.querySelector('a')!, body)).toBe(true)
      expect(left.textContent).toContain('Related Projects')
      expect(before(body, narrowRelated)).toBe(true)
      expect(narrowRelated.textContent).toContain('專案甲')
      // 左欄不再用 order 換位置
      expect(left.className).not.toContain('order-first')
    })

    it('它應該讓左欄只在 ≥1240px 顯示、窄版的相關專案只在 <1240px 顯示，兩邊的斷點沒有縫隙也不重疊', async () => {
      fetchArticleOrDemo.mockResolvedValue({ article: withProjects(5), loadError: null })
      const wrapper = await mountAt(5)
      const root = wrapper.element as HTMLElement
      const left = root.querySelector('.min-\\[1240px\\]\\:sticky')!
      const narrowRelated = root.querySelector('.min-\\[1240px\\]\\:hidden:not(details)')!

      // 同一個 1240：左欄在 <1240 隱藏（max-[1240px] 編成 width < 1240px，1240 本身不隱藏），
      // 窄版相關專案在 ≥1240 隱藏（min-[1240px] 編成 width >= 1240px）
      expect(left.classList.contains('max-[1240px]:hidden')).toBe(true)
      expect(narrowRelated.classList.contains('min-[1240px]:hidden')).toBe(true)
      // 不能殘留 1239 這種差一的斷點（width < 1239px 會在 1239 留一像素的縫）
      expect(root.querySelectorAll('[class*="1239"]')).toHaveLength(0)
    })

    it('它應該在沒有相關專案時兩處都不畫相關專案', async () => {
      fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: null })
      const wrapper = await mountAt(3)
      expect(wrapper.text()).not.toContain('Related Projects')
    })
  })

  it('它應該讓日期不再套用 opacity-60', async () => {
    fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: null })
    const wrapper = await mountAt(3)
    const date = wrapper.findAll('span').find((s) => s.text() === '2026-10-01')!

    expect(date.classes()).not.toContain('opacity-60')
  })

  it('它應該在找不到文章時顯示訊息，並附上回文章列表的連結', async () => {
    fetchArticleOrDemo.mockRejectedValue(new ApiHttpError(404, '/api/documentations/999'))
    const wrapper = await mountAt(999)

    expect(wrapper.text()).toContain('找不到這篇文章')
    expect(wrapper.find('a[href="/articles"]').exists()).toBe(true)
  })

  // 404（文章真的不存在）跟 5xx／斷線（伺服器出問題）是兩回事：以前全顯示「找不到這篇文章」，
  // 把「系統壞了」說成「文章不存在」
  describe('找不到 vs 載入失敗', () => {
    it('它應該在 404 時說找不到，不出現載入失敗與重新載入', async () => {
      fetchArticleOrDemo.mockRejectedValue(new ApiHttpError(404, '/documentations/999'))
      const wrapper = await mountAt(999)

      expect(wrapper.text()).toContain('找不到這篇文章')
      expect(wrapper.text()).not.toContain('暫時載不到')
      expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
    })

    it.each([
      { label: '500', error: new ApiHttpError(500, '/documentations/999'), detail: '伺服器錯誤（500）' },
      { label: '503', error: new ApiHttpError(503, '/documentations/999'), detail: '伺服器錯誤（503）' },
      { label: '斷線', error: new TypeError('Failed to fetch'), detail: '連不上網路' },
      { label: '非 404 的 4xx（例如 403）', error: new ApiHttpError(403, '/documentations/999'), detail: '請求失敗（403）' },
    ])('它應該在 $label 時顯示載入失敗與重新載入，不說找不到', async ({ error, detail }) => {
      fetchArticleOrDemo.mockRejectedValue(error)
      const wrapper = await mountAt(999)

      expect(wrapper.text()).not.toContain('找不到這篇文章')
      expect(wrapper.get('[role="alert"]').text()).toContain('這篇文章暫時載不到')
      expect(wrapper.get('[data-test="load-failed-detail"]').text()).toBe(detail)
      expect(wrapper.find('a[href="/articles"]').exists()).toBe(true)
    })

    it('它應該在內部 Error 時照樣顯示載入失敗面板（不是空白頁），沒有細節小字、不露原始訊息', async () => {
      fetchArticleOrDemo.mockRejectedValue(new Error('找不到 post（0030）分類，文章沒有地方掛'))
      const wrapper = await mountAt(999)

      expect(wrapper.get('[role="alert"]').text()).toContain('這篇文章暫時載不到')
      expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('post（0030）')
      expect(wrapper.text()).not.toContain('找不到這篇文章')
      expect(wrapper.findAll('button').some((b) => b.text() === '重新載入')).toBe(true)
    })

    it('它應該在示範文章頂替、失敗原因是空字串時仍顯示文章與提示框（空字串不等於沒有失敗）', async () => {
      fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: '' })
      const wrapper = await mountAt(3)

      expect(wrapper.find('h1').text()).toBe('C 中間')
      expect(wrapper.get('[role="alert"]').text()).toContain('以下是示範資料，不是最新內容。')
      expect(wrapper.find('[data-test="load-failed-detail"]').exists()).toBe(false)
    })

    it('它應該在按重新載入時重打一次，成功就顯示文章', async () => {
      fetchArticleOrDemo.mockRejectedValueOnce(new ApiHttpError(500, '/documentations/3'))
      fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: null })
      const wrapper = await mountAt(3)
      expect(wrapper.text()).toContain('這篇文章暫時載不到')

      await wrapper.findAll('button').find((b) => b.text() === '重新載入')!.trigger('click')
      await flushPromises()

      expect(fetchArticleOrDemo).toHaveBeenCalledTimes(2)
      expect(wrapper.find('h1').text()).toBe('C 中間')
      expect(wrapper.text()).not.toContain('暫時載不到')
    })

    it('它應該在有示範文章頂替時照舊顯示文章，上方加提示框', async () => {
      fetchArticleOrDemo.mockResolvedValue({ article: LIST[2], loadError: '伺服器錯誤（500）' })
      const wrapper = await mountAt(3)

      expect(wrapper.find('h1').text()).toBe('C 中間')
      expect(wrapper.get('[role="alert"]').text()).toContain('以下是示範資料，不是最新內容。')
    })
  })

  // 元件在文章之間重用：較早發出、較晚回來的請求不能蓋掉目前這篇
  describe('請求重疊（換文章、重試）', () => {
    function deferred<T>() {
      let resolve!: (v: T) => void
      let reject!: (e: unknown) => void
      const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    async function mountAndSwitch(from: number, to: number) {
      const a = deferred<{ article: ArticleDto; loadError: string | null }>()
      const b = deferred<{ article: ArticleDto; loadError: string | null }>()
      fetchArticleOrDemo.mockImplementation((id: number) => (id === from ? a.promise : b.promise))
      const wrapper = await mountAt(from) // 第一次請求還沒回來
      await wrapper.vm.$router.push(`/articles/${to}`)
      await flushPromises()
      return { wrapper, a, b }
    }

    it('它應該在新文章先回來、舊文章晚到時，維持顯示新文章', async () => {
      const { wrapper, a, b } = await mountAndSwitch(1, 2)

      b.resolve({ article: LIST[1]!, loadError: null })
      await flushPromises()
      expect(wrapper.find('h1').text()).toBe('B 新文')

      a.resolve({ article: LIST[0]!, loadError: null })
      await flushPromises()
      expect(wrapper.find('h1').text()).toBe('B 新文')
    })

    it('它應該在新文章先回來、舊請求晚到的失敗，不蓋掉新文章也不跳出載入失敗', async () => {
      const { wrapper, a, b } = await mountAndSwitch(1, 2)

      b.resolve({ article: LIST[1]!, loadError: null })
      await flushPromises()
      a.reject(new ApiHttpError(500, '/documentations/1'))
      await flushPromises()

      expect(wrapper.find('h1').text()).toBe('B 新文')
      expect(wrapper.text()).not.toContain('暫時載不到')
    })

    it('它應該在新文章先失敗、舊文章晚到時，不讓舊文章蓋掉新文章的失敗畫面', async () => {
      const { wrapper, a, b } = await mountAndSwitch(1, 2)

      b.reject(new ApiHttpError(500, '/documentations/2'))
      await flushPromises()
      a.resolve({ article: LIST[0]!, loadError: null })
      await flushPromises()

      expect(wrapper.text()).toContain('這篇文章暫時載不到')
      expect(wrapper.find('h1').exists()).toBe(false)
    })

    it('它應該在舊文章先回來時照樣不顯示（已經換到別篇）', async () => {
      const { wrapper, a, b } = await mountAndSwitch(1, 2)

      a.resolve({ article: LIST[0]!, loadError: null })
      await flushPromises()
      expect(wrapper.find('h1').exists()).toBe(false)

      b.resolve({ article: LIST[1]!, loadError: null })
      await flushPromises()
      expect(wrapper.find('h1').text()).toBe('B 新文')
    })

    it('它應該在舊文章晚到的 404 時，不把新文章換成找不到', async () => {
      const { wrapper, a, b } = await mountAndSwitch(1, 2)

      b.resolve({ article: LIST[1]!, loadError: null })
      await flushPromises()
      a.reject(new ApiHttpError(404, '/documentations/1'))
      await flushPromises()

      expect(wrapper.find('h1').text()).toBe('B 新文')
      expect(wrapper.text()).not.toContain('找不到這篇文章')
    })
  })

  it('它應該只在內文顯示第一段一次，標題下面不再重複', async () => {
    const body = '這是第一段摘要。\n\n## 小節\n\n後面的內容'
    fetchArticleOrDemo.mockResolvedValue({ article: { ...LIST[2], body }, loadError: null })
    const wrapper = await mountAt(3)

    expect(wrapper.text().split('這是第一段摘要。')).toHaveLength(2)
  })

  describe('署名', () => {
    const BYLINE = '由 Claude 撰寫，Jerry Yeh 發想並審定'

    it('它應該在每篇文章的結尾顯示署名一次，在正文與註釋後面、上一篇／下一篇前面', async () => {
      fetchArticleOrDemo.mockResolvedValue({
        article: article(3, 'C 中間', '2026-10-01', '內文[^1]\n\n[^1]: 註釋內容'),
        loadError: null,
      })
      const wrapper = await mountAt(3)

      expect(wrapper.text().split(BYLINE)).toHaveLength(2)
      const byline = wrapper.findAll('p').find((p) => p.text() === BYLINE)!
      expect(byline.classes()).toContain('text-sm')
      // DOM 順序：註釋清單 → 署名 → 上一篇／下一篇
      const html = wrapper.html()
      expect(html.indexOf('註釋內容')).toBeLessThan(html.indexOf(BYLINE))
      expect(html.indexOf(BYLINE)).toBeLessThan(html.indexOf('PREV'))
    })

    it('它應該在沒有上一篇、下一篇、註腳的文章也顯示署名', async () => {
      fetchArticleOrDemo.mockResolvedValue({
        article: article(2, 'B 新文', '2026-11-01', '單純的內文'),
        loadError: null,
      })
      const wrapper = await mountAt(2)

      expect(wrapper.text()).toContain(BYLINE)
    })

    it('它應該在找不到文章時不顯示署名', async () => {
      fetchArticleOrDemo.mockRejectedValue(new ApiHttpError(404, '/api/documentations/999'))
      const wrapper = await mountAt(999)

      expect(wrapper.text()).not.toContain(BYLINE)
    })
  })
})

describe('ArticleDetailView 的文章心智圖', () => {
  const MINDMAP_ID = mindmapFixture.article_id
  const BODY = '導言第一段。\n\n## 資料條件 {#s1}\n\n內文。\n\n## 採用的設計 {#s2}\n\n內文。'

  beforeEach(async () => {
    setActivePinia(createPinia())
    fetchArticleOrDemo.mockReset()
    // 先把心智圖的資料載好，掛上去後等得到
    await loadArticleMindmap(MINDMAP_ID)
  })

  // 面板是延遲載入的元件，第一次載入要轉譯一串檔案，機器忙的時候會超過一秒。先在這裡載完，不算在測試的時限裡
  beforeAll(() => import('./mindmap/ArticleMindmapPanel.vue'), 60_000)

  async function mountWith(id: number) {
    fetchArticleOrDemo.mockResolvedValue({ article: article(id, '心智圖那篇', '2026-09-02', BODY), loadError: null })
    const wrapper = await mountAt(id)
    // 等到所有動態 import 都結束，不猜要等多久；之後那一輪讓面板畫出已經載好的資料
    await vi.dynamicImportSettled()
    await flushPromises()
    return wrapper
  }

  it('它應該在有心智圖的文章，把心智圖放在導言後面、第一個二級標題前面', async () => {
    const wrapper = await mountWith(MINDMAP_ID)
    const html = wrapper.html()
    const lead = html.indexOf('導言第一段')
    const map = html.indexOf('id="article-mindmap-heading"')
    const firstH2 = html.indexOf('id="s1"')
    expect(lead).toBeGreaterThan(-1)
    expect(map).toBeGreaterThan(lead)
    expect(firstH2).toBeGreaterThan(map)
  })

  it('它應該在文章換成新編號之後照樣畫心智圖', async () => {
    const wrapper = await mountWith(MINDMAP_ID + 11)
    expect(wrapper.find('#article-mindmap-heading').exists()).toBe(true)
  })

  it('它應該讓心智圖的出處連到內文標題的錨點', async () => {
    const wrapper = await mountWith(MINDMAP_ID)
    await wrapper.get('[data-node-id="n1"][role="button"]').trigger('click')
    expect(wrapper.get('[role="dialog"] a[href^="#"]').attributes('href')).toBe('#s1')
    expect(wrapper.find('[id="s1"]').exists()).toBe(true)
  })

  it('它應該在沒有心智圖的文章完全不畫', async () => {
    const wrapper = await mountWith(MINDMAP_ID + 1)
    expect(wrapper.find('#article-mindmap-heading').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('文章心智圖')
  })
})

describe('ArticleDetailView 的舊編號網址', () => {
  const Page = { template: '<router-view />' }
  let wrapper: VueWrapper | undefined
  afterEach(() => wrapper?.unmount())

  beforeEach(() => {
    setActivePinia(createPinia())
    fetchArticleOrDemo.mockReset()
  })

  /** 從文章清單點進 path，跟使用者一樣留下上一頁 */
  async function openFromList(path: string) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/articles', name: 'articles', component: Stub },
        { path: '/articles/:id', name: 'article-detail', component: ArticleDetailView },
        { path: '/articles/:id/edit', name: 'article-editor', component: Stub },
        { path: '/projects', name: 'projects', component: () => lazyProjects.promise },
      ],
    })
    await router.push('/articles')
    wrapper = mount(Page, { global: { plugins: [router] } })
    await router.push(path)
    await flushPromises()
    return { router, wrapper }
  }

  let lazyProjects: { promise: Promise<typeof Stub>; resolve: (c: typeof Stub) => void }
  beforeEach(() => {
    let resolve!: (c: typeof Stub) => void
    lazyProjects = { promise: new Promise((r) => (resolve = r)), resolve: (c) => resolve(c) }
  })

  const respond = (id: number) => ({ article: article(id, `第 ${id} 篇`, '2026-09-02', '## 小節\n\n內文'), loadError: null })

  const OLD_IDS = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]
  it.each([
    ...OLD_IDS.map((id) => [id, id + 11]), // 搬過之後
    ...OLD_IDS.map((id) => [id + 11, id]), // 還沒搬、或搬了又退回
  ])('它應該把 /articles/%i 換成 /articles/%i，留著查詢參數與 #段落，文章只抓一次', async (requested, current) => {
    fetchArticleOrDemo.mockImplementation(async () => respond(current))
    const { router, wrapper } = await openFromList(`/articles/${requested}?from=about#小節`)

    expect(router.currentRoute.value).toMatchObject({
      path: `/articles/${current}`,
      query: { from: 'about' },
      hash: '#小節',
    })
    expect(wrapper.find('h1').text()).toBe(`第 ${current} 篇`)
    expect(fetchArticleOrDemo.mock.calls).toEqual([[requested]])
  })

  it('它應該在按上一頁時回到文章清單，不會停在舊編號', async () => {
    fetchArticleOrDemo.mockImplementation(async () => respond(25))
    const { router } = await openFromList('/articles/14')
    router.back()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/articles')
  })

  it('它應該在換完網址之後才顯示文章，分頁標題不會被換頁清掉', async () => {
    fetchArticleOrDemo.mockImplementation(async () => respond(25))
    const { router, wrapper } = await openFromList('/articles')
    const shownBefore: boolean[] = []
    router.afterEach((to) => {
      if (to.path === '/articles/25') shownBefore.push(wrapper.find('h1').exists())
    })
    await router.push('/articles/14')
    await flushPromises()
    expect(shownBefore).toEqual([false])
    expect(pageTitleOverride.value).toBe('第 25 篇')
  })

  it('它應該在編號本來就是目前的時不動網址', async () => {
    fetchArticleOrDemo.mockImplementation(async () => respond(25))
    const { router } = await openFromList('/articles')
    const replace = vi.spyOn(router, 'replace')
    await router.push('/articles/25')
    await flushPromises()
    expect(replace).not.toHaveBeenCalled()
  })

  it('它應該在換過網址之後，換到另一篇時照常重抓', async () => {
    fetchArticleOrDemo.mockImplementation(async (id: number) => respond(id < 23 ? id + 11 : id))
    const { router, wrapper } = await openFromList('/articles/14')
    await router.push('/articles/27')
    await flushPromises()
    expect(wrapper.find('h1').text()).toBe('第 27 篇')
    expect(fetchArticleOrDemo.mock.calls).toEqual([[14], [27]])
  })

  it('它應該在換到別篇之後才等到舊編號的回應時，網址與內容都留在新的那一篇', async () => {
    let answer!: (v: ReturnType<typeof respond>) => void
    fetchArticleOrDemo.mockImplementation((id: number) =>
      id === 14 ? new Promise((r) => (answer = r)) : Promise.resolve(respond(id)),
    )
    const { router, wrapper } = await openFromList('/articles/14')
    await router.push('/articles/27#小節')
    await flushPromises()
    answer(respond(25))
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/articles/27#小節')
    expect(wrapper.find('h1').text()).toBe('第 27 篇')
  })

  it('它應該在文章回來之前已經換到別頁時，不把人拉回來', async () => {
    let answer!: (v: ReturnType<typeof respond>) => void
    fetchArticleOrDemo.mockReturnValue(new Promise((r) => (answer = r)))
    const { router } = await openFromList('/articles/14')
    await router.push('/articles')
    answer(respond(25))
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/articles')
  })

  it('它應該在使用者已經點了別頁、那一頁還在下載時，不蓋掉那次換頁', async () => {
    let answer!: (v: ReturnType<typeof respond>) => void
    fetchArticleOrDemo.mockReturnValue(new Promise((r) => (answer = r)))
    const { router } = await openFromList('/articles/14')
    const leaving = router.push('/projects')
    await flushPromises()
    answer(respond(25))
    await flushPromises()
    lazyProjects.resolve(Stub)
    await leaving
    expect(router.currentRoute.value.fullPath).toBe('/projects')
  })
})
