import { describe, it, expect } from 'vitest'
import type { GraphDto, GraphNodeType } from '@/api/graph'
import { estimateLabelWidth } from '@/features/articles/mindmap/measureLabel'
import { buildBehaviorShapes, type BehaviorShape, type BehaviorShapeKey } from './homeBehaviorShapes'
import prodFixture from './homeBehaviorShapesProdFixture.json'
import devFixture from './homeBehaviorShapesDevFixture.json'
import {
  DEAD_END_TEXT,
  SHAPE_LABEL_PX,
  SHAPE_LINE_PX,
  SHAPE_SUB_LINE_PX,
  SHAPE_SUB_PX,
  abstractLayoutInput,
  abstractStrokeWidth,
  clipLabel,
  instanceLayoutInput,
  layoutShape,
  pathThrough,
  wrapLabel,
  type MeasureText,
  type ShapeLayout,
  type ShapeLayoutInput,
} from './homeShapeLayout'

// 量字用估算（jsdom 沒有 canvas）：中文 1em、英文 0.56em；600 字重寬一點點
const measure: MeasureText = (text, weight) => estimateLabelWidth(text, 13) * (weight === 600 ? 1.04 : 1)

const shapes = () => [
  ...buildBehaviorShapes(structuredClone(devFixture) as unknown as GraphDto),
  ...buildBehaviorShapes(structuredClone(prodFixture) as unknown as GraphDto),
]
const shapeOf = (key: BehaviorShapeKey): BehaviorShape => shapes().find((s) => s.key === key)!

// 首頁內容寬：桌機 1440 時 1072（1120 減左右 24）、手機 390 時 358（減左右 16）
const DESKTOP = 1072
const PHONE = 358

const lay = (input: ShapeLayoutInput, width: number) => layoutShape(input, width, measure)!

/** 名稱、圖示、停住的短橫有沒有超出容器左右兩邊 */
function horizontalOverflow(l: ShapeLayout): string[] {
  const out: string[] = []
  for (const n of l.nodes) {
    const left = Math.min(n.box[0] - 3, n.x - n.r)
    const right = Math.max(n.box[2] + 3, n.x + n.r + (n.deadEnd ? 26 : 0))
    if (left < -0.5 || right > l.width + 0.5) out.push(`${n.label}：${left.toFixed(1)}–${right.toFixed(1)}`)
  }
  return out
}

describe('layoutShape：三種形狀、兩種寬度都放得進容器', () => {
  it('它應該讓抽象圖與實例圖在 1072 與 358 寬時都沒有東西超出左右兩邊（不造成橫向捲動）', () => {
    expect(shapes().map((s) => s.key)).toEqual(['import', 'diverge', 'converge'])
    for (const s of shapes()) {
      for (const input of [abstractLayoutInput(s), instanceLayoutInput(s)]) {
        for (const w of [DESKTOP, PHONE]) {
          const l = lay(input, w)
          expect(l.width).toBe(w)
          expect(horizontalOverflow(l), `${s.key} ${input.interactive ? '實例' : '抽象'} ${w}`).toEqual([])
          // 上下也在圖裡
          for (const n of l.nodes) {
            expect(n.box[1]).toBeGreaterThanOrEqual(0)
            expect(n.box[3]).toBeLessThanOrEqual(l.height)
          }
        }
      }
    }
  })

  it('它應該讓第一欄名稱在左、最後一欄在右、中間欄在下，各欄中線對齊', () => {
    const l = lay(abstractLayoutInput(shapeOf('diverge')), DESKTOP)
    const side = Object.fromEntries(l.nodes.map((n) => [n.label, n.side]))
    expect(side).toEqual({ '文件：文章': 'l', '技術：框架': 'b', '技術：語言': 'b', '技術：套件工具': 'b', 實作: 'r' })
    // 單一節點的欄就在中線上：文章與實作同高，等於中間欄上下兩端的中點
    const y = (label: string) => l.nodes.find((n) => n.label === label)!.y
    expect(y('文件：文章')).toBeCloseTo(y('實作'))
    expect(y('文件：文章')).toBeCloseTo((y('技術：框架') + y('技術：套件工具')) / 2)
    // 欄距桌機最多 190（三欄）
    const x = (label: string) => l.nodes.find((n) => n.label === label)!.x
    expect(x('技術：框架') - x('文件：文章')).toBeCloseTo(190)
    // 名稱底下墊頁面底色的只有中間欄
    expect(l.nodes.filter((n) => n.plate).map((n) => n.label)).toEqual(['技術：框架', '技術：語言', '技術：套件工具'])
  })

  it('它應該在桌機與手機用不同的圖示大小：抽象 12／11、範例文章 13／12、其他條目 10／9', () => {
    const r = (s: BehaviorShape, input: ShapeLayoutInput, w: number) =>
      lay(input, w).nodes.map((n) => [n.role, n.r])
    expect(new Set(r(shapeOf('import'), abstractLayoutInput(shapeOf('import')), DESKTOP).map(String))).toEqual(
      new Set(['class,12']),
    )
    expect(new Set(r(shapeOf('import'), abstractLayoutInput(shapeOf('import')), PHONE).map(String))).toEqual(
      new Set(['class,11']),
    )
    expect(new Set(r(shapeOf('import'), instanceLayoutInput(shapeOf('import')), DESKTOP).map(String))).toEqual(
      new Set(['member,10', 'ellipsis,10', 'anchor,13']),
    )
    expect(new Set(r(shapeOf('import'), instanceLayoutInput(shapeOf('import')), PHONE).map(String))).toEqual(
      new Set(['member,9', 'ellipsis,9', 'anchor,12']),
    )
  })

  it('它應該讓抽象圖的線粗依 strokeWeight（min(4.4, 1.2 + 0.9 × log2)），實例圖一律 1.4', () => {
    expect(abstractStrokeWidth(1)).toBeCloseTo(1.2)
    expect(abstractStrokeWidth(2)).toBeCloseTo(2.1)
    expect(abstractStrokeWidth(9)).toBeCloseTo(1.2 + 0.9 * Math.log2(9))
    expect(abstractStrokeWidth(64)).toBe(4.4)
    const abs = lay(abstractLayoutInput(shapeOf('import')), DESKTOP)
    expect(abs.edges.map((e) => e.strokeWidth)).toEqual([abstractStrokeWidth(9), abstractStrokeWidth(5)])
    const inst = lay(instanceLayoutInput(shapeOf('import')), DESKTOP)
    expect(new Set(inst.edges.map((e) => e.strokeWidth))).toEqual(new Set([1.4]))
    // 接到省略節點的那條是虛線
    expect(inst.edges.filter((e) => e.ellipsis).map((e) => e.source)).toEqual(['import-ellipsis'])
  })

  it('它應該把線畫成兩端水平切線的三次貝茲，把手是水平距離的 0.65 倍，箭頭尖端在終點', () => {
    const l = lay(abstractLayoutInput(shapeOf('converge')), DESKTOP)
    const e = l.edges.find((x) => x.target === 'converge-implementation')!
    const a = l.nodes.find((n) => n.id === e.source)!
    const b = l.nodes.find((n) => n.id === e.target)!
    const nums = e.d.match(/-?\d+(\.\d+)?/g)!.map(Number)
    const [x0, y0, c1x, c1y, , c2y, x3, y3] = nums
    expect(x0).toBeCloseTo(a.x + a.r + 1, 1)
    expect(x3).toBeCloseTo(b.x - b.r - 1, 1)
    expect(c1y).toBeCloseTo(y0!, 1)
    expect(c2y).toBeCloseTo(y3!, 1)
    expect(c1x! - x0!).toBeCloseTo(0.65 * (x3! - x0!), 0)
    expect(e.arrow).toContain(`L${x3},${y3}`)
  })

  it('它應該在實例圖範例文章底下寫「文件：文章」、停住的路底下寫「沒有實作使用」，其他條目沒有小字', () => {
    const imp = instanceLayoutInput(shapeOf('import'))
    expect(imp.nodes.filter((n) => n.sub).map((n) => [n.label, n.sub])).toEqual([['前端建置工具與部署概念問答整理', '文件：文章']])
    const div = instanceLayoutInput(shapeOf('diverge'))
    expect(div.nodes.filter((n) => n.deadEnd).map((n) => [n.label, n.sub])).toEqual([['github-pages', DEAD_END_TEXT]])
    expect(div.nodes.filter((n) => n.sub).map((n) => n.label)).toEqual(['前端建置工具與部署概念問答整理', 'github-pages'])
    // 省略節點沒有名稱、不能點
    expect(imp.nodes.filter((n) => n.role === 'ellipsis').map((n) => n.label)).toEqual([''])
  })

  it('它應該在寬度不是正數、欄數不到 2、沒有節點時回 null', () => {
    const input = abstractLayoutInput(shapeOf('import'))
    expect(layoutShape(input, 0, measure)).toBeNull()
    expect(layoutShape(input, Number.NaN, measure)).toBeNull()
    expect(layoutShape({ ...input, columnCount: 1 }, DESKTOP, measure)).toBeNull()
    expect(layoutShape({ ...input, nodes: [] }, DESKTOP, measure)).toBeNull()
  })

  it('它應該跳過端點不在圖上的線，不丟錯', () => {
    const input = abstractLayoutInput(shapeOf('import'))
    const l = lay({ ...input, edges: [...input.edges, { source: 'nope', target: 'import-article', strokeWeight: 1, ellipsis: false }] }, DESKTOP)
    expect(l.edges).toHaveLength(input.edges.length)
  })
})

describe('名稱斷行與截斷', () => {
  it('它應該讓中文在任一字間斷行、英文單字不拆、連字號後面可斷，標點不放在行首', () => {
    const lines = wrapLabel('網頁介面動態設計：時長、曲線與適用範圍整理', 13 * 8, measure)
    expect(lines.join('')).toBe('網頁介面動態設計：時長、曲線與適用範圍整理')
    expect(lines.every((t) => !/^[：、，。）〉」]/.test(t))).toBe(true)
    expect(lines[0]).toBe('網頁介面動態設計：')
    // 英文單字不拆：寬度放不下一個單字時整個單字自成一行
    expect(wrapLabel('Vue Router：不同的歷史模式', 40, measure)[0]).toBe('Vue')
    // 駝峰式的大寫字母前面可斷，連續大寫不拆
    expect(wrapLabel('Laravel-LearningLibrary', 50, measure)).toEqual(['Laravel-', 'Learning', 'Library'])
    expect(wrapLabel('Laravel-LearningLibrary', 100, measure)).toEqual(['Laravel-', 'Learning', 'Library'])
    expect(wrapLabel('CSS', 10, measure)).toEqual(['CSS'])
    expect(wrapLabel('JavaScript', 500, measure)).toEqual(['JavaScript'])
    // 連字號後面可斷：手機右欄 100px 放得下兩段就放兩段
    expect(wrapLabel('spa-github-pages', 100, measure)).toEqual(['spa-github-', 'pages'])
    expect(wrapLabel('laravel-migration-visualizer', 100, measure)).toEqual(['laravel-', 'migration-', 'visualizer'])
    // 放得下就不斷
    expect(wrapLabel('my-dev-grid-front', 200, measure)).toEqual(['my-dev-grid-front'])
    // 連字號開頭、連續連字號、英文中文混排都不會掉字
    for (const t of ['-x', 'a--b', 'Vite 8 公告', 'html5-qrcode', '']) expect(wrapLabel(t, 30, measure).join('').replace(/\s/g, '')).toBe(t.replace(/\s/g, ''))
  })

  it('它應該把放不下的長英文名稱截斷加「…」，放得下的不動', () => {
    expect(clipLabel('vite', 100, 400, measure)).toBe('vite')
    const clipped = clipLabel('laravel-migration-visualizer', 100, 400, measure)
    expect(clipped.endsWith('…')).toBe(true)
    expect(measure(clipped, 400)).toBeLessThanOrEqual(100)
  })

  it('它應該在手機實例圖把帶連字號的長名稱分行顯示全名，不截斷（右欄最多 100px）', () => {
    const div = lay(instanceLayoutInput(shapeOf('diverge')), PHONE)
    const lines = (id: string) => div.nodes.find((x) => x.id === id)!.lines
    expect(lines('implementation-17')).toEqual(['laravel-', 'migration-', 'visualizer'])
    expect(lines('implementation-7')).toEqual(['business-card-', 'generator'])
    expect(lines('implementation-5')).toEqual(['Laravel-', 'Learning', 'Library'])
    const imp = lay(instanceLayoutInput(shapeOf('import')), PHONE)
    expect(imp.nodes.find((x) => x.label === 'spa-github-pages')!.lines).toEqual(['spa-github-', 'pages'])
    // 三種形狀的實例圖在手機上都沒有被截斷的名稱
    for (const key of ['import', 'diverge', 'converge'] as const) {
      const l = lay(instanceLayoutInput(shapeOf(key)), PHONE)
      expect(l.nodes.flatMap((n) => n.lines).filter((t) => t.endsWith('…') && t !== '…'), key).toEqual([])
    }
  })

  it('它應該讓名稱底下的小字跟名稱一樣 13px，一行 16px，算進名稱的高度', () => {
    expect(SHAPE_SUB_PX).toBe(13)
    expect(SHAPE_SUB_PX).toBe(SHAPE_LABEL_PX)
    expect(SHAPE_SUB_LINE_PX).toBe(16)
    const l = lay(instanceLayoutInput(shapeOf('import')), PHONE)
    const anchor = l.nodes.find((n) => n.role === 'anchor')!
    expect(anchor.box[3] - anchor.box[1]).toBe(anchor.lines.length * SHAPE_LINE_PX + SHAPE_SUB_LINE_PX)
  })

  it('它應該讓字變大後名稱彼此不重疊（同一欄上下相鄰的名稱框不交疊）', () => {
    for (const s of shapes()) {
      for (const input of [abstractLayoutInput(s), instanceLayoutInput(s)]) {
        for (const w of [DESKTOP, PHONE]) {
          const l = lay(input, w)
          for (let c = 0; c < input.columnCount; c++) {
            const col = l.nodes.filter((n) => n.column === c && n.role !== 'ellipsis')
            for (let i = 1; i < col.length; i++) {
              expect(col[i]!.box[1], `${s.key} ${w} ${col[i]!.label}`).toBeGreaterThanOrEqual(col[i - 1]!.box[3])
            }
          }
        }
      }
    }
  })

  // 窄手機（viewport 390／375／360／320 → 容器 358／343／328／288）：中間欄名稱置中在圖示下方，
  // 太寬會伸進右欄、蓋到右欄的圓（點右欄的圓會點到中間欄的名稱）。名稱框照點擊範圍算（左右多 3、上下多 1）
  it.each([DESKTOP, PHONE, 343, 328, 288])(
    '它應該在容器 %ipx 時讓每個名稱的點擊範圍都碰不到別的條目的圓，也不超出容器',
    (w) => {
      for (const s of shapes()) {
        for (const input of [abstractLayoutInput(s), instanceLayoutInput(s)]) {
          const l = lay(input, w)
          const bad: string[] = []
          for (const a of l.nodes) {
            if (a.role === 'ellipsis') continue
            const [x0, y0, x1, y1] = [a.box[0] - 3, a.box[1] - 1, a.box[2] + 3, a.box[3] + 1]
            if (x0 < -0.5 || x1 > w + 0.5) bad.push(`${a.label} 超出容器`)
            for (const b of l.nodes) {
              if (b.id === a.id || b.role === 'ellipsis') continue
              // 圓心到名稱框的最近距離小於半徑＝相交
              const dx = Math.max(x0 - b.x, 0, b.x - x1)
              const dy = Math.max(y0 - b.y, 0, b.y - y1)
              if (Math.hypot(dx, dy) < b.r) bad.push(`${a.label} × ${b.label}`)
            }
          }
          expect(bad, `${s.key} ${input.interactive ? '實例' : '抽象'} ${w}`).toEqual([])
        }
      }
    },
  )

  it('它應該在窄手機把中間欄的名稱與小字收窄換行，左右兩欄讓出欄距', () => {
    const l = lay(instanceLayoutInput(shapeOf('diverge')), 288)
    const mid = l.nodes.filter((n) => n.column === 1)
    const right = l.nodes.find((n) => n.column === 2)!
    const gap = right.x - mid[0]!.x
    for (const n of mid) expect(n.box[2] - n.box[0]).toBeLessThanOrEqual(2 * (gap - 12 - 6) + 0.01)
    // 欄距夠讓中間欄名稱至少 64px
    expect(gap).toBeGreaterThanOrEqual(12 + 6 + 32 - 0.01)
    // 「沒有實作使用」在窄欄分兩行，全文照舊
    const dead = l.nodes.find((n) => n.deadEnd)!
    expect(dead.subLines.join('')).toBe(DEAD_END_TEXT)
    // 分行時各行一樣長，不留一個字自己一行
    expect(dead.subLines.length).toBeGreaterThan(1)
    expect(Math.min(...dead.subLines.map((t) => t.length))).toBeGreaterThan(1)
    // 寬的時候不動：桌機的中間欄名稱一行、小字一行
    const wide = lay(instanceLayoutInput(shapeOf('diverge')), DESKTOP)
    expect(wide.nodes.find((n) => n.deadEnd)!.subLines).toEqual([DEAD_END_TEXT])
    expect(wide.nodes.find((n) => n.label === 'github-pages')!.lines).toEqual(['github-pages'])
  })
})

describe('名稱斷行：不吃字、不拆固定用語、帶重音的字母算進單字', () => {
  const TITLE = '繁體中文網頁長文排版：行高、字級、行長與段距的依據整理'
  // 容器寬度 280（320 寬手機再窄一點）到桌機；每種形狀、實例與抽象
  const widths = [...Array(200).keys()].map((i) => 280 + i * 4)
  const everyLayout = (fn: (l: ShapeLayout, key: string) => void) => {
    for (const s of shapes())
      for (const input of [abstractLayoutInput(s), instanceLayoutInput(s)])
        for (const w of widths) fn(lay(input, w), `${s.key} ${input.interactive ? '實例' : '抽象'} ${w}`)
  }
  const node = (id: string, label: string, column: number, type: GraphNodeType = 'documentation') => ({
    id,
    label,
    type,
    column,
    role: 'member' as const,
    sub: null,
    deadEnd: false,
  })
  const input3 = (label: string, last = 'my-dev-grid-front'): ShapeLayoutInput => ({
    columnCount: 3,
    interactive: true,
    nodes: [node('a', label, 0), node('b', 'CSS', 1, 'technique'), node('c', last, 2, 'implementation')],
    edges: [
      { source: 'a', target: 'b', strokeWeight: null, ellipsis: false },
      { source: 'b', target: 'c', strokeWeight: null, ellipsis: false },
    ],
  })

  it('它應該讓「沒有實作使用」只斷在詞之間，不把「實作」拆開', () => {
    let seen = 0
    everyLayout((l, key) => {
      for (const n of l.nodes.filter((x) => x.deadEnd)) {
        seen++
        expect(n.subLines.join(''), key).toBe(DEAD_END_TEXT)
        // 「實」不在行尾、「作」不在行首
        expect(
          n.subLines.some((t) => t.endsWith('實') || t.startsWith('作')),
          key,
        ).toBe(false)
        expect(
          n.subLines.every((t) => !t.endsWith('…')),
          key,
        ).toBe(true)
      }
    })
    expect(seen).toBeGreaterThan(0)
    // 窄欄（320 寬手機，容器 288）分成「沒有實作｜使用」，不是「沒有實／作使用」
    const dead = lay(instanceLayoutInput(shapeOf('diverge')), 288).nodes.find((n) => n.deadEnd)!
    expect(dead.subLines).toEqual(['沒有實作', '使用'])
    // 欄再窄也只在詞之間斷（三行）
    expect(wrapLabel(DEAD_END_TEXT, 30, measure, 400).join('')).toBe(DEAD_END_TEXT)
  })

  it('它應該在窄手機把繁體中文長標題每個字都留著：不截斷、不丟字，標點不在行首', () => {
    for (const extra of ['', '（二）', '、續']) {
      for (let w = 260; w <= 1072; w += 2) {
        const lines = lay(input3(TITLE + extra), w).nodes.find((n) => n.id === 'a')!.lines
        expect(lines.join(''), `${w}`).toBe(TITLE + extra)
        expect(
          lines.every((t) => !/^[：、，。）〉」]/.test(t)),
          `${w} 標點在行首`,
        ).toBe(true)
      }
    }
    // 320 寬手機（容器 288）：標點黏在前一行，那一行多出標點一個字寬，不截斷，「版：」「級、」都在
    const lines = lay(input3(TITLE), 288).nodes.find((n) => n.id === 'a')!.lines
    expect(lines.length).toBeGreaterThan(3)
    expect(lines.some((t) => t.includes('版：'))).toBe(true)
    expect(lines.some((t) => t.includes('級、'))).toBe(true)
    // 粗體的範例文章也一樣：換行用 600 字重量，不會 400 放得下、600 變寬被截掉
    const anchor = input3('前端建置工具與部署概念問答整理')
    anchor.nodes[0]!.role = 'anchor'
    for (let w = 260; w <= 600; w += 2)
      expect(lay(anchor, w).nodes[0]!.lines.join(''), `${w}`).toBe('前端建置工具與部署概念問答整理')
    // 真資料的各形狀、各寬度：被截斷的只有純英文的單字，其餘的名稱每個字都在
    everyLayout((l, key) => {
      for (const n of l.nodes.filter((x) => x.role !== 'ellipsis')) {
        if (n.lines.some((t) => t.endsWith('…')))
          expect(
            n.lines.filter((t) => t.endsWith('…')).every((t) => /^[\x20-\x7e]+…$/.test(t)),
            key + n.label,
          ).toBe(true)
        else expect(n.lines.join('').replace(/\s/g, ''), key + n.label).toBe(n.label.replace(/\s/g, ''))
      }
    })
  })

  it('它應該只在一個拆不開的英文單字放不下時才截斷，其他字一個都不丟', () => {
    // 標點黏在前一行：寬度不論多少，字都在、標點不在行首
    const t = '一二三四五六七八九：十二三四五六七八九、十'
    for (let w = 40; w <= 200; w++) {
      const lines = wrapLabel(t, w, measure)
      expect(lines.join(''), `${w}`).toBe(t)
      expect(
        lines.every((x) => !/^[：、]/.test(x)),
        `${w}`,
      ).toBe(true)
    }
    // 拆不開的單字加標點：整行多出標點，不截斷
    expect(wrapLabel('Laravel：說明', 50, measure)).toEqual(['Laravel：', '說明'])
    let glued = 0
    for (let w = 212; w <= 400; w++) {
      const lines = lay(input3('Laravel：說明', 'CSS'), w).nodes.find((n) => n.id === 'a')!.lines
      expect(lines.join(''), `${w}`).toBe('Laravel：說明')
      if (lines[0] === 'Laravel：') glued++
    }
    expect(glued).toBeGreaterThan(0)
    // 真的拆不開又放不下：截斷，「…」留著
    const clipped = lay(input3('laravel-migration-visualizerXXXXXXXXXXXXXXXXXXXXXXXXXXXX'), 358).nodes.find(
      (n) => n.id === 'a',
    )!.lines
    expect(clipped.some((x) => x.endsWith('…'))).toBe(true)
  })

  it('它應該讓英文斷行單位用 Unicode 大小寫：ASCII 照舊，帶重音的字母不被逐字拆開', () => {
    // 寬度給 1，每個斷行單位自成一行，看到的就是單位怎麼切
    const units = (t: string) => wrapLabel(t, 1, measure)
    expect(units('CSS')).toEqual(['CSS'])
    expect(units('APIServer')).toEqual(['API', 'Server'])
    expect(units('HTML5')).toEqual(['HTML5'])
    expect(units('ES2015')).toEqual(['ES2015'])
    expect(units('v1.6.0')).toEqual(['v1.6.0'])
    expect(units('Vite 8公告')).toEqual(['Vite', '8', '公', '告'])
    expect(units('spa-github-pages')).toEqual(['spa-', 'github-', 'pages'])
    expect(units('Laravel-LearningLibrary')).toEqual(['Laravel-', 'Learning', 'Library'])
    expect(units('LearningLibrary')).toEqual(['Learning', 'Library'])
    // 帶重音的字母算進單字
    expect(units('Élan')).toEqual(['Élan'])
    expect(units('ÜberTool')).toEqual(['Über', 'Tool'])
    expect(units('Ångström')).toEqual(['Ångström'])
    expect(units('naïve-café')).toEqual(['naïve-', 'café'])
    expect(units('ÉCOLE')).toEqual(['ÉCOLE'])
    expect(units('ÉcoleNormale')).toEqual(['École', 'Normale'])
    // 中文仍然一個字一個單位
    expect(units('繁體中文')).toEqual(['繁', '體', '中', '文'])
  })
})

describe('pathThrough：點了一個條目要標出的路', () => {
  const edges = [
    { key: 'a>t', source: 'a', target: 't' },
    { key: 'b>t', source: 'b', target: 't' },
    { key: 't>i1', source: 't', target: 'i1' },
    { key: 'u>i2', source: 'u', target: 'i2' },
  ]
  const ids = new Set(['a', 'b', 't', 'i1', 'u', 'i2'])

  it('它應該從條目往前、往後都走到底，不走旁支', () => {
    // 點文章 a：a → t → i1；不包含另一篇文章 b（b 是 t 的上游旁支）
    expect(pathThrough(edges, 'a', ids)).toEqual({ nodes: new Set(['a', 't', 'i1']), edges: new Set(['a>t', 't>i1']) })
    // 點技術 t：兩篇文章都進來、實作出去
    expect(pathThrough(edges, 't', ids)).toEqual({
      nodes: new Set(['t', 'a', 'b', 'i1']),
      edges: new Set(['a>t', 'b>t', 't>i1']),
    })
    // 點實作 i1：往回走到兩篇文章
    expect(pathThrough(edges, 'i1', ids)!.nodes).toEqual(new Set(['i1', 't', 'a', 'b']))
  })

  it('它應該在沒有點、點的不在圖上時回 null', () => {
    expect(pathThrough(edges, null, ids)).toBeNull()
    expect(pathThrough(edges, 'zzz', ids)).toBeNull()
    expect(pathThrough(edges, '', ids)).toBeNull()
  })

  it('它應該在有環的資料上也會停下來', () => {
    const loop = [
      { key: 'x>y', source: 'x', target: 'y' },
      { key: 'y>x', source: 'y', target: 'x' },
    ]
    expect(pathThrough(loop, 'x', new Set(['x', 'y']))!.nodes).toEqual(new Set(['x', 'y']))
  })
})
