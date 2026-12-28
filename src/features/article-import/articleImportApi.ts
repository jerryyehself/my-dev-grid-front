// 從文章來源匯入文章的 API（後端 ArticleSourceController）。
// 兩支都要登入：GET /article-sources 列出來源檔案與它們在站上的對應狀態，
// POST /article-sources/import 照清單上的選擇一次匯入，整批成功或整批不寫入。
import { apiGet, apiPost } from '@/api/client'

export type SourceStatus =
  | 'new'
  | 'changed'
  | 'unchanged'
  | 'removed'
  | 'site_deleted'
  | 'conflict'
  | 'possible_match'
  | 'invalid'

export type ImportAction = 'create' | 'update' | 'link'

/** 發布前要人工確認的內容。只有規則代號、說明與行號，後端不會帶比對到的文字。 */
export interface SourceWarning {
  code: string
  message: string
  line: number | null
}

/** 匯入會動到的 front matter 欄位（後端 ArticleChangeSummary::reason）。 */
export type ChangedFrontMatterField = 'title' | 'creation_date' | 'about_techniques' | 'about_projects'

/** 這次更新跟站上哪裡不同；只有 changed、conflict 的項目有，其他狀態是 null。 */
export interface ChangeReason {
  front_matter_fields: ChangedFrontMatterField[]
  body_changed: boolean
}

/**
 * 內文切成段落後跟站上現有段落的比較，四個數量互不重疊；只有 changed、conflict 的項目有，
 * 站上這篇還沒有段落資料時也是 null。changed_titles 最多 20 個，導言記為「導言」。
 */
export interface ParagraphSummary {
  changed: number
  added: number
  removed: number
  /** 站上的段落沒有 ID、新版補上 ID，標題與內容不變。 */
  id_only_changed: number
  changed_titles: string[]
}

export interface SourceItem {
  /** 原稿 front matter 的 slug。invalid 的檔案可能沒有。 */
  key: string | null
  path: string
  /** 來源檔案的 blob SHA；站上有連結但來源已經沒有的（removed）是 null。 */
  blob_sha: string | null
  title: string | null
  status: SourceStatus
  /** 站上目前標題、日期與內文的版本（64 位小寫十六進位）；只有 conflict 有，其他是 null。覆蓋時要原樣帶回 expected_site_version。 */
  site_version: string | null
  /** 已連結（或標題相同、可能對應）的站上文件；文章換過編號時不是目前的編號，連結與比對一律用 article_id。 */
  documentation_id: number | null
  /** 上面那筆文件對應的文章目前的編號；沒有對應，或對到的文件不是文章時是 null。 */
  article_id: number | null
  /** 對應文章是否已發布；沒有對應或已刪除是 null。 */
  published: boolean | null
  reason: string | null
  reason_message: string | null
  warnings: SourceWarning[]
  change_reason: ChangeReason | null
  paragraph_summary: ParagraphSummary | null
}

export interface SourceListing {
  repo: string
  commit_sha: string
  fetched_at: string
  items: SourceItem[]
}

export interface ImportRequestItem {
  key: string
  expected_blob_sha: string
  action: ImportAction
  /** 只有 link 要帶：要連結的文章目前的編號。 */
  article_id?: number
  /** 對 conflict 的 update 設成 true 才會覆蓋站上的修改。 */
  overwrite_site_edits?: boolean
  /** 覆蓋站上的修改時必帶：清單項目的 site_version。站上在列出清單之後又改過，後端回 409。 */
  expected_site_version?: string
  /** 只有 update 會帶：後端回 409 說判斷不出來源版本的新舊之後，原樣帶回它給的 commit_sha 表示確認過。 */
  confirm_unverified_base?: string
}

export interface ImportRequest {
  commit_sha: string
  items: ImportRequestItem[]
}

export interface ImportResultItem {
  key: string
  action: ImportAction
  documentation_id: number
  /** 文章目前的編號；連結的文件不是文章時是 null。 */
  article_id: number | null
  title: string
  published: boolean
  warnings: SourceWarning[]
}

export interface ImportResponse {
  commit_sha: string
  data: ImportResultItem[]
  message: string
}

/** 一次最多匯入幾篇（後端 ImportArticleSourcesRequest::MAX_ITEMS）。 */
export const MAX_IMPORT_ITEMS = 50

export function fetchArticleSources(): Promise<SourceListing> {
  return apiGet<SourceListing>('/article-sources')
}

export function importArticleSources(request: ImportRequest): Promise<ImportResponse> {
  return apiPost<ImportResponse>('/article-sources/import', request)
}
