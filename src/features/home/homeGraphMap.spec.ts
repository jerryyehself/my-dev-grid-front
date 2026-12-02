import { describe, it, expect } from 'vitest'
import type { GraphDto, GraphNodeDto } from '@/api/graph'
import {
  FRAME_PAD_PT,
  MAX_STAGE_HEIGHT_PX,
  buildHomeGraphMap,
  edgeKey,
  fitScale,
  isNewEntry,
  nodeRadius,
  placeMapLabels,
  routeHighlight,
} from './homeGraphMap'

const NOW = Date.parse('2026-12-01T00:00:00Z')

const node = (id: string, x: number | null, y: number | null, extra: Partial<GraphNodeDto> = {}): GraphNodeDto => ({
  id,
  type: id.split('-')[0] as GraphNodeDto['type'],
  label: id,
  created_at: null,
  subtype: null,
  url: null,
  added_at: '2026-10-02 00:00:00',
  active: true,
  x,
  y,
  ...extra,
})
// 舊後端的節點：沒有 x、y 欄位（不是 null，是整個沒有）
const withoutCoords = (n: GraphNodeDto): GraphNodeDto =>
  Object.fromEntries(Object.entries(n).filter(([k]) => k !== 'x' && k !== 'y')) as unknown as GraphNodeDto
const edge = (source: string, target: string, predicate: string | null = 'usedBy', addedAt: string | null = null) => ({
  source,
  target,
  predicate,
  label: null,
  relation_id: null,
  added_at: addedAt,
})
const P = FRAME_PAD_PT
const dto = (over: Partial<GraphDto> = {}): GraphDto => ({
  nodes: [node('technique-1', 10, 20), node('implementation-1', 110, 20), node('documentation-1', 60, 80)],
  edges: [edge('technique-1', 'implementation-1'), edge('documentation-1', 'technique-1', 'specs')],
  layout: { width: 200, height: 100 },
  ...over,
})

describe('buildHomeGraphMap', () => {
  it('它應該照後端座標整理出節點、邊與關係數（整張平移留白，相對位置不變）', () => {
    const map = buildHomeGraphMap(dto(), NOW)!

    expect(map.width).toBe(200 + 2 * P)
    expect(map.height).toBe(100 + 2 * P)
    expect(map.nodes.map((n) => [n.id, n.x - P, n.y - P, n.degree])).toEqual([
      ['technique-1', 10, 20, 2],
      ['implementation-1', 110, 20, 1],
      ['documentation-1', 60, 80, 1],
    ])
    expect(map.edges).toHaveLength(2)
    expect(map.relationCount).toBe(2)
    expect(map.nodes[0]!.r).toBe(nodeRadius(2))
  })

  // 舊後端、後端從來沒排好過版面：退回原本的力導向畫布（回 null）
  it.each([
    ['沒有 layout 欄位（舊後端）', { layout: undefined }],
    ['layout 是 null（從來沒排好過）', { layout: null }],
    ['寬是 0', { layout: { width: 0, height: 100 } }],
    ['高是負數', { layout: { width: 200, height: -1 } }],
    ['寬是 NaN', { layout: { width: Number.NaN, height: 100 } }],
    ['高是 Infinity', { layout: { width: 200, height: Number.POSITIVE_INFINITY } }],
    ['寬是字串', { layout: { width: '200' as unknown as number, height: 100 } }],
  ])('它應該在%s時回 null', (name, over) => {
    expect(buildHomeGraphMap(dto(over as Partial<GraphDto>), NOW)).toBeNull()
  })

  it('它應該在 layout 有值但沒有任何節點有座標時回 null', () => {
    const nodes = [node('technique-1', null, null), node('implementation-1', null, 3), node('documentation-1', 4, null)]
    expect(buildHomeGraphMap(dto({ nodes }), NOW)).toBeNull()
  })

  it('它應該在節點完全沒有 x、y 欄位（舊後端的節點）時回 null', () => {
    const nodes = dto().nodes.map(withoutCoords)
    expect(buildHomeGraphMap(dto({ nodes }), NOW)).toBeNull()
  })

  it('它應該略過沒有座標、座標不是數字或未公開的節點，以及連到它們的邊', () => {
    const map = buildHomeGraphMap(
      dto({
        nodes: [
          node('technique-1', 10, 20),
          node('implementation-1', 110, 20),
          node('documentation-1', null, null),
          node('documentation-2', 5, 5, { active: false }),
          node('technique-2', '7' as unknown as number, 7),
        ],
        edges: [
          edge('technique-1', 'implementation-1'),
          edge('documentation-1', 'technique-1', 'specs'),
          edge('documentation-2', 'technique-1', 'specs'),
          edge('technique-2', 'technique-1', 'requires'),
          edge('technique-1', 'technique-404', 'requires'),
        ],
      }),
      NOW,
    )!

    expect(map.nodes.map((n) => n.id)).toEqual(['technique-1', 'implementation-1'])
    expect(map.edges.map((e) => e.key)).toEqual([edgeKey('technique-1', 'implementation-1')])
    expect(map.relationCount).toBe(1)
    expect(map.nodes[0]!.degree).toBe(1)
  })

  it('它應該把同一對節點的兩條邊畫成一條，有「關於」就標「關於」，關係數仍算兩條', () => {
    const map = buildHomeGraphMap(
      dto({
        edges: [edge('technique-1', 'implementation-1', 'usedBy'), edge('implementation-1', 'technique-1', 'subjectOfProject')],
      }),
      NOW,
    )!

    expect(map.edges).toHaveLength(1)
    expect(map.edges[0]!.about).toBe(true)
    expect(map.relationCount).toBe(2)
    expect(map.nodes[0]!.degree).toBe(1)
  })

  it('它應該略過自己連自己的邊', () => {
    const map = buildHomeGraphMap(dto({ edges: [edge('technique-1', 'technique-1', 'requires')] }), NOW)!
    expect(map.edges).toHaveLength(0)
    expect(map.relationCount).toBe(0)
  })

  it('它應該讓最靠邊的節點連鍵盤聚焦外框（半徑 r + 6、描邊 2px）都留在外框裡', () => {
    // 後端只替每個節點留 14.4pt，最靠邊的節點中心離外框就是 14.4pt；關係數 8 以上的節點半徑最大
    const hub = Array.from({ length: 8 }, (v, i) => node(`implementation-${i + 1}`, 100, 50))
    const map = buildHomeGraphMap(
      {
        nodes: [node('technique-1', 14.4, 14.4), node('technique-2', 185.6, 85.6), ...hub],
        edges: hub.flatMap((h) => [edge('technique-1', h.id), edge('technique-2', h.id)]),
        layout: { width: 200, height: 100 },
      },
      NOW,
    )!
    const strokePt = 1 // 2px 描邊的一半是 1px；桌機的比例大於 1 px/pt（種子資料約 1.1），換成 pt 不到 1
    for (const id of ['technique-1', 'technique-2']) {
      const n = map.nodes.find((x) => x.id === id)!
      const reach = n.r + 6 + strokePt
      expect(n.r).toBe(nodeRadius(8))
      expect(n.x - reach).toBeGreaterThanOrEqual(0)
      expect(n.y - reach).toBeGreaterThanOrEqual(0)
      expect(n.x + reach).toBeLessThanOrEqual(map.width)
      expect(n.y + reach).toBeLessThanOrEqual(map.height)
    }
  })

  it('它應該依 added_at 標出新收錄的關係，算出圖例的新關係數與每個節點連著幾條新關係', () => {
    const map = buildHomeGraphMap(
      dto({
        nodes: [...dto().nodes, node('technique-2', 150, 80)],
        edges: [
          edge('technique-1', 'implementation-1', 'usedBy', '2026-11-25 10:00:00'),
          edge('documentation-1', 'technique-1', 'specs', '2026-10-02 00:00:00'),
          edge('technique-2', 'technique-1', 'requires', null),
          // 兩端有一端畫不出來：不算
          edge('technique-1', 'technique-404', 'requires', '2026-11-30 00:00:00'),
        ],
      }),
      NOW,
    )!

    expect(map.edges.map((e) => [e.key, e.isNew])).toEqual([
      [edgeKey('technique-1', 'implementation-1'), true],
      [edgeKey('documentation-1', 'technique-1'), false],
      [edgeKey('technique-2', 'technique-1'), false],
    ])
    expect(map.newRelationCount).toBe(1)
    expect(map.nodes.map((n) => [n.id, n.newDegree])).toEqual([
      ['technique-1', 1],
      ['implementation-1', 1],
      ['documentation-1', 0],
      ['technique-2', 0],
    ])
  })

  it('它應該在同一對節點的兩條關係有一條是新的時候，把那條線算新的，新關係數只算那一條', () => {
    const map = buildHomeGraphMap(
      dto({
        edges: [
          edge('technique-1', 'implementation-1', 'usedBy', '2026-10-02 00:00:00'),
          edge('implementation-1', 'technique-1', 'subjectOfProject', '2026-11-28 00:00:00'),
        ],
      }),
      NOW,
    )!

    expect(map.edges).toHaveLength(1)
    expect(map.edges[0]).toMatchObject({ about: true, isNew: true })
    expect(map.newRelationCount).toBe(1)
    expect(map.relationCount).toBe(2)
  })

  it('它應該在舊後端沒有關係的 added_at 時一條新關係都不標', () => {
    const map = buildHomeGraphMap(dto(), NOW)!
    expect(map.edges.every((e) => !e.isNew)).toBe(true)
    expect(map.newRelationCount).toBe(0)
  })

  it('它應該依 added_at 標出新收錄的節點', () => {
    const map = buildHomeGraphMap(
      dto({
        nodes: [
          node('technique-1', 10, 20, { added_at: '2026-11-20 08:00:00' }),
          node('implementation-1', 110, 20, { added_at: null }),
          node('documentation-1', 60, 80),
        ],
      }),
      NOW,
    )!
    expect(map.nodes.map((n) => n.isNew)).toEqual([true, false, false])
  })
})

describe('isNewEntry', () => {
  it.each([
    ['剛好 30 天前', '2026-11-01 00:00:00', true],
    ['30 天又 1 秒前', '2026-10-31 23:59:59', false],
    ['昨天', '2026-11-30 12:00:00', true],
    ['首次匯入的基準日', '2026-10-02 00:00:00', false],
    ['比現在還晚（時鐘誤差）', '2026-12-01 03:00:00', true],
    ['ISO 的 T 分隔', '2026-11-30T12:00:00', true],
  ])('它應該把%s判斷成 %s', (name, addedAt, expected) => {
    expect(isNewEntry(addedAt, NOW)).toBe(expected)
  })

  it('它應該把後端的時間當 UTC 讀（30 天整的邊界不受瀏覽器時區影響）', () => {
    // 2026-11-01 00:00:00 UTC 剛好 30 天；當成台灣時間讀會變成 30 天又 8 小時
    expect(isNewEntry('2026-11-01 00:00:00', NOW)).toBe(true)
    expect(isNewEntry('2026-11-01 00:00:00', NOW + 1000)).toBe(false)
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['空字串', ''],
    ['只有日期', '2026-11-30'],
    ['帶時區', '2026-11-30T12:00:00+08:00'],
    ['不是日期', 'yesterday'],
    ['數字長得像但不合法', '2026-13-45 99:99:99'],
  ])('它應該把%s當成不是新收錄', (name, addedAt) => {
    expect(isNewEntry(addedAt as string | null | undefined, NOW)).toBe(false)
  })
})

describe('fitScale', () => {
  it('它應該在畫布夠高時讓寬度吃滿', () => {
    expect(fitScale(400, 200, 100)).toBe(2)
  })

  it('它應該在寬度吃滿會超過最高高度時改由高度決定', () => {
    expect(fitScale(1070, 628.76, 542.3)).toBeCloseTo(MAX_STAGE_HEIGHT_PX / 542.3)
  })

  it('它應該在畫布還沒有寬度時回 0（還不畫）', () => {
    expect(fitScale(0, 200, 100)).toBe(0)
  })
})

describe('routeHighlight', () => {
  const map = buildHomeGraphMap(dto(), NOW)!
  const route = {
    found: true,
    nodes: [
      { id: 'documentation-1', type: 'documentation' as const, label: 'd' },
      { id: 'technique-1', type: 'technique' as const, label: 't' },
    ],
    edges: [
      {
        source: 'documentation-1',
        target: 'technique-1',
        predicate: 'specs',
        label: null,
        relation_id: null,
        storedDirection: 'forward' as const,
        hasDefinedReverse: true,
      },
    ],
  }

  it('它應該回傳路線上的節點與邊（邊不分方向）', () => {
    const lit = routeHighlight(route, map)!
    expect([...lit.nodes]).toEqual(['documentation-1', 'technique-1'])
    expect(lit.edges.has(edgeKey('technique-1', 'documentation-1'))).toBe(true)
  })

  it('它應該在沒有路線、沒找到或路線上的站都不在圖上時回 null', () => {
    expect(routeHighlight(null, map)).toBeNull()
    expect(routeHighlight({ ...route, found: false }, map)).toBeNull()
    expect(routeHighlight({ ...route, nodes: [{ id: 'technique-9', type: 'technique', label: 'x' }] }, map)).toBeNull()
  })
})

describe('placeMapLabels', () => {
  const measure = (s: string) => Array.from(s).length * 7
  const hubs = dto({
    nodes: [
      node('technique-1', 100, 50),
      ...Array.from({ length: 5 }, (v, i) => node(`implementation-${i + 1}`, 20 + i * 40, 90)),
      node('documentation-1', 190, 10, { added_at: '2026-11-30 00:00:00' }),
    ],
    edges: Array.from({ length: 5 }, (v, i) => edge('technique-1', `implementation-${i + 1}`)),
  })
  const map = buildHomeGraphMap(hubs, NOW)!

  it('它應該平常只標樞紐與新收錄，而且名稱都在畫布裡', () => {
    const labels = placeMapLabels({ map, scale: 2, activeId: null, priorityIds: [], measure })

    expect(labels.map((l) => l.id).sort()).toEqual(['documentation-1', 'technique-1'])
    for (const l of labels) {
      expect(l.x).toBeGreaterThanOrEqual(0)
      expect(l.x).toBeLessThanOrEqual(map.width)
      expect(l.role).toBe('plain')
    }
  })

  it('它應該讓正在看的節點一定標名，鄰居排在平常的名稱前面', () => {
    const labels = placeMapLabels({
      map,
      scale: 2,
      activeId: 'implementation-1',
      priorityIds: ['technique-1'],
      measure,
    })

    expect(labels[0]).toMatchObject({ id: 'implementation-1', role: 'act' })
    expect(labels[1]).toMatchObject({ id: 'technique-1', role: 'nb' })
  })

  it('它應該在名稱放不下時只硬擺正在看的節點，夾進畫布', () => {
    const wide = (s: string) => (s === 'implementation-1' ? 380 : Array.from(s).length * 7)
    const labels = placeMapLabels({ map, scale: 2, activeId: 'implementation-1', priorityIds: [], measure: wide })
    const act = labels.find((l) => l.id === 'implementation-1')!

    expect(act.anchor).toBe('start')
    expect(act.x).toBeGreaterThanOrEqual(0)
    expect(act.x * 2 + 380).toBeLessThanOrEqual(map.width * 2 + 0.001)
  })

  it('它應該在比例是 0（畫布還沒量到寬度）時不擺任何名稱', () => {
    expect(placeMapLabels({ map, scale: 0, activeId: null, priorityIds: [], measure })).toEqual([])
  })
})
