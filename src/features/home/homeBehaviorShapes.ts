import type { GraphDto, GraphNodeDto, GraphNodeType } from '@/api/graph'
import { oldArticleId } from '@/data/articleIds'
import { TYPE_LABEL, nodeKindLabel } from '@/features/graph/graphTypes'
import { CATEGORY_LABEL } from '@/features/projects/useProjectsFilter'

// 首頁「行為模式」區塊的資料（第 4 版）：從圖譜資料（GET /api/graph，跟畫布同一份）算出三種路徑形狀，
// 不另外打 API。每種形狀輸出兩層：
// - abstract（抽象形狀）：只有「類型：次分類」層級的節點與線，沒有真名；不能點、不能展開。
//   線的 strokeWeight 是「有幾個實例走過這一段」，只給畫線粗細用，不顯示給讀者
// - instance（一組實例）：用真名畫的一條代表路徑，給預設收合的「看一個實例」
// 三種形狀：
// - 整理資料（import）：多份外部文件 → 一篇文章（文章的 references／referencesDocument 引文）
// - 延伸應用（diverge）：一篇文章 → 不同次分類的技術 → 實作
// - 常用技術（converge）：兩篇以上文章談同一個技術 → 實作
// 這個檔案只算資料，不畫圖；畫法在元件。
//
// 共同規則：
// - 文章有兩種存法（documentations、搬到 implementations 之後），節點在 api/graph.ts 的 unifyArticleNodes()
//   已經統一成 documentation＋post，邊也都從文章出發；這裡只需要認兩組述詞
// - 只用已發布的文章（subtype 是 post 而且 active 為 true）。沒登入時，未公開文件的 subtype 被遮成 null，
//   登入時 subtype 照給、靠 active 區分；兩個條件都要才算，缺 active（舊快照）一律不算
// - 技術 → 實作只看 usedBy；沒有版本的技術（例如 Vue）連它各版本（版本 isVersionOf Vue）用到的實作一起算
// - 不公開的實作排除：登入時後端也會回不公開的實作，但不給座標（x、y 是 null）。判斷是「這份資料有座標、
//   而這個實作的座標是 null」；整份資料都沒座標（舊版後端、排版暫時出錯）時無從分辨，一律當公開。
//   上次排版之後才加入的公開實作座標也是 null，會暫時被排除，到下次排版就恢復
// - 一種形狀要出現在 3 篇以上文章才輸出，不到的不回傳
// - 輸出裡沒有任何給畫面顯示的數量：名稱不帶數字，數字欄位只有欄位位置（column）和畫線粗細（strokeWeight）

/** 一種形狀至少要出現在幾篇已發布文章，才算行為模式 */
export const MIN_SHAPE_ARTICLES = 3

/** 整理資料的實例最多畫幾個來源，其餘用一個省略節點表示 */
export const INSTANCE_SOURCE_LIMIT = 3

/**
 * 整理資料的實例優先畫這幾個來源（標題是引文入庫時存的頁面標題）。站主只定了「只畫 3 個、其他用刪節號」，
 * 畫哪三個沒有指定；這三個是做預覽稿時挑的。
 * 範例文章的來源裡找不到的跳過，不足的依 pickInstanceSources 的規則補滿。
 */
export const PREFERRED_INSTANCE_SOURCES: readonly string[] = [
  'Vite：Why Vite',
  'Vue Router：不同的歷史模式',
  'spa-github-pages',
]

export type BehaviorShapeKey = 'import' | 'diverge' | 'converge'

/** 抽象圖的節點：只有「類型：次分類」，沒有真名 */
export interface AbstractNode {
  id: string
  /** 「類型：次分類」，例如「文件：官方文件」、「技術：框架」、「實作」；常用技術的技術節點只寫「技術」 */
  label: string
  type: GraphNodeType
  /** 第幾欄，從 0 開始（由左到右） */
  column: number
}

/** 抽象圖的線；strokeWeight 只給畫線粗細用（走過這一段的實例數），不要顯示 */
export interface AbstractEdge {
  source: string
  target: string
  verb: string
  strokeWeight: number
}

/** 實例圖的節點；ellipsis 是「還有其他來源」的省略節點，不是真的條目，沒有圖示、不能點 */
export interface InstanceNode {
  id: string
  label: string
  type: GraphNodeType
  subtype: string | null
  url: string | null
  /** 「類型：次分類」；省略節點是空字串 */
  kindLabel: string
  column: number
  /** 範例文章（整理資料、延伸應用的文章） */
  anchor: boolean
  /** 停住的路：技術沒有任何實作使用 */
  deadEnd: boolean
  ellipsis: boolean
}

/** 實例圖的線；動詞給滑過線時顯示；ellipsis 是接到省略節點的線（畫虛線） */
export interface InstanceEdge {
  source: string
  target: string
  verb: string
  ellipsis: boolean
}

export interface BehaviorShape {
  key: BehaviorShapeKey
  /** 形狀名稱：整理資料、延伸應用、常用技術 */
  title: string
  columnCount: number
  abstract: { nodes: AbstractNode[]; edges: AbstractEdge[] }
  instance: {
    /** 範例文章的節點 id；常用技術沒有 */
    anchorId: string | null
    nodes: InstanceNode[]
    edges: InstanceEdge[]
  }
}

const SHAPE_TEXT: Record<BehaviorShapeKey, { title: string; columnCount: number }> = {
  import: { title: '整理資料', columnCount: 2 },
  diverge: { title: '延伸應用', columnCount: 3 },
  converge: { title: '常用技術', columnCount: 3 },
}

const VERB = { cited: '被引用', about: '討論', usedBy: '被使用' } as const

// 技術次分類的排列順序：照 useProjectsFilter 的分類順序（框架、語言、套件工具、執行環境、AI 工具）
const TECHNIQUE_SUBTYPE_ORDER = ['framework', 'language', 'packagetool', 'environment', 'assistant']

type ShapeGraphNode = GraphNodeDto

// ---------- 讀圖譜資料

interface GraphIndex {
  nodes: Map<string, ShapeGraphNode>
  /** 述詞 → 起點 id → 終點 id（去重，保留資料裡的先後） */
  out: Map<string, Map<string, string[]>>
  /** 已發布的文章，編號由小到大；搬過的文章用舊編號排，搬移前後與搬到一半順序都相同 */
  posts: ShapeGraphNode[]
}

const idNumber = (id: string) => Number(id.slice(id.lastIndexOf('-') + 1)) || 0
const byIdNumber = (a: { id: string }, b: { id: string }) => idNumber(a.id) - idNumber(b.id)
const articleOrder = (id: string) =>
  (id.startsWith('implementation-') ? oldArticleId(idNumber(id)) : null) ?? idNumber(id)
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
    .sort((a, b) => articleOrder(a.id) - articleOrder(b.id))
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

/** 文章討論的技術（about；搬過的文章是 discussesTechnique） */
const techniquesOfPost = (ix: GraphIndex, post: ShapeGraphNode) => [
  ...nodesOf(ix, 'about', post.id, 'technique'),
  ...nodesOf(ix, 'discussesTechnique', post.id, 'technique'),
]

/**
 * 技術的實作：只算 usedBy。連到它任一版本的實作也算它的（用了 Vue 3 就是用了 Vue），版本自己不反過來拿
 * 主技術的實作。同一個實作只列一次，依 id 由小到大：結果跟實作連到主技術還是版本無關
 */
function implementationsOf(ix: GraphIndex, technique: ShapeGraphNode): ShapeGraphNode[] {
  const versionIds = [...(ix.out.get('isVersionOf') ?? [])]
    .filter(([, bases]) => bases.includes(technique.id))
    .map(([versionId]) => versionId)
  const found = [technique.id, ...versionIds].flatMap((id) =>
    nodesOf(ix, 'usedBy', id, 'implementation'),
  )
  return [...new Map(found.map((i) => [i.id, i])).values()].sort(byIdNumber)
}

/** 文章的外部來源：references（搬過的文章是 referencesDocument）邊指到的文件，不含另一篇文章，也不含沒有 subtype 的（被遮掉的未公開文件） */
const citedDocuments = (ix: GraphIndex, post: ShapeGraphNode) =>
  [
    ...nodesOf(ix, 'references', post.id, 'documentation'),
    ...nodesOf(ix, 'referencesDocument', post.id, 'documentation'),
  ].filter((n) => typeof n.subtype === 'string' && n.subtype !== 'post')

// ---------- 節點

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

const subtypeRank = (t: ShapeGraphNode) => {
  const i = TECHNIQUE_SUBTYPE_ORDER.indexOf(t.subtype ?? '')
  return i === -1 ? TECHNIQUE_SUBTYPE_ORDER.length : i
}

function instanceNode(
  n: ShapeGraphNode,
  column: number,
  extra: { anchor?: boolean; deadEnd?: boolean } = {},
): InstanceNode {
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
    ellipsis: false,
  }
}

const instanceEdge = (source: string, target: string, verb: string, ellipsis = false) => ({
  source,
  target,
  verb,
  ellipsis,
})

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

/** 數出「每個 key 有幾個實例」，依 order 排好後回傳 [key, 實例數] */
function countInstances<K>(perInstance: K[][], order: (a: K, b: K) => number): [K, number][] {
  const counts = new Map<K, number>()
  for (const keys of perInstance)
    for (const k of new Set(keys)) counts.set(k, (counts.get(k) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => order(a[0], b[0]))
}

// ---------- 三種形狀

/**
 * 整理資料的實例要畫的來源：先放 PREFERRED_INSTANCE_SOURCES 裡找得到的，不足 INSTANCE_SOURCE_LIMIT 個時，
 * 先補還沒出現的次分類（每種各一個），再照資料順序補。
 */
function pickInstanceSources(sources: ShapeGraphNode[]): ShapeGraphNode[] {
  const picked: ShapeGraphNode[] = []
  for (const label of PREFERRED_INSTANCE_SOURCES) {
    const found = sources.find((s) => s.label === label && !picked.includes(s))
    if (found && picked.length < INSTANCE_SOURCE_LIMIT) picked.push(found)
  }
  const kinds = new Set(picked.map(kindLabelOf))
  for (const s of sources) {
    if (picked.length >= INSTANCE_SOURCE_LIMIT) break
    if (picked.includes(s) || kinds.has(kindLabelOf(s))) continue
    picked.push(s)
    kinds.add(kindLabelOf(s))
  }
  for (const s of sources) {
    if (picked.length >= INSTANCE_SOURCE_LIMIT) break
    if (!picked.includes(s)) picked.push(s)
  }
  return picked
}

function buildImport(ix: GraphIndex): BehaviorShape | null {
  const withSources = ix.posts
    .map((post) => ({ post, sources: citedDocuments(ix, post) }))
    .filter((c) => c.sources.length > 0)
  if (withSources.length < MIN_SHAPE_ARTICLES) return null

  // 抽象：每種來源的次分類各一個節點，線的粗細＝有幾篇文章引用了這一種；順序由多到少，一樣多的照第一次出現
  const kinds = countInstances(
    withSources.map((c) => c.sources.map(kindLabelOf)),
    () => 0,
  )
  kinds.sort((a, b) => b[1] - a[1])
  const articleId = 'import-article'
  const abstractNodes: AbstractNode[] = [
    ...kinds.map(([label], i) => ({
      id: `import-source-${i}`,
      label,
      type: 'documentation' as const,
      column: 0,
    })),
    { id: articleId, label: kindLabelOf(withSources[0]!.post), type: 'documentation', column: 1 },
  ]
  const abstractEdges: AbstractEdge[] = kinds.map(([, weight], i) => ({
    source: `import-source-${i}`,
    target: articleId,
    verb: VERB.cited,
    strokeWeight: weight,
  }))

  // 實例：引文最多的那篇，只畫幾個來源，其餘用一個省略節點
  const example = maxBy(withSources, (c) => c.sources.length)!
  const shown = pickInstanceSources(example.sources)
  const hasMore = example.sources.length > shown.length
  const nodes: InstanceNode[] = [
    ...shown.map((s) => instanceNode(s, 0)),
    ...(hasMore
      ? [
          {
            id: 'import-ellipsis',
            label: '…',
            type: 'documentation' as const,
            subtype: null,
            url: null,
            kindLabel: '',
            column: 0,
            anchor: false,
            deadEnd: false,
            ellipsis: true,
          },
        ]
      : []),
    instanceNode(example.post, 1, { anchor: true }),
  ]
  const edges = [
    ...shown.map((s) => instanceEdge(s.id, example.post.id, VERB.cited)),
    ...(hasMore ? [instanceEdge('import-ellipsis', example.post.id, VERB.cited, true)] : []),
  ]
  return {
    key: 'import',
    ...SHAPE_TEXT.import,
    abstract: { nodes: abstractNodes, edges: abstractEdges },
    instance: { anchorId: example.post.id, nodes, edges },
  }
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

  // 抽象：文章 → 有實作使用的技術的次分類 → 實作；沒有實作使用的技術不畫。線的粗細＝有幾篇文章走這一段
  const subtypeOf = new Map<string, ShapeGraphNode>() // 「類型：次分類」→ 代表它的技術（排序用）
  const perArticle = qualifying.map((post) =>
    techniquesOfPost(ix, post)
      .filter((t) => implementationsOf(ix, t).length > 0)
      .map((t) => {
        const label = kindLabelOf(t)
        if (!subtypeOf.has(label)) subtypeOf.set(label, t)
        return label
      }),
  )
  const kinds = countInstances(
    perArticle,
    (a, b) => subtypeRank(subtypeOf.get(a)!) - subtypeRank(subtypeOf.get(b)!) || compareText(a, b),
  )
  const abstractNodes: AbstractNode[] = [
    { id: 'diverge-article', label: kindLabelOf(qualifying[0]!), type: 'documentation', column: 0 },
    ...kinds.map(([label], i) => ({
      id: `diverge-technique-${i}`,
      label,
      type: 'technique' as const,
      column: 1,
    })),
    {
      id: 'diverge-implementation',
      label: TYPE_LABEL.implementation,
      type: 'implementation',
      column: 2,
    },
  ]
  const abstractEdges: AbstractEdge[] = [
    ...kinds.map(([, weight], i) => ({
      source: 'diverge-article',
      target: `diverge-technique-${i}`,
      verb: VERB.about,
      strokeWeight: weight,
    })),
    ...kinds.map(([, weight], i) => ({
      source: `diverge-technique-${i}`,
      target: 'diverge-implementation',
      verb: VERB.usedBy,
      strokeWeight: weight,
    })),
  ]

  // 實例：走到的實作最多的那篇
  const example = maxBy(qualifying, reach)!
  // 技術：有實作使用的在前，再依次分類（框架、語言…）、名稱；沒有實作使用的排最後（停住的路）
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

  const nodes = [
    instanceNode(example, 0, { anchor: true }),
    ...techniques.map((t) =>
      instanceNode(t, 1, { deadEnd: implementationsOf(ix, t).length === 0 }),
    ),
    ...implementations.map((i) => instanceNode(i, 2)),
  ]
  const edges = [
    ...techniques.map((t) => instanceEdge(example.id, t.id, VERB.about)),
    ...techniques.flatMap((t) =>
      implementationsOf(ix, t).map((i) => instanceEdge(t.id, i.id, VERB.usedBy)),
    ),
  ]
  return {
    key: 'diverge',
    ...SHAPE_TEXT.diverge,
    abstract: { nodes: abstractNodes, edges: abstractEdges },
    instance: { anchorId: example.id, nodes, edges },
  }
}

function buildConverge(ix: GraphIndex): BehaviorShape | null {
  // 技術 → 談它的已發布文章（依文章 id 由小到大）
  const articlesOf = new Map<string, ShapeGraphNode[]>()
  for (const post of ix.posts) {
    for (const t of techniquesOfPost(ix, post))
      articlesOf.set(t.id, [...(articlesOf.get(t.id) ?? []), post])
  }
  // 被 2 篇以上文章談到、而且有實作使用的技術（沒有實作的，圖畫不到實作，不算）
  const shared = [...articlesOf.entries()]
    .filter(([, posts]) => posts.length >= 2)
    .map(([id]) => ix.nodes.get(id)!)
    .map((technique) => ({ technique, implementations: implementationsOf(ix, technique) }))
    .filter((c) => c.implementations.length > 0)
  const articleIds = new Set(
    shared.flatMap((c) => articlesOf.get(c.technique.id)!.map((p) => p.id)),
  )
  if (articleIds.size < MIN_SHAPE_ARTICLES) return null

  // 抽象：兩篇文章 → 技術 → 實作；線的粗細＝有幾個這樣的技術
  const weight = shared.length
  const abstractNodes: AbstractNode[] = [
    {
      id: 'converge-article-0',
      label: kindLabelOf(ix.posts[0]!),
      type: 'documentation',
      column: 0,
    },
    {
      id: 'converge-article-1',
      label: kindLabelOf(ix.posts[0]!),
      type: 'documentation',
      column: 0,
    },
    { id: 'converge-technique', label: TYPE_LABEL.technique, type: 'technique', column: 1 },
    {
      id: 'converge-implementation',
      label: TYPE_LABEL.implementation,
      type: 'implementation',
      column: 2,
    },
  ]
  const abstractEdges: AbstractEdge[] = [
    {
      source: 'converge-article-0',
      target: 'converge-technique',
      verb: VERB.about,
      strokeWeight: weight,
    },
    {
      source: 'converge-article-1',
      target: 'converge-technique',
      verb: VERB.about,
      strokeWeight: weight,
    },
    {
      source: 'converge-technique',
      target: 'converge-implementation',
      verb: VERB.usedBy,
      strokeWeight: weight,
    },
  ]

  // 實例：實作最多的那個技術（一樣多取 id 較小的）
  const pick = maxBy(
    [...shared].sort((a, b) => byIdNumber(a.technique, b.technique)),
    (c) => c.implementations.length,
  )!
  const articles = articlesOf.get(pick.technique.id)!
  const implementations = [...pick.implementations].sort(compareLabel)
  const nodes = [
    ...articles.map((p) => instanceNode(p, 0)),
    instanceNode(pick.technique, 1),
    ...implementations.map((i) => instanceNode(i, 2)),
  ]
  const edges = [
    ...articles.map((p) => instanceEdge(p.id, pick.technique.id, VERB.about)),
    ...implementations.map((i) => instanceEdge(pick.technique.id, i.id, VERB.usedBy)),
  ]
  return {
    key: 'converge',
    ...SHAPE_TEXT.converge,
    abstract: { nodes: abstractNodes, edges: abstractEdges },
    instance: { anchorId: null, nodes, edges },
  }
}

/**
 * 從圖譜資料算出行為模式的三種形狀，順序固定是整理資料、延伸應用、常用技術；出現在不到 3 篇文章的形狀不回傳，
 * 三種都不到就是空陣列。資料是 null、undefined 或欄位缺漏時也回空陣列，不丟錯。
 */
export function buildBehaviorShapes(dto: GraphDto | null | undefined): BehaviorShape[] {
  const ix = buildIndex(dto)
  return [buildImport(ix), buildDiverge(ix), buildConverge(ix)].filter(
    (s): s is BehaviorShape => s !== null,
  )
}
