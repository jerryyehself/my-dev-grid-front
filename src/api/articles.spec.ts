import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  fetchArticleOrDemo,
  fetchArticlesOrDemo,
  fetchPostArticle,
  sortArticlesByDateDesc,
  withTechniqueLabels,
  type ArticleDto,
} from './articles'
import articlesDemoFixture from '@/data/articlesDemoFixture.json'

const mockFetch = vi.fn()

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

// fetchArticles() 先查 /scopes 才打 /documentations；這裡依 URL 回應，讓失敗只落在 /documentations
function mockDocumentations(respond: () => unknown) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.includes('/scopes')) {
      return jsonResponse({ data: [{ id: 3, name: 'post', full_call_number: '0030' }] })
    }
    return respond()
  })
}

const demoId = (articlesDemoFixture as { id: number }[])[0]!.id

describe('fetchArticlesOrDemo', () => {
  it('它應該在成功時回傳真實資料且 loadError 為 null', async () => {
    mockDocumentations(async () => jsonResponse({ data: [] }))
    const result = await fetchArticlesOrDemo()
    expect(result.loadError).toBeNull()
    expect(result.articles).toEqual([])
  })

  it('它應該在網路錯誤時退回填充內容並回報 loadError', async () => {
    mockDocumentations(async () => {
      throw new TypeError('Failed to fetch')
    })
    const result = await fetchArticlesOrDemo()
    expect(result.loadError).toBe('連不上網路')
    expect(result.articles).toEqual(articlesDemoFixture)
  })

  it('它應該在 HTTP 500 時退回填充內容並回報 loadError', async () => {
    mockDocumentations(async () => jsonResponse({ message: 'Server Error' }, 500))
    const result = await fetchArticlesOrDemo()
    expect(result.loadError).toBe('伺服器錯誤（500）')
    expect(result.articles).toEqual(articlesDemoFixture)
  })
})

// fetchArticleOrDemo() 先查 /scopes（確認是不是 post）才讀單篇；依 URL 回應，讓失敗只落在 /documentations/:id
function mockArticle(respond: () => unknown) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.includes('/scopes')) {
      return jsonResponse({
        data: [
          { id: 3, name: 'post', full_call_number: '0030' },
          { id: 1, name: 'sourcesite', full_call_number: '0010' },
        ],
      })
    }
    return respond()
  })
}

describe('fetchArticleOrDemo', () => {
  it('它應該在成功時回傳真實文章且 loadError 為 null', async () => {
    const real = { id: demoId, type: 3, title: 'real', techniques: [], implementations: [] }
    mockArticle(async () => jsonResponse(real))
    const result = await fetchArticleOrDemo(demoId)
    expect(result.loadError).toBeNull()
    expect(result.article).toEqual(real)
  })

  it('它應該在文件不是 post 時回報不存在，即使 demo 有同 id 也不拿填充文章頂替', async () => {
    // 官方文件網站（0010）這類 Documentation 用網址手打進來，不能當文章畫
    mockArticle(async () => jsonResponse({ id: demoId, type: 1, title: 'Vue 官方文件', techniques: [], implementations: [] }))
    await expect(fetchArticleOrDemo(demoId)).rejects.toMatchObject({ status: 404 })
    // 近似的錯誤型別：type 為 null 或不在 scopes 裡的 id，一樣不是 post
    mockArticle(async () => jsonResponse({ id: demoId, type: null, title: 'x', techniques: [], implementations: [] }))
    await expect(fetchArticleOrDemo(demoId)).rejects.toMatchObject({ status: 404 })
    mockArticle(async () => jsonResponse({ id: demoId, type: 99, title: 'x', techniques: [], implementations: [] }))
    await expect(fetchArticleOrDemo(demoId)).rejects.toMatchObject({ status: 404 })
  })

  it('它應該在網路錯誤時退回同 id 的填充文章並回報 loadError', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const result = await fetchArticleOrDemo(demoId)
    expect(result.loadError).toBe('連不上網路')
    expect(result.article.id).toBe(demoId)
  })

  it('它應該在 HTTP 500 時退回同 id 的填充文章並回報 loadError', async () => {
    mockArticle(async () => jsonResponse({}, 500))
    const result = await fetchArticleOrDemo(demoId)
    expect(result.loadError).toBe('伺服器錯誤（500）')
    expect(result.article.id).toBe(demoId)
  })

  it('它應該在 HTTP 404 時回報不存在，即使 demo 有同 id 也不拿填充文章頂替', async () => {
    mockArticle(async () => jsonResponse({ message: 'Not Found' }, 404))
    await expect(fetchArticleOrDemo(demoId)).rejects.toMatchObject({ status: 404 })
  })

  it('它應該在發生錯誤且 demo 清單沒有這個 id 時照樣丟錯', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetchArticleOrDemo(999999)).rejects.toThrow()
  })

  // 分類端點（/scopes）出的問題不是「這篇文章不存在」：文章頁只用狀態碼 404 判斷找不到，
  // 所以分類端點的 404 不能原樣變成文章的 404
  describe('分類查詢（/scopes）失敗', () => {
    const realArticle = { id: demoId, type: 3, title: 'real', techniques: [], implementations: [] }

    // 分類 id 查一次就快取在模組裡（postScopeIdOnce）；要讓 /scopes 失敗得重載模組，不然吃到前面測試的快取
    let fetchOrDemo: typeof fetchArticleOrDemo
    let fetchPost: typeof fetchPostArticle
    beforeEach(async () => {
      vi.resetModules()
      ;({ fetchArticleOrDemo: fetchOrDemo, fetchPostArticle: fetchPost } = await import('./articles'))
    })

    function mockScopes(scopesStatus: number, articleStatus = 200) {
      mockFetch.mockImplementation(async (url: string) => {
        if (url.includes('/scopes')) return jsonResponse({ message: 'Not Found' }, scopesStatus)
        return jsonResponse(articleStatus === 200 ? realArticle : { message: 'x' }, articleStatus)
      })
    }

    it('它應該在文章正常、分類端點回 404 時不丟 404（頁面才不會說找不到），改用同 id 的填充文章', async () => {
      mockScopes(404)
      const result = await fetchOrDemo(demoId)
      expect(result.article.id).toBe(demoId)
      expect(result.loadError).not.toBeNull()
    })

    it('它應該在文章正常、分類端點回 404、demo 又沒有這個 id 時丟出沒有 404 狀態碼的錯誤', async () => {
      mockFetch.mockImplementation(async (url: string) =>
        url.includes('/scopes')
          ? jsonResponse({ message: 'Not Found' }, 404)
          : jsonResponse({ ...realArticle, id: 999999 }),
      )
      const err = await fetchOrDemo(999999).catch((e: unknown) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err).not.toHaveProperty('status', 404)
    })

    it('它應該在分類端點回 500 時照樣不是 404', async () => {
      mockScopes(500)
      const err = await fetchPost(demoId).catch((e: unknown) => e)
      expect(err).toMatchObject({ status: 500 })
    })

    it('它應該在文章自己回 404 時仍是 404，即使分類端點同時失敗', async () => {
      mockScopes(404, 404)
      await expect(fetchPost(demoId)).rejects.toMatchObject({ status: 404 })
      await expect(fetchOrDemo(demoId)).rejects.toMatchObject({ status: 404 })
    })
  })
})

describe('技術名稱帶版本', () => {
  const raw = {
    id: 1,
    type: 3,
    title: 'Vue 3 升級筆記',
    body: '',
    status: 1,
    creation_date: null,
    created_at: null,
    updated_at: null,
    scope: null,
    techniques: [
      { id: 10, title: 'Vue', version: '3', relation_id: 7 },
      { id: 11, title: 'Vue', version: null, relation_id: 7 },
    ],
    implementations: [{ id: 20, title: 'my-dev-grid-front', relation_id: 8 }],
  }

  it('它應該將技術的 title 換成帶版本的顯示名稱並保留實作不動', () => {
    const a = withTechniqueLabels(raw)
    expect(a.techniques.map((t) => t.title)).toEqual(['Vue 3', 'Vue'])
    expect(a.implementations).toEqual(raw.implementations)
  })

  it('它應該在轉換後移除 version，套第二次不會變成「Vue 3 3」', () => {
    const once = withTechniqueLabels(raw)
    expect(once.techniques[0]).not.toHaveProperty('version')
    expect(withTechniqueLabels(once)).toEqual(once)
  })

  it('它應該讓 fetchArticle／fetchArticles 回傳的名稱已經帶版本，畫面不用自己拼', async () => {
    mockDocumentations(async () => jsonResponse({ data: [raw] }))
    const { articles } = await fetchArticlesOrDemo()
    expect(articles[0]!.techniques.map((t) => t.title)).toEqual(['Vue 3', 'Vue'])

    mockArticle(async () => jsonResponse(raw))
    const { article } = await fetchArticleOrDemo(1)
    expect(article.techniques.map((t) => t.title)).toEqual(['Vue 3', 'Vue'])
  })
})

describe('sortArticlesByDateDesc', () => {
  const dto = (id: number, creation: string | null, created: string | null) =>
    ({ id, creation_date: creation, created_at: created }) as unknown as ArticleDto

  it('它應該依顯示日期由新到舊排序，並且不改動傳入的陣列', () => {
    const input = [dto(1, '2026-01-05', null), dto(2, null, '2026-03-01T10:00:00Z'), dto(3, '2026-02-10', null)]

    expect(sortArticlesByDateDesc(input).map((a) => a.id)).toEqual([2, 3, 1])
    expect(input.map((a) => a.id)).toEqual([1, 2, 3])
  })

  it('它應該把沒有日期的文章排在最後', () => {
    const input = [dto(1, null, null), dto(2, '2026-01-05', null)]

    expect(sortArticlesByDateDesc(input).map((a) => a.id)).toEqual([2, 1])
  })
})
