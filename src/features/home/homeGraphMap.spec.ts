import { describe, it, expect } from 'vitest'
import type { GraphDto, GraphNodeDto } from '@/api/graph'
import {
  EDGE_PAD_PX,
  LABELS_MIN_STAGE_PX,
  MAX_STAGE_PX,
  OUTER_LABEL_ROOM_PX,
  buildHomeGraphMap,
  edgeKey,
  fitGeometry,
  nodeRadiusPx,
  placeNodeLabels,
  placeNodes,
  placeRings,
  routeHighlight,
  selectionScope,
  type HomeGraphMap,
} from './homeGraphMap'

const CX = 500
const CY = 500
// 把節點放在圓心 (500,500)、半徑 r、由正上方順時針 deg 度的位置
const at = (r: number, deg: number) => ({
  x: CX + r * Math.sin((deg * Math.PI) / 180),
  y: CY - r * Math.cos((deg * Math.PI) / 180),
})
const node = (id: string, pos: { x: number | null; y: number | null }, extra: Partial<GraphNodeDto> = {}): GraphNodeDto => ({
  id,
  type: id.split('-')[0] as GraphNodeDto['type'],
  label: `名稱 ${id}`,
  created_at: null,
  subtype: null,
  url: null,
  active: true,
  ...pos,
  ...extra,
})
const edge = (source: string, target: string, predicate = 'uses') => ({
  source,
  target,
  predicate,
  label: null,
  relation_id: null,
})
const dto = (): GraphDto => ({
  nodes: [
    node('implementation-1', at(100, 0)),
    node('implementation-2', at(100, 180)),
    node('technique-1', at(200, 90)),
    node('technique-2', at(200, 270)),
    node('documentation-1', at(300, 45), { subtype: 'post' }),
    // 引用文件：後端給 null，首頁不畫
    node('documentation-2', { x: null, y: null }, { subtype: 'sourcesite', url: 'https://example.com/d' }),
  ],
  edges: [
    edge('implementation-1', 'technique-1'),
    edge('implementation-2', 'technique-2'),
    edge('documentation-1', 'technique-1', 'about'),
    edge('documentation-2', 'technique-1', 'specs'),
  ],
  layout: {
    width: 640,
    height: 640,
    center: { x: CX, y: CY },
    rings: [
      { type: 'implementation', r: 100 },
      { type: 'technique', r: 200 },
      { type: 'documentation', r: 300 },
    ],
  },
})
const build = (d = dto()) => buildHomeGraphMap(d)!

describe('buildHomeGraphMap：資料能不能畫', () => {
  it('它應該照後端的版面整理出圈、節點與邊，座標改成以圓心為原點', () => {
    const m = build()
    expect(m.rings.map((r) => r.type)).toEqual(['implementation', 'technique', 'documentation'])
    expect(m.nodes.map((n) => n.id)).toEqual([
      'implementation-1',
      'implementation-2',
      'technique-1',
      'technique-2',
      'documentation-1',
    ])
    const top = m.nodes.find((n) => n.id === 'implementation-1')!
    expect(top.dx).toBeCloseTo(0)
    expect(top.dy).toBeCloseTo(-100)
  })

  it('它應該略過座標是 null 的節點（引用文件），連到它的邊也不畫', () => {
    const m = build()
    expect(m.nodes.some((n) => n.id === 'documentation-2')).toBe(false)
    expect(m.edges).toHaveLength(3)
    expect(m.neighbors.get('technique-1')).toEqual(new Set(['implementation-1', 'documentation-1']))
  })

  it.each([
    ['沒有 layout（舊後端）', (d: GraphDto) => delete d.layout],
    ['layout 是 null（版面排失敗）', (d: GraphDto) => (d.layout = null)],
    ['圓心不是數字', (d: GraphDto) => (d.layout!.center = { x: NaN, y: 1 })],
    ['沒有圓心', (d: GraphDto) => delete (d.layout as { center?: unknown }).center],
    ['圈不是陣列', (d: GraphDto) => ((d.layout as { rings: unknown }).rings = null)],
    ['沒有圈', (d: GraphDto) => (d.layout!.rings = [])],
    ['圈的半徑都無效', (d: GraphDto) => (d.layout!.rings = [{ type: 'technique', r: 0 }, { type: 'technique', r: NaN }])],
    ['圈的類別不認得', (d: GraphDto) => (d.layout!.rings = [{ type: 'bogus' as never, r: 100 }])],
    ['每個節點都沒有座標', (d: GraphDto) => d.nodes.forEach((n) => ((n.x = null), (n.y = null)))],
    ['舊後端的節點沒有 x、y 欄位', (d: GraphDto) => d.nodes.forEach((n) => (delete n.x, delete n.y))],
  ])('它應該在%s時回 null，不畫圖', (caseName, mutate) => {
    const d = dto()
    mutate(d)
    expect(buildHomeGraphMap(d)).toBeNull()
  })

  it('它應該略過座標不是有限數字、active 為 false、類別沒有對應圈的節點', () => {
    const d = dto()
    d.nodes.push(
      node('technique-3', { x: Infinity, y: 5 }),
      node('technique-4', { x: 'oops' as never, y: 5 }),
      node('documentation-3', at(300, 90), { active: false }),
    )
    d.layout!.rings = d.layout!.rings.filter((r) => r.type !== 'documentation')
    const m = build(d)
    expect(m.nodes.map((n) => n.id)).toEqual(['implementation-1', 'implementation-2', 'technique-1', 'technique-2'])
  })

  it('它應該把圈依半徑由內到外排好，不管後端給的順序', () => {
    const d = dto()
    d.layout!.rings.reverse()
    expect(build(d).rings.map((r) => r.r)).toEqual([100, 200, 300])
  })

  it('它應該丟掉自己連自己、兩端有一端不在圖上、同一對節點重複的邊', () => {
    const d = dto()
    d.edges.push(edge('technique-1', 'technique-1'), edge('technique-1', 'implementation-1', 'usedBy'), edge('x-1', 'technique-1'))
    expect(build(d).edges).toHaveLength(3)
  })

  it('它應該只用畫得出來的邊算節點大小，8 條封頂', () => {
    const m = build()
    const t1 = m.nodes.find((n) => n.id === 'technique-1')!
    expect(t1.degree).toBe(2)
    expect(nodeRadiusPx(2)).toBeCloseTo(4.8)
    expect(nodeRadiusPx(99)).toBe(nodeRadiusPx(8))
  })
})

describe('fitGeometry：縮放', () => {
  const m = build()
  it('它應該在容器寬度 0（還沒量到）時回 null', () => {
    expect(fitGeometry(m, 0)).toBeNull()
    expect(fitGeometry(m, NaN)).toBeNull()
    expect(fitGeometry(m, -5)).toBeNull()
  })

  it('它應該在手機寬度吃滿容器、不畫節點名稱、最外圈連同留白剛好放進容器', () => {
    const g = fitGeometry(m, 390)!
    expect(g.size).toBe(390)
    expect(g.labelsOn).toBe(false)
    expect(g.outerRoom).toBe(0)
    expect(g.cx).toBe(195)
    expect(300 * g.scale + EDGE_PAD_PX).toBeCloseTo(195)
  })

  it('它應該在桌機寬度最高 MAX_STAGE_PX，最外圈外面留名稱的空間', () => {
    const g = fitGeometry(m, 1120)!
    expect(g.size).toBe(MAX_STAGE_PX)
    expect(g.labelsOn).toBe(true)
    expect(300 * g.scale + EDGE_PAD_PX + OUTER_LABEL_ROOM_PX).toBeCloseTo(MAX_STAGE_PX / 2)
  })

  it('它應該在剛好到 LABELS_MIN_STAGE_PX 時畫名稱、差 1px 不畫', () => {
    expect(fitGeometry(m, LABELS_MIN_STAGE_PX)!.labelsOn).toBe(true)
    expect(fitGeometry(m, LABELS_MIN_STAGE_PX - 1)!.labelsOn).toBe(false)
  })
})

describe('placeRings：圈名', () => {
  it('它應該把圈名放在圈上相鄰節點隔得最開的那一段正中間', () => {
    const m = build()
    const g = fitGeometry(m, 390)!
    // 實作圈兩個節點在 0 度與 180 度，最開的一段從 0 度開始（先到先得），正中間是 90 度＝正右方
    const impl = placeRings(m, g).find((r) => r.type === 'implementation')!
    expect(impl.labelX).toBeCloseTo(g.cx + impl.r)
    expect(impl.labelY).toBeCloseTo(g.cy)
  })

  it('它應該在圈上只有一個節點時把圈名放在它的正對面', () => {
    const d = dto()
    d.nodes = d.nodes.filter((n) => n.id !== 'implementation-2')
    const m = build(d)
    const g = fitGeometry(m, 390)!
    const impl = placeRings(m, g).find((r) => r.type === 'implementation')!
    expect(impl.labelX).toBeCloseTo(g.cx)
    expect(impl.labelY).toBeCloseTo(g.cy + impl.r)
  })

  it('它應該在圈上沒有節點（只剩別圈有畫得出來的）時把圈名放正上方', () => {
    const d = dto()
    d.nodes = d.nodes.filter((n) => n.type !== 'implementation')
    const m = build(d)
    const g = fitGeometry(m, 390)!
    const impl = placeRings(m, g).find((r) => r.type === 'implementation')!
    expect(impl.labelX).toBeCloseTo(g.cx)
    expect(impl.labelY).toBeCloseTo(g.cy - impl.r)
  })
})

describe('placeNodeLabels：節點名稱', () => {
  const measure = (t: string) => Array.from(t).length * 13
  const run = (m: HomeGraphMap, width: number, visible?: Set<string>) => {
    const g = fitGeometry(m, width)!
    const nodes = placeNodes(m, g)
    return placeNodeLabels({ map: m, g, nodes, visibleIds: visible ?? new Set(nodes.map((n) => n.id)), measure })
  }

  it('它應該在窄的容器（手機）不畫任何節點名稱', () => {
    expect(run(build(), 390)).toEqual([])
  })

  it('它應該只畫 visibleIds 裡的節點', () => {
    const ls = run(build(), 1200, new Set(['technique-1']))
    expect(ls.map((l) => l.id)).toEqual(['technique-1'])
  })

  it('它應該讓右半邊的名稱靠左對齊往右長、左半邊的翻過來靠右對齊往左長，文字不會倒著', () => {
    const ls = run(build(), 1200)
    const right = ls.find((l) => l.id === 'technique-1')! // 3 點鐘方向
    const left = ls.find((l) => l.id === 'technique-2')! // 9 點鐘方向
    expect(right.anchor).toBe('start')
    expect(right.rotate).toBeCloseTo(0)
    expect(left.anchor).toBe('end')
    expect(left.rotate).toBeCloseTo(0)
    // 任何方向的名稱都不會倒著
    for (const l of ls) expect(Math.abs(l.rotate)).toBeLessThanOrEqual(90.0001)
  })

  it('它應該讓名稱從節點往圈外長：起點比節點離圓心更遠', () => {
    const m = build()
    const g = fitGeometry(m, 1200)!
    const nodes = placeNodes(m, g)
    const ls = placeNodeLabels({ map: m, g, nodes, visibleIds: new Set(nodes.map((n) => n.id)), measure })
    expect(ls.length).toBe(nodes.length)
    for (const l of ls) {
      const n = nodes.find((x) => x.id === l.id)!
      expect(Math.hypot(l.x - g.cx, l.y - g.cy)).toBeGreaterThan(Math.hypot(n.x - g.cx, n.y - g.cy))
    }
  })

  it('它應該把長名稱截成放得進空隙的長度', () => {
    const d = dto()
    d.nodes[2]!.label = '一二三四五六七八九十一二三四五六七八九十'
    const ls = run(build(d), 1200)
    const t = ls.find((l) => l.id === 'technique-1')!
    expect(t.text.endsWith('…')).toBe(true)
    expect(measure(t.text)).toBeLessThan(measure(d.nodes[2]!.label))
  })

  it('它應該在圈跟圈之間放不下三個字時不畫那一圈的名稱', () => {
    const d = dto()
    // 實作圈與技術圈只隔 8pt
    d.layout!.rings = [
      { type: 'implementation', r: 100 },
      { type: 'technique', r: 108 },
      { type: 'documentation', r: 1000 },
    ]
    const ls = run(build(d), 1200)
    expect(ls.some((l) => l.id.startsWith('implementation'))).toBe(false)
  })
})

describe('路線與選取的範圍', () => {
  const m = build()
  it('它應該在選取時留下自己、鄰居、碰到自己的線，id 不在圖上回 null', () => {
    const s = selectionScope(m, 'technique-1')!
    expect(s.nodes).toEqual(new Set(['technique-1', 'implementation-1', 'documentation-1']))
    expect(s.edges).toEqual(new Set([edgeKey('implementation-1', 'technique-1'), edgeKey('documentation-1', 'technique-1')]))
    expect(selectionScope(m, 'documentation-2')).toBeNull()
    expect(selectionScope(m, null)).toBeNull()
  })

  it('它應該讓路線只算圖上畫得出來的節點，沒找到路線或沒有節點回 null', () => {
    const route = {
      found: true,
      nodes: [
        { id: 'documentation-1', type: 'documentation' as const, label: 'a' },
        { id: 'documentation-2', type: 'documentation' as const, label: 'b' },
      ],
      edges: [],
    }
    expect(routeHighlight(route, m)!.nodes).toEqual(new Set(['documentation-1']))
    expect(routeHighlight({ ...route, found: false }, m)).toBeNull()
    expect(routeHighlight({ found: true, nodes: [], edges: [] }, m)).toBeNull()
    expect(routeHighlight(null, m)).toBeNull()
  })
})
