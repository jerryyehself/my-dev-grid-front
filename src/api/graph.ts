import { apiGet, describeLoadError } from './client'

// 對應後端 GraphController@index（my-dev-grid GET /api/graph）的回傳形狀：
// nodes 來自 Documentation/Technique/Implementation 三張表，id 是 "<type>-<id>"；
// edges 來自三張 pivot 表（documentation<->technique / documentation<->implementation /
// technique<->implementation）+ entity_relations（同型別關聯，例如 technique<->technique
// 的 requires/isRequiredBy），relation_id 已經在後端解析成 Relation 的 name 當 predicate。
export type GraphNodeType = 'documentation' | 'technique' | 'implementation'

export interface GraphNodeDto {
  id: string
  // 經過 unifyArticleNodes() 之後，搬到 implementations 的文章這裡也是 documentation，跟 id 的開頭不同；
  // 要知道節點是什麼類別看這個欄位，不要從 id 拆
  type: GraphNodeType
  label: string
  // 只有 implementation 節點會有值（git_repo_created_at，來自 GitHub API）；
  // documentation/technique 完全沒有對應的時間欄位，後端一律回傳 null，不是漏傳。
  created_at: string | null
  // 2026-09-30 後端加的：文章節點的子類（post 是自己寫的文章、sourcesite 是官方文件這類參考資料）
  // 與外部網址，節點彈窗靠它決定連去哪（見 components/graphNodeLink.ts）。技術的 subtype 是分類名稱；
  // 實作一律 null，只有搬到 implementations 的文章是 work（unifyArticleNodes() 會換成 post）；
  // 2026-10-04 以前的示範資料快照沒有這兩個欄位，所以是 optional
  subtype?: string | null
  url?: string | null
  // 文件或文章是否已公開；技術、專案一律 true。舊後端沒有這個欄位
  active?: boolean
  // 停用的技術是 true。舊後端與示範資料快照沒有這個欄位
  deprecated?: boolean
  // 首頁網路圖的座標（單位 pt，原點左上、y 向下），後端依沒登入時看得到的公開圖排好，
  // 落在 layout.rings 的其中一圈上（圈依連結數分，節點類別看 type）。null＝不在首頁圖上：引用文件、未公開的文件、
  // 登入才看得到的不公開實作、上次排版之後才加入的節點；舊後端沒有這兩個欄位
  x?: number | null
  y?: number | null
}

export interface GraphEdgeDto {
  source: string
  target: string
  predicate: string | null
  label: string | null
  relation_id: number | null
  /** @deprecated 後端之後會移除這個欄位；現在一律是 false，前端不再依它改變畫面 */
  stale?: boolean
}

/** 首頁圖的圈：hub 在中心、middle 在中間、outer 在最外面；依連結數分，不是依類別 */
export type GraphLayoutRingKey = 'hub' | 'middle' | 'outer'

export interface GraphLayoutRingDto {
  key: GraphLayoutRingKey
  /** 這一圈的半徑（pt） */
  r: number
}

export interface GraphLayoutDto {
  width: number
  height: number
  center: { x: number; y: number }
  rings: GraphLayoutRingDto[]
}

export interface GraphDto {
  nodes: GraphNodeDto[]
  edges: GraphEdgeDto[]
  // 首頁網路圖的版面（pt）：外框、圓心與同心圓。圈由內到外是 hub、middle、outer，依連結數平均分三圈，
  // 沒有節點的圈不會出現（只有一組時只有 hub、兩組時是 hub 與 outer），所以要用 key 找圈、讀 r，不能假設位置。版面排失敗、後端從來沒排好過時是 null；舊後端沒有這個欄位
  layout?: GraphLayoutDto | null
}

export function fetchGraph(): Promise<GraphDto> {
  return apiGet<GraphDto>('/graph')
}

// 對應後端 GraphController@path（GET /api/graph/path）：起訖點之間的最短路徑（BFS，
// 邊當無向處理）。found=false 時 nodes/edges 都是空陣列，不是缺欄位。
// 節點沒有 subtype，光看回應分不出文章和專案，畫之前要先經過 unifyPathArticles()。
export interface GraphPathNodeDto {
  id: string
  type: GraphNodeType
  label: string
}

// storedDirection/hasDefinedReverse 只在意義上屬於「逆著關係本來存的方向走」時才有
// 判斷價值：forward 一律 hasDefinedReverse=true（用不上這個欄位，走的就是關係本來的
// 方向）；reverse 時如果對應的 reverse_id 沒有解析到真正的反向關係，predicate 會退回
// 原本正向的名稱顯示，這時 hasDefinedReverse 是 false，前端要用視覺區分標示「這個方向
// 沒有定義過的語意，是借用的」。
export interface GraphPathEdgeDto {
  source: string
  target: string
  predicate: string | null
  label: string | null
  relation_id: number | null
  storedDirection: 'forward' | 'reverse'
  hasDefinedReverse: boolean
}

export interface GraphPathDto {
  found: boolean
  nodes: GraphPathNodeDto[]
  edges: GraphPathEdgeDto[]
}

export function fetchGraphPath(start: string, end: string): Promise<GraphPathDto> {
  return apiGet<GraphPathDto>(`/graph/path?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`)
}

// 2026-10-04 從正式環境的 GET /api/graph 存下來的快照（60 節點、88 邊，含
// GraphController 補上的 created_at、subtype、url 欄位；原本是 2026-09-03 的 18 節點版），
// 只給「單機展示、後端沒起來」這種
// 情境當保底填充用——不是常態資料來源。用真實查過的一份快照，不是編的示意資料。
// 之後資料庫內容變了，這份快照不會跟著變，僅供展示用途，不代表目前的真實狀態。
import graphDemoFixture from '@/data/graphDemoFixture.json'

/**
 * 拿掉「已停用而且沒有任何連線」的技術節點（多半是合併掉的舊技術）；還有連線的停用技術照樣留著，
 * 讀者才看得到那些專案、文章連到什麼。首頁與 /graph 都吃 fetchGraphOrDemo()，在那裡套一次就好。
 * 沒有要拿掉的節點時原樣回傳同一個物件。
 */
export function dropUnlinkedDeprecatedTechniques(dto: GraphDto): GraphDto {
  if (!Array.isArray(dto?.nodes) || !Array.isArray(dto.edges)) return dto
  const linked = new Set(dto.edges.flatMap((e) => [e.source, e.target]))
  const nodes = dto.nodes.filter(
    (n) => !(n.type === 'technique' && n.deprecated === true && !linked.has(n.id)),
  )
  return nodes.length === dto.nodes.length ? dto : { ...dto, nodes }
}

/** 文章搬到 implementations 之後，圖譜 API 給它的 subtype；其他實作的 subtype 一律是 null */
const ARTICLE_WORK_SUBTYPE = 'work'

/** 以文章為受詞的述詞 → 同一條關係從文章出發的說法（後端的反向述詞） */
const FROM_ARTICLE_PREDICATE: Record<string, string> = {
  techniqueDiscussedBy: 'discussesTechnique',
  projectDiscussedBy: 'discussesProject',
  documentReferencedBy: 'referencesDocument',
  workReferencedBy: 'referencesWork',
  influencedByWork: 'influencesProject',
}

/**
 * 文章有兩種存法：documentation＋post，或搬到 implementations 之後的 implementation＋work。這裡把後者換成前者，
 * 圖譜其他地方（顏色、類別、篩選、草稿、間接關聯、行為模式、連結）只要認一種文章，搬移前後、搬到一半都一樣。
 * - id 不變（implementation-23），連到文章頁、查路徑都靠它
 * - 文章排到最前面，跟原本在文件類裡的位置差不多：路徑查詢的候選清單只列前幾筆，排到專案那段會被擠掉
 * - 連到這些文章的邊一律改成從文章出發（後端有幾張連結表固定以另一端為主詞），箭頭方向才跟原本相同。
 *   relation_id 是原本那個方向的述詞編號，換了方向就不適用，給 null
 * 沒有搬過的文章時原樣回傳同一個物件。
 */
export function unifyArticleNodes(dto: GraphDto): GraphDto {
  if (!Array.isArray(dto?.nodes) || !Array.isArray(dto.edges)) return dto
  const isWork = (n: GraphNodeDto) => n.type === 'implementation' && n.subtype === ARTICLE_WORK_SUBTYPE
  const articles = dto.nodes
    .filter(isWork)
    .map((n) => ({ ...n, type: 'documentation' as const, subtype: 'post' }))
  if (!articles.length) return dto
  const articleIds = new Set(articles.map((n) => n.id))
  return {
    ...dto,
    nodes: [...articles, ...dto.nodes.filter((n) => !isWork(n))],
    edges: dto.edges.map((e) => {
      const predicate =
        e.predicate && articleIds.has(e.target) && Object.hasOwn(FROM_ARTICLE_PREDICATE, e.predicate)
          ? FROM_ARTICLE_PREDICATE[e.predicate]!
          : null
      if (!predicate) return e
      return { ...e, source: e.target, target: e.source, predicate, label: predicate, relation_id: null }
    }),
  }
}

/**
 * 路徑上搬過的文章也換成 documentation，跟圖上的同一篇文章一致。用 id 去查 graph（unifyArticleNodes() 之後、
 * 還沒藏起草稿的整張圖：登入時路徑可以經過草稿）。沒有要換的節點時原樣回傳同一個物件。
 */
export function unifyPathArticles(path: GraphPathDto, graph: GraphDto): GraphPathDto {
  const typeOf = new Map(graph.nodes.map((n) => [n.id, n.type]))
  if (path.nodes.every((n) => (typeOf.get(n.id) ?? n.type) === n.type)) return path
  return { ...path, nodes: path.nodes.map((n) => ({ ...n, type: typeOf.get(n.id) ?? n.type })) }
}

// 正常打 API；載入失敗（沒開後端、伺服器錯誤等）才退回上面那份快照，並且回報
// loadError（錯誤訊息，成功時 null），讓畫面顯示錯誤訊息，不能悄悄拿舊資料冒充真資料。
export async function fetchGraphOrDemo(): Promise<{ dto: GraphDto; loadError: string | null }> {
  try {
    return { dto: unifyArticleNodes(dropUnlinkedDeprecatedTechniques(await fetchGraph())), loadError: null }
  } catch (e) {
    console.warn('[graph] 載入失敗，改用示範資料快照', e)
    return { dto: graphDemoFixture as GraphDto, loadError: describeLoadError(e) }
  }
}
