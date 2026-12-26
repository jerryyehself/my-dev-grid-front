import {
  ApiValidationError,
  ApiRequestError,
  AuthRefreshUnavailableError,
  AuthSessionChangedError,
  ApiHttpError,
  describeLoadError,
} from '@/api/client'
import type { Technique } from '@/api/techniques'
import type {
  LinkKind,
  MergeConflict,
  MergePreview,
  MergeLink,
  TechniqueLink,
} from './techniqueApi'

// 技術管理畫面的文字與判斷（純函式）。

/** 可以在這裡指定的三個專案述詞，順序就是下拉的順序 */
export const PROJECT_PREDICATES = [
  { name: 'usedBy', label: '使用', hint: '專案的程式裡有用到這個技術。' },
  { name: 'subjectOfProject', label: '關於', hint: '專案在講這個技術，但程式裡沒有用到。' },
  { name: 'assists', label: 'AI 輔助', hint: 'AI 給了建議或協助，不是專案程式的一部分。' },
] as const

const PREDICATE_LABELS: Record<string, string> = {
  ...Object.fromEntries(PROJECT_PREDICATES.map((p) => [p.name, p.label])),
  about: '討論',
  // 搬到 implementations 的文章用的是這兩個，跟 about 是同一件事
  discussesTechnique: '討論',
  techniqueDiscussedBy: '討論',
  specs: '說明',
  isVersionOf: '版本',
  hasVersion: '版本',
  requires: '需要',
  isRequiredBy: '需要',
  broader: '上下位',
  narrower: '上下位',
  related: '相關',
}

export function predicateLabel(predicate: string | null): string {
  return (predicate && PREDICATE_LABELS[predicate]) || '相關'
}

/** 兩端名稱；整筆不在時後端給 null */
const nameOf = (title: string | null) => title ?? '（已刪除的項目）'

/** 技術之間的關係念成一句 */
export function techniqueSentence(
  link: Pick<TechniqueLink, 'subject_title' | 'object_title' | 'predicate'>,
): string {
  const s = nameOf(link.subject_title)
  const o = nameOf(link.object_title)
  switch (link.predicate) {
    case 'isVersionOf':
      return `${s} 是 ${o} 的版本`
    case 'hasVersion':
      return `${o} 是 ${s} 的版本`
    case 'requires':
      return `${s} 需要 ${o}`
    case 'isRequiredBy':
      return `${o} 需要 ${s}`
    case 'broader':
      return `${o} 是 ${s} 的上位`
    case 'narrower':
      return `${s} 是 ${o} 的上位`
    default:
      return `${s} 和 ${o} 相關`
  }
}

/**
 * 一條連結的兩端，照「是不是技術」分，不照主詞受詞分：文章搬到 implementations 之後變成受詞，之前是主詞。
 * 技術之間的連結兩端都是技術，不適用。
 */
export function linkEnds(link: TechniqueLink) {
  const subject = { id: link.subject_id, title: link.subject_title }
  const object = { id: link.object_id, title: link.object_title }
  return link.subject_type === 'technique'
    ? { technique: subject, other: object }
    : { technique: object, other: subject }
}

/** 連結另一端的名稱（技術之間的關係是整句） */
export function linkName(link: TechniqueLink): string {
  if (link.kind === 'technique') return techniqueSentence(link)
  return nameOf(linkEnds(link).other.title)
}

/** 名稱下面的種類說明，例如「專案，使用」 */
export function linkType(link: TechniqueLink): string {
  if (link.kind === 'implementation') return `專案，${predicateLabel(link.predicate)}`
  if (link.kind === 'article') return `文章，${predicateLabel(link.predicate)}`
  if (link.kind === 'documentation') return `官方文件，${predicateLabel(link.predicate)}`
  return '技術'
}

export function linksByKind(links: TechniqueLink[]): Record<LinkKind, TechniqueLink[]> {
  const out: Record<LinkKind, TechniqueLink[]> = {
    implementation: [],
    article: [],
    documentation: [],
    technique: [],
  }
  for (const link of links) out[link.kind]?.push(link)
  return out
}

/** 名稱相同、版本不同：同一個技術的兩個版本 */
export function isVersionPair(a: Technique, b: Technique): boolean {
  return a.title === b.title && (a.version ?? '') !== (b.version ?? '')
}

/**
 * 後端擋下「只差版本」的合併時，用兩邊實際的連結講清楚會錯在哪。
 * 能不能合併由後端決定，這裡只寫理由。
 */
export function versionPairReason(
  from: Technique,
  into: Technique,
  fromLinks: TechniqueLink[],
  intoLinks: TechniqueLink[],
  all: Technique[],
): string {
  const projects = fromLinks.filter((l) => l.kind === 'implementation')
  const out: string[] = []
  if (!into.version) {
    out.push(
      projects.length
        ? `原本連到 ${from.label} 的 ${projects.length} 個專案會看不出是哪一版`
        : '合併之後看不出是哪一版',
    )
  } else {
    const sibling = from.version
      ? undefined
      : all.find((t) => t.title === from.title && t.version && t.id !== into.id && t.id !== from.id)
    if (sibling) out.push(`${sibling.label} 會變成 ${into.label} 的版本`)
    const taken = new Set(
      intoLinks.filter((l) => l.kind === 'implementation').map((l) => l.object_id),
    )
    const moving = projects.filter((l) => !taken.has(l.object_id))
    // 優先舉「這個專案其實用的是別的版本」的例子
    const example =
      moving.find(
        (l) =>
          l.covered_by_versions?.length && !l.covered_by_versions.some((v) => v.id === into.id),
      ) ?? moving[0]
    out.push(
      example
        ? `${nameOf(example.object_title)} 會被記成${predicateLabel(example.predicate)} ${into.label}`
        : `之後連到 ${from.label} 的專案都會被記成使用 ${into.label}`,
    )
  }
  return `${from.label} 和 ${into.label} 是同一個技術，只差版本，合併會把資料弄錯：${out.join('，')}。`
}

export interface FixableConflict {
  key: string
  name: string
  /** 改得到述詞的那條（專案或文章） */
  link: MergeLink
  other: MergeLink
}

/**
 * 衝突分兩種：兩邊述詞不同、而且在後台改得到的（專案、文章），逐條列出；
 * 其餘（分類不符、上下位、官方文件的述詞…）只能照後端的說明。
 */
export function splitConflicts(conflicts: MergeConflict[], intoId: number) {
  const fixable: FixableConflict[] = []
  const messages = new Set<string>()
  for (const c of conflicts) {
    const link = c.link
    const other = c.existing_links[0]
    const editable =
      c.reason === 'different_predicate' &&
      link &&
      other &&
      (link.kind === 'implementation' || link.kind === 'article') &&
      linkEnds(other).technique.id === intoId
    if (editable)
      fixable.push({ key: `${link.source}-${link.id}`, name: linkName(link), link, other })
    else messages.add(c.message)
  }
  return { fixable, messages: [...messages] }
}

/** 寫入失敗的原因，白話 */
export function writeFailureReason(e: unknown): string {
  if (e instanceof ApiValidationError) {
    return Object.values(e.fieldErrors).join(' ') || '後端沒有接受這次的內容'
  }
  // 後端自己寫的中文說明（例如 409 分不出要改哪一條）直接用；框架的英文訊息不顯示
  if (e instanceof ApiRequestError || e instanceof ApiHttpError) {
    const message = e.body?.message
    if (message && /[一-鿿]/.test(message)) return message
    return describeLoadError(e)
  }
  if (e instanceof TypeError) return describeLoadError(e)
  return e instanceof Error && /[一-鿿]/.test(e.message) ? e.message : '原因不明'
}

/**
 * 後端明確拒絕，可以確定什麼都沒改：4xx（408 逾時除外），以及收到 401 之後才丟的登入錯誤。
 * 斷線、逾時、5xx 時寫入可能已經生效，不算
 */
export function isDefiniteRejection(e: unknown): boolean {
  if (e instanceof ApiValidationError) return true
  if (e instanceof AuthRefreshUnavailableError || e instanceof AuthSessionChangedError) return true
  if (!(e instanceof ApiRequestError || e instanceof ApiHttpError)) return false
  return e.status >= 400 && e.status < 500 && e.status !== 408
}

/** 結果不確定時寫在前面的原因。null：後端回了成功，但內容不是要的樣子 */
export const uncertainReason = (e: unknown) =>
  e === null ? '後端回應的結果和預期不同' : withoutPeriod(writeFailureReason(e))

/** 送出合併前重讀到的預覽跟畫面上的不一樣時，說明差在哪 */
export function previewChange(shown: MergePreview, next: MergePreview): string {
  if (!next.can_merge) return '預覽之後出現了衝突，下面是現在的狀態。'
  const counts =
    shown.moved.length !== next.moved.length || shown.removed.length !== next.removed.length
  const what = counts
    ? `要搬的連結從 ${shown.moved.length} 條變成 ${next.moved.length} 條，要刪的從 ${shown.removed.length} 條變成 ${next.removed.length} 條`
    : '連結內容有變動'
  return `預覽之後${what}。下面是現在的預覽，確認後再按一次。`
}

/** 接在「：」後面、後面還有句號時用，避免兩個句號 */
export const withoutPeriod = (text: string) => text.replace(/。$/, '')
