import { apiGet } from './client'
import { techniqueLabel } from './techniqueLabel'

// 後台的技術清單（GET /api/techniques）。管理頁（/admin）的數字與技術管理頁共用，所以放在 src/api/。
// 停用狀態與連結筆數都是後端給的；分類中文名與類號在這裡轉成畫面用的形狀。

export interface Technique {
  id: number
  title: string
  version: string | null
  /** 顯示名稱（含版本），例如「Vue 3」 */
  label: string
  /** 分類中文名 */
  category: string
  /** 分類的類號，例如「1040」；沒有分類時是空字串 */
  classNumber: string
  deprecated: boolean
  /** `Y-m-d H:i:s`；啟用中是 null */
  deprecatedAt: string | null
  /** 合併到哪個技術；沒有改用對象時是 null */
  replacedById: number | null
  projectCount: number
  articleCount: number
}

export interface RawTechnique {
  id: number
  title: string
  version: string | null
  deprecated: boolean
  deprecated_at: string | null
  replaced_by_id: number | null
  implementations_count?: number
  articles_count?: number
  scope?: { name: string; full_call_number: string } | null
}

/** 技術分類（scopes.name）在後台用的中文名 */
const CATEGORY_NAMES: Record<string, string> = {
  language: '程式語言',
  environment: '執行環境',
  packagetool: '套件與工具',
  framework: '框架',
  assistant: 'AI 助手',
}

export function toTechnique(raw: RawTechnique): Technique {
  const scope = raw.scope?.name ?? ''
  return {
    id: raw.id,
    title: raw.title,
    version: raw.version,
    label: techniqueLabel(raw.title, raw.version),
    category: CATEGORY_NAMES[scope] ?? (scope || '未分類'),
    classNumber: raw.scope?.full_call_number ?? '',
    deprecated: raw.deprecated,
    deprecatedAt: raw.deprecated_at,
    replacedById: raw.replaced_by_id,
    projectCount: raw.implementations_count ?? 0,
    articleCount: raw.articles_count ?? 0,
  }
}

export async function fetchTechniques(): Promise<Technique[]> {
  const res = await apiGet<{ data: RawTechnique[] }>('/techniques')
  return res.data.map(toTechnique)
}
