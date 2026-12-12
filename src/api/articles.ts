// 文章（D-40：一篇文章就是一筆 Documentation）的讀寫。D-56（登入）落地後
// 這裡才第一次真的接上後端——在那之前 ArticlesView／ArticleDetailView／
// ArticleEditorView／ArticleManageView 全部讀 src/data/articles.ts 的假資料，
// 寫入按鈕也全部寫死停用。
//
// summary／intro／margins（邊註）／純標籤／文章對文章關聯這五項編輯頁欄位，
// 後端 documentations 資料表完全沒有對應欄位（entity_relations 表雖然存在，
// 但 DocumentationController 沒有 sync 邏輯，文章對文章連結目前寫不進去），
// 這裡刻意不假裝能存——只回傳／只接受後端真的有的欄位。
import { ApiHttpError, apiDelete, apiGet, apiPost, apiPut, describeLoadError } from './client'
import { fetchScopes } from './ontology'
import { techniqueLabel } from './techniqueLabel'

interface ListEnvelope<T> {
  type: string
  data: T[]
}

/** 三張 pivot 表都帶 relation_id，述詞不是附加資訊，是這條邊本身。 */
export interface ArticleRelationDto {
  id: number
  /** 顯示用的名稱。技術已經帶上版本（「Vue 3」），見 withTechniqueLabels() */
  title: string
  relation_id: number
}

/** 後端原樣回傳的文章：技術多一個 version 欄位，title 還沒帶版本。 */
type RawArticleDto = Omit<ArticleDto, 'techniques'> & {
  techniques: (ArticleRelationDto & { version?: string | null })[]
}

/**
 * 把文章關聯到的技術名稱換成顯示用的（「Vue 3」）。在 API 層做一次，文章清單、詳情、
 * 編輯頁讀 `title` 就是帶版本的名稱，不用每個畫面各自拼。
 *
 * version 轉完就丟掉、不留在回傳值裡：留著的話這個函式被套第二次就會變成「Vue 3 3」。
 */
export function withTechniqueLabels(raw: RawArticleDto): ArticleDto {
  return {
    ...raw,
    techniques: raw.techniques.map(({ version, ...t }) => ({ ...t, title: techniqueLabel(t.title, version) })),
  }
}

export interface ArticleDto {
  id: number
  type: number
  title: string
  body: string | null
  status: number | null
  creation_date: string | null
  created_at: string | null
  updated_at: string | null
  scope: { id: number; name: string; full_call_number: string } | null
  techniques: ArticleRelationDto[]
  implementations: ArticleRelationDto[]
}

export interface ArticleWritePayload {
  /** 文章所屬的 Documentation 子分類（scope id），例如 post（0030）。 */
  type: number
  title: string
  body: string
  status: number
  techniques: { id: number; relation_id: number }[]
  implementations: { id: number; relation_id: number }[]
}

interface ArticleWriteResponse {
  data: ArticleDto
  message: string
}

let postScopeId: number | null = null

/**
 * 文章清單頁只列 post（0030），不是全部 Documentation——sourcesite（0010，
 * 外部官方文件）跟其他子分類不是「文章」。查一次快取起來，不寫死數字：
 * 種子資料在不同環境的 id 不保證一樣，靠 full_call_number 找才可靠。
 */
async function postScopeIdOnce(): Promise<number> {
  if (postScopeId !== null) return postScopeId
  const scopes = await fetchScopes()
  const post = scopes.find((s) => s.full_call_number === '0030')
  if (!post) throw new Error('找不到 post（0030）分類，文章沒有地方掛')
  postScopeId = post.id
  return postScopeId
}

export async function fetchArticles(): Promise<ArticleDto[]> {
  const [scopeId, res] = await Promise.all([
    postScopeIdOnce(),
    apiGet<ListEnvelope<RawArticleDto>>('/documentations'),
  ])
  return res.data.filter((d) => d.type === scopeId).map(withTechniqueLabels)
}

export async function fetchArticle(id: number): Promise<ArticleDto> {
  return withTechniqueLabels(await apiGet<RawArticleDto>(`/documentations/${id}`))
}

/**
 * 訪客文章頁用：只有 post（0030）算文章。/documentations/:id 對所有 Documentation 都回得出來
 * （官方文件網站等），網址手打進來時文章頁不該把它們當文章畫（署名會誤標在上面）。
 * 不是 post 就丟 404，跟「這篇文章不存在」走同一條找不到的路。
 * 編輯頁用 fetchArticle，不受這個限制。
 */
export async function fetchPostArticle(id: number): Promise<ArticleDto> {
  // allSettled 而不是 all：文章自己的錯誤（含它自己的 404）優先，不被分類查詢先到的失敗蓋掉
  const [scopeResult, articleResult] = await Promise.allSettled([postScopeIdOnce(), fetchArticle(id)])
  if (articleResult.status === 'rejected') throw articleResult.reason
  if (scopeResult.status === 'rejected') throw scopeLookupFailure(scopeResult.reason)
  if (articleResult.value.type !== scopeResult.value) throw new ApiHttpError(404, `/documentations/${id}`)
  return articleResult.value
}

/**
 * 分類查詢（/scopes）自己回 404，不代表「這篇文章不存在」：文章頁只用狀態碼 404 判斷找不到，
 * 原樣丟出去會把分類端點的問題說成文章消失、而且沒有重新載入。改成沒有狀態碼的一般 Error，
 * 頁面走載入失敗（有重新載入）；訪客看不到原始訊息（describeLoadError 對一般 Error 回空字串）。
 */
function scopeLookupFailure(e: unknown): unknown {
  if (e instanceof ApiHttpError && e.status === 404) {
    return new Error(`文章分類查詢失敗：${e.message}`, { cause: e })
  }
  return e
}

/** 文章顯示用的日期（YYYY-MM-DD）：優先用 creation_date，沒有才退回 created_at。 */
export function displayDate(a: ArticleDto): string {
  const raw = a.creation_date ?? a.created_at
  return raw ? raw.slice(0, 10) : '—'
}

/**
 * 依顯示日期由新到舊排序（回傳新陣列）。後端 index() 依 title 排序、不是日期，
 * 文章列表跟內頁的上一篇／下一篇必須用同一個排序，所以放在這裡共用。
 */
export function sortArticlesByDateDesc(list: ArticleDto[]): ArticleDto[] {
  return [...list].sort((a, b) => displayDate(b).localeCompare(displayDate(a)))
}

export function createArticle(payload: ArticleWritePayload): Promise<ArticleWriteResponse> {
  return apiPost<ArticleWriteResponse>('/documentations', payload)
}

export function updateArticle(
  id: number,
  payload: ArticleWritePayload,
): Promise<ArticleWriteResponse> {
  return apiPut<ArticleWriteResponse>(`/documentations/${id}`, payload)
}

export function deleteArticle(id: number): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(`/documentations/${id}`)
}

// 2026-09-24：跟 api/projects.ts 的 fetchProjectsOrDemo()、api/graph.ts 的
// fetchGraphOrDemo() 同一套作法——正常打真的 API，連不上（單機展示沒開後端）才退回
// 保底填充內容，並回報 loadError（錯誤訊息字串，成功時是 null）讓畫面顯示出錯了（2026-10-02 決定：
// 出錯導致沒資料時照樣用示範資料頂替，但一定要顯示錯誤，不能悄悄蓋過去）。
//
// 2026-09-25 改版：body 內容從「自己編的示範散文」換成真的寫過的技術文件
// （逐字引用，只去掉重複的 H1），不自己編；選的是主題式的技術文件（例如前端建置工具問答、
// 首頁視覺化設計決策），不是逐日對話流水帳——後者偏內部協作/交接細節，不適合當公開文章
// 的填充內容。body 沒有另外加揭露句——D-57 的摘要就是抓 body 第一段，加一句每篇
// 都一樣的揭露文字只會蓋掉這三篇本來就有意義的摘要；`loadError` 已經讓畫面在頁面層級
// 顯示錯誤訊息，不需要每篇內文再重複講一次。
//
// 2026-10-04：整份換成正式環境 GET /api/documentations 裡 post 類的 4 篇（原始 DTO，
// 跟 API 回的一樣，技術顯示名稱照樣在讀取時套 withTechniqueLabels），文章 id 跟正式站一致。
import articlesDemoFixture from '@/data/articlesDemoFixture.json'

export async function fetchArticlesOrDemo(): Promise<{ articles: ArticleDto[]; loadError: string | null }> {
  try {
    return { articles: await fetchArticles(), loadError: null }
  } catch (e) {
    console.warn('[articles] 載入失敗，改用填充內容', e)
    return { articles: (articlesDemoFixture as RawArticleDto[]).map(withTechniqueLabels), loadError: describeLoadError(e) }
  }
}

export async function fetchArticleOrDemo(id: number): Promise<{ article: ArticleDto; loadError: string | null }> {
  try {
    return { article: await fetchPostArticle(id), loadError: null }
  } catch (e) {
    // 404 是「這篇文章真的不存在」，不是載入失敗：不拿填充文章頂替（即使 demo 清單剛好有同一個
    // id），丟回去讓頁面顯示一般的找不到狀態。
    if (e instanceof ApiHttpError && e.status === 404) throw e
    const demo = (articlesDemoFixture as RawArticleDto[]).find((a) => a.id === id)
    if (!demo) throw e // demo 清單裡也沒有這個 id：不要生一篇假的，原本的錯誤丟回去，頁面依狀態碼分「找不到」（404）跟「載入失敗」（其他）
    console.warn('[articles] 載入失敗，改用填充內容', e)
    return { article: withTechniqueLabels(demo), loadError: describeLoadError(e) }
  }
}
