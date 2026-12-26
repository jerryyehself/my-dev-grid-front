import type { Technique } from '@/api/techniques'
import type { MergeLink, TechniqueLink } from './techniqueApi'

// 三個頁面的測試共用的假資料。

export function technique(id: number, title: string, extra: Partial<Technique> = {}): Technique {
  const version = extra.version ?? null
  return {
    id,
    title,
    version,
    label: version ? `${title} ${version}` : title,
    category: '框架',
    classNumber: '1040',
    deprecated: false,
    deprecatedAt: null,
    replacedById: null,
    projectCount: 0,
    articleCount: 0,
    ...extra,
  }
}

/** 技術 → 專案的連結 */
export function projectLink(
  id: number,
  techniqueId: number,
  projectId: number,
  project: string,
  predicate = 'usedBy',
  extra: Partial<MergeLink> = {},
): MergeLink {
  return {
    id,
    source: 'technique_implementation',
    kind: 'implementation',
    subject_type: 'technique',
    subject_id: techniqueId,
    subject_title: `technique ${techniqueId}`,
    object_type: 'implementation',
    object_id: projectId,
    object_title: project,
    relation_id: RELATION_IDS[predicate] ?? 99,
    predicate,
    manually_set_at: null,
    skipped_in_reads: false,
    covered_by_versions: [],
    end_deleted: false,
    ...extra,
  }
}

export function articleLink(
  id: number,
  articleId: number,
  title: string,
  techniqueId: number,
): TechniqueLink {
  return {
    id,
    source: 'documentation_technique',
    kind: 'article',
    subject_type: 'documentation',
    subject_id: articleId,
    subject_title: title,
    object_type: 'technique',
    object_id: techniqueId,
    object_title: `technique ${techniqueId}`,
    relation_id: 18,
    predicate: 'about',
    manually_set_at: null,
  }
}

/** 搬到 implementations 之後的文章：連結換到技術與作品那張表，技術在主詞、文章在受詞 */
export function movedArticleLink(
  id: number,
  articleId: number,
  title: string,
  techniqueId: number,
): TechniqueLink {
  return {
    id,
    source: 'technique_implementation',
    kind: 'article',
    subject_type: 'technique',
    subject_id: techniqueId,
    subject_title: `technique ${techniqueId}`,
    object_type: 'implementation',
    object_id: articleId,
    object_title: title,
    relation_id: 38,
    predicate: 'techniqueDiscussedBy',
    manually_set_at: null,
  }
}

export const RELATION_IDS: Record<string, number> = { usedBy: 4, assists: 8, subjectOfProject: 30 }

export const RELATIONS = Object.entries(RELATION_IDS).map(([name, id]) => ({ id, name }))
