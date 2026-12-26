import type { GraphNodeType } from '@/api/graph'
import { TYPE_LABEL, nodeKindLabel } from './graphTypes'

// 圖譜上「這條線是什麼關係」的簡短標示：/graph 詳情卡（2026-10-03，D-88：用「技術」「版本」這樣
// 的簡短標示，圖形化的內容不該寫成口語句子），2026-10-04 首頁彈窗與滑過提示也改用
// 同一套（使用者選 mockup H 版）。原本首頁用的口語句子（「「Vue」用在「vue-exercise」」）已經拿掉。
//
// 跨類看兩端是哪兩類、再對照述詞；同類只看述詞。完整的述詞中文對照表還沒做：同一個述詞
// 在不同情境下譯法可能不同，要先逐一查來源詞彙的定義（D-73）。
//
// specs 譯「說明」不譯「寫到」：資料裡 specs 的主詞都是官方文件網站（例如 Vue 官方文件 → Vue），
// 意思是「這份文件是這個技術的說明」；文章提到某個技術是 about／subjectOf（schema.org），
// 那是另一種關係，譯「討論」：about 指「整篇在講這個」，「提及」在辭典裡是順帶提到，意思太輕；
// 「論及」太書面，所以都不選。文章連到專案的 aboutProject／projectSubjectOf 是同一種關係，同樣譯「討論」。
//
// 文章搬到 implementations 之後用另外五對述詞（discussesTechnique 等），但在圖譜上仍然是文件類
// （api/graph.ts 的 unifyArticleNodes()），所以下面的主詞類別照樣是 documentation。

export interface PhraseNode {
  domainType: GraphNodeType
  label: string
  /** 文件類的子類（post 文章、sourcesite 官方文件）；有的話純文字版的類別名稱說得更準 */
  subtype?: string | null
}

/** 技術的版本關係（Dublin Core）：isVersionOf 的主詞是版本，hasVersion 的主詞是主技術 */
export const VERSION_OF = 'isVersionOf'
export const HAS_VERSION = 'hasVersion'

/**
 * 節點卡「關係」欄：對方的類別（文件／技術／實作）；對方是自己的一個版本時標「版本」。
 * 從版本那端看主技術，主技術就是一個「技術」，不另外標。
 */
export function relationFromNode(other: GraphNodeType, otherIsVersion: boolean): string {
  return otherIsVersion ? '版本' : TYPE_LABEL[other]
}

export interface EdgeRelation {
  /** 起點：句子的主詞；跨類由類別決定，同類由述詞方向決定 */
  subject: PhraseNode
  object: PhraseNode
  verb: string
}

// 跨類別的述詞：每個述詞自己帶一組「主詞類別／受詞類別」，兩端類別對得上才用它的動詞，
// 兩個方向（正向、反向）的述詞共用同一個動詞，主詞都是同一端：實作使用技術（ER model，#75）、
// 文件說明技術、文件記錄實作、文件討論技術或實作。
// 原本只看兩端類別，文件→技術一律標「說明」，about 的文章也會被標成「說明」。
interface CrossVerb {
  from: GraphNodeType
  to: GraphNodeType
  verb: string
}
const SPECS: CrossVerb = { from: 'documentation', to: 'technique', verb: '說明' }
const DOCUMENTS: CrossVerb = { from: 'documentation', to: 'implementation', verb: '記錄' }
const USES: CrossVerb = { from: 'implementation', to: 'technique', verb: '使用' }
const ABOUT_TECHNIQUE: CrossVerb = { from: 'documentation', to: 'technique', verb: '討論' }
const ABOUT_IMPLEMENTATION: CrossVerb = { from: 'documentation', to: 'implementation', verb: '討論' }
// 文章的做法已經被專案採用（W3C PROV-O 的 influenced），主詞是文章
const INFLUENCES: CrossVerb = { from: 'documentation', to: 'implementation', verb: '影響' }
// 實作連到技術的「關於」連線（專案在講這個技術，但程式裡沒有使用證據；樣式見 linkStyle.ts）：
// 動詞沿用圖例已有的「關於」，主詞一律是實作，跟「使用」同一個方向
const PROJECT_ABOUT: CrossVerb = { from: 'implementation', to: 'technique', verb: '關於' }

/** 跨類述詞 → 這個述詞允許的（主詞類別、受詞類別）與動詞；about 可以連到技術也可以連到實作 */
const CROSS_PREDICATE: Record<string, CrossVerb[]> = {
  specs: [SPECS],
  specifiedBy: [SPECS],
  documents: [DOCUMENTS],
  documentedBy: [DOCUMENTS],
  uses: [USES],
  usedBy: [USES],
  // assisted-by／assists 與 uses／usedBy 平輩（AI 只提供建議、不直接產出成品），沿用「使用」
  'assisted-by': [USES],
  assists: [USES],
  about: [ABOUT_TECHNIQUE, ABOUT_IMPLEMENTATION],
  subjectOf: [ABOUT_TECHNIQUE, ABOUT_IMPLEMENTATION],
  // 後端把文件→專案的 about 另外拆成這一對述詞
  aboutProject: [ABOUT_IMPLEMENTATION],
  projectSubjectOf: [ABOUT_IMPLEMENTATION],
  discussesTechnique: [ABOUT_TECHNIQUE],
  techniqueDiscussedBy: [ABOUT_TECHNIQUE],
  discussesProject: [ABOUT_IMPLEMENTATION],
  projectDiscussedBy: [ABOUT_IMPLEMENTATION],
  influencesProject: [INFLUENCES],
  influencedByWork: [INFLUENCES],
  // 圖譜 API 回的是 subjectOfProject（技術 → 實作）；projectAbout 是它的反向名稱
  subjectOfProject: [PROJECT_ABOUT],
  projectAbout: [PROJECT_ABOUT],
}

// 述詞是空的（舊資料沒有填關係）時，退回只看兩端類別的預設動詞
const CROSS_DEFAULT: CrossVerb[] = [USES, SPECS, DOCUMENTS]

// 同類看述詞；反向述詞把兩端對調，讓起點永遠是主動的那一端
const SAME_CLASS_VERB: Record<string, { verb: string; swap: boolean }> = {
  requires: { verb: '需要', swap: false },
  isRequiredBy: { verb: '需要', swap: true },
  [VERSION_OF]: { verb: '版本', swap: false },
  [HAS_VERSION]: { verb: '版本', swap: true },
  // 文章引用外部來源、引用另一篇文章；「被引用」跟首頁行為模式的說法相同
  referencesDocument: { verb: '引用', swap: false },
  documentReferencedBy: { verb: '引用', swap: true },
  referencesWork: { verb: '引用', swap: false },
  workReferencedBy: { verb: '引用', swap: true },
}

/** 連線卡「起點／關係／終點」：source/target 是邊原本的方向，predicate 是邊的述詞 */
export function edgeRelation(
  source: PhraseNode,
  target: PhraseNode,
  predicate: string | null,
): EdgeRelation {
  const crossClass = source.domainType !== target.domainType
  if (crossClass) {
    // 述詞有填就只認它自己的動詞：不認得的述詞、或兩端類別跟述詞對不上，一律標「相關」，
    // 不退回類別預設（否則新述詞會被標成別的述詞的意思）
    const candidates = predicate === null
        ? CROSS_DEFAULT
        : Object.hasOwn(CROSS_PREDICATE, predicate)
          ? CROSS_PREDICATE[predicate]!
          : []
    for (const { from, to, verb } of candidates) {
      if (source.domainType === from && target.domainType === to)
        return { subject: source, object: target, verb }
      if (target.domainType === from && source.domainType === to)
        return { subject: target, object: source, verb }
    }
    return { subject: source, object: target, verb: '相關' }
  }
  // hasOwn：述詞是 constructor 這類物件內建的名字時，不能被當成查得到
  const same = predicate && Object.hasOwn(SAME_CLASS_VERB, predicate) ? SAME_CLASS_VERB[predicate] : undefined
  if (same)
    return same.swap
      ? { subject: target, object: source, verb: same.verb }
      : { subject: source, object: target, verb: same.verb }
  return { subject: source, object: target, verb: '相關' }
}

/** 純文字版（滑過提示、彈窗的 title）：「vue-exercise（實作） 使用 → Vue（技術）」 */
export function edgeRelationText({ subject, object, verb }: EdgeRelation): string {
  return `${subject.label}（${nodeKindLabel(subject)}） ${verb} → ${object.label}（${nodeKindLabel(object)}）`
}

// 路線／路徑上的一段：箭頭一律順著路線方向（▸）。動詞的主詞由兩端類別決定，不一定是路線上的前
// 一站；主詞在後一站時改用被動說法，讓「前一站 ＋ 動詞 ＋ 後一站」讀起來仍是對的。
// 相關沒有主被動之分；版本的主詞永遠是版本那一端，從主技術走向版本時說「有版本」。
const PASSIVE_VERB: Record<string, string> = {
  使用: '被使用',
  說明: '被說明',
  記錄: '被記錄',
  討論: '被討論',
  需要: '被需要',
  引用: '被引用',
  影響: '被影響',
  版本: '有版本',
  // 從技術走向「關於」它的實作：技術是那個實作的主題
  關於: '是主題',
}

/**
 * 路線上從 `from` 走到 `to` 這一段的動詞（不含箭頭）；edge 是這兩站之間那條邊（source／target
 * 是邊原本存的方向，不一定跟路線方向一致）。
 */
export function routeSegmentVerb(
  from: PhraseNode & { id: string },
  to: PhraseNode & { id: string },
  edge: { source: string; target: string; predicate: string | null },
): string {
  const source = edge.source === from.id ? from : to
  const target = source === from ? to : from
  const r = edgeRelation(source, target, edge.predicate)
  return r.subject === from ? r.verb : (PASSIVE_VERB[r.verb] ?? r.verb)
}
