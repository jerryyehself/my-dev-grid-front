import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  createArticle,
  deleteArticle,
  fetchArticleOrDemo,
  fetchArticlesOrDemo,
  sortArticlesByDateDesc,
  updateArticle,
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

/** 打過的端點，去掉 API 的網址前綴 */
const calledPaths = () => mockFetch.mock.calls.map(([url]) => new URL(url as string).pathname.replace(/^\/api/, ''))

const demoId = (articlesDemoFixture as { id: number }[])[0]!.id

describe('fetchArticlesOrDemo', () => {
  it('它應該只打 /articles，裡面每一筆都是文章，不看分類挑', async () => {
    const raw = (id: number, type: number) => ({ id, type, title: `文章 ${id}`, techniques: [], implementations: [] })
    // 搬過的文章分類是作品（13），跟還沒搬的（4）不同
    mockFetch.mockResolvedValue(jsonResponse({ type: 'articles', data: [raw(12, 4), raw(25, 13)] }))
    const { articles } = await fetchArticlesOrDemo()
    expect(articles.map((a) => a.id)).toEqual([12, 25])
    expect(calledPaths()).toEqual(['/articles'])
  })

  it('它應該在成功時回傳真實資料且 loadError 為 null', async () => {
    mockFetch.mockImplementation(async () => jsonResponse({ data: [] }))
    const result = await fetchArticlesOrDemo()
    expect(result.loadError).toBeNull()
    expect(result.articles).toEqual([])
  })

  it('它應該在網路錯誤時退回填充內容並回報 loadError', async () => {
    mockFetch.mockImplementation(async () => {
      throw new TypeError('Failed to fetch')
    })
    const result = await fetchArticlesOrDemo()
    expect(result.loadError).toBe('連不上網路')
    expect(result.articles).toEqual(articlesDemoFixture)
  })

  it('它應該在 HTTP 500 時退回填充內容並回報 loadError', async () => {
    mockFetch.mockImplementation(async () => jsonResponse({ message: 'Server Error' }, 500))
    const result = await fetchArticlesOrDemo()
    expect(result.loadError).toBe('伺服器錯誤（500）')
    expect(result.articles).toEqual(articlesDemoFixture)
  })
})

describe('fetchArticleOrDemo', () => {
  it('它應該在成功時回傳真實文章且 loadError 為 null', async () => {
    const real = { id: demoId, type: 3, title: 'real', techniques: [], implementations: [] }
    mockFetch.mockImplementation(async () => jsonResponse(real))
    const result = await fetchArticleOrDemo(demoId)
    expect(result.loadError).toBeNull()
    expect(result.article).toEqual(real)
  })

  it.each([
    ['舊編號查到搬過的', 14, 25, 13],
    ['新編號查到還沒搬的', 25, 14, 4],
  ])('它應該在%s時照樣回傳那一篇，id 是目前的編號', async (...[, requested, current, type]) => {
    mockFetch.mockResolvedValue(jsonResponse({ id: current, type, title: 'x', techniques: [], implementations: [] }))
    const { article, loadError } = await fetchArticleOrDemo(requested)
    expect(article.id).toBe(current)
    expect(loadError).toBeNull()
    expect(calledPaths()).toEqual([`/articles/${requested}`])
  })

  it('它應該在網路錯誤時退回同 id 的填充文章並回報 loadError', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const result = await fetchArticleOrDemo(demoId)
    expect(result.loadError).toBe('連不上網路')
    expect(result.article.id).toBe(demoId)
  })

  it('它應該在 HTTP 500 時退回同 id 的填充文章並回報 loadError', async () => {
    mockFetch.mockImplementation(async () => jsonResponse({}, 500))
    const result = await fetchArticleOrDemo(demoId)
    expect(result.loadError).toBe('伺服器錯誤（500）')
    expect(result.article.id).toBe(demoId)
  })

  it('它應該在 HTTP 404 時回報不存在，即使 demo 有同 id 也不拿填充文章頂替', async () => {
    mockFetch.mockImplementation(async () => jsonResponse({ message: 'Not Found' }, 404))
    await expect(fetchArticleOrDemo(demoId)).rejects.toMatchObject({ status: 404 })
  })

  it('它應該在發生錯誤且 demo 清單沒有這個 id 時照樣丟錯', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetchArticleOrDemo(999999)).rejects.toThrow()
  })
})

describe('寫入', () => {
  const payload = { type: 4, title: 't', body: 'b', status: 0, techniques: [], implementations: [] }

  it.each([
    ['新增', () => createArticle(payload), 'POST', '/articles', payload],
    ['更新', () => updateArticle(25, payload), 'PUT', '/articles/25', payload],
    ['刪除', () => deleteArticle(25), 'DELETE', '/articles/25', undefined],
  ])('它應該把%s送到 /articles', async (...[, send, method, path, body]) => {
    mockFetch.mockResolvedValue(jsonResponse({ message: 'ok' }))
    await send()
    expect(calledPaths()).toEqual([path])
    const init = mockFetch.mock.calls[0]![1] as RequestInit
    expect(init.method).toBe(method)
    expect(init.body && JSON.parse(init.body as string)).toEqual(body)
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
    mockFetch.mockImplementation(async () => jsonResponse({ data: [raw] }))
    const { articles } = await fetchArticlesOrDemo()
    expect(articles[0]!.techniques.map((t) => t.title)).toEqual(['Vue 3', 'Vue'])

    mockFetch.mockImplementation(async () => jsonResponse(raw))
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
