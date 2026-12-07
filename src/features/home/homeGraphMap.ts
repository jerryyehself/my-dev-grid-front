import type { GraphDto, GraphLayoutRingKey, GraphNodeType, GraphPathDto } from '@/api/graph'
import { LABEL_MAX_WIDTH_PX, truncateLabel } from '@/features/graph/labels'

// 首頁網路圖：同心圓、只能看。座標全部來自後端（GET /api/graph 的 x、y 與 layout，後端
// HomeGraphLayout 排好的），前端只把整張圖等比縮放進容器，不跑力模擬。這裡放純邏輯：
// 判斷資料能不能這樣畫、把後端的 pt 換成螢幕 px、算節點名稱的擺放；畫面在 HomeGraphMap.vue。
// 圈是依連結數分的（hub 最多、middle、outer），不是依類別：節點屬於哪一圈看它離圓心多遠，
// 節點是什麼類別（技術、實作、文件）只看 type，在畫面上只靠顏色分。
// 資料沒有版面（舊後端、版面排失敗）時 buildHomeGraphMap 回 null，首頁改顯示一句說明、不畫圖。

/** 圖最高（也是最寬）幾 px：容器更寬時圖不再放大，置中 */
export const MAX_STAGE_PX = 800
/** 節點名稱的字級（px），中文標籤的下限 13px */
export const LABEL_PX = 13
/**
 * 圖畫到最寬（MAX_STAGE_PX）時，最外圈的左右兩側才多留名稱的空間；比這窄就不留，整張圖盡量放大，放不下的
 * 名稱不畫。拿容器寬度跟它比，所以容器寬 800px 以上（圖正好 800 寬）都留，不會有「圖已經 800 寬、
 * 卻沒留空間」的一段
 */
export const OUTER_ROOM_MIN_STAGE_PX = MAX_STAGE_PX
/** 容器夠寬時，圖最外圈外面（左右各）留給名稱的寬度（px） */
export const OUTER_LABEL_ROOM_PX = 110
/** 名稱至少要有這麼多 px 的空間才畫（約三個中文字），不然截出來只剩「…」 */
const MIN_LABEL_ROOM_PX = 40
/** 名稱離節點邊緣的距離（px），朝左右放時 */
const LABEL_GAP_X_PX = 6
/** 名稱離節點邊緣的距離（px），放上方、下方時 */
const LABEL_GAP_Y_PX = 4
/** 名稱的框高（px） */
const LABEL_H_PX = 16
/** 框左右多留的 px，兩個名稱的框至少隔這麼遠才算沒重疊 */
const LABEL_PAD_X_PX = 2
/** 離正上方、正下方這個角度以內的節點，名稱改放上方或下方（一個上一個下交錯），不朝左右放 */
export const LABEL_VERTICAL_CAP_DEG = 30
/** 節點圓半徑（px）：關係越多越大，8 條封頂。手機上整張圖只有三百多 px 寬，用 px 定大小才不會縮成點 */
export const NODE_R_MIN_PX = 4
export const NODE_R_STEP_PX = 0.4
export const NODE_R_MAX_DEGREE = 8
/**
 * 點擊範圍半徑（px）：直徑 24px，WCAG 2.2 的 2.5.8 目標尺寸下限，看不見、不改畫面。
 * hub 圈在手機上相鄰節點只隔約 19px，點擊範圍會互相蓋住，所以點到重疊處時改用 nearestNode 挑離手指最近的節點
 */
export const HIT_RADIUS_PX = 12
/** 圖的四周留白（px）：放得下最大的節點、選取外框，以及最外圈正上方、正下方節點的名稱（一行高加間距） */
export const EDGE_PAD_PX = 28

/** 圈由內到外的順序 */
const RING_KEYS: GraphLayoutRingKey[] = ['hub', 'middle', 'outer']

export interface MapNode {
  id: string
  type: GraphNodeType
  label: string
  subtype: string | null
  url: string | null
  /** 節點在哪一圈：離圓心的距離最接近哪一圈的半徑 */
  ring: GraphLayoutRingKey
  /** 圓心為原點的座標（pt，y 向下） */
  dx: number
  dy: number
  degree: number
}

export interface MapEdge {
  key: string
  source: string
  target: string
}

export interface MapRing {
  key: GraphLayoutRingKey
  /** pt */
  r: number
}

export interface HomeGraphMap {
  /** 由內到外，只含後端給的、key 認得而且半徑有效的圈 */
  rings: MapRing[]
  /** 整張圖的半徑（pt）：最外圈與離圓心最遠的節點取大的，縮放以它為準 */
  extent: number
  /** 照圈由內到外、同一圈裡由正上方順時針的順序 */
  nodes: MapNode[]
  edges: MapEdge[]
  neighbors: Map<string, Set<string>>
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** 無向邊的鍵：兩端排序後接起來，路線的邊跟圖上的邊用同一個鍵比對 */
export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** 節點半徑（px） */
export function nodeRadiusPx(degree: number): number {
  return NODE_R_MIN_PX + Math.min(degree, NODE_R_MAX_DEGREE) * NODE_R_STEP_PX
}

/** 由正上方開始順時針的角度（0 到 2π）。螢幕座標 y 向下 */
function clockwiseFromTop(dx: number, dy: number): number {
  const a = Math.atan2(dx, -dy)
  return a < 0 ? a + 2 * Math.PI : a
}

/**
 * 整理成可以直接畫的形狀；畫不出來時回 null（呼叫端顯示一句說明）：
 * - 沒有 layout（舊後端、版面排失敗）、圓心不是有限數字、沒有 key 認得而且半徑有效的圈
 * - 一個畫得出來的節點都沒有
 * 圈用 key（hub、middle、outer）認，半徑讀 r：後端只列有節點的圈（一組時只有 hub，兩組時是 hub 與 outer），
 * 所以不能假設圈的位置或固定半徑。節點只要有有限的座標、active 不是 false 就畫，不看類別；座標是 null 的
 * （引用文件、未公開的文件、登入才看得到的不公開實作、上次排版之後才加入的節點）不畫。
 * 節點屬於哪一圈，看它離圓心的距離最接近哪一圈的半徑。
 * 邊只留兩端都畫得出來的、一對節點只留一條；節點大小用畫出來的邊算。
 */
export function buildHomeGraphMap(dto: GraphDto): HomeGraphMap | null {
  const layout = dto.layout
  if (!layout || !finite(layout.center?.x) || !finite(layout.center?.y) || !Array.isArray(layout.rings)) return null
  const rings: MapRing[] = []
  for (const r of layout.rings) {
    if (!RING_KEYS.includes(r?.key) || !finite(r.r) || r.r <= 0 || rings.some((x) => x.key === r.key)) continue
    rings.push({ key: r.key, r: r.r })
  }
  rings.sort((a, b) => a.r - b.r)
  if (!rings.length) return null

  const placed = dto.nodes.filter((n) => n.active !== false && finite(n.x) && finite(n.y))
  if (!placed.length) return null

  const ids = new Set(placed.map((n) => n.id))
  const neighbors = new Map<string, Set<string>>(placed.map((n) => [n.id, new Set<string>()]))
  const edges: MapEdge[] = []
  const seen = new Set<string>()
  for (const e of dto.edges) {
    if (e.source === e.target || !ids.has(e.source) || !ids.has(e.target)) continue
    const key = edgeKey(e.source, e.target)
    if (seen.has(key)) continue
    seen.add(key)
    edges.push({ key, source: e.source, target: e.target })
    neighbors.get(e.source)!.add(e.target)
    neighbors.get(e.target)!.add(e.source)
  }

  const ringIndex = new Map(rings.map((r, i) => [r.key, i]))
  const nodes: MapNode[] = placed
    .map((n) => {
      const dx = (n.x as number) - layout.center.x
      const dy = (n.y as number) - layout.center.y
      const dist = Math.hypot(dx, dy)
      const ring = rings.reduce((best, r) => (Math.abs(r.r - dist) < Math.abs(best.r - dist) ? r : best), rings[0]!)
      return {
        id: n.id,
        type: n.type,
        label: n.label,
        subtype: n.subtype ?? null,
        url: n.url ?? null,
        ring: ring.key,
        dx,
        dy,
        degree: neighbors.get(n.id)!.size,
      }
    })
    .sort(
      (a, b) =>
        ringIndex.get(a.ring)! - ringIndex.get(b.ring)! ||
        clockwiseFromTop(a.dx, a.dy) - clockwiseFromTop(b.dx, b.dy),
    )
  const extent = Math.max(rings[rings.length - 1]!.r, ...nodes.map((n) => Math.hypot(n.dx, n.dy)))
  return { rings, extent, nodes, edges, neighbors }
}

export interface Geometry {
  /** 圖的寬（px）；viewBox 就是 0 0 size height，圖裡的單位就是螢幕 px */
  size: number
  /** 圖的高（px）：最外圈加上下留白，左右留給名稱的空間不算，所以桌機比寬度矮 */
  height: number
  /** 每個 pt 換成幾個 px */
  scale: number
  /** 圓心（px） */
  cx: number
  cy: number
  /** 圖最外圈外面（左右各）多留給名稱的寬度（px），容器窄時是 0 */
  outerRoom: number
}

/**
 * 依容器寬度算出怎麼縮放：寬度吃滿、最高 MAX_STAGE_PX，圓心在正中央。
 * 容器夠寬（OUTER_ROOM_MIN_STAGE_PX）時最外圈外面多留 OUTER_LABEL_ROOM_PX 給名稱。
 * 桌機與手機畫同一張圖，差別只在縮放。容器寬度 0（還沒量到）回 null。
 */
export function fitGeometry(map: HomeGraphMap, stageWidth: number): Geometry | null {
  if (!(stageWidth > 0)) return null
  const size = Math.min(stageWidth, MAX_STAGE_PX)
  const outerRoom = size >= OUTER_ROOM_MIN_STAGE_PX ? OUTER_LABEL_ROOM_PX : 0
  const scale = (size - 2 * outerRoom - 2 * EDGE_PAD_PX) / (2 * map.extent)
  if (!(scale > 0)) return null
  const height = 2 * map.extent * scale + 2 * EDGE_PAD_PX
  return { size, height, scale, cx: size / 2, cy: height / 2, outerRoom }
}

/**
 * 圖下面的高度（px）：顏色說明一行（text-sm，20）＋讀出列（min-h-11，44）＋三塊之間兩個 gap-2.5（各 10）。
 * 載入中的佔位框要把它算進去。依賴 HomeGraphMap.vue 的這幾個 class：外層 flex-col gap-2.5、說明與讀出列兩個
 * <p> 都要 m-0（不然 base.css 的 `.global-page-wrapper p` 會各加 1.25rem 的 margin-bottom）、說明行 text-sm、
 * 讀出列 min-h-11。這幾個改了要跟著改；用瀏覽器量過手機與桌機載入前後同高
 */
const BELOW_GRAPH_PX = 20 + 44 + 2 * 10

/**
 * 載入中的佔位框高度（px）：圖畫出來的高度（不管資料長怎樣，圖高就是寬度扣掉左右留的名稱空間）加上圖下面的
 * 說明與讀出列，載入完才不會跳。容器寬度 0（還沒量到）回 null。
 */
export function graphBlockHeight(stageWidth: number): number | null {
  if (!(stageWidth > 0)) return null
  const size = Math.min(stageWidth, MAX_STAGE_PX)
  const outerRoom = size >= OUTER_ROOM_MIN_STAGE_PX ? OUTER_LABEL_ROOM_PX : 0
  return Math.round(size - 2 * outerRoom + BELOW_GRAPH_PX)
}

/**
 * 離 (x, y) 最近的節點（螢幕 px），而且距離不超過 maxDist；沒有就回 null。距離一樣近時取在 nodes 裡排前面的。
 * 點擊範圍互相蓋住時，瀏覽器會把點擊交給最上面那個，用這個改成交給圓心離手指最近的。
 */
export function nearestNode<T extends { x: number; y: number }>(nodes: T[], x: number, y: number, maxDist: number): T | null {
  let best: T | null = null
  let bestD = Infinity
  for (const n of nodes) {
    const d = Math.hypot(n.x - x, n.y - y)
    if (d <= maxDist && d < bestD) {
      best = n
      bestD = d
    }
  }
  return best
}

export interface PlacedNode extends MapNode {
  /** 螢幕 px */
  x: number
  y: number
  r: number
}

export function placeNodes(map: HomeGraphMap, g: Geometry): PlacedNode[] {
  return map.nodes.map((n) => ({
    ...n,
    x: g.cx + n.dx * g.scale,
    y: g.cy + n.dy * g.scale,
    r: nodeRadiusPx(n.degree),
  }))
}

export type LabelSide = 'right' | 'left' | 'above' | 'below'

export interface PlacedLabel {
  id: string
  text: string
  side: LabelSide
  /** 名稱的錨點（螢幕 px）：右、左放時是靠節點那一端的垂直正中，上、下放時是水平正中 */
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
}

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

/**
 * 每個節點的名稱放哪一側（跟擺放的優先序無關，只看位置）：
 * 每一圈（hub、middle、outer）都一樣朝外：hub 圈只有半徑約 150pt，十幾個節點的名稱放在圖示下方會互相蓋住，
 * 朝外放才擺得下大部分（用真資料量過：桌機 hub 圈 16 個節點裡標得出 13 個，放下方只標得出 2 個）。
 * - 在右半邊的放右邊、在左半邊的放左邊；離正上方、正下方 LABEL_VERTICAL_CAP_DEG 度以內的
 *   放上方或下方，同一圈同一段裡由左到右一個上一個下交錯（正上方：先上後下；正下方：先下後上），相鄰的名稱才不會疊在一起
 */
export function labelSides(nodes: { id: string; ring: GraphLayoutRingKey; dx: number; dy: number }[]): Map<string, LabelSide> {
  const out = new Map<string, LabelSide>()
  const nearTop = new Map<GraphLayoutRingKey, typeof nodes>()
  const nearBottom = new Map<GraphLayoutRingKey, typeof nodes>()
  for (const n of nodes) {
    // 離正上方的角度（0 到 180）
    const fromTop = (Math.atan2(Math.abs(n.dx), -n.dy) * 180) / Math.PI
    if (fromTop < LABEL_VERTICAL_CAP_DEG) nearTop.set(n.ring, [...(nearTop.get(n.ring) ?? []), n])
    else if (fromTop > 180 - LABEL_VERTICAL_CAP_DEG) nearBottom.set(n.ring, [...(nearBottom.get(n.ring) ?? []), n])
    else out.set(n.id, n.dx > 0 ? 'right' : 'left')
  }
  // 同一圈、同一段（正上方或正下方）的節點由左到右一個一個交錯
  for (const [group, even, odd] of [
    [nearTop, 'above', 'below'],
    [nearBottom, 'below', 'above'],
  ] as const) {
    for (const list of group.values()) {
      list
        .sort((a, b) => a.dx - b.dx || (a.id < b.id ? -1 : 1))
        .forEach((n, i) => out.set(n.id, i % 2 === 0 ? even : odd))
    }
  }
  return out
}

/**
 * 節點名稱的擺放。名稱放哪一側見 labelSides；名稱撞在一起時照優先序一個一個擺：
 * 先是 activeIds（滑過或聚焦的節點與它的鄰居，這些一定畫），再是 hub 圈、連結多的，最後是其他；
 * 後面的名稱只要會跟已經擺好的名稱或別的節點的圖示重疊就不畫。名稱放不進圖的範圍就截短，
 * 剩不到 MIN_LABEL_ROOM_PX 就不畫。只畫 visibleIds 裡的節點。
 */
export function placeNodeLabels(opts: {
  nodes: PlacedNode[]
  g: Geometry
  visibleIds: Set<string>
  activeIds?: Set<string>
  measure: (text: string) => number
}): PlacedLabel[] {
  const { g, visibleIds, measure } = opts
  const activeIds = opts.activeIds ?? new Set<string>()
  const nodes = opts.nodes.filter((n) => visibleIds.has(n.id))
  const sides = labelSides(opts.nodes)
  const order = [...nodes].sort(
    (a, b) =>
      Number(activeIds.has(b.id)) - Number(activeIds.has(a.id)) ||
      Number(b.ring === 'hub') - Number(a.ring === 'hub') ||
      b.degree - a.degree ||
      (a.id < b.id ? -1 : 1),
  )
  // 圖示也算障礙：名稱不蓋在別的節點上
  const discs: (Box & { id: string })[] = nodes.map((n) => ({ id: n.id, x0: n.x - n.r - 1, y0: n.y - n.r - 1, x1: n.x + n.r + 1, y1: n.y + n.r + 1 }))
  const taken: Box[] = []
  const out: PlacedLabel[] = []
  for (const n of order) {
    const side = sides.get(n.id)!
    // 名稱最寬能有多少 px：不超過 LABEL_MAX_WIDTH_PX，也不超出圖的範圍
    const toEdge =
      side === 'right'
        ? g.size - EDGE_PAD_PX / 2 - (n.x + n.r + LABEL_GAP_X_PX)
        : side === 'left'
          ? n.x - n.r - LABEL_GAP_X_PX - EDGE_PAD_PX / 2
          : 2 * Math.min(n.x, g.size - n.x) - EDGE_PAD_PX
    const avail = Math.min(LABEL_MAX_WIDTH_PX, toEdge)
    if (avail < MIN_LABEL_ROOM_PX) continue
    const text = truncateLabel(n.label, avail, measure)
    const w = measure(text)
    let x: number
    let y: number
    let anchor: PlacedLabel['anchor']
    let box: Box
    if (side === 'right' || side === 'left') {
      anchor = side === 'right' ? 'start' : 'end'
      x = side === 'right' ? n.x + n.r + LABEL_GAP_X_PX : n.x - n.r - LABEL_GAP_X_PX
      y = n.y
      box = { x0: side === 'right' ? x : x - w, y0: y - LABEL_H_PX / 2, x1: side === 'right' ? x + w : x, y1: y + LABEL_H_PX / 2 }
    } else {
      anchor = 'middle'
      x = n.x
      y = side === 'above' ? n.y - n.r - LABEL_GAP_Y_PX - LABEL_H_PX / 2 : n.y + n.r + LABEL_GAP_Y_PX + LABEL_H_PX / 2
      box = { x0: x - w / 2, y0: y - LABEL_H_PX / 2, x1: x + w / 2, y1: y + LABEL_H_PX / 2 }
    }
    // 上、下放時垂直方向也要放得進圖
    if (box.y0 < 0 || box.y1 > g.height) continue
    const padded = { x0: box.x0 - LABEL_PAD_X_PX, y0: box.y0, x1: box.x1 + LABEL_PAD_X_PX, y1: box.y1 }
    const forced = activeIds.has(n.id)
    if (!forced && (taken.some((t) => overlaps(padded, t)) || discs.some((d) => d.id !== n.id && overlaps(padded, d)))) continue
    taken.push(padded)
    out.push({ id: n.id, text, side, x, y, anchor })
  }
  return out
}

/** 路線亮起的範圍：路線上的節點與相鄰兩站之間的邊（只算圖上畫得出來的） */
export function routeHighlight(
  route: GraphPathDto | null,
  map: HomeGraphMap,
): { nodes: Set<string>; edges: Set<string> } | null {
  if (!route?.found || !route.nodes.length) return null
  const nodes = new Set(route.nodes.map((n) => n.id).filter((id) => map.neighbors.has(id)))
  if (!nodes.size) return null
  return { nodes, edges: new Set(route.edges.map((e) => edgeKey(e.source, e.target))) }
}

/**
 * 點了一個節點之後留在圖上的東西：它自己、它的鄰居、碰到它的線。其他的整個拿掉（不是淡化）。
 * id 不在圖上時回 null。
 */
export function selectionScope(
  map: HomeGraphMap,
  id: string | null,
): { nodes: Set<string>; edges: Set<string> } | null {
  const nb = id ? map.neighbors.get(id) : null
  if (!id || !nb) return null
  return {
    nodes: new Set([id, ...nb]),
    edges: new Set(map.edges.filter((e) => e.source === id || e.target === id).map((e) => e.key)),
  }
}
