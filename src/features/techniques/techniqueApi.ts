import { apiDelete, apiGet, apiPatch } from '@/api/client'
import { toTechnique, type RawTechnique, type Technique } from '@/api/techniques'

// 技術管理畫面用的端點（都要登入）。回應的欄位照後端原樣。

export type LinkKind = 'implementation' | 'article' | 'documentation' | 'technique'

export interface TechniqueLink {
  id: number
  source: string
  /** 另一端的種類 */
  kind: LinkKind
  subject_type: string
  subject_id: number
  subject_title: string | null
  object_type: string
  object_id: number
  object_title: string | null
  relation_id: number
  predicate: string | null
  /** 有值代表述詞是在後台手動指定的 */
  manually_set_at: string | null
  /** 只有連結清單會帶：同一個專案也連到這個技術的某個版本，讀取端點因此略過這一條 */
  skipped_in_reads?: boolean
  covered_by_versions?: { id: number; title: string }[]
}

export interface MergeLink extends TechniqueLink {
  /** 連結的一端已刪除 */
  end_deleted: boolean
}

export interface MovedLink extends MergeLink {
  after: Pick<TechniqueLink, 'subject_id' | 'subject_title' | 'object_id' | 'object_title'>
}

export interface RemovedLink extends MergeLink {
  reason: 'duplicate' | 'self_link'
}

export interface MergeConflict {
  reason: string
  message: string
  link: MergeLink | null
  existing_links: MergeLink[]
}

export interface MergePreview {
  can_merge: boolean
  moved: MovedLink[]
  removed: RemovedLink[]
  conflicts: MergeConflict[]
}

export async function fetchTechniqueLinks(id: number): Promise<TechniqueLink[]> {
  return (await apiGet<{ data: TechniqueLink[] }>(`/techniques/${id}/links`)).data
}

export async function fetchMergePreview(id: number, intoId: number): Promise<MergePreview> {
  return (
    await apiGet<{ data: MergePreview }>(`/techniques/${id}/merge-preview?replaced_by_id=${intoId}`)
  ).data
}

async function patchDeprecation(
  id: number,
  body: { deprecated: boolean; replaced_by_id?: number },
): Promise<Technique> {
  return toTechnique(
    (await apiPatch<{ data: RawTechnique }>(`/techniques/${id}/deprecation`, body)).data,
  )
}

export function setDeprecated(id: number, deprecated: boolean): Promise<Technique> {
  return patchDeprecation(id, { deprecated })
}

/** 停用並指定改用對象，後端把連結整批搬過去 */
export function mergeTechnique(id: number, intoId: number): Promise<Technique> {
  return patchDeprecation(id, { deprecated: true, replaced_by_id: intoId })
}

export async function setLinkPredicate(
  implementationId: number,
  techniqueId: number,
  relationId: number,
): Promise<void> {
  await apiPatch(`/implementations/${implementationId}/techniques/${techniqueId}`, {
    relation_id: relationId,
  })
}

/** 交還給 GitHub 同步決定述詞 */
export async function releaseLinkToSync(
  implementationId: number,
  techniqueId: number,
): Promise<void> {
  await apiDelete(`/implementations/${implementationId}/techniques/${techniqueId}/manual`)
}
