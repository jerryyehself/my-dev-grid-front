import type { GraphDto, GraphNodeType, GraphPathDto } from '@/api/graph'
import { truncateLabel } from '@/features/graph/labels'

// 首頁網路圖：同心圓、只能看。座標全部來自後端（GET /api/graph 的 x、y 與 layout，後端
// HomeGraphLayout 排好的），前端只把整張圖等比縮放進容器，不跑力模擬。這裡放純邏輯：
// 判斷資料能不能這樣畫、把後端的 pt 換成螢幕 px、算每一圈的名稱與節點名稱的擺放；畫面在 HomeGraphMap.vue。
// 資料沒有版面（舊後端、版面排失敗）時 buildHomeGraphMap 回 null，首頁改顯示一句說明、不畫圖。

/** 圖最高（也是最寬）幾 px：容器更寬時圖不再放大，置中 */
export const MAX_STAGE_PX = 800
/** 節點名稱的字級（px），中文標籤的下限 13px */
export const LABEL_PX = 13
/** 圈名（實作、技術、文件）的字級（px） */
export const RING_LABEL_PX = 13
/** 圖最外圈外面留給節點名稱的寬度（px） */
export const OUTER_LABEL_ROOM_PX = 110
/** 容器寬度到這個數字才畫節點名稱；再窄的話圈跟圈之間放不下一個像樣的名稱，只留圈名，點節點看名稱 */
export const LABELS_MIN_STAGE_PX = 900
/** 名稱至少要有這麼多 px 的空間才畫（約三個中文字），不然截出來只剩「…」 */
const MIN_LABEL_ROOM_PX = 40
/** 名稱離節點邊緣的距離（px） */
const LABEL_GAP_PX = 4
/** 節點圓半徑（px）：關係越多越大，8 條封頂。手機上整張圖只有三百多 px 寬，用 px 定大小才不會縮成點 */
export const NODE_R_MIN_PX = 4
export const NODE_R_STEP_PX = 0.4
export const NODE_R_MAX_DEGREE = 8
/** 點擊範圍半徑（px）。實作圈在手機上相鄰節點只隔約 21px，再大就會互相蓋住 */
export const HIT_RADIUS_PX = 10
/** 圖的四周留白（px）：放得下最大的節點與選取外框 */
export const EDGE_PAD_PX = 14

/** 圈由內到外的順序，也是鍵盤方向鍵走訪的順序 */
const RING_ORDER: GraphNodeType[] = ['implementation', 'technique', 'documentation']

export interface MapNode {
  id: string
  type: GraphNodeType
  label: string
  subtype: string | null
  url: string | null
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
  type: GraphNodeType
  /** pt */
  r: number
}

export interface HomeGraphMap {
  /** 由內到外，只含後端給的、半徑有效的圈 */
  rings: MapRing[]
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
 * - 沒有 layout（舊後端、版面排失敗）、圓心不是有限數字、沒有半徑有效的圈
 * - 一個畫得出來的節點都沒有
 * 只畫有座標、而且後端給了這個類別的圈的節點：座標是 null 的（引用文件、未公開的文件、登入才看得到的
 * 不公開實作、上次排版之後才加入的節點）不畫；active 為 false 的再擋一次，不靠後端一定給 null。
 * 邊只留兩端都畫得出來的、一對節點只留一條；節點大小用畫出來的邊算。
 */
export function buildHomeGraphMap(dto: GraphDto): HomeGraphMap | null {
  const layout = dto.layout
  if (!layout || !finite(layout.center?.x) || !finite(layout.center?.y) || !Array.isArray(layout.rings)) return null
  const rings = layout.rings
    .filter((r) => RING_ORDER.includes(r?.type) && finite(r.r) && r.r > 0)
    .sort((a, b) => a.r - b.r)
    .map((r) => ({ type: r.type, r: r.r }))
  if (!rings.length) return null
  const ringTypes = new Set(rings.map((r) => r.type))

  const placed = dto.nodes.filter(
    (n) => n.active !== false && finite(n.x) && finite(n.y) && ringTypes.has(n.type),
  )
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

  const ringIndex = new Map(rings.map((r, i) => [r.type, i]))
  const nodes: MapNode[] = placed
    .map((n) => ({
      id: n.id,
      type: n.type,
      label: n.label,
      subtype: n.subtype ?? null,
      url: n.url ?? null,
      dx: (n.x as number) - layout.center.x,
      dy: (n.y as number) - layout.center.y,
      degree: neighbors.get(n.id)!.size,
    }))
    .sort(
      (a, b) =>
        ringIndex.get(a.type)! - ringIndex.get(b.type)! ||
        clockwiseFromTop(a.dx, a.dy) - clockwiseFromTop(b.dx, b.dy),
    )
  return { rings, nodes, edges, neighbors }
}

export interface Geometry {
  /** 正方形圖的邊長（px）；viewBox 就是 0 0 size size，圖裡的單位就是螢幕 px */
  size: number
  /** 每個 pt 換成幾個 px */
  scale: number
  /** 圓心（px） */
  cx: number
  cy: number
  /** 這個寬度要不要畫節點名稱 */
  labelsOn: boolean
  /** 圖最外圈外面留給名稱的寬度（px），不畫名稱時是 0 */
  outerRoom: number
}

/**
 * 依容器寬度算出怎麼縮放：寬度吃滿、最高 MAX_STAGE_PX，圖是正方形、圓心在正中央。
 * 畫節點名稱時，最外圈外面多留 OUTER_LABEL_ROOM_PX 給名稱。容器寬度 0（還沒量到）回 null。
 */
export function fitGeometry(map: HomeGraphMap, stageWidth: number): Geometry | null {
  if (!(stageWidth > 0)) return null
  const size = Math.min(stageWidth, MAX_STAGE_PX)
  const labelsOn = stageWidth >= LABELS_MIN_STAGE_PX
  const outerRoom = labelsOn ? OUTER_LABEL_ROOM_PX : 0
  const rMax = map.rings[map.rings.length - 1]!.r
  const scale = (size - 2 * outerRoom - 2 * EDGE_PAD_PX) / (2 * rMax)
  if (!(scale > 0)) return null
  return { size, scale, cx: size / 2, cy: size / 2, labelsOn, outerRoom }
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

export interface RingView {
  type: GraphNodeType
  /** 螢幕 px */
  r: number
  /** 圈名的位置：圈上最空的那一段的正中間 */
  labelX: number
  labelY: number
}

/** 圈名的框（px）：兩個字、13px 字級 */
const RING_LABEL_W_PX = 2 * RING_LABEL_PX
const RING_LABEL_H_PX = 16
/** 圈名離最近的節點邊緣少於這麼多 px 算打平，打平時選離正上方近的 */
const RING_LABEL_TIE_PX = 1

/**
 * 每一圈的圈名放在圈上離節點最遠的位置：每 1 度試一個角度，量圈名的框（兩個字寬）到這一圈每個節點
 * 圓邊緣的距離，取最近那個節點的距離最大的角度，所以不會壓到節點（只看角度的話，節點在圈上擠成一團的圈
 * 會放不下）。距離打平（差不到 1px）時選離正上方近的，三圈的圈名才會排在差不多的位置。
 * 圈上沒有節點放正上方。
 */
export function placeRings(map: HomeGraphMap, g: Geometry): RingView[] {
  const placed = placeNodes(map, g)
  return map.rings.map((ring) => {
    const r = ring.r * g.scale
    const onRing = placed.filter((n) => n.type === ring.type)
    const at = (deg: number) => {
      const a = (deg * Math.PI) / 180
      return { x: g.cx + r * Math.sin(a), y: g.cy - r * Math.cos(a) }
    }
    const clearance = (deg: number) => {
      const p = at(deg)
      let min = Infinity
      for (const n of onRing) {
        // 圓心到框的距離，扣掉節點半徑
        const dx = Math.max(Math.abs(n.x - p.x) - RING_LABEL_W_PX / 2, 0)
        const dy = Math.max(Math.abs(n.y - p.y) - RING_LABEL_H_PX / 2, 0)
        min = Math.min(min, Math.hypot(dx, dy) - n.r)
      }
      return min
    }
    let bestDeg = 0
    if (onRing.length) {
      const scores = Array.from({ length: 360 }, (_, d) => clearance(d))
      const top = Math.max(...scores)
      const fromTop = (d: number) => Math.min(d, 360 - d)
      bestDeg = scores
        .map((s, d) => ({ s, d }))
        .filter((x) => x.s >= top - RING_LABEL_TIE_PX)
        .sort((a, b) => fromTop(a.d) - fromTop(b.d) || a.d - b.d)[0]!.d
    }
    const p = at(bestDeg)
    return { type: ring.type, r, labelX: p.x, labelY: p.y }
  })
}

export interface PlacedLabel {
  id: string
  text: string
  /** 名稱的起點（靠節點那一端），螢幕 px */
  x: number
  y: number
  /** 文字旋轉的角度（度，-90 到 90）：沿著圓心到節點的方向朝外，左半邊翻 180 度、靠右對齊才不會倒著 */
  rotate: number
  anchor: 'start' | 'end'
}

/**
 * 節點名稱朝圈外擺：沿著圓心到節點的方向，從節點往外長出去，放在這一圈跟下一圈之間的空隙
 * （最外圈放在最外圈外面留的空間）。長度不夠放的截成「…」；空隙不到 MIN_LABEL_ROOM_PX 的圈不畫名稱。
 * 只畫 visibleIds 裡的節點。
 */
export function placeNodeLabels(opts: {
  map: HomeGraphMap
  g: Geometry
  nodes: PlacedNode[]
  visibleIds: Set<string>
  measure: (text: string) => number
}): PlacedLabel[] {
  const { map, g, nodes, visibleIds, measure } = opts
  if (!g.labelsOn) return []
  // 每一圈外面有多少 px 放名稱：到下一圈的距離扣掉兩邊節點最大的半徑與留白
  const maxNodeR = nodeRadiusPx(NODE_R_MAX_DEGREE)
  const room = new Map<GraphNodeType, number>()
  map.rings.forEach((ring, i) => {
    const next = map.rings[i + 1]
    room.set(
      ring.type,
      next
        ? (next.r - ring.r) * g.scale - 2 * maxNodeR - 2 * LABEL_GAP_PX
        : g.outerRoom - LABEL_GAP_PX,
    )
  })
  const out: PlacedLabel[] = []
  for (const n of nodes) {
    if (!visibleIds.has(n.id)) continue
    const avail = room.get(n.type) ?? 0
    if (avail < MIN_LABEL_ROOM_PX) continue
    const dist = Math.hypot(n.x - g.cx, n.y - g.cy)
    if (dist === 0) continue
    const ux = (n.x - g.cx) / dist
    const uy = (n.y - g.cy) / dist
    const start = n.r + LABEL_GAP_PX
    const left = ux < 0
    const deg = (Math.atan2(uy, ux) * 180) / Math.PI
    out.push({
      id: n.id,
      text: truncateLabel(n.label, avail, measure),
      x: n.x + ux * start,
      y: n.y + uy * start,
      rotate: left ? (deg > 0 ? deg - 180 : deg + 180) : deg,
      anchor: left ? 'end' : 'start',
    })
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
