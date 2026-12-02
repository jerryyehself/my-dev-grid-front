import type { GraphDto, GraphNodeType, GraphPathDto } from '@/api/graph'
import { isAboutLink } from '@/features/graph/linkStyle'
import { LABEL_MAX_WIDTH_PX, truncateLabel } from '@/features/graph/labels'

// 首頁網路圖（桌機）：座標全部來自後端（GET /api/graph 的 x、y 與 layout 外框，後端 HomeGraphLayout
// 排好的），前端只把整張圖等比縮放進畫布，不跑力模擬。這裡放純邏輯：判斷資料能不能這樣畫、
// 算節點大小與「新收錄」、名稱擺放；畫面在 HomeGraphMap.vue。
// 資料沒有座標（舊後端、後端從來沒排好過版面）時 buildHomeGraphMap 回 null，首頁退回原本的力導向畫布。
//
// 「新收錄」（站主決定：節點與關係第一次收進站上的時間，added_at）節點與關係都標：
// 近 NEW_DAYS 天內加入的節點外面多一圈、關係的線換顏色，樣式見 HomeGraphMap.vue。

/** 「新收錄」：加入網站不超過幾天（含第 30 天） */
export const NEW_DAYS = 30
/** 桌機畫布最高幾 px；寬度放得下時，整張圖等比放大到這個高度為止 */
export const MAX_STAGE_HEIGHT_PX = 600
/** 名稱字級（px），中文標籤的下限 13px */
export const LABEL_PX = 13
/** 名稱框的高度（px） */
const LABEL_BOX_PX = 16
/** 關係數到這個數字的樞紐節點一直標名（同 KnowledgeGraphCanvas 的常駐規則） */
const HUB_DEGREE = 5
/** 節點的點擊範圍半徑（pt），跟後端排版時給每個節點留的半徑一樣 */
export const HIT_RADIUS_PT = 14.4
/**
 * 後端外框四邊再加的留白（pt）。後端只替每個節點留 14.4pt，最靠邊的節點中心離外框就這麼遠；
 * 鍵盤聚焦外框半徑最大 14.2 + 6 = 20.2pt（再加 2px 描邊的一半），不加留白會被畫布切掉一截
 */
export const FRAME_PAD_PT = 8

const DAY_MS = 86_400_000

export interface MapNode {
  id: string
  type: GraphNodeType
  label: string
  subtype: string | null
  url: string | null
  x: number
  y: number
  degree: number
  isNew: boolean
  /** 連到這個節點的線裡，近 NEW_DAYS 天新加的有幾條 */
  newDegree: number
  /** 節點圓半徑（pt） */
  r: number
}

export interface MapEdge {
  key: string
  source: string
  target: string
  about: boolean
  /** 近 NEW_DAYS 天新加的關係（同一對節點有兩條關係時，任一條是新的就算） */
  isNew: boolean
}

export interface HomeGraphMap {
  width: number
  height: number
  nodes: MapNode[]
  edges: MapEdge[]
  /** 圖上畫得出來的直接關係條數（圖例用）：同一對節點有兩種述詞時算兩條，線只畫一條 */
  relationCount: number
  /** 其中近 NEW_DAYS 天新加的關係條數（圖例用，算法同上） */
  newRelationCount: number
  neighbors: Map<string, Set<string>>
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** 無向邊的鍵：兩端排序後接起來，路線的邊跟圖上的邊用同一個鍵比對 */
export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** 節點半徑（pt）：關係越多越大，8 條封頂。最大 14.2，比後端留的 14.4 小，不會跟鄰居疊在一起 */
export function nodeRadius(degree: number): number {
  return 7 + Math.min(degree, 8) * 0.9
}

/**
 * added_at 在 now 之前 NEW_DAYS 天內（含）算新收錄。後端給的是 UTC、沒有時區記號的 `Y-m-d H:i:s`，
 * 這裡補上 Z 照 UTC 讀。null、格式不對的一律不算新。
 */
export function isNewEntry(addedAt: string | null | undefined, now: number): boolean {
  if (!addedAt || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(addedAt)) return false
  const t = Date.parse(addedAt.replace(' ', 'T') + 'Z')
  if (!Number.isFinite(t)) return false
  return now - t <= NEW_DAYS * DAY_MS
}

/**
 * 整理成可以直接畫的形狀；畫不出來時回 null（呼叫端退回原本的力導向畫布）：
 * - 沒有 layout、外框寬高不是正數（舊後端、後端從來沒排好過版面）
 * - 一個有座標的節點都沒有
 * 只畫有座標的節點：未公開的文件、登入才看得到的不公開實作、上次排版之後才加入的節點後端給 null，
 * 首頁不畫它們（站主決定首頁不放未公開的節點）；active 為 false 的再擋一次，不靠後端一定給 null。
 * 邊只留兩端都畫得出來的；節點大小用畫出來的邊算。
 * 座標整張往右下平移 FRAME_PAD_PT、外框四邊各加 FRAME_PAD_PT（只是平移，相對位置照後端的）。
 */
export function buildHomeGraphMap(dto: GraphDto, now: number): HomeGraphMap | null {
  const layout = dto.layout
  if (!layout || !finite(layout.width) || !finite(layout.height) || layout.width <= 0 || layout.height <= 0) {
    return null
  }
  const placed = dto.nodes.filter((n) => n.active !== false && finite(n.x) && finite(n.y))
  if (!placed.length) return null

  const ids = new Set(placed.map((n) => n.id))
  const neighbors = new Map<string, Set<string>>(placed.map((n) => [n.id, new Set<string>()]))
  const edges: MapEdge[] = []
  const seen = new Set<string>()
  let relationCount = 0
  let newRelationCount = 0
  for (const e of dto.edges) {
    if (e.source === e.target || !ids.has(e.source) || !ids.has(e.target)) continue
    relationCount++
    const key = edgeKey(e.source, e.target)
    const about = isAboutLink(e.predicate)
    const isNew = isNewEntry(e.added_at, now)
    if (isNew) newRelationCount++
    // 同一對節點之間有兩種述詞時只畫一條線（畫兩條會完全重疊）；有「關於」就標「關於」的圈，有一條是新的就算新
    if (seen.has(key)) {
      const prev = edges.find((x) => x.key === key)
      if (prev) {
        prev.about ||= about
        prev.isNew ||= isNew
      }
      continue
    }
    seen.add(key)
    edges.push({ key, source: e.source, target: e.target, about, isNew })
    neighbors.get(e.source)!.add(e.target)
    neighbors.get(e.target)!.add(e.source)
  }

  const newDegree = new Map<string, number>()
  for (const e of edges) {
    if (!e.isNew) continue
    newDegree.set(e.source, (newDegree.get(e.source) ?? 0) + 1)
    newDegree.set(e.target, (newDegree.get(e.target) ?? 0) + 1)
  }
  const nodes: MapNode[] = placed.map((n) => {
    const degree = neighbors.get(n.id)!.size
    return {
      id: n.id,
      type: n.type,
      label: n.label,
      subtype: n.subtype ?? null,
      url: n.url ?? null,
      x: (n.x as number) + FRAME_PAD_PT,
      y: (n.y as number) + FRAME_PAD_PT,
      degree,
      isNew: isNewEntry(n.added_at, now),
      newDegree: newDegree.get(n.id) ?? 0,
      r: nodeRadius(degree),
    }
  })
  return {
    width: layout.width + 2 * FRAME_PAD_PT,
    height: layout.height + 2 * FRAME_PAD_PT,
    nodes,
    edges,
    relationCount,
    newRelationCount,
    neighbors,
  }
}

/** 每個 pt 換成幾個 CSS px：寬度吃滿畫布，但高度不超過 maxHeight */
export function fitScale(stageWidth: number, width: number, height: number, maxHeight = MAX_STAGE_HEIGHT_PX): number {
  if (stageWidth <= 0) return 0
  return Math.min(stageWidth / width, maxHeight / height)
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

export interface PlacedLabel {
  id: string
  text: string
  /** 文字錨點與基線，單位 pt（直接當 SVG 座標用） */
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  /** act：正在看的節點；nb：它的鄰居或路線上的節點；plain：平常就標的 */
  role: 'act' | 'nb' | 'plain'
}

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
  anchor: PlacedLabel['anchor']
}

/**
 * 名稱擺放（沿用 KnowledgeGraphCanvas／labels.ts 的地圖做法，算在螢幕 px 上）：依優先序一個一個擺，
 * 跟已經擺好的名稱或別的節點重疊就略過。優先序：正在看的節點 → 它的鄰居（或路線上的節點）→
 * 新收錄 → 樞紐（關係數 5 以上）。位置依序試 右、左、下、上，靠左右邊緣的再試跟節點左右緣對齊。
 * 只有正在看的節點本身一定標名：放不下就擺右邊並夾進畫布。鄰居放不下就略過，擠成一團比沒有名稱更難讀。
 */
export function placeMapLabels(opts: {
  map: HomeGraphMap
  scale: number
  activeId: string | null
  /** 優先標名的節點（正在看的節點的鄰居，或沒有聚焦時路線上的節點） */
  priorityIds: Iterable<string>
  measure: (text: string) => number
}): PlacedLabel[] {
  const { map, scale: s, activeId, measure } = opts
  if (s <= 0) return []
  const byId = new Map(map.nodes.map((n) => [n.id, n]))
  const priority = [...opts.priorityIds].filter((id) => id !== activeId && byId.has(id))
  const prioritySet = new Set(priority)
  const rank = (n: MapNode) => (n.isNew ? 100 : 0) + n.degree
  const defaults = map.nodes
    .filter((n) => n.id !== activeId && !prioritySet.has(n.id) && (n.degree >= HUB_DEGREE || n.isNew))
    .sort((a, b) => rank(b) - rank(a))
  const order: MapNode[] = [
    ...(activeId && byId.has(activeId) ? [byId.get(activeId)!] : []),
    ...priority.map((id) => byId.get(id)!),
    ...defaults,
  ]

  const pw = map.width * s
  const ph = map.height * s
  const ringPad = (n: MapNode) => (n.isNew ? 4.5 : 1)
  const circles = map.nodes.map((n) => ({ x: n.x * s, y: n.y * s, r: (n.r + ringPad(n)) * s }))
  const boxes: Box[] = []
  const hits = (b: Box, o: Box) => b.x0 < o.x1 + 2 && b.x1 > o.x0 - 2 && b.y0 < o.y1 + 2 && b.y1 > o.y0 - 2
  const hitsCircle = (b: Box, c: { x: number; y: number; r: number }) => {
    const cx = Math.max(b.x0, Math.min(c.x, b.x1))
    const cy = Math.max(b.y0, Math.min(c.y, b.y1))
    return (cx - c.x) ** 2 + (cy - c.y) ** 2 < (c.r + 1) ** 2
  }

  const out: PlacedLabel[] = []
  for (const n of order) {
    const text = truncateLabel(n.label, LABEL_MAX_WIDTH_PX, measure)
    const w = measure(text)
    const h = LABEL_BOX_PX
    const cx = n.x * s
    const cy = n.y * s
    const r = (n.r + ringPad(n)) * s + 3
    const cands: [number, number, Box['anchor']][] = [
      [cx + r, cy - h / 2, 'start'],
      [cx - r - w, cy - h / 2, 'end'],
      [cx - w / 2, cy + r, 'middle'],
      [cx - w / 2, cy - r - h, 'middle'],
      [cx - r, cy + r, 'start'],
      [cx - r, cy - r - h, 'start'],
      [cx + r - w, cy + r, 'end'],
      [cx + r - w, cy - r - h, 'end'],
    ]
    let chosen: Box | null = null
    for (const [x0, y0, anchor] of cands) {
      const b: Box = { x0, y0, x1: x0 + w, y1: y0 + h, anchor }
      const inside = b.x0 >= 0 && b.x1 <= pw && b.y0 >= 0 && b.y1 <= ph
      if (inside && !boxes.some((o) => hits(b, o)) && !circles.some((c) => hitsCircle(b, c))) {
        chosen = b
        break
      }
    }
    if (!chosen && n.id === activeId) {
      const x0 = Math.max(0, Math.min(cx + r, pw - w))
      const y0 = Math.max(0, Math.min(cy - h / 2, ph - h))
      chosen = { x0, y0, x1: x0 + w, y1: y0 + h, anchor: 'start' }
    }
    if (!chosen) continue
    boxes.push(chosen)
    const ax = chosen.anchor === 'start' ? chosen.x0 : chosen.anchor === 'end' ? chosen.x1 : (chosen.x0 + chosen.x1) / 2
    out.push({
      id: n.id,
      text,
      x: ax / s,
      // 13px 字的基線大約在 16px 框的 12.5px
      y: (chosen.y0 + 12.5) / s,
      anchor: chosen.anchor,
      role: n.id === activeId ? 'act' : prioritySet.has(n.id) ? 'nb' : 'plain',
    })
  }
  return out
}
