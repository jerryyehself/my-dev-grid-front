import type { GraphDto, GraphNodeDto, GraphNodeType } from '@/api/graph'
import { TYPE_LABEL, nodeKindLabel } from '@/features/graph/graphTypes'
import { CATEGORY_LABEL } from '@/features/projects/useProjectsFilter'

// 首頁「行為模式」區塊的資料：從圖譜資料（GET /api/graph，跟畫布同一份）算出三種路徑形狀，
// 不另外打 API。三種形狀：
// - 匯入（import）：多份外部文件 → 一篇文章（文章的 references 引文）
// - 發散（diverge）：一篇文章 → 不同次分類的多個技術 → 多個實作
// - 交會（converge）：兩篇文章談同一個技術 → 實作
// 這個檔案只算資料（條目、分組、線），不畫圖；畫法在元件。
//
// 共同規則：
// - 只用已發布的文章（subtype 是 post 而且 active 為 true）。沒登入時，未公開文件的 subtype 被遮成 null，
//   登入時 subtype 照給、靠 active 區分；兩個條件都要才算，缺 active（舊快照）一律不算
// - 技術 → 實作只看 usedBy
// - 不公開的實作排除：登入時後端也會回不公開的實作，但不給座標（x、y 是 null）。判斷是「這份資料有座標、
//   而這個實作的座標是 null」；整份資料都沒座標（舊版後端、排版暫時出錯）時無從分辨，一律當公開。
//   上次排版之後才加入的公開實作座標也是 null，會暫時被排除，到下次排版就恢復
// - 一種形狀要出現在 3 篇以上文章才畫，不到的不回傳

/** 一種形狀至少要出現在幾篇已發布文章，才算行為模式 */
export const MIN_SHAPE_ARTICLES = 3

/** 交會最多畫幾個技術 */
export const MAX_CONVERGE_TECHNIQUES = 2

export type BehaviorShapeKey = 'import' | 'diverge' | 'converge'

/** 圖上的一個條目；範例文章（anchor）永遠單獨畫，不分組 */
export interface ShapeEntry {
  id: string
  label: string
  type: GraphNodeType
  subtype: string | null
  url: string | null
  /** 「類型：次分類」，例如「文件：官方文件」、「技術：框架」、「實作」；沒有中文次分類的只寫類型 */
  kindLabel: string
  /** 第幾欄，從 0 開始（由左到右） */
  column: number
  anchor: boolean
  /** 停住的路：技術沒有任何實作使用 */
  deadEnd: boolean
  /** 交會的文章：它是因為談哪個技術（技術 id）才出現；其他條目是 null */
  via: string | null
}

/** 預設合起來的一組條目：同一欄、同樣的「類型：次分類」、同樣停住與否，交會的文章再依 via 分開 */
export interface ShapeGroup {
  id: string
  label: string
  type: GraphNodeType
  column: number
  deadEnd: boolean
  memberIds: string[]
}

/** 條目之間的一條線（沒合併過）；動詞給滑過線時顯示 */
export interface ShapeEdge {
  source: string
  target: string
  verb: string
}

/** 合併後的線：端點是條目 id 或群組 id；count 只給畫線粗細用，不顯示給讀者 */
export interface MergedShapeEdge {
  source: string
  target: string
  count: number
  verb: string
}

export interface BehaviorShape {
  key: BehaviorShapeKey
  /** 形狀名稱，例如「匯入（多對一）」；不含數量 */
  title: string
  /** 一行說明；不含數量 */
  description: string
  columnCount: number
  /** 有這個形狀的已發布文章數（只給判斷「3 篇以上」和測試用，不要寫進畫面） */
  articleCount: number
  /** 範例文章的條目 id；交會沒有 */
  anchorId: string | null
  entries: ShapeEntry[]
  groups: ShapeGroup[]
  edges: ShapeEdge[]
}

const SHAPE_TEXT: Record<
  BehaviorShapeKey,
  { title: string; description: string; columnCount: number }
> = {
  import: { title: '匯入（多對一）', description: '多份外部文件 → 一篇文章', columnCount: 2 },
  diverge: {
    title: '發散（一對多，跨次分類）',
    description: '一篇文章 → 不同次分類的多個技術 → 多個實作',
    columnCount: 3,
  },
  converge: { title: '交會（多對一）', description: '兩篇文章談同一個技術 → 實作', columnCount: 3 },
}

// 技術次分類的排列順序：照 useProjectsFilter 的分類順序（框架、語言、套件工具、執行環境、AI 工具）
const TECHNIQUE_SUBTYPE_ORDER = ['framework', 'language', 'packagetool', 'environment', 'assistant']

type ShapeGraphNode = GraphNodeDto

// ---------- 讀圖譜資料

interface GraphIndex {
  nodes: Map<string, ShapeGraphNode>
  /** 述詞 → 起點 id → 終點 id（去重，保留資料裡的先後） */
  out: Map<string, Map<string, string[]>>
  /** 已發布的文章，id 數字由小到大 */
  posts: ShapeGraphNode[]
}

const idNumber = (id: string) => Number(id.slice(id.lastIndexOf('-') + 1)) || 0
const byIdNumber = (a: { id: string }, b: { id: string }) => idNumber(a.id) - idNumber(b.id)
// 不用 localeCompare：結果跟系統語系無關，每次載入同一份資料排出同一個順序
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const compareLabel = (a: ShapeGraphNode, b: ShapeGraphNode) =>
  compareText(a.label.toLowerCase(), b.label.toLowerCase())

function buildIndex(dto: GraphDto | null | undefined): GraphIndex {
  const rawNodes = Array.isArray(dto?.nodes) ? dto.nodes : []
  const rawEdges = Array.isArray(dto?.edges) ? dto.edges : []
  const all = (rawNodes as (ShapeGraphNode | null | undefined)[]).filter(
    (n): n is ShapeGraphNode => !!n && typeof n.id === 'string' && typeof n.label === 'string',
  )
  const hasCoordinates = all.some((n) => typeof n.x === 'number')

  const visible = (n: ShapeGraphNode) => {
    if (n.type === 'documentation') return n.active === true
    if (n.type === 'implementation') return !(hasCoordinates && n.x === null)
    return n.type === 'technique'
  }
  const nodes = new Map(all.filter(visible).map((n) => [n.id, n]))

  const out: GraphIndex['out'] = new Map()
  for (const e of rawEdges) {
    if (!e || typeof e.predicate !== 'string' || e.source === e.target) continue
    if (!nodes.has(e.source) || !nodes.has(e.target)) continue
    let bySource = out.get(e.predicate)
    if (!bySource) out.set(e.predicate, (bySource = new Map()))
    const targets = bySource.get(e.source)
    if (!targets) bySource.set(e.source, [e.target])
    else if (!targets.includes(e.target)) targets.push(e.target)
  }

  const posts = [...nodes.values()]
    .filter((n) => n.type === 'documentation' && n.subtype === 'post')
    .sort(byIdNumber)
  return { nodes, out, posts }
}

const targetsOf = (ix: GraphIndex, predicate: string, id: string) =>
  ix.out.get(predicate)?.get(id) ?? []

/** 這個節點出發、predicate 邊的終點，只留指定型別的節點 */
function nodesOf(
  ix: GraphIndex,
  predicate: string,
  id: string,
  type: GraphNodeType,
): ShapeGraphNode[] {
  return targetsOf(ix, predicate, id)
    .map((t) => ix.nodes.get(t)!)
    .filter((n) => n.type === type)
}

/** 文章 about 的技術 */
const techniquesOfPost = (ix: GraphIndex, post: ShapeGraphNode) =>
  nodesOf(ix, 'about', post.id, 'technique')

/** 技術的實作：只算 usedBy */
const implementationsOf = (ix: GraphIndex, technique: ShapeGraphNode) =>
  nodesOf(ix, 'usedBy', technique.id, 'implementation')

/** 文章的外部來源：references 邊指到的文件，不含另一篇文章，也不含沒有 subtype 的（被遮掉的未公開文件） */
const citedDocuments = (ix: GraphIndex, post: ShapeGraphNode) =>
  nodesOf(ix, 'references', post.id, 'documentation').filter(
    (n) => typeof n.subtype === 'string' && n.subtype !== 'post',
  )

// ---------- 條目與分組

/** 「類型：次分類」，次分類的中文照前端現有的規則（nodeKindLabel、useProjectsFilter 的 CATEGORY_LABEL） */
function kindLabelOf(n: ShapeGraphNode): string {
  if (n.type === 'implementation') return TYPE_LABEL.implementation
  const typeLabel = TYPE_LABEL[n.type]
  if (n.type === 'documentation') {
    const kind = nodeKindLabel({ domainType: n.type, subtype: n.subtype })
    return kind === typeLabel ? typeLabel : `${typeLabel}：${kind}`
  }
  const sub =
    n.subtype && Object.hasOwn(CATEGORY_LABEL, n.subtype) ? CATEGORY_LABEL[n.subtype] : null
  return sub ? `${typeLabel}：${sub}` : typeLabel
}

function entryOf(
  n: ShapeGraphNode,
  column: number,
  extra: Partial<Pick<ShapeEntry, 'anchor' | 'deadEnd' | 'via'>> = {},
): ShapeEntry {
  return {
    id: n.id,
    label: n.label,
    type: n.type,
    subtype: n.subtype ?? null,
    url: n.url ?? null,
    kindLabel: kindLabelOf(n),
    column,
    anchor: extra.anchor ?? false,
    deadEnd: extra.deadEnd ?? false,
    via: extra.via ?? null,
  }
}

/**
 * 預設分組：範例文章不分組，其他條目依「欄、類型：次分類、停住與否、via」合成一組。
 * 組的先後：欄由左到右，同一欄裡正常的在前、停住的在後，再來照條目第一次出現的先後。
 */
function groupEntries(key: BehaviorShapeKey, entries: ShapeEntry[]): ShapeGroup[] {
  const byKey = new Map<string, ShapeGroup>()
  for (const entry of entries) {
    if (entry.anchor) continue
    const k = JSON.stringify([entry.column, entry.kindLabel, entry.deadEnd, entry.via])
    let g = byKey.get(k)
    if (!g) {
      g = {
        id: '',
        label: entry.kindLabel,
        type: entry.type,
        column: entry.column,
        deadEnd: entry.deadEnd,
        memberIds: [],
      }
      byKey.set(k, g)
    }
    g.memberIds.push(entry.id)
  }
  const sorted = [...byKey.values()]
    .map((g, i) => ({ g, i }))
    .sort(
      (a, b) => a.g.column - b.g.column || Number(a.g.deadEnd) - Number(b.g.deadEnd) || a.i - b.i,
    )
    .map(({ g }, j) => ({ ...g, id: `${key}-g${j}` }))
  return sorted
}

function assemble(
  key: BehaviorShapeKey,
  articleCount: number,
  entries: ShapeEntry[],
  edges: ShapeEdge[],
): BehaviorShape {
  return {
    key,
    ...SHAPE_TEXT[key],
    articleCount,
    anchorId: entries.find((e) => e.anchor)?.id ?? null,
    entries,
    groups: groupEntries(key, entries),
    edges,
  }
}

/** 取最大的一個；一樣大時取排在前面的（輸入已排好序，結果每次一樣） */
function maxBy<T>(items: T[], score: (item: T) => number): T | null {
  let best: T | null = null
  let bestScore = -Infinity
  for (const item of items) {
    const s = score(item)
    if (s > bestScore) {
      best = item
      bestScore = s
    }
  }
  return best
}

// ---------- 三種形狀

function buildImport(ix: GraphIndex): BehaviorShape | null {
  const withSources = ix.posts
    .map((post) => ({ post, sources: citedDocuments(ix, post) }))
    .filter((c) => c.sources.length > 0)
  if (withSources.length < MIN_SHAPE_ARTICLES) return null
  // 範例：引文最多的那篇
  const example = maxBy(withSources, (c) => c.sources.length)!
  const entries = [
    ...example.sources.map((s) => entryOf(s, 0)),
    entryOf(example.post, 1, { anchor: true }),
  ]
  const edges = example.sources.map((s) => ({
    source: s.id,
    target: example.post.id,
    verb: '被引用',
  }))
  return assemble('import', withSources.length, entries, edges)
}

function buildDiverge(ix: GraphIndex): BehaviorShape | null {
  const reach = (post: ShapeGraphNode) => {
    const impls = new Set<string>()
    for (const t of techniquesOfPost(ix, post))
      for (const i of implementationsOf(ix, t)) impls.add(i.id)
    return impls.size
  }
  // 談到的技術跨 2 種以上次分類，而且至少一個技術有實作使用
  const qualifying = ix.posts.filter((post) => {
    const techniques = techniquesOfPost(ix, post)
    const subtypes = new Set(techniques.map((t) => t.subtype ?? ''))
    return subtypes.size >= 2 && techniques.some((t) => implementationsOf(ix, t).length > 0)
  })
  if (qualifying.length < MIN_SHAPE_ARTICLES) return null
  // 範例：走到的實作最多的那篇
  const example = maxBy(qualifying, reach)!

  // 技術：有實作使用的在前，再依次分類（框架、語言…）、名稱；沒有實作使用的排最後，會單獨成一組
  const subtypeRank = (t: ShapeGraphNode) => {
    const i = TECHNIQUE_SUBTYPE_ORDER.indexOf(t.subtype ?? '')
    return i === -1 ? TECHNIQUE_SUBTYPE_ORDER.length : i
  }
  const techniques = techniquesOfPost(ix, example).sort(
    (a, b) =>
      Number(implementationsOf(ix, a).length === 0) -
        Number(implementationsOf(ix, b).length === 0) ||
      subtypeRank(a) - subtypeRank(b) ||
      compareLabel(a, b),
  )
  const row = new Map(techniques.map((t, i) => [t.id, i]))
  const users = new Map<string, number[]>() // 實作 id → 用它的技術列號
  for (const t of techniques) {
    for (const i of implementationsOf(ix, t))
      users.set(i.id, [...(users.get(i.id) ?? []), row.get(t.id)!])
  }
  // 實作：依用到它的技術的平均列號排，讓線少交叉；一樣時依名稱
  const mean = (id: string) => users.get(id)!.reduce((a, b) => a + b, 0) / users.get(id)!.length
  const implementations = [
    ...new Map(techniques.flatMap((t) => implementationsOf(ix, t)).map((i) => [i.id, i])).values(),
  ].sort((a, b) => mean(a.id) - mean(b.id) || compareLabel(a, b))

  const entries = [
    entryOf(example, 0, { anchor: true }),
    ...techniques.map((t) => entryOf(t, 1, { deadEnd: implementationsOf(ix, t).length === 0 })),
    ...implementations.map((i) => entryOf(i, 2)),
  ]
  const edges: ShapeEdge[] = [
    ...techniques.map((t) => ({ source: example.id, target: t.id, verb: '討論' })),
    ...techniques.flatMap((t) =>
      implementationsOf(ix, t).map((i) => ({ source: t.id, target: i.id, verb: '被使用' })),
    ),
  ]
  return assemble('diverge', qualifying.length, entries, edges)
}

function buildConverge(ix: GraphIndex): BehaviorShape | null {
  // 技術 → 談它的已發布文章（依文章 id 由小到大）
  const articlesOf = new Map<string, ShapeGraphNode[]>()
  for (const post of ix.posts) {
    for (const t of techniquesOfPost(ix, post))
      articlesOf.set(t.id, [...(articlesOf.get(t.id) ?? []), post])
  }
  const shared = [...articlesOf.entries()].filter(([, posts]) => posts.length >= 2)
  const articleIds = new Set(shared.flatMap(([, posts]) => posts.map((p) => p.id)))
  if (articleIds.size < MIN_SHAPE_ARTICLES) return null

  // 挑技術：實作多的先挑；沒有實作使用的不挑（圖要畫到實作）；跟已經挑到的共用文章的跳過；最多 2 個
  const candidates = shared
    .map(([id]) => ix.nodes.get(id)!)
    .map((technique) => ({ technique, implementations: implementationsOf(ix, technique) }))
    .filter((c) => c.implementations.length > 0)
    .sort(
      (a, b) =>
        b.implementations.length - a.implementations.length || byIdNumber(a.technique, b.technique),
    )
  const picks: typeof candidates = []
  const taken = new Set<string>()
  for (const c of candidates) {
    if (picks.length >= MAX_CONVERGE_TECHNIQUES) break
    const posts = articlesOf.get(c.technique.id)!
    if (posts.some((p) => taken.has(p.id))) continue
    picks.push(c)
    for (const p of posts) taken.add(p.id)
  }
  if (picks.length === 0) return null

  // 實作：照挑到的技術的先後，每個技術的實作依名稱，重複的只放一次
  const implementations = new Map<string, ShapeGraphNode>()
  for (const { implementations: impls } of picks) {
    for (const i of [...impls].sort(compareLabel)) implementations.set(i.id, i)
  }
  const entries = [
    ...picks.flatMap(({ technique }) =>
      articlesOf.get(technique.id)!.map((p) => entryOf(p, 0, { via: technique.id })),
    ),
    ...picks.map(({ technique }) => entryOf(technique, 1)),
    ...[...implementations.values()].map((i) => entryOf(i, 2)),
  ]
  const edges: ShapeEdge[] = [
    ...picks.flatMap(({ technique }) =>
      articlesOf
        .get(technique.id)!
        .map((p) => ({ source: p.id, target: technique.id, verb: '討論' })),
    ),
    ...picks.flatMap(({ technique, implementations: impls }) =>
      impls.map((i) => ({ source: technique.id, target: i.id, verb: '被使用' })),
    ),
  ]
  return assemble('converge', articleIds.size, entries, edges)
}

/**
 * 從圖譜資料算出行為模式的三種形狀，順序固定是匯入、發散、交會；出現在不到 3 篇文章的形狀不回傳，
 * 三種都不到就是空陣列。資料是 null、undefined 或欄位缺漏時也回空陣列，不丟錯。
 */
export function buildBehaviorShapes(dto: GraphDto | null | undefined): BehaviorShape[] {
  const ix = buildIndex(dto)
  return [buildImport(ix), buildDiverge(ix), buildConverge(ix)].filter(
    (s): s is BehaviorShape => s !== null,
  )
}

/**
 * 依「哪些群組現在是展開的」重新合併線：收合的群組，成員的線併到群組上；展開的群組，成員各畫各的線。
 * 範例文章不屬於任何群組，一直是自己。每條原本的線只會被算進一條合併後的線，所以不管展開哪些群組，
 * count 的總和都等於 shape.edges.length。不認得的群組 id 忽略。
 */
export function mergeShapeEdges(
  shape: Pick<BehaviorShape, 'groups' | 'edges'>,
  expandedGroupIds: Iterable<string> = [],
): MergedShapeEdge[] {
  const expanded = new Set(expandedGroupIds)
  const groupOf = new Map<string, string>()
  for (const g of shape.groups) {
    if (expanded.has(g.id)) continue
    for (const m of g.memberIds) groupOf.set(m, g.id)
  }
  const merged = new Map<string, MergedShapeEdge>()
  for (const e of shape.edges) {
    const source = groupOf.get(e.source) ?? e.source
    const target = groupOf.get(e.target) ?? e.target
    const k = JSON.stringify([source, target])
    const found = merged.get(k)
    if (found) found.count += 1
    else merged.set(k, { source, target, count: 1, verb: e.verb })
  }
  return [...merged.values()]
}
