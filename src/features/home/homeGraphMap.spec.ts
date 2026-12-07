import { describe, it, expect } from 'vitest'
import type { GraphDto, GraphNodeDto } from '@/api/graph'
import {
  EDGE_PAD_PX,
  LABEL_VERTICAL_CAP_DEG,
  MAX_STAGE_PX,
  OUTER_LABEL_ROOM_PX,
  OUTER_ROOM_MIN_STAGE_PX,
  buildHomeGraphMap,
  edgeKey,
  fitGeometry,
  graphBlockHeight,
  labelSides,
  nearestNode,
  nodeRadiusPx,
  placeNodeLabels,
  placeNodes,
  routeHighlight,
  selectionScope,
  type Geometry,
  type PlacedNode,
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
// 圈依連結數分，不是依類別：這份資料裡實作在 hub、技術在 middle、文件在 outer 只是剛好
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
      { key: 'hub', r: 100 },
      { key: 'middle', r: 200 },
      { key: 'outer', r: 300 },
    ],
  },
})
const build = (d = dto()) => buildHomeGraphMap(d)!

describe('buildHomeGraphMap：資料能不能畫', () => {
  it('它應該照後端的版面整理出圈、節點與邊，座標改成以圓心為原點', () => {
    const m = build()
    expect(m.rings).toEqual([
      { key: 'hub', r: 100 },
      { key: 'middle', r: 200 },
      { key: 'outer', r: 300 },
    ])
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

  it('它應該用 key 找圈、半徑讀 r，不看順序也不假設固定半徑', () => {
    const d = dto()
    d.layout!.rings = [
      { key: 'outer', r: 300 },
      { key: 'hub', r: 100 },
      { key: 'middle', r: 200 },
    ]
    expect(build(d).rings.map((r) => [r.key, r.r])).toEqual([
      ['hub', 100],
      ['middle', 200],
      ['outer', 300],
    ])
    // 半徑換成別的數字，節點仍然歸到最接近的那一圈
    const d2 = dto()
    d2.layout!.rings = [
      { key: 'hub', r: 90 },
      { key: 'middle', r: 210 },
      { key: 'outer', r: 330 },
    ]
    expect(build(d2).nodes.map((n) => n.ring)).toEqual(['hub', 'hub', 'middle', 'middle', 'outer'])
  })

  it('它應該不管節點是什麼類別，只看離圓心多遠決定在哪一圈', () => {
    const d = dto()
    // 一個技術節點在 hub 圈、一個文件節點在 middle 圈
    d.nodes.push(node('technique-9', at(100, 90)), node('documentation-9', at(200, 135)))
    const m = build(d)
    expect(m.nodes.find((n) => n.id === 'technique-9')!.ring).toBe('hub')
    expect(m.nodes.find((n) => n.id === 'documentation-9')!.ring).toBe('middle')
    // 同一圈裡由正上方順時針
    expect(m.nodes.filter((n) => n.ring === 'hub').map((n) => n.id)).toEqual(['implementation-1', 'technique-9', 'implementation-2'])
  })

  it('它應該在只有一組（只有 hub 一圈）時照畫，所有節點都歸 hub', () => {
    const d = dto()
    d.layout!.rings = [{ key: 'hub', r: 100 }]
    d.nodes = [node('implementation-1', at(100, 0)), node('implementation-2', at(100, 120)), node('technique-1', at(100, 240))]
    const m = build(d)
    expect(m.rings).toEqual([{ key: 'hub', r: 100 }])
    expect(m.nodes.every((n) => n.ring === 'hub')).toBe(true)
    expect(m.extent).toBeCloseTo(100)
  })

  it('它應該在兩組（hub 與 outer，沒有 middle）時照畫，節點歸到最接近的那一圈', () => {
    const d = dto()
    d.layout!.rings = [
      { key: 'hub', r: 100 },
      { key: 'outer', r: 400 },
    ]
    d.nodes = [node('implementation-1', at(100, 0)), node('technique-1', at(400, 90)), node('documentation-1', at(400, 200))]
    const m = build(d)
    expect(m.rings.map((r) => r.key)).toEqual(['hub', 'outer'])
    expect(m.nodes.map((n) => n.ring)).toEqual(['hub', 'outer', 'outer'])
    expect(m.extent).toBeCloseTo(400)
  })

  it('它應該在沒有 hub 時（只剩 middle 與 outer）照畫，不當成壞資料', () => {
    const d = dto()
    d.layout!.rings = [
      { key: 'middle', r: 200 },
      { key: 'outer', r: 300 },
    ]
    d.nodes = [node('technique-1', at(200, 90)), node('documentation-1', at(300, 45))]
    const m = build(d)
    expect(m.rings.map((r) => r.key)).toEqual(['middle', 'outer'])
    expect(m.nodes.map((n) => n.ring)).toEqual(['middle', 'outer'])
  })

  it('它應該只畫有座標的節點，座標是 null 的（引用文件、草稿、上次排版後才加入的）連同連到它的邊都不畫', () => {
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
    ['圈的半徑都無效', (d: GraphDto) => (d.layout!.rings = [{ key: 'hub', r: 0 }, { key: 'outer', r: NaN }])],
    ['圈的 key 不認得（舊版用類別當 key）', (d: GraphDto) => (d.layout!.rings = [{ key: 'technique' as never, r: 100 }, { type: 'implementation', r: 50 } as never])],
    ['每個節點都沒有座標', (d: GraphDto) => d.nodes.forEach((n) => ((n.x = null), (n.y = null)))],
    ['舊後端的節點沒有 x、y 欄位', (d: GraphDto) => d.nodes.forEach((n) => (delete n.x, delete n.y))],
  ])('它應該在%s時回 null，不畫圖', (caseName, mutate) => {
    const d = dto()
    mutate(d)
    expect(buildHomeGraphMap(d)).toBeNull()
  })

  it('它應該略過座標不是有限數字、active 為 false 的節點，其他類別照畫', () => {
    const d = dto()
    d.nodes.push(
      node('technique-3', { x: Infinity, y: 5 }),
      node('technique-4', { x: 'oops' as never, y: 5 }),
      node('technique-5', { x: 5, y: undefined as never }),
      node('documentation-3', at(300, 90), { active: false }),
    )
    expect(build(d).nodes.map((n) => n.id)).toEqual([
      'implementation-1',
      'implementation-2',
      'technique-1',
      'technique-2',
      'documentation-1',
    ])
  })

  it('它應該忽略 key 不認得的圈與重複的 key（留第一個），其他圈照用', () => {
    const d = dto()
    d.layout!.rings = [
      { key: 'bogus' as never, r: 50 },
      { key: 'hub', r: 100 },
      { key: 'hub', r: 999 },
      { key: 'middle', r: 200 },
      { key: 'outer', r: 300 },
    ]
    expect(build(d).rings).toEqual([
      { key: 'hub', r: 100 },
      { key: 'middle', r: 200 },
      { key: 'outer', r: 300 },
    ])
  })

  it('它應該讓縮放用的半徑涵蓋離圓心最遠的節點，就算它比最外圈還遠', () => {
    const d = dto()
    d.nodes.push(node('technique-7', at(450, 10)))
    expect(build(d).extent).toBeCloseTo(450)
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
  it('它應該在容器寬度 0（還沒量到）回 null', () => {
    expect(fitGeometry(m, 0)).toBeNull()
    expect(fitGeometry(m, NaN)).toBeNull()
    expect(fitGeometry(m, -5)).toBeNull()
  })

  it('它應該在手機寬度吃滿容器，最外圈連同留白剛好放進容器、左右不另留名稱的空間', () => {
    const g = fitGeometry(m, 390)!
    expect(g.size).toBe(390)
    expect(g.height).toBeCloseTo(390)
    expect(g.outerRoom).toBe(0)
    expect(g.cx).toBe(195)
    expect(300 * g.scale + EDGE_PAD_PX).toBeCloseTo(195)
  })

  it('它應該在桌機寬度最高 MAX_STAGE_PX，最外圈外面留名稱的空間', () => {
    const g = fitGeometry(m, 1120)!
    expect(g.size).toBe(MAX_STAGE_PX)
    // 高度只留最外圈與上下留白，比寬度矮
    expect(g.height).toBeCloseTo(2 * 300 * g.scale + 2 * EDGE_PAD_PX)
    expect(g.height).toBeLessThan(g.size)
    expect(g.cy).toBeCloseTo(g.height / 2)
    expect(g.outerRoom).toBe(OUTER_LABEL_ROOM_PX)
    expect(300 * g.scale + EDGE_PAD_PX + OUTER_LABEL_ROOM_PX).toBeCloseTo(MAX_STAGE_PX / 2)
  })

  it('它應該在剛好到 OUTER_ROOM_MIN_STAGE_PX 時留名稱的空間、差 1px 不留', () => {
    expect(fitGeometry(m, OUTER_ROOM_MIN_STAGE_PX)!.outerRoom).toBe(OUTER_LABEL_ROOM_PX)
    expect(fitGeometry(m, OUTER_ROOM_MIN_STAGE_PX - 1)!.outerRoom).toBe(0)
  })

  it('它應該圖已經畫到最寬（800px）的所有容器寬度都留名稱的空間，包括 800 到 899 這一段', () => {
    expect(OUTER_ROOM_MIN_STAGE_PX).toBeLessThanOrEqual(MAX_STAGE_PX)
    for (const w of [800, 801, 850, 899, 900, 1120, 4000]) {
      const g = fitGeometry(m, w)!
      expect(g.size).toBe(MAX_STAGE_PX)
      expect(g.outerRoom).toBe(OUTER_LABEL_ROOM_PX)
    }
    for (const w of [799, 600, 390]) expect(fitGeometry(m, w)!.outerRoom).toBe(0)
  })

  it('它應該用同一個版面縮放：手機與桌機的節點位置只差一個倍率', () => {
    const phone = placeNodes(m, fitGeometry(m, 390)!)
    const desk = placeNodes(m, fitGeometry(m, 1120)!)
    const gp = fitGeometry(m, 390)!
    const gd = fitGeometry(m, 1120)!
    phone.forEach((p, i) => {
      expect((p.x - gp.cx) / gp.scale).toBeCloseTo((desk[i]!.x - gd.cx) / gd.scale)
      expect((p.y - gp.cy) / gp.scale).toBeCloseTo((desk[i]!.y - gd.cy) / gd.scale)
    })
  })
})

describe('nearestNode：點擊範圍重疊時挑最近的', () => {
  const nodes = [
    { id: 'a', x: 100, y: 100 },
    { id: 'b', x: 110, y: 100 },
    { id: 'c', x: 300, y: 300 },
  ]
  it('它應該挑圓心離點擊位置最近的，不管排在前面還是後面', () => {
    expect(nearestNode(nodes, 108, 100, 12)!.id).toBe('b')
    expect(nearestNode(nodes, 102, 100, 12)!.id).toBe('a')
  })
  it('它應該超過 maxDist 就回 null，剛好等於算在範圍內', () => {
    expect(nearestNode(nodes, 200, 200, 12)).toBeNull()
    expect(nearestNode(nodes, 112, 100, 2)!.id).toBe('b')
    expect(nearestNode(nodes, 113, 100, 2)).toBeNull()
    expect(nearestNode([], 0, 0, 12)).toBeNull()
  })
  it('它應該距離一樣近時取排在前面的', () => {
    expect(nearestNode(nodes, 105, 100, 12)!.id).toBe('a')
  })
})

describe('graphBlockHeight：載入中佔位框的高度', () => {
  const m = build()
  it('它應該跟畫出來的圖一樣高再加上圖下面的說明與讀出列，手機與桌機都是', () => {
    // 圖下面：說明 20 ＋ 讀出列 44 ＋ 兩個 gap-2.5（各 10）＝ 84
    for (const w of [320, 390, 600, 799, 800, 850, 1120]) {
      const g = fitGeometry(m, w)!
      expect(graphBlockHeight(w)).toBe(Math.round(g.height + 84))
    }
  })

  it('它應該在容器寬度 0（還沒量到）、NaN 時回 null', () => {
    expect(graphBlockHeight(0)).toBeNull()
    expect(graphBlockHeight(NaN)).toBeNull()
  })
})

describe('labelSides：名稱放哪一側', () => {
  const n = (id: string, ring: 'hub' | 'middle' | 'outer', deg: number, r = 200) => {
    const p = at(r, deg)
    return { id, ring, dx: p.x - CX, dy: p.y - CY }
  }

  it('它應該讓 hub 圈跟其他圈一樣朝外，不放圖示下方：右半邊放右、左半邊放左、正上下交錯', () => {
    const s = labelSides([n('a', 'hub', 90, 100), n('b', 'hub', 250, 100), n('c', 'hub', 0, 100), n('d', 'hub', 10, 100)])
    expect(s.get('a')).toBe('right')
    expect(s.get('b')).toBe('left')
    expect([s.get('c'), s.get('d')]).toEqual(['above', 'below'])
  })

  it('它應該讓 middle、outer 圈的名稱朝外：右半邊放右、左半邊放左', () => {
    const s = labelSides([n('r', 'middle', 90), n('r2', 'outer', 60), n('l', 'middle', 270), n('l2', 'outer', 300)])
    expect(s.get('r')).toBe('right')
    expect(s.get('r2')).toBe('right')
    expect(s.get('l')).toBe('left')
    expect(s.get('l2')).toBe('left')
  })

  it('它應該讓正上方、正下方 cap 度以內的名稱放上方或下方，一個上一個下交錯', () => {
    const cap = LABEL_VERTICAL_CAP_DEG
    const s = labelSides([
      n('t1', 'outer', 360 - 20),
      n('t2', 'outer', 0),
      n('t3', 'outer', 20),
      n('b1', 'outer', 160),
      n('b2', 'outer', 180),
      n('b3', 'outer', 200),
    ])
    // 正上方由左到右：先上、後下、再上
    expect([s.get('t1'), s.get('t2'), s.get('t3')]).toEqual(['above', 'below', 'above'])
    // 正下方由左到右（螢幕上，dx 小的在左）：b3 在左
    expect([s.get('b3'), s.get('b2'), s.get('b1')]).toEqual(['below', 'above', 'below'])
    expect(cap).toBeGreaterThan(20)
  })

  it('它應該在剛過 cap 度的位置朝左右放，不算在上下那一段；不同圈各自交錯', () => {
    const cap = LABEL_VERTICAL_CAP_DEG
    const s = labelSides([n('edge', 'outer', cap + 0.5), n('edge2', 'outer', 180 - cap - 0.5), n('m', 'middle', 0), n('o', 'outer', 0)])
    expect(s.get('edge')).toBe('right')
    expect(s.get('edge2')).toBe('right')
    // 剛進 cap 以內的算上下那一段
    expect(labelSides([n('in', 'outer', 360 - cap + 0.5)]).get('in')).toBe('above')
    // 中圈與外圈在正上方各自從「上」開始，不互相錯開
    expect(s.get('m')).toBe('above')
    expect(s.get('o')).toBe('above')
  })
})

describe('placeNodeLabels：節點名稱', () => {
  const measure = (t: string) => Array.from(t).length * 13
  const g: Geometry = { size: 800, height: 800, scale: 1, cx: 400, cy: 400, outerRoom: 0 }
  const pn = (id: string, ring: PlacedNode['ring'], x: number, y: number, degree = 1, label = id): PlacedNode => ({
    id,
    type: 'technique',
    label,
    subtype: null,
    url: null,
    ring,
    dx: x - g.cx,
    dy: y - g.cy,
    degree,
    x,
    y,
    r: nodeRadiusPx(degree),
  })
  const run = (nodes: PlacedNode[], extra: { visible?: string[]; active?: string[] } = {}) =>
    placeNodeLabels({
      nodes,
      g,
      visibleIds: new Set(extra.visible ?? nodes.map((x) => x.id)),
      activeIds: new Set(extra.active ?? []),
      measure,
    })
  const ids = (ls: { id: string }[]) => ls.map((l) => l.id).sort()

  it('它應該讓右半邊的名稱放右邊靠左起、左半邊的放左邊靠右起，hub 圈也一樣', () => {
    const find = (ls: ReturnType<typeof run>, id: string) => ls.find((l) => l.id === id)!
    const ls = run([pn('hubR', 'hub', 500, 400), pn('hubL', 'hub', 300, 400), pn('right', 'middle', 600, 400), pn('left', 'middle', 200, 400)])
    expect(find(ls, 'hubR')).toMatchObject({ side: 'right', anchor: 'start', y: 400 })
    expect(find(ls, 'hubR').x).toBeGreaterThan(500)
    expect(find(ls, 'hubL')).toMatchObject({ side: 'left', anchor: 'end', y: 400 })
    expect(find(ls, 'hubL').x).toBeLessThan(300)
    expect(find(ls, 'right')).toMatchObject({ side: 'right', anchor: 'start' })
    expect(find(ls, 'left')).toMatchObject({ side: 'left', anchor: 'end' })
  })

  it('它應該在正上方的名稱放上方、置中，離圖示有一小段距離', () => {
    const [l] = run([pn('top', 'outer', 400, 200)])
    expect(l).toMatchObject({ side: 'above', anchor: 'middle', x: 400 })
    expect(l!.y).toBeLessThan(200)
  })

  it('它應該讓 hub 圈十幾個擠在一起的節點大部分都標得出名稱，只略過撞到的', () => {
    // 半徑 90px 的圈上 16 個節點，名稱朝外
    const nodes = [...Array(16).keys()].map((i) => {
      const p = { x: 400 + 90 * Math.sin((i * 2 * Math.PI) / 16), y: 400 - 90 * Math.cos((i * 2 * Math.PI) / 16) }
      return pn(`h${i}`, 'hub', p.x, p.y, 8 - (i % 3), `名稱${i}`)
    })
    const ls = run(nodes)
    expect(ls.length).toBeGreaterThanOrEqual(12)
    // 畫出來的名稱兩兩不重疊（框高 16px，寬照 measure）
    const box = (l: (typeof ls)[number]) => {
      const w = measure(l.text)
      const x0 = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2
      return { x0, x1: x0 + w, y0: l.y - 8, y1: l.y + 8 }
    }
    for (let i = 0; i < ls.length; i++)
      for (let j = i + 1; j < ls.length; j++) {
        const a = box(ls[i]!)
        const b = box(ls[j]!)
        expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false)
      }
  })

  it('它應該只畫 visibleIds 裡的節點', () => {
    const nodes = [pn('a', 'middle', 600, 400), pn('b', 'middle', 200, 400)]
    expect(ids(run(nodes, { visible: ['a'] }))).toEqual(['a'])
  })

  it('它應該在名稱撞在一起時先標連結多的，後面的不畫', () => {
    // 兩個名稱都放右邊、垂直只差 6px
    const nodes = [pn('few', 'outer', 600, 400, 1, '連結少的'), pn('many', 'outer', 600, 406, 5, '連結多的')]
    expect(ids(run(nodes))).toEqual(['many'])
  })

  it('它應該讓 hub 圈的優先於其他圈，就算連結數比較少', () => {
    // 兩個名稱都放右邊、垂直只差 10px，框會疊在一起（兩個圖示都沒蓋到對方的名稱）
    const hub = pn('hubby', 'hub', 560, 390, 2, 'hub 圈的')
    const busy = pn('busy', 'outer', 560, 400, 7, '連結多的')
    expect(ids(run([hub, busy]))).toEqual(['hubby'])
  })

  it('它應該讓選取、滑過、聚焦的節點與鄰居優先，而且一定畫，就算會跟別的撞', () => {
    // act 在正下方那一段的第二個，名稱放上方，框跟 hub 下方的名稱疊在一起（兩個圖示都沒蓋到對方的名稱）；
    // other 只用來讓 act 排第二，不在畫面上
    const nodes = [pn('hub', 'hub', 400, 400, 9, '連結最多的'), pn('other', 'outer', 380, 540), pn('act', 'outer', 415, 450, 1, '被點到的')]
    const visible = ['hub', 'act']
    // 不指定時 hub 先標，act 的名稱撞到被略過
    expect(ids(run(nodes, { visible }))).toEqual(['hub'])
    // 指定 act 為第一順位：它先標，hub 的名稱撞到它
    expect(ids(run(nodes, { visible, active: ['act'] }))).toEqual(['act'])
    // 兩個都是第一順位時都畫，不管撞不撞
    expect(ids(run(nodes, { visible, active: ['act', 'hub'] }))).toEqual(['act', 'hub'])
  })

  it('它應該不讓名稱蓋在別的節點的圖示上，那個節點不在畫面上時才畫', () => {
    const a = pn('a', 'middle', 600, 400, 1, '名稱')
    const b = pn('b', 'outer', 625, 400, 1, 'b')
    expect(ids(run([a, b]))).toEqual(['b'])
    expect(ids(run([a, b], { visible: ['a'] }))).toEqual(['a'])
  })

  it('它應該把放不進圖的名稱截短，空間不到三個字就不畫', () => {
    // 右邊只剩約 80px
    const long = run([pn('x', 'outer', 700, 400, 1, '一二三四五六七八九十')])
    expect(long).toHaveLength(1)
    expect(long[0]!.text.endsWith('…')).toBe(true)
    expect(measure(long[0]!.text)).toBeLessThanOrEqual(800 - 14 - 700)
    // 幾乎貼著邊
    expect(run([pn('y', 'outer', 780, 400)])).toEqual([])
  })

  it('它應該不畫會跑出圖上下邊的名稱（上方放不下、下方放不下）', () => {
    // 正上方的外圈節點，貼著上邊，名稱要放上方
    const top = pn('top', 'outer', 400, 6)
    expect(labelSides([top]).get('top')).toBe('above')
    expect(run([top])).toEqual([])
    const bottom = pn('bottom', 'hub', 400, 796)
    expect(run([bottom])).toEqual([])
  })

  it('它應該沒有節點時回空', () => {
    expect(run([])).toEqual([])
  })

  it('它應該把名稱最長截到 LABEL_MAX_WIDTH_PX（132px）', () => {
    const [l] = run([pn('x', 'middle', 300, 400, 1, '一二三四五六七八九十一二三四五六七八九十')])
    expect(measure(l!.text)).toBeLessThanOrEqual(132)
    expect(l!.text.endsWith('…')).toBe(true)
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
