import { describe, it, expect } from 'vitest'
import type { GraphDto, GraphEdgeDto, GraphNodeDto } from '@/api/graph'
import {
  MAX_CONVERGE_TECHNIQUES,
  MIN_SHAPE_ARTICLES,
  buildBehaviorShapes,
  mergeShapeEdges,
  type BehaviorShape,
  type BehaviorShapeKey,
  type ShapeGroup,
} from './homeBehaviorShapes'
// 發散、交會：正式站 2026-12-07 的 /api/graph（v1.5.0）加 my-dev-grid#270 的 3 條 Claude Code usedBy，
// 只留這兩種形狀算得到的節點與邊（10 篇已發布文章加 1 篇未公開、它們談的技術、技術的實作）。
// 匯入：本機 develop 在引文入庫後的 /api/graph（正式站還沒有 references 邊），範例文章的 26 條引文完整保留，
// 其他文章各只留 1 條；另外留 1 條未公開文件的引用邊，測它不算數。
import prodFixture from './homeBehaviorShapesProdFixture.json'
import devFixture from './homeBehaviorShapesDevFixture.json'

const clone = <T>(x: T): T => structuredClone(x)
const prod = () => clone(prodFixture) as unknown as GraphDto
const dev = () => clone(devFixture) as unknown as GraphDto

type TestNode = GraphNodeDto
const nodesOf = (dto: GraphDto) => dto.nodes

function shapeOf(dto: GraphDto, key: BehaviorShapeKey): BehaviorShape {
  const shape = buildBehaviorShapes(dto).find((s) => s.key === key)
  if (!shape) throw new Error(`沒有 ${key} 這個形狀`)
  return shape
}
const keysOf = (dto: GraphDto) => buildBehaviorShapes(dto).map((s) => s.key)

const labelOfEntry = (shape: BehaviorShape, id: string) =>
  shape.entries.find((e) => e.id === id)?.label ?? id
const membersOf = (shape: BehaviorShape, g: ShapeGroup) =>
  g.memberIds.map((id) => labelOfEntry(shape, id))
const groupByLabel = (shape: BehaviorShape, label: string, deadEnd = false) => {
  const g = shape.groups.find((x) => x.label === label && x.deadEnd === deadEnd)
  if (!g) throw new Error(`沒有群組 ${label}`)
  return g
}
const totalCount = (shape: BehaviorShape, expanded: string[] = []) =>
  mergeShapeEdges(shape, expanded).reduce((sum, e) => sum + e.count, 0)

describe('buildBehaviorShapes：匯入（develop 的引文資料）', () => {
  const shape = () => shapeOf(dev(), 'import')

  it('它應該只算出匯入一種形狀（資料裡沒有 about 邊，沒有技術）', () => {
    expect(keysOf(dev())).toEqual(['import'])
  })

  it('它應該算出 9 篇有引文的已發布文章，範例是引文最多的那篇（26 條）', () => {
    const s = shape()
    expect(s.articleCount).toBe(9)
    const anchor = s.entries.find((e) => e.anchor)!
    expect(anchor.id).toBe(s.anchorId)
    expect(anchor.label).toBe('前端建置工具與部署概念問答整理')
    expect(anchor.kindLabel).toBe('文件：文章')
    expect(s.edges).toHaveLength(26)
    expect(s.entries).toHaveLength(27)
  })

  it('它應該把來源依「類型：次分類」分成文件：官方文件（25 個）和文件（1 個），範例文章不分組', () => {
    const s = shape()
    expect(s.groups.map((g) => [g.label, g.memberIds.length])).toEqual([
      ['文件：官方文件', 25],
      ['文件', 1],
    ])
    expect(membersOf(s, s.groups[1]!)).toEqual(['spa-github-pages'])
    expect(s.groups.flatMap((g) => g.memberIds)).not.toContain(s.anchorId)
  })

  it('它應該預設把線合併成 25 條和 1 條，都接到範例文章', () => {
    const s = shape()
    expect(mergeShapeEdges(s).map((e) => [e.source, e.target, e.count])).toEqual([
      [s.groups[0]!.id, s.anchorId, 25],
      [s.groups[1]!.id, s.anchorId, 1],
    ])
  })

  it('它應該不算沒有引文的文章（Vue SPA 部署）和未公開文件的引用', () => {
    const s = shape()
    expect(s.entries.map((e) => e.label)).not.toContain(
      'Vue SPA 部署到 Cloudflare Workers：設定與錯誤排除紀錄',
    )
    // 未公開文件的引用邊在資料裡，但它不是已發布的文章
    const unpublished = nodesOf(dev()).filter(
      (n) => n.type === 'documentation' && n.active === false,
    )
    expect(unpublished.length).toBeGreaterThan(0)
    for (const n of unpublished) expect(s.entries.map((e) => e.id)).not.toContain(n.id)
  })
})

describe('buildBehaviorShapes：發散（正式站＋#270）', () => {
  const shape = () => shapeOf(prod(), 'diverge')

  it('它應該算出 3 篇符合的文章，範例是走到最多實作的前端建置那篇', () => {
    const s = shape()
    expect(s.articleCount).toBe(3)
    expect(labelOfEntry(s, s.anchorId!)).toBe('前端建置工具與部署概念問答整理')
    expect(s.entries).toHaveLength(19)
    expect(s.edges).toHaveLength(24)
    expect(s.columnCount).toBe(3)
  })

  it('它應該照「類型：次分類」分組，沒有實作使用的技術另成一組並標成停住', () => {
    const s = shape()
    expect(s.groups.map((g) => [g.label, g.deadEnd, g.column, g.memberIds.length])).toEqual([
      ['技術：框架', false, 1, 4],
      ['技術：套件工具', false, 1, 1],
      ['技術：套件工具', true, 1, 1],
      ['實作', false, 2, 12],
    ])
    expect(membersOf(s, groupByLabel(s, '技術：框架')).sort()).toEqual([
      'Nuxt',
      'Vue',
      'laravel',
      'react',
    ])
    expect(membersOf(s, groupByLabel(s, '技術：套件工具'))).toEqual(['vite'])
    expect(membersOf(s, groupByLabel(s, '技術：套件工具', true))).toEqual(['github-pages'])
    expect(s.entries.filter((e) => e.deadEnd).map((e) => e.label)).toEqual(['github-pages'])
  })

  it('它應該預設把線合併成 4／1／1 和 16／2', () => {
    const s = shape()
    const framework = groupByLabel(s, '技術：框架').id
    const tool = groupByLabel(s, '技術：套件工具').id
    const dead = groupByLabel(s, '技術：套件工具', true).id
    const impl = groupByLabel(s, '實作').id
    expect(mergeShapeEdges(s).map((e) => [e.source, e.target, e.count])).toEqual([
      [s.anchorId, framework, 4],
      [s.anchorId, tool, 1],
      [s.anchorId, dead, 1],
      [framework, impl, 16],
      [tool, impl, 2],
    ])
  })

  it('它應該把停住的技術的線只畫到技術為止（不接任何實作）', () => {
    const s = shape()
    const github = s.entries.find((e) => e.label === 'github-pages')!
    expect(s.edges.filter((e) => e.source === github.id)).toEqual([])
    expect(s.edges.filter((e) => e.target === github.id)).toHaveLength(1)
  })
})

describe('buildBehaviorShapes：交會（正式站＋#270）', () => {
  const shape = () => shapeOf(prod(), 'converge')

  it('它應該算出 6 篇文章，挑 Vue 再挑 Claude Code（CSS、vite 因為共用文章跳過）', () => {
    const s = shape()
    expect(s.articleCount).toBe(6)
    expect(s.anchorId).toBeNull()
    expect(s.entries.filter((e) => e.column === 1).map((e) => e.label)).toEqual([
      'Vue',
      'Claude Code',
    ])
    expect(s.entries.map((e) => e.label)).not.toContain('CSS')
    expect(s.entries.map((e) => e.label)).not.toContain('vite')
    expect(s.entries).toHaveLength(15)
    expect(s.edges).toHaveLength(14)
  })

  it('它應該把文章依它談的技術分成兩組，實作合成一組（9 個，my-dev-grid-front 只出現一次）', () => {
    const s = shape()
    expect(s.groups.map((g) => [g.label, g.memberIds.length])).toEqual([
      ['文件：文章', 2],
      ['文件：文章', 2],
      ['技術：框架', 1],
      ['技術：AI 工具', 1],
      ['實作', 9],
    ])
    expect(membersOf(s, s.groups[0]!).sort()).toEqual([
      '前端建置工具與部署概念問答整理',
      '網頁介面動態設計：時長、曲線與適用範圍整理',
    ])
    expect(membersOf(s, s.groups[1]!).sort()).toEqual([
      'AI agent 的四層與 hook：概念問答整理',
      'AI agent 的跨 session 記憶與記憶過時：研究與做法整理',
    ])
    expect(s.entries.filter((e) => e.label === 'my-dev-grid-front')).toHaveLength(1)
    // 它被 Vue 和 Claude Code 兩個技術使用，所以有兩條線
    expect(s.edges.filter((e) => labelOfEntry(s, e.target) === 'my-dev-grid-front')).toHaveLength(2)
  })

  it('它應該預設把線合併成 2／2 和 7／3（技術只有一個成員，也是一個群組）', () => {
    const s = shape()
    const [vueArticles, ccArticles, vue, cc, impl] = s.groups.map((g) => g.id)
    expect(mergeShapeEdges(s).map((e) => [e.source, e.target, e.count])).toEqual([
      [vueArticles, vue, 2],
      [ccArticles, cc, 2],
      [vue, impl, 7],
      [cc, impl, 3],
    ])
  })
})

describe('mergeShapeEdges：展開群組後重新合併', () => {
  const shapes = () => buildBehaviorShapes(prod()).concat(buildBehaviorShapes(dev()))

  it('它應該在任何群組展開組合下，條數總和都等於原本的線數', () => {
    for (const s of shapes()) {
      const ids = s.groups.map((g) => g.id)
      // 每一種子集合（群組最多 5 個，32 種）
      for (let mask = 0; mask < 1 << ids.length; mask++) {
        const expanded: string[] = []
        ids.forEach((id, index) => {
          if (mask & (1 << index)) expanded.push(id)
        })
        expect(totalCount(s, expanded), `${s.key} 展開 ${expanded.join(',')}`).toBe(s.edges.length)
      }
    }
  })

  it('它應該在展開技術：框架時把那 4 條文章線與 16 條實作線拆開，其餘不變', () => {
    const s = shapeOf(prod(), 'diverge')
    const framework = groupByLabel(s, '技術：框架')
    const merged = mergeShapeEdges(s, [framework.id])
    const impl = groupByLabel(s, '實作').id
    // 文章 → 4 個技術各 1 條；4 個技術 → 實作各自的條數，加起來 16
    const fromAnchor = merged.filter(
      (e) => e.source === s.anchorId && framework.memberIds.includes(e.target),
    )
    expect(fromAnchor.map((e) => e.count)).toEqual([1, 1, 1, 1])
    const toImpl = merged.filter((e) => framework.memberIds.includes(e.source) && e.target === impl)
    expect(toImpl.reduce((sum, e) => sum + e.count, 0)).toBe(16)
    // 沒展開的線還是合併的
    expect(merged.find((e) => e.target === groupByLabel(s, '技術：套件工具').id)!.count).toBe(1)
    expect(merged.find((e) => e.source === groupByLabel(s, '技術：套件工具').id)!.count).toBe(2)
  })

  it('它應該在全部展開時，每條線各自一條（count 都是 1）', () => {
    const s = shapeOf(prod(), 'diverge')
    const merged = mergeShapeEdges(
      s,
      s.groups.map((g) => g.id),
    )
    expect(merged).toHaveLength(s.edges.length)
    expect(merged.every((e) => e.count === 1)).toBe(true)
  })

  it('它應該忽略不認得的群組 id，不丟錯', () => {
    const s = shapeOf(prod(), 'diverge')
    expect(mergeShapeEdges(s, ['nope'])).toEqual(mergeShapeEdges(s))
    expect(mergeShapeEdges(s, new Set(['nope']))).toEqual(mergeShapeEdges(s, []))
  })

  it('它應該對沒有線的形狀回空陣列', () => {
    expect(mergeShapeEdges({ groups: [], edges: [] })).toEqual([])
  })
})

describe('名稱不帶數量（站主 12-07）', () => {
  it('它應該讓形狀名稱、說明、群組名稱都不含數字或「×」', () => {
    const all = [...buildBehaviorShapes(prod()), ...buildBehaviorShapes(dev())]
    expect(all).toHaveLength(3)
    for (const s of all) {
      for (const text of [
        s.title,
        s.description,
        ...s.groups.map((g) => g.label),
        ...s.entries.map((e) => e.kindLabel),
      ]) {
        expect(text, text).not.toMatch(/[0-9×]/)
      }
    }
  })

  it('它應該讓每個形狀的範例文章都不在任何群組裡', () => {
    for (const s of [...buildBehaviorShapes(prod()), ...buildBehaviorShapes(dev())]) {
      if (s.anchorId) expect(s.groups.flatMap((g) => g.memberIds)).not.toContain(s.anchorId)
    }
  })

  it('它應該讓每個條目恰好屬於一個群組（範例文章除外）', () => {
    for (const s of [...buildBehaviorShapes(prod()), ...buildBehaviorShapes(dev())]) {
      const grouped = s.groups.flatMap((g) => g.memberIds)
      expect(new Set(grouped).size).toBe(grouped.length)
      expect([...grouped].sort()).toEqual(
        s.entries
          .filter((e) => !e.anchor)
          .map((e) => e.id)
          .sort(),
      )
    }
  })
})

describe('buildBehaviorShapes：不到 3 篇不畫，空資料不丟錯', () => {
  it.each([
    { name: 'null', input: null },
    { name: 'undefined', input: undefined },
    { name: '空圖', input: { nodes: [], edges: [] } },
    { name: '沒有 nodes', input: { edges: [] } },
    { name: '沒有 edges', input: { nodes: [] } },
    { name: 'nodes、edges 不是陣列', input: { nodes: 'x', edges: 5 } },
    { name: '空物件', input: {} },
  ])('它應該在資料是 $name 時回空陣列', ({ input }) => {
    expect(buildBehaviorShapes(input as unknown as GraphDto)).toEqual([])
  })

  it('它應該略過壞掉的節點與邊（null、缺 id、指向不存在的節點、自己連自己）', () => {
    const dto = prod()
    ;(dto.nodes as unknown[]).push(null, {}, { id: 5 })
    ;(dto.edges as unknown[]).push(null, { source: 'x', target: 'y', predicate: 'about' })
    dto.edges.push({
      source: 'technique-1',
      target: 'technique-1',
      predicate: 'usedBy',
      label: null,
      relation_id: null,
    })
    expect(() => buildBehaviorShapes(dto)).not.toThrow()
    expect(keysOf(dto)).toEqual(['diverge', 'converge'])
  })

  it('它應該只剩 2 篇文章有引文時不畫匯入，3 篇時畫（邊界）', () => {
    const dto = dev()
    const postsWithRefs = (d: GraphDto) =>
      nodesOf(d).filter(
        (n) =>
          n.subtype === 'post' &&
          d.edges.some((e) => e.source === n.id && e.predicate === 'references'),
      )
    const keep = (n: number) => {
      const d = dev()
      const keepIds = new Set(
        postsWithRefs(d)
          .slice(0, n)
          .map((p) => p.id),
      )
      d.edges = d.edges.filter((e) => e.predicate !== 'references' || keepIds.has(e.source))
      return d
    }
    expect(postsWithRefs(dto).length).toBe(9)
    expect(keysOf(keep(2))).toEqual([])
    expect(keysOf(keep(3))).toEqual(['import'])
    expect(keysOf(keep(4))).toEqual(['import'])
    expect(MIN_SHAPE_ARTICLES).toBe(3)
  })

  it('它應該讓發散少 1 篇（變 2 篇）就整張不畫，三種都不到時結果是空陣列', () => {
    const dto = prod()
    // 發散的 3 篇之一：Vue SPA 部署。拿掉它的 vite（唯一一個有實作的技術）以外的跨次分類
    const spa = nodesOf(dto).find((n) => n.label.startsWith('Vue SPA 部署'))!
    const aboutSpa = dto.edges.filter((e) => e.source === spa.id && e.predicate === 'about')
    expect(aboutSpa.length).toBeGreaterThan(1)
    dto.edges = dto.edges.filter((e) => !(e.source === spa.id && e.predicate === 'about'))
    expect(keysOf(dto)).not.toContain('diverge')
    // 再把所有 about 邊拿掉：交會也沒有了
    dto.edges = dto.edges.filter((e) => e.predicate !== 'about')
    expect(buildBehaviorShapes(dto)).toEqual([])
  })
})

describe('buildBehaviorShapes：共同規則（會放進不該放的東西就會紅）', () => {
  // 每個形狀都靠文章的 active 與 subtype：改成未公開、遮掉 subtype、沒有 active 欄位，三種都不能當已發布
  const unpublish: { name: string; change: (n: TestNode) => void }[] = [
    { name: 'active 是 false', change: (n) => (n.active = false) },
    { name: '沒有 active 欄位', change: (n) => delete n.active },
    { name: 'subtype 被遮成 null', change: (n) => (n.subtype = null) },
    { name: 'subtype 不是 post', change: (n) => (n.subtype = 'document') },
  ]

  it.each(unpublish)('它應該在發散的一篇文章 $name 時不算它（剩 2 篇，不畫發散）', ({ change }) => {
    const dto = prod()
    change(nodesOf(dto).find((n) => n.label.startsWith('Vue SPA 部署'))!)
    expect(keysOf(dto)).not.toContain('diverge')
  })

  it.each(unpublish)('它應該在匯入的文章 $name 時不算它', ({ change }) => {
    const dto = dev()
    const refsOf = (id: string) =>
      dto.edges.filter((e) => e.source === id && e.predicate === 'references')
    const posts = nodesOf(dto).filter((n) => n.subtype === 'post' && refsOf(n.id).length > 0)
    // 9 篇改掉 6 篇：剩 3 篇還畫；再改 1 篇：剩 2 篇不畫
    posts.slice(0, 6).forEach(change)
    expect(keysOf(dto)).toEqual(['import'])
    change(posts[6]!)
    expect(keysOf(dto)).toEqual([])
  })

  it('它應該只算 usedBy：requires 這類技術到實作的邊、反向的 usedBy 都不算實作', () => {
    const dto = prod()
    const github = nodesOf(dto).find((n) => n.label === 'github-pages')!
    const impl = nodesOf(dto).find((n) => n.label === 'shorturl')!
    dto.edges.push({
      source: github.id,
      target: impl.id,
      predicate: 'requires',
      label: null,
      relation_id: null,
    })
    dto.edges.push({
      source: impl.id,
      target: github.id,
      predicate: 'usedBy',
      label: null,
      relation_id: null,
    })
    const s = shapeOf(dto, 'diverge')
    expect(s.entries.find((e) => e.id === github.id)!.deadEnd).toBe(true)
    expect(s.edges).toHaveLength(24)
  })

  describe('不公開的實作', () => {
    // 登入時後端連不公開的實作也回，但不給座標（x、y 是 null）；有座標的資料才分辨得出來
    const withCoordinates = (hide: string[]) => {
      const dto = prod()
      nodesOf(dto).forEach((n, i) => (n.x = hide.includes(n.label) ? null : i))
      return dto
    }

    it('它應該排除座標是 null 的實作，連它的線也不算', () => {
      const dto = withCoordinates(['shorturl', 'my-dev-grid-front'])
      const diverge = shapeOf(dto, 'diverge')
      const converge = shapeOf(dto, 'converge')
      const labels = (s: BehaviorShape) => s.entries.map((e) => e.label)
      for (const s of [diverge, converge]) {
        expect(labels(s)).not.toContain('shorturl')
        expect(labels(s)).not.toContain('my-dev-grid-front')
      }
      const baseline = shapeOf(prod(), 'diverge')
      expect(diverge.entries.length).toBe(baseline.entries.length - 2)
      const hidden = new Set(
        nodesOf(dto)
          .filter((n) => n.x === null)
          .map((n) => n.id),
      )
      expect(diverge.edges.every((e) => !hidden.has(e.source) && !hidden.has(e.target))).toBe(true)
      expect(totalCount(diverge)).toBe(diverge.edges.length)
    })

    it('它應該在沒有任何座標（舊版後端的資料）時把實作都當公開', () => {
      expect(shapeOf(prod(), 'diverge').entries).toHaveLength(19)
    })

    it('它應該在每個節點的座標都是 null（排版暫時出錯）時也不把實作都排除', () => {
      const dto = prod()
      nodesOf(dto).forEach((n) => (n.x = null))
      expect(shapeOf(dto, 'diverge').entries).toHaveLength(19)
    })
  })

  describe('匯入的來源', () => {
    it('它應該排除未公開（active 是 false）、被遮掉（沒有 subtype）、以及是另一篇文章的來源', () => {
      const dto = dev()
      const anchor = nodesOf(dto).find((n) => n.label.startsWith('前端建置工具'))!
      const cited = dto.edges
        .filter((e) => e.source === anchor.id && e.predicate === 'references')
        .map((e) => nodesOf(dto).find((n) => n.id === e.target)!)
      expect(cited).toHaveLength(26)
      cited[0]!.active = false
      cited[1]!.subtype = null
      cited[2]!.subtype = 'post'
      const s = shapeOf(dto, 'import')
      expect(s.edges).toHaveLength(23)
      expect(s.entries.map((e) => e.id)).not.toContain(cited[0]!.id)
      expect(s.entries.map((e) => e.id)).not.toContain(cited[1]!.id)
      expect(s.entries.map((e) => e.id)).not.toContain(cited[2]!.id)
    })

    it('它應該讓同一條引用邊重複出現時只算一條', () => {
      const dto = dev()
      const anchor = nodesOf(dto).find((n) => n.label.startsWith('前端建置工具'))!
      dto.edges.push({
        ...dto.edges.find((e) => e.source === anchor.id && e.predicate === 'references')!,
      })
      expect(shapeOf(dto, 'import').edges).toHaveLength(26)
      // 技術到實作的 usedBy 重複也只算一條
      const p = prod()
      p.edges.push({ ...p.edges.find((e) => e.predicate === 'usedBy')! })
      expect(shapeOf(p, 'converge').edges).toHaveLength(14)
      expect(shapeOf(p, 'diverge').edges).toHaveLength(24)
    })

    it('它應該在引用數一樣多時，範例取 id 較小的文章', () => {
      const dto = dev()
      const posts = nodesOf(dto).filter((n) => n.subtype === 'post')
      const anchor = posts.find((n) => n.label.startsWith('前端建置工具'))!
      const other = posts.find(
        (n) =>
          n !== anchor && dto.edges.some((e) => e.source === n.id && e.predicate === 'references'),
      )!
      // 把範例的引文砍到跟 other 一樣多（各 1 條）
      const own = dto.edges.filter((e) => e.source === anchor.id && e.predicate === 'references')
      dto.edges = dto.edges.filter((e) => !own.slice(1).includes(e))
      const s = shapeOf(dto, 'import')
      const smallerId = [anchor, other].sort(
        (a, b) => Number(a.id.split('-')[1]) - Number(b.id.split('-')[1]),
      )[0]!
      expect(s.anchorId).toBe(smallerId.id)
    })
  })
})

describe('buildBehaviorShapes：交會的挑法', () => {
  // 用合成資料：6 個技術各被 2 篇文章談，實作數與共用文章依需要安排
  let nextId = 1
  const node = (
    type: GraphNodeDto['type'],
    label: string,
    subtype: string | null = null,
  ): TestNode => ({
    id: `${type}-${nextId++}`,
    type,
    label,
    created_at: null,
    subtype,
    url: null,
    active: true,
  })
  const edge = (source: string, target: string, predicate: string): GraphEdgeDto => ({
    source,
    target,
    predicate,
    label: null,
    relation_id: null,
  })

  function world(spec: {
    techniques: { name: string; posts: number[]; impls: number }[]
    postCount: number
  }) {
    nextId = 1
    const posts: TestNode[] = []
    for (let n = 1; n <= spec.postCount; n++) posts.push(node('documentation', `文章${n}`, 'post'))
    const nodes: TestNode[] = [...posts]
    const edges: GraphEdgeDto[] = []
    for (const t of spec.techniques) {
      const tech = node('technique', t.name, 'framework')
      nodes.push(tech)
      for (const p of t.posts) edges.push(edge(posts[p - 1]!.id, tech.id, 'about'))
      for (let k = 0; k < t.impls; k++) {
        const impl = node('implementation', `${t.name}-實作${k + 1}`)
        nodes.push(impl)
        edges.push(edge(tech.id, impl.id, 'usedBy'))
      }
    }
    return { nodes, edges } as GraphDto
  }
  const picked = (dto: GraphDto) =>
    shapeOf(dto, 'converge')
      .entries.filter((e) => e.column === 1)
      .map((e) => e.label)

  it('它應該依實作數由多到少挑，跟已挑到的共用文章就跳過，最多 2 個', () => {
    const dto = world({
      postCount: 8,
      techniques: [
        { name: 'T1', posts: [1, 2], impls: 3 },
        { name: 'T2', posts: [3, 4], impls: 2 },
        { name: 'T0', posts: [1, 3], impls: 5 }, // 實作最多，先挑；T1、T2 各跟它共用一篇，跳過
        { name: 'T3', posts: [5, 6], impls: 1 },
        { name: 'T4', posts: [7, 8], impls: 1 }, // 不共用，但已經挑滿 2 個
      ],
    })
    expect(MAX_CONVERGE_TECHNIQUES).toBe(2)
    expect(picked(dto)).toEqual(['T0', 'T3'])
  })

  it('它應該在實作數一樣時取 id 較小的技術，每次結果一樣', () => {
    const dto = world({
      postCount: 6,
      techniques: [
        { name: 'A', posts: [1, 2], impls: 2 },
        { name: 'B', posts: [3, 4], impls: 2 },
        { name: 'C', posts: [5, 6], impls: 2 },
      ],
    })
    expect(picked(dto)).toEqual(['A', 'B'])
    expect(picked(dto)).toEqual(['A', 'B'])
  })

  it('它應該不挑沒有任何實作使用的技術', () => {
    const dto = world({
      postCount: 6,
      techniques: [
        { name: 'Dead', posts: [1, 2], impls: 0 },
        { name: 'Live', posts: [3, 4], impls: 1 },
        { name: 'Live2', posts: [5, 6], impls: 1 },
      ],
    })
    expect(picked(dto)).toEqual(['Live', 'Live2'])
  })

  it('它應該在談同一個技術的文章加起來不到 3 篇時不畫（只有 2 篇）', () => {
    const dto = world({ postCount: 2, techniques: [{ name: 'Only', posts: [1, 2], impls: 2 }] })
    expect(keysOf(dto)).toEqual([])
  })

  it('它應該在 3 篇以上、但挑得到的技術都沒有實作時不畫', () => {
    const dto = world({
      postCount: 4,
      techniques: [
        { name: 'D1', posts: [1, 2], impls: 0 },
        { name: 'D2', posts: [3, 4], impls: 0 },
      ],
    })
    expect(keysOf(dto)).toEqual([])
  })

  it('它應該只算已發布的文章：談同一個技術的 2 篇之一未公開，就不到 2 篇', () => {
    const dto = world({
      postCount: 6,
      techniques: [
        { name: 'A', posts: [1, 2], impls: 2 },
        { name: 'B', posts: [3, 4], impls: 2 },
        { name: 'C', posts: [5, 6], impls: 2 },
      ],
    })
    dto.nodes[0]!.active = false // 文章1 未公開：A 只剩 1 篇，剩下 4 篇仍畫
    expect(picked(dto)).toEqual(['B', 'C'])
    expect(shapeOf(dto, 'converge').articleCount).toBe(4)
    dto.nodes[2]!.active = false // 文章3 也未公開：B 也沒了，只剩 2 篇
    expect(keysOf(dto)).toEqual([])
  })
})

describe('buildBehaviorShapes：結果穩定', () => {
  it('它應該讓節點順序不同的同一份資料算出同樣的結果', () => {
    const a = prod()
    const b = prod()
    b.nodes.reverse()
    expect(buildBehaviorShapes(b)).toEqual(buildBehaviorShapes(a))
  })

  it('它應該不改動傳進來的資料', () => {
    const dto = prod()
    const before = JSON.stringify(dto)
    buildBehaviorShapes(dto)
    expect(JSON.stringify(dto)).toBe(before)
  })
})
