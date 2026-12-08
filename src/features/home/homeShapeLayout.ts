import type { GraphNodeType } from '@/api/graph'
import type { BehaviorShape } from './homeBehaviorShapes'

// 行為模式小圖的排版（純計算，不碰 DOM）：把 homeBehaviorShapes.ts 算好的一種形狀，依容器寬度排成
// 「每欄由上往下堆、各欄中線對齊」的分欄圖，線是兩端水平切線的三次貝茲。數值照首頁預覽第 5 版
// （站主 12-08 定案）的 drawDiagram：
// - 第一欄的名稱在圖示左邊，最後一欄在右邊，中間欄在圖示下方
// - 名稱照可用寬度斷行（中文任一字間可斷；英文單字不拆，但連字號後面、駝峰式的大寫字母前面可以斷，
//   讓 spa-github-pages、Laravel-LearningLibrary 這類名稱在手機上分行看得到全名）；
//   一段還是放不下時才截斷加「…」，點了在讀出列看全名
// - 抽象圖的線粗依 strokeWeight（有幾個實例走過這一段），只用來畫粗細，數字不顯示
// - 容器寬度小於 640px 時用手機的尺寸（圖示小一點、名稱欄窄一點）

/** 名稱字級（px） */
export const SHAPE_LABEL_PX = 13
/** 名稱底下小字（「文件：文章」「沒有實作使用」）的字級（px）：中文標籤的下限 13px（visual-design-language），
 *  跟名稱同字級，靠顏色（次要文字色）和字重分主次 */
export const SHAPE_SUB_PX = 13
/** 名稱一行的高度（px） */
export const SHAPE_LINE_PX = 16
/** 小字一行的高度（px） */
export const SHAPE_SUB_LINE_PX = 16
/** 容器比這個窄就用手機的尺寸 */
const PHONE_BELOW_PX = 640
/** 線的把手長度＝兩端水平距離的這個倍數 */
const HANDLE_RATIO = 0.65
/** 實例圖的線粗（px）；抽象圖依 strokeWeight 算 */
const INSTANCE_STROKE_PX = 1.4
/** 名稱與相鄰欄圖示之間至少留這麼多（px） */
const LABEL_CLEAR_PX = 6
/** 中間欄名稱至少要有這麼寬（px）；欄距不夠時先把左右兩欄的名稱縮窄 */
const MIDDLE_LABEL_MIN_PX = 64
/** 停住的路：名稱底下的小字 */
export const DEAD_END_TEXT = '沒有實作使用'
/**
 * 「沒有實作使用」只能斷在這幾個詞之間（沒有｜實作｜使用）：「實作」是網站的固定用語（圖上一整欄就叫「實作」），
 * 窄欄分行時不能被拆成「實／作」。小字只有這一句，直接給固定的斷點，比到處判斷中文詞界簡單
 */
const DEAD_END_UNITS: readonly string[] = ['沒有', '實作', '使用']

/**
 * 節點的角色：
 * - class：抽象圖的次分類（後面疊一個空心圓，表示「一類」）
 * - anchor：實例圖的範例文章
 * - member：實例圖的其他條目
 * - ellipsis：「還有其他來源」，只畫刪節號，不能點
 */
export type ShapeNodeRole = 'class' | 'anchor' | 'member' | 'ellipsis'

export interface ShapeLayoutNodeInput {
  id: string
  label: string
  type: GraphNodeType
  column: number
  role: ShapeNodeRole
  /** 名稱底下的小字；沒有就是 null */
  sub: string | null
  /** 停住的路（技術沒有實作使用）：右邊畫一小段虛線加短橫 */
  deadEnd: boolean
}

export interface ShapeLayoutEdgeInput {
  source: string
  target: string
  /** 抽象圖的線粗依據；實例圖是 null */
  strokeWeight: number | null
  /** 接到省略節點的線（畫虛線） */
  ellipsis: boolean
}

export interface ShapeLayoutInput {
  columnCount: number
  nodes: ShapeLayoutNodeInput[]
  edges: ShapeLayoutEdgeInput[]
  /** 實例圖（可點）：手機上名稱欄窄一點，留位置給點擊範圍 */
  interactive: boolean
}

export type ShapeLabelSide = 'l' | 'r' | 'b'

export interface PlacedShapeNode extends ShapeLayoutNodeInput {
  x: number
  y: number
  /** 圖示半徑（px） */
  r: number
  side: ShapeLabelSide
  /** 名稱字重：member 400，其他 600 */
  weight: 400 | 600
  lines: string[]
  /** 名稱底下的小字斷好的行（沒有小字是空陣列） */
  subLines: string[]
  /** 名稱（含小字）的外框 [左, 上, 右, 下] */
  box: [number, number, number, number]
  /** 名稱文字的 x 與對齊方式 */
  textX: number
  textAnchor: 'start' | 'end' | 'middle'
  /** 名稱底下墊一塊頁面底色（中間欄與範例文章：線會從名稱後面穿過） */
  plate: boolean
}

export interface PlacedShapeEdge {
  key: string
  source: string
  target: string
  /** 線的 path */
  d: string
  /** 箭頭（實心三角形）的 path */
  arrow: string
  /** 線粗（px） */
  strokeWidth: number
  ellipsis: boolean
}

export interface ShapeLayout {
  width: number
  height: number
  nodes: PlacedShapeNode[]
  edges: PlacedShapeEdge[]
}

/** 量文字寬度（px），字級固定是 SHAPE_LABEL_PX */
export type MeasureText = (text: string, weight: 400 | 600) => number

// ---------- 從資料轉成排版的輸入

/** 抽象圖：只有「類型：次分類」，不能點、沒有真名 */
export function abstractLayoutInput(shape: BehaviorShape): ShapeLayoutInput {
  return {
    columnCount: shape.columnCount,
    interactive: false,
    nodes: shape.abstract.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      type: n.type,
      column: n.column,
      role: 'class',
      sub: null,
      deadEnd: false,
    })),
    edges: shape.abstract.edges.map((e) => ({
      source: e.source,
      target: e.target,
      strokeWeight: e.strokeWeight,
      ellipsis: false,
    })),
  }
}

/** 實例圖：真名；範例文章底下寫「文件：文章」，停住的路底下寫「沒有實作使用」 */
export function instanceLayoutInput(shape: BehaviorShape): ShapeLayoutInput {
  return {
    columnCount: shape.columnCount,
    interactive: true,
    nodes: shape.instance.nodes.map((n) => ({
      id: n.id,
      label: n.ellipsis ? '' : n.label,
      type: n.type,
      column: n.column,
      role: n.ellipsis ? 'ellipsis' : n.anchor ? 'anchor' : 'member',
      sub: n.ellipsis ? null : n.deadEnd ? DEAD_END_TEXT : n.anchor ? n.kindLabel : null,
      deadEnd: n.deadEnd,
    })),
    edges: shape.instance.edges.map((e) => ({
      source: e.source,
      target: e.target,
      strokeWeight: null,
      ellipsis: e.ellipsis,
    })),
  }
}

// ---------- 斷行

// 斷行單位（只在放不下時才斷）：
// - 英文單字不拆。駝峰式名稱的每個大寫開頭的字算一段（LearningLibrary → Learning｜Library），
//   連續大寫（API、CSS）算一段；大小寫用 Unicode 的 Lu／Ll，帶重音的字母（Élan、ÜberTool）也算進單字
// - 連字號跟著前一段，後面可以斷（spa-github-pages → spa-｜github-｜pages）；後面的空白也跟著走
// - 其他（中文、標點）一個字一個單位
const TOKEN = /\p{Lu}+(?!\p{Ll})[0-9.]*-*\s*|\p{Lu}?[\p{Ll}0-9.]+-*\s*|-+\s*|./gsu
// 這些標點不放在行首，跟前一個字留在同一行
const NO_LINE_START = /^[：、，。）〉」]/u

/** 依最大寬度斷行（中文可在任一字間斷；英文單字不拆，連字號後面、駝峰式的大寫字母前面可斷） */
export function wrapLabel(text: string, maxWidth: number, measure: MeasureText, weight: 400 | 600 = 400): string[] {
  return wrapTokens(tokensOf(text), maxWidth, measure, weight)
}

/** 切成斷行單位 */
const tokensOf = (text: string): string[] => text.match(TOKEN) ?? []

/**
 * wrapLabel 的本體：單位由呼叫端切好（名稱用 TOKEN，「沒有實作使用」用固定的詞）。weight 是量寬度用的字重，
 * 要跟後面截斷判斷用的字重一樣（粗體名稱用 600 量，不然 400 量放得下的行在 600 變寬後被截掉）。
 * 標點不放行首：黏在前一行，那一行可能比 maxWidth 多出標點那一個字寬，這是故意的，不截斷（見 layoutShape 的 clipLong）
 */
function wrapTokens(tokens: readonly string[], maxWidth: number, measure: MeasureText, weight: 400 | 600 = 400): string[] {
  const lines: string[] = []
  let cur = ''
  for (const t of tokens) {
    if (cur && measure(cur + t, weight) > maxWidth && !NO_LINE_START.test(t)) {
      lines.push(cur.trimEnd())
      cur = t.trimStart()
    } else cur += t
  }
  if (cur) lines.push(cur.trimEnd())
  return lines
}

/** 超過最大寬度時從尾巴截掉，加「…」 */
export function clipLabel(text: string, maxWidth: number, weight: 400 | 600, measure: MeasureText): string {
  if (measure(text, weight) <= maxWidth) return text
  let t = text
  while (t.length > 1 && measure(t + '…', weight) > maxWidth) t = t.slice(0, -1)
  return t + '…'
}

// ---------- 排版

/** 抽象圖的線粗：min(4.4, 1.2 + 0.9 × log2(實例數)) */
export function abstractStrokeWidth(weight: number): number {
  return Math.min(4.4, 1.2 + 0.9 * Math.log2(Math.max(1, weight)))
}

interface Working extends ShapeLayoutNodeInput {
  x: number
  y: number
  r: number
  side: ShapeLabelSide
  weight: 400 | 600
  lines: string[]
  subLines: string[]
  /** 名稱（含小字）的寬 */
  lw: number
  /** 名稱（含小字）的高 */
  th: number
}

/**
 * 把一種形狀排進 width 寬的容器。輸入沒有節點或欄數小於 2 時回 null（不畫）。
 * 高度由內容決定；寬度就是容器寬度（不會超出，所以不會造成橫向捲動）。
 */
export function layoutShape(input: ShapeLayoutInput, width: number, measure: MeasureText): ShapeLayout | null {
  const nc = input.columnCount
  if (!(width > 0) || nc < 2 || input.nodes.length === 0) return null
  const phone = width < PHONE_BELOW_PX
  const interactive = input.interactive
  const gapMax = nc === 2 ? 220 : 190
  const sideMax = phone ? (interactive ? 100 : 116) : 200
  const anchorMax = phone ? (interactive ? 96 : 120) : 150
  // 中間欄（名稱在圖示下方）與抽象圖的上下間距比左右兩欄的條目大
  const stackGap = interactive ? 14 : 16

  const nodes: Working[] = input.nodes.map((n) => {
    const r =
      n.role === 'anchor' ? (phone ? 12 : 13) : n.role === 'class' ? (phone ? 11 : 12) : phone ? 9 : 10
    const side: ShapeLabelSide = n.column === 0 ? 'l' : n.column === nc - 1 ? 'r' : 'b'
    const weight: 400 | 600 = n.role === 'member' || n.role === 'ellipsis' ? 400 : 600
    return { ...n, x: 0, y: 0, r, side, weight, lines: [], subLines: [], lw: 0, th: 0 }
  })
  const rMax = Math.max(...nodes.map((n) => n.r))
  // 中間欄的名稱置中在圖示下方、往左右各伸出一半，最寬只能到 2 ×（欄距 − 圖示半徑 − 6），
  // 才碰不到左右兩欄的圓（窄螢幕時原本的 124px 下限會伸進右欄，點右欄的圓會點到中間欄的名稱）
  const middleCap = (g: number) => 2 * (g - rMax - LABEL_CLEAR_PX)
  const middleWidth = (g: number) => Math.min(Math.max(phone ? 124 : 56, g - 16), middleCap(g))
  // 左右兩欄名稱的寬度上限；欄距不夠讓中間欄名稱有 MIDDLE_LABEL_MIN_PX 時往下縮
  const sideCap = new Map<number, number>()

  // 只有「一個拆不開的單位」（長英文單字）放不下時才截斷加「…」；行尾因為「標點不放行首」多出來的標點不算，
  // 不然截斷會連前面的字一起吃掉（320 寬時「版：」「級、」不見）
  const trailingPunct = /[：、，。）〉」]+$/u
  const clipLong = (lines: string[], maxW: number, weight: 400 | 600) =>
    lines.map((t) =>
      measure(t.replace(trailingPunct, ''), weight) > maxW + 1 ? clipLabel(t, maxW, weight, measure) : t,
    )
  const wrapTo = (text: string, maxW: number, weight: 400 | 600) =>
    clipLong(wrapLabel(text, maxW, measure, weight), maxW, weight)
  const subWidth = (t: string) => (measure(t, 400) * SHAPE_SUB_PX) / SHAPE_LABEL_PX
  const balancedWrap = (text: string, maxW: number) => {
    // 「沒有實作使用」只能斷在詞之間；其他小字（「文件：文章」）照名稱的斷法
    const tokens = text === DEAD_END_TEXT ? DEAD_END_UNITS : tokensOf(text)
    const lines = clipLong(wrapTokens(tokens, maxW, measure), maxW, 400)
    if (lines.length < 2) return lines
    // 從平均寬度往上找，找到行數不變、又不用截斷的最窄寬度
    for (let w = measure(text, 400) / lines.length; w < maxW; w += 2) {
      const tryLines = wrapTokens(tokens, w, measure)
      if (tryLines.length === lines.length && tryLines.every((t) => measure(t, 400) <= maxW)) return tryLines
    }
    return lines
  }
  const fit = (g: number) => {
    for (const n of nodes) {
      const roleMax = n.role === 'anchor' ? anchorMax : sideMax
      const maxW = n.side === 'b' ? middleWidth(g) : Math.min(roleMax, sideCap.get(n.column) ?? roleMax)
      n.lines = n.role === 'ellipsis' ? [''] : wrapTo(n.label, maxW, n.weight)
      // 小字也照同一個寬度斷行（中間欄窄的時候「沒有實作使用」會分兩行），分行時各行盡量一樣長，
      // 不留一個字自己一行（「沒有實作使／用」→「沒有實／作使用」）
      n.subLines = n.sub ? balancedWrap(n.sub, maxW) : []
      n.lw = Math.max(...n.lines.map((t) => (t ? measure(t, n.weight) : 0)), ...n.subLines.map(subWidth))
      n.th = n.lines.length * SHAPE_LINE_PX + n.subLines.length * SHAPE_SUB_LINE_PX
    }
  }
  const labelWidth = (c: number) => Math.max(0, ...nodes.filter((n) => n.column === c).map((n) => n.lw))
  const margin = (c: number) => {
    const col = nodes.filter((n) => n.column === c)
    return col.length ? Math.max(...col.map((n) => n.lw + n.r + 6)) + 6 : 0
  }
  const gapOf = () => Math.min(gapMax, (width - margin(0) - margin(nc - 1)) / (nc - 1))

  fit(gapMax - 14)
  let gap = gapOf()
  // 三欄以上、欄距太小：把左右兩欄的名稱依比例縮窄（換更多行），讓出欄距。最多縮三次
  const minGap = rMax + LABEL_CLEAR_PX + MIDDLE_LABEL_MIN_PX / 2
  for (let i = 0; nc >= 3 && gap < minGap && i < 3; i++) {
    const lw0 = labelWidth(0)
    const lwN = labelWidth(nc - 1)
    const overhead = margin(0) - lw0 + margin(nc - 1) - lwN
    const k = (width - (nc - 1) * minGap - overhead) / (lw0 + lwN)
    if (!(k > 0) || k >= 1) break
    sideCap.set(0, Math.max(40, lw0 * k))
    sideCap.set(nc - 1, Math.max(40, lwN * k))
    fit(gap)
    gap = gapOf()
  }
  // 左右兩欄的名稱寬度跟欄距無關，所以這次重排不會再改變欄距
  fit(gap)
  gap = gapOf()
  const left = margin(0)
  const right = margin(nc - 1)
  const x0 = left + Math.max(0, (width - (left + gap * (nc - 1) + right)) / 2)

  for (let c = 0; c < nc; c++) {
    const col = nodes.filter((n) => n.column === c)
    if (!col.length) continue
    let cur = 0
    for (const n of col) {
      const half = Math.max(n.r, n.th / 2)
      const above = n.side === 'b' ? n.r : half
      const below = n.side === 'b' ? n.r + 4 + n.th : half
      n.x = x0 + c * gap
      n.y = cur + above
      cur = n.y + below + (n.side === 'b' || n.role === 'class' ? stackGap : 6)
    }
    const mid = (col[0]!.y + col[col.length - 1]!.y) / 2
    for (const n of col) n.y -= mid
  }

  const boxOf = (n: Working): [number, number, number, number] =>
    n.side === 'l'
      ? [n.x - n.r - 6 - n.lw, n.y - n.th / 2, n.x - n.r - 6, n.y + n.th / 2]
      : n.side === 'r'
        ? [n.x + n.r + 6, n.y - n.th / 2, n.x + n.r + 6 + n.lw, n.y + n.th / 2]
        : [n.x - n.lw / 2, n.y + n.r + 4, n.x + n.lw / 2, n.y + n.r + 4 + n.th]
  const top = Math.min(...nodes.map((n) => Math.min(n.y - n.r, boxOf(n)[1])))
  const bottom = Math.max(...nodes.map((n) => Math.max(n.y + n.r, boxOf(n)[3])))
  for (const n of nodes) n.y += 10 - top
  const height = bottom - top + 20

  const placed: PlacedShapeNode[] = nodes.map((w) => {
    const n: Omit<Working, 'lw' | 'th'> & Partial<Pick<Working, 'lw' | 'th'>> = { ...w }
    delete n.lw
    delete n.th
    return {
      ...n,
      box: boxOf(w),
      textX: n.side === 'l' ? n.x - n.r - 6 : n.side === 'r' ? n.x + n.r + 6 : n.x,
      textAnchor: n.side === 'l' ? ('end' as const) : n.side === 'r' ? ('start' as const) : ('middle' as const),
      plate: n.side === 'b' || n.role === 'anchor',
    }
  })

  const byId = new Map(placed.map((n) => [n.id, n]))
  const edges: PlacedShapeEdge[] = []
  for (const e of input.edges) {
    const a = byId.get(e.source)
    const b = byId.get(e.target)
    if (!a || !b) continue
    const p0 = [a.x + a.r + 1, a.y] as const
    const p3 = [b.x - b.r - 1, b.y] as const
    const h = HANDLE_RATIO * (p3[0] - p0[0])
    const sw = e.strokeWeight != null ? abstractStrokeWidth(e.strokeWeight) : INSTANCE_STROKE_PX
    const al = 6.5 + sw
    const aw = 3.2 + sw / 2
    edges.push({
      key: `${e.source}>${e.target}`,
      source: e.source,
      target: e.target,
      d: `M${fmt(p0[0])},${fmt(p0[1])}C${fmt(p0[0] + h)},${fmt(p0[1])} ${fmt(p3[0] - h)},${fmt(p3[1])} ${fmt(p3[0])},${fmt(p3[1])}`,
      arrow: `M${fmt(p3[0] - al)},${fmt(p3[1] - aw)}L${fmt(p3[0])},${fmt(p3[1])}L${fmt(p3[0] - al)},${fmt(p3[1] + aw)}z`,
      strokeWidth: sw,
      ellipsis: e.ellipsis,
    })
  }
  return { width, height, nodes: placed, edges }
}

const fmt = (v: number) => String(Math.round(v * 100) / 100)

/**
 * 點了一個條目之後要標出的路：從它往前、往後順著線走得到的條目與線（含它自己）。
 * pinId 是 null 或不在圖上時回 null。
 */
export function pathThrough(
  edges: readonly { key: string; source: string; target: string }[],
  pinId: string | null,
  nodeIds: ReadonlySet<string>,
): { nodes: Set<string>; edges: Set<string> } | null {
  if (!pinId || !nodeIds.has(pinId)) return null
  const hotNodes = new Set([pinId])
  const hotEdges = new Set<string>()
  for (const forward of [true, false]) {
    const stack = [pinId]
    const seen = new Set([pinId])
    while (stack.length) {
      const x = stack.pop()!
      for (const e of edges) {
        const [from, to] = forward ? [e.source, e.target] : [e.target, e.source]
        if (from !== x) continue
        hotEdges.add(e.key)
        hotNodes.add(to)
        if (!seen.has(to)) {
          seen.add(to)
          stack.push(to)
        }
      }
    }
  }
  return { nodes: hotNodes, edges: hotEdges }
}
