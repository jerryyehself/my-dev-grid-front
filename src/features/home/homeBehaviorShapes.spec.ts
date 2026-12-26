import { describe, it, expect } from 'vitest'
import { unifyArticleNodes, type GraphDto, type GraphEdgeDto, type GraphNodeDto } from '@/api/graph'
import { moveArticles, withOriginalIds } from '@/api/graphFixtures'
import {
  INSTANCE_SOURCE_LIMIT,
  MIN_SHAPE_ARTICLES,
  PREFERRED_INSTANCE_SOURCES,
  buildBehaviorShapes,
  type BehaviorShape,
  type BehaviorShapeKey,
} from './homeBehaviorShapes'
// 延伸應用、常用技術：正式站 2026-12-07 的 /api/graph（v1.5.0）加 my-dev-grid#270 的 3 條 Claude Code usedBy，
// 只留這兩種形狀算得到的節點與邊（10 篇已發布文章加 1 篇未公開、它們談的技術、技術的實作）。
// 整理資料：本機 develop 在引文入庫後的 /api/graph（正式站還沒有 references 邊），範例文章的 26 條引文完整保留，
// 其他文章每種來源各留 1 條（來源種類的文章數不變）；另外留 1 條未公開文件的引用邊，測它不算數。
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

/** 抽象圖的線，端點換成節點名稱：[來源, 目標, 畫線粗細] */
const abstractEdges = (s: BehaviorShape) => {
  const label = (id: string) => s.abstract.nodes.find((n) => n.id === id)!.label
  return s.abstract.edges.map((e) => [label(e.source), label(e.target), e.strokeWeight])
}
const abstractLabels = (s: BehaviorShape) => s.abstract.nodes.map((n) => n.label)
const instanceLabels = (s: BehaviorShape) => s.instance.nodes.map((n) => n.label)
const labelOfInstance = (s: BehaviorShape, id: string) =>
  s.instance.nodes.find((n) => n.id === id)?.label ?? id

describe('整理資料（develop 的引文資料）', () => {
  const shape = () => shapeOf(dev(), 'import')

  it('它應該只算出整理資料一種形狀（資料裡沒有 about 邊，沒有技術）', () => {
    expect(keysOf(dev())).toEqual(['import'])
  })

  it('它應該把形狀名稱寫成行為名稱', () => {
    const s = shape()
    expect(s.title).toBe('整理資料')
    expect(s.columnCount).toBe(2)
  })

  it('它應該畫出只有「類型：次分類」的抽象圖：官方文件、文件 → 文章，線粗＝9 和 5', () => {
    const s = shape()
    expect(s.abstract.nodes.map((n) => [n.label, n.column])).toEqual([
      ['文件：官方文件', 0],
      ['文件', 0],
      ['文件：文章', 1],
    ])
    expect(abstractEdges(s)).toEqual([
      ['文件：官方文件', '文件：文章', 9],
      ['文件', '文件：文章', 5],
    ])
    expect(s.abstract.edges.every((e) => e.verb === '被引用')).toBe(true)
  })

  it('它應該讓實例只畫 3 個來源加一個省略節點，接到範例文章（引文最多的那篇）', () => {
    const s = shape()
    expect(instanceLabels(s)).toEqual([
      'Vite：Why Vite',
      'Vue Router：不同的歷史模式',
      'spa-github-pages',
      '…',
      '前端建置工具與部署概念問答整理',
    ])
    expect(s.instance.nodes.filter((n) => n.ellipsis).map((n) => n.label)).toEqual(['…'])
    expect(s.instance.nodes.filter((n) => !n.ellipsis && n.column === 0)).toHaveLength(
      INSTANCE_SOURCE_LIMIT,
    )
    const anchor = s.instance.nodes.find((n) => n.anchor)!
    expect(anchor.id).toBe(s.instance.anchorId)
    expect(anchor.kindLabel).toBe('文件：文章')
    // 省略節點不是真的條目：沒有網址、沒有次分類
    const ellipsis = s.instance.nodes.find((n) => n.ellipsis)!
    expect([ellipsis.url, ellipsis.subtype, ellipsis.kindLabel]).toEqual([null, null, ''])
    expect(s.instance.edges.map((e) => [labelOfInstance(s, e.source), e.ellipsis])).toEqual([
      ['Vite：Why Vite', false],
      ['Vue Router：不同的歷史模式', false],
      ['spa-github-pages', false],
      ['…', true],
    ])
    expect(s.instance.edges.every((e) => e.target === anchor.id && e.verb === '被引用')).toBe(true)
  })

  it('它應該讓實例的來源有真名、次分類與網址', () => {
    const s = shape()
    const repo = s.instance.nodes.find((n) => n.label === 'spa-github-pages')!
    expect([repo.kindLabel, repo.subtype]).toEqual(['文件', 'repository'])
    expect(repo.url).toMatch(/^https:\/\//)
    expect(s.instance.nodes.find((n) => n.label === 'Vite：Why Vite')!.kindLabel).toBe(
      '文件：官方文件',
    )
  })

  it('它應該不算沒有引文的文章（Vue SPA 部署）和未公開文件的引用', () => {
    const s = shape()
    expect(instanceLabels(s)).not.toContain('Vue SPA 部署到 Cloudflare Workers：設定與錯誤排除紀錄')
    const unpublished = nodesOf(dev()).filter(
      (n) => n.type === 'documentation' && n.active === false,
    )
    expect(unpublished.length).toBeGreaterThan(0)
    for (const n of unpublished) expect(s.instance.nodes.map((e) => e.id)).not.toContain(n.id)
  })
})

describe('延伸應用（正式站＋#270）', () => {
  const shape = () => shapeOf(prod(), 'diverge')

  it('它應該把形狀名稱寫成行為名稱', () => {
    const s = shape()
    expect(s.title).toBe('延伸應用')
    expect(s.columnCount).toBe(3)
  })

  it('它應該畫出抽象圖：文章 → 框架、語言、套件工具 → 實作，線粗＝3、1、2', () => {
    const s = shape()
    expect(s.abstract.nodes.map((n) => [n.label, n.type, n.column])).toEqual([
      ['文件：文章', 'documentation', 0],
      ['技術：框架', 'technique', 1],
      ['技術：語言', 'technique', 1],
      ['技術：套件工具', 'technique', 1],
      ['實作', 'implementation', 2],
    ])
    expect(abstractEdges(s)).toEqual([
      ['文件：文章', '技術：框架', 3],
      ['文件：文章', '技術：語言', 1],
      ['文件：文章', '技術：套件工具', 2],
      ['技術：框架', '實作', 3],
      ['技術：語言', '實作', 1],
      ['技術：套件工具', '實作', 2],
    ])
    expect(s.abstract.edges.map((e) => e.verb)).toEqual([
      '討論',
      '討論',
      '討論',
      '被使用',
      '被使用',
      '被使用',
    ])
  })

  it('它應該讓抽象圖不含「沒有實作使用」那一支，它只在實例裡', () => {
    const s = shape()
    expect(JSON.stringify(s.abstract)).not.toContain('沒有實作使用')
    expect(s.abstract.nodes).toHaveLength(5)
    expect(s.instance.nodes.filter((n) => n.deadEnd).map((n) => n.label)).toEqual(['github-pages'])
  })

  it('它應該讓實例是走到最多實作的前端建置那篇：19 個節點、24 條線', () => {
    const s = shape()
    expect(labelOfInstance(s, s.instance.anchorId!)).toBe('前端建置工具與部署概念問答整理')
    expect(s.instance.nodes).toHaveLength(19)
    expect(s.instance.edges).toHaveLength(24)
    expect(s.instance.nodes.filter((n) => n.column === 1).map((n) => n.label)).toEqual([
      'laravel',
      'Nuxt',
      'react',
      'Vue',
      'vite',
      'github-pages',
    ])
  })

  it('它應該讓停住的技術在實例裡只畫到技術為止（不接任何實作）', () => {
    const s = shape()
    const github = s.instance.nodes.find((n) => n.label === 'github-pages')!
    expect(s.instance.edges.filter((e) => e.source === github.id)).toEqual([])
    expect(s.instance.edges.filter((e) => e.target === github.id)).toHaveLength(1)
  })

  it('它應該在文章的某個次分類只有沒實作使用的技術時，抽象圖不畫那個次分類', () => {
    // 3 篇文章各談一個有實作的框架、一個沒有實作的語言
    const dto = world({
      postCount: 3,
      techniques: [
        { name: 'F1', posts: [1, 2, 3], impls: 1, subtype: 'framework' },
        { name: 'L1', posts: [1, 2, 3], impls: 0, subtype: 'language' },
      ],
    })
    const s = shapeOf(dto, 'diverge')
    expect(abstractLabels(s)).toEqual(['文件：文章', '技術：框架', '實作'])
    expect(abstractEdges(s)).toEqual([
      ['文件：文章', '技術：框架', 3],
      ['技術：框架', '實作', 3],
    ])
    expect(s.instance.nodes.find((n) => n.label === 'L1')!.deadEnd).toBe(true)
  })
})

describe('常用技術（正式站＋#270）', () => {
  const shape = () => shapeOf(prod(), 'converge')

  it('它應該把形狀名稱寫成行為名稱', () => {
    const s = shape()
    expect(s.title).toBe('常用技術')
    expect(s.columnCount).toBe(3)
  })

  it('它應該畫出抽象圖：兩個文章節點收到同一個只寫「技術」的節點，再到實作，線粗都是 4', () => {
    const s = shape()
    expect(s.abstract.nodes.map((n) => [n.label, n.column])).toEqual([
      ['文件：文章', 0],
      ['文件：文章', 0],
      ['技術', 1],
      ['實作', 2],
    ])
    expect(abstractEdges(s)).toEqual([
      ['文件：文章', '技術', 4],
      ['文件：文章', '技術', 4],
      ['技術', '實作', 4],
    ])
    // 兩個文章節點是不同的節點
    expect(new Set(s.abstract.nodes.map((n) => n.id)).size).toBe(4)
  })

  it('它應該讓實例是實作最多的技術 Vue：兩篇文章、Vue、7 個實作', () => {
    const s = shape()
    expect(s.instance.anchorId).toBeNull()
    expect(instanceLabels(s)).toEqual([
      '前端建置工具與部署概念問答整理',
      '網頁介面動態設計：時長、曲線與適用範圍整理',
      'Vue',
      'business-card-generator',
      'isbn-scanner',
      'laravel-demo',
      'marqee-maker',
      'my-dev-grid-front',
      'shorturl',
      'vue-exercise',
    ])
    expect(s.instance.edges).toHaveLength(9)
    expect(s.instance.edges.map((e) => e.verb)).toEqual([
      '討論',
      '討論',
      '被使用',
      '被使用',
      '被使用',
      '被使用',
      '被使用',
      '被使用',
      '被使用',
    ])
  })
})

describe('輸出裡沒有給畫面顯示的數量（站主 12-07）', () => {
  const all = () => [...buildBehaviorShapes(prod()), ...buildBehaviorShapes(dev())]

  it('它應該讓形狀名稱、抽象圖的名稱、實例的「類型：次分類」都不含數字或「×」', () => {
    expect(all()).toHaveLength(3)
    for (const s of all()) {
      const texts = [
        s.title,
        ...s.abstract.nodes.map((n) => n.label),
        ...s.abstract.edges.map((e) => e.verb),
        ...s.instance.nodes.map((n) => n.kindLabel),
        ...s.instance.edges.map((e) => e.verb),
      ]
      for (const text of texts) expect(text, text).not.toMatch(/[0-9×]/)
    }
  })

  it('它應該讓輸出裡的數字欄位只有欄位位置（column、columnCount）和畫線粗細（strokeWeight）', () => {
    const numericKeys = new Set<string>()
    const walk = (value: unknown, key = '') => {
      if (typeof value === 'number') numericKeys.add(key)
      else if (Array.isArray(value)) value.forEach((v) => walk(v, key))
      else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) walk(v, k)
      }
    }
    walk(all())
    expect([...numericKeys].sort()).toEqual(['column', 'columnCount', 'strokeWeight'])
  })

  it('它應該讓每條抽象線的 strokeWeight 是正整數', () => {
    for (const s of all()) {
      for (const e of s.abstract.edges) {
        expect(Number.isInteger(e.strokeWeight) && e.strokeWeight > 0).toBe(true)
      }
    }
  })

  it('它應該讓抽象圖的線都接在抽象圖的節點上，不含任何真名', () => {
    for (const s of all()) {
      const ids = new Set(s.abstract.nodes.map((n) => n.id))
      for (const e of s.abstract.edges) {
        expect(ids.has(e.source) && ids.has(e.target)).toBe(true)
      }
    }
    const names = JSON.stringify(shapeOf(prod(), 'diverge').abstract)
    expect(names).not.toMatch(/Vue|laravel|vite|前端建置/)
  })

  it('它應該讓實例的線都接在實例的節點上，範例文章只出現一次', () => {
    for (const s of all()) {
      const ids = s.instance.nodes.map((n) => n.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const e of s.instance.edges) {
        expect(ids).toContain(e.source)
        expect(ids).toContain(e.target)
      }
      expect(s.instance.nodes.filter((n) => n.anchor).length).toBe(s.instance.anchorId ? 1 : 0)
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

  it('它應該只剩 2 篇文章有引文時不畫整理資料，3 篇時畫（邊界）', () => {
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
    expect(postsWithRefs(dev()).length).toBe(9)
    expect(keysOf(keep(2))).toEqual([])
    expect(keysOf(keep(3))).toEqual(['import'])
    expect(keysOf(keep(4))).toEqual(['import'])
    expect(MIN_SHAPE_ARTICLES).toBe(3)
  })

  it('它應該讓延伸應用少 1 篇（變 2 篇）就整張不畫，三種都不到時結果是空陣列', () => {
    const dto = prod()
    const spa = nodesOf(dto).find((n) => n.label.startsWith('Vue SPA 部署'))!
    const aboutSpa = dto.edges.filter((e) => e.source === spa.id && e.predicate === 'about')
    expect(aboutSpa.length).toBeGreaterThan(1)
    dto.edges = dto.edges.filter((e) => !(e.source === spa.id && e.predicate === 'about'))
    expect(keysOf(dto)).not.toContain('diverge')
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

  it.each(unpublish)('它應該在延伸應用的一篇文章 $name 時不算它（剩 2 篇，不畫）', ({ change }) => {
    const dto = prod()
    change(nodesOf(dto).find((n) => n.label.startsWith('Vue SPA 部署'))!)
    expect(keysOf(dto)).not.toContain('diverge')
  })

  it.each(unpublish)('它應該在整理資料的文章 $name 時不算它', ({ change }) => {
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
    expect(s.instance.nodes.find((n) => n.id === github.id)!.deadEnd).toBe(true)
    expect(s.instance.edges).toHaveLength(24)
    expect(abstractEdges(s)).toEqual(abstractEdges(shapeOf(prod(), 'diverge')))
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
      for (const s of [diverge, converge]) {
        expect(instanceLabels(s)).not.toContain('shorturl')
        expect(instanceLabels(s)).not.toContain('my-dev-grid-front')
      }
      expect(diverge.instance.nodes.length).toBe(
        shapeOf(prod(), 'diverge').instance.nodes.length - 2,
      )
      const hidden = new Set(
        nodesOf(dto)
          .filter((n) => n.x === null)
          .map((n) => n.id),
      )
      expect(
        diverge.instance.edges.every((e) => !hidden.has(e.source) && !hidden.has(e.target)),
      ).toBe(true)
    })

    it('它應該在沒有任何座標（舊版後端的資料）時把實作都當公開', () => {
      expect(shapeOf(prod(), 'diverge').instance.nodes).toHaveLength(19)
    })

    it('它應該在每個節點的座標都是 null（排版暫時出錯）時也不把實作都排除', () => {
      const dto = prod()
      nodesOf(dto).forEach((n) => (n.x = null))
      expect(shapeOf(dto, 'diverge').instance.nodes).toHaveLength(19)
    })
  })

  describe('整理資料的來源', () => {
    const repositories = (dto: GraphDto) => nodesOf(dto).filter((n) => n.subtype === 'repository')
    const kindChanges: { name: string; change: (n: TestNode) => void }[] = [
      { name: '未公開（active 是 false）', change: (n) => (n.active = false) },
      { name: '被遮掉（沒有 subtype）', change: (n) => (n.subtype = null) },
    ]

    it.each(kindChanges)('它應該排除$name的來源：抽象圖不再有「文件」', ({ change }) => {
      const dto = dev()
      repositories(dto).forEach(change)
      const s = shapeOf(dto, 'import')
      expect(abstractLabels(s)).toEqual(['文件：官方文件', '文件：文章'])
      expect(abstractEdges(s)).toEqual([['文件：官方文件', '文件：文章', 9]])
      expect(instanceLabels(s)).not.toContain('spa-github-pages')
    })

    it('它應該排除是另一篇文章的來源（文章不是外部文件）', () => {
      const dto = dev()
      repositories(dto).forEach((n) => (n.subtype = 'post'))
      const s = shapeOf(dto, 'import')
      expect(abstractLabels(s)).toEqual(['文件：官方文件', '文件：文章'])
      expect(instanceLabels(s)).not.toContain('spa-github-pages')
    })

    it('它應該在優先的來源被排除時，補一個沒出現過的次分類以外的來源（依資料順序）', () => {
      const dto = dev()
      repositories(dto).forEach((n) => (n.active = false))
      const s = shapeOf(dto, 'import')
      expect(instanceLabels(s)).toEqual([
        'Vite：Why Vite',
        'Vue Router：不同的歷史模式',
        'Laravel Sanctum（Laravel 13.x文件）',
        '…',
        '前端建置工具與部署概念問答整理',
      ])
    })

    it('它應該在優先的來源都不在時，每種次分類先各取一個，再照資料順序補到 3 個', () => {
      const dto = dev()
      const preferred = new Set(PREFERRED_INSTANCE_SOURCES)
      nodesOf(dto).forEach((n) => {
        if (preferred.has(n.label)) n.label = `${n.label}（改名）`
      })
      const s = shapeOf(dto, 'import')
      expect(instanceLabels(s).slice(0, 3)).toEqual([
        'Laravel Sanctum（Laravel 13.x文件）',
        'spa-github-pages（改名）',
        'OWASP HTML5 Security Cheat Sheet',
      ])
    })

    it('它應該在來源不超過 3 個時不畫省略節點', () => {
      const dto = dev()
      const anchor = nodesOf(dto).find((n) => n.label.startsWith('前端建置工具'))!
      const own = dto.edges.filter((e) => e.source === anchor.id && e.predicate === 'references')
      dto.edges = dto.edges.filter((e) => !own.slice(3).includes(e))
      const s = shapeOf(dto, 'import')
      expect(s.instance.nodes.some((n) => n.ellipsis)).toBe(false)
      expect(s.instance.nodes.filter((n) => n.column === 0)).toHaveLength(3)
      expect(s.instance.edges.some((e) => e.ellipsis)).toBe(false)
    })

    it('它應該讓同一條引用邊重複出現時只算一次', () => {
      const dto = dev()
      const anchor = nodesOf(dto).find((n) => n.label.startsWith('前端建置工具'))!
      const first = dto.edges.find((e) => e.source === anchor.id && e.predicate === 'references')!
      dto.edges.push({ ...first })
      expect(abstractEdges(shapeOf(dto, 'import'))).toEqual(abstractEdges(shapeOf(dev(), 'import')))
      // 技術到實作的 usedBy 重複也只算一條
      const p = prod()
      p.edges.push({ ...p.edges.find((e) => e.predicate === 'usedBy')! })
      expect(shapeOf(p, 'converge').instance.edges).toHaveLength(9)
      expect(shapeOf(p, 'diverge').instance.edges).toHaveLength(24)
    })

    it('它應該在引用數一樣多時，範例取 id 較小的文章', () => {
      const dto = dev()
      const posts = nodesOf(dto).filter((n) => n.subtype === 'post')
      const refsOf = (id: string) =>
        dto.edges.filter((e) => e.source === id && e.predicate === 'references')
      // 每篇文章都只留 1 條引文：全部一樣多
      const drop = posts.flatMap((p) => refsOf(p.id).slice(1))
      dto.edges = dto.edges.filter((e) => !drop.includes(e))
      const withRefs = posts.filter((p) => refsOf(p.id).length > 0)
      expect(withRefs.length).toBe(9)
      const smallest = withRefs.sort(
        (a, b) => Number(a.id.split('-')[1]) - Number(b.id.split('-')[1]),
      )[0]!
      expect(shapeOf(dto, 'import').instance.anchorId).toBe(smallest.id)
      expect(smallest.id).not.toBe('documentation-85') // 原本的範例（引文最多）不是 id 最小的
    })
  })
})

// 用合成資料：每個技術各被幾篇文章談、有幾個實作，依需要安排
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
  postCount: number
  techniques: { name: string; posts: number[]; impls: number; subtype?: string }[]
}): GraphDto {
  nextId = 1
  const posts: TestNode[] = []
  for (let n = 1; n <= spec.postCount; n++) posts.push(node('documentation', `文章${n}`, 'post'))
  const nodes: TestNode[] = [...posts]
  const edges: GraphEdgeDto[] = []
  for (const t of spec.techniques) {
    const tech = node('technique', t.name, t.subtype ?? 'framework')
    nodes.push(tech)
    for (const p of t.posts) edges.push(edge(posts[p - 1]!.id, tech.id, 'about'))
    for (let k = 0; k < t.impls; k++) {
      const impl = node('implementation', `${t.name}-實作${k + 1}`)
      nodes.push(impl)
      edges.push(edge(tech.id, impl.id, 'usedBy'))
    }
  }
  return { nodes, edges }
}

describe('常用技術的挑法與線粗', () => {
  const converge = (dto: GraphDto) => shapeOf(dto, 'converge')
  const techniqueOfInstance = (s: BehaviorShape) =>
    s.instance.nodes.filter((n) => n.column === 1).map((n) => n.label)

  it('它應該取實作最多的技術當實例，線粗＝被 2 篇以上文章談到而且有實作的技術有幾個', () => {
    const dto = world({
      postCount: 6,
      techniques: [
        { name: 'T1', posts: [1, 2], impls: 3 },
        { name: 'T2', posts: [3, 4], impls: 2 },
        { name: 'T0', posts: [1, 3], impls: 5 },
        { name: 'T3', posts: [5, 6], impls: 1 },
      ],
    })
    const s = converge(dto)
    expect(techniqueOfInstance(s)).toEqual(['T0'])
    expect(abstractEdges(s).map((e) => e[2])).toEqual([4, 4, 4])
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
    expect(techniqueOfInstance(converge(dto))).toEqual(['A'])
    expect(techniqueOfInstance(converge(dto))).toEqual(['A'])
  })

  it('它應該不挑也不算沒有任何實作使用的技術', () => {
    const dto = world({
      postCount: 6,
      techniques: [
        { name: 'Dead', posts: [1, 2], impls: 0 },
        { name: 'Live', posts: [3, 4], impls: 1 },
        { name: 'Live2', posts: [5, 6], impls: 1 },
      ],
    })
    const s = converge(dto)
    expect(techniqueOfInstance(s)).toEqual(['Live'])
    expect(abstractEdges(s).map((e) => e[2])).toEqual([2, 2, 2])
  })

  it('它應該讓實例裡談這個技術的文章都畫出來（3 篇都畫）', () => {
    const dto = world({
      postCount: 3,
      techniques: [{ name: 'Tri', posts: [1, 2, 3], impls: 1 }],
    })
    const s = converge(dto)
    expect(s.instance.nodes.filter((n) => n.column === 0)).toHaveLength(3)
    // 抽象圖固定是兩個文章節點
    expect(s.abstract.nodes.filter((n) => n.column === 0)).toHaveLength(2)
  })

  it('它應該在談同一個技術的文章加起來不到 3 篇時不畫（只有 2 篇）', () => {
    const dto = world({ postCount: 2, techniques: [{ name: 'Only', posts: [1, 2], impls: 2 }] })
    expect(keysOf(dto)).toEqual([])
  })

  it('它應該在兩個技術共用文章、加起來 3 篇時畫', () => {
    const dto = world({
      postCount: 3,
      techniques: [
        { name: 'A', posts: [1, 2], impls: 2 },
        { name: 'B', posts: [2, 3], impls: 1 },
      ],
    })
    expect(keysOf(dto)).toEqual(['converge'])
  })

  it('它應該在 3 篇以上、但技術都沒有實作時不畫', () => {
    const dto = world({
      postCount: 4,
      techniques: [
        { name: 'D1', posts: [1, 2], impls: 0 },
        { name: 'D2', posts: [3, 4], impls: 0 },
      ],
    })
    expect(keysOf(dto)).toEqual([])
  })

  it('它應該只算已發布的文章：談同一個技術的 2 篇之一未公開，這個技術就不算', () => {
    const dto = world({
      postCount: 6,
      techniques: [
        { name: 'A', posts: [1, 2], impls: 2 },
        { name: 'B', posts: [3, 4], impls: 2 },
        { name: 'C', posts: [5, 6], impls: 2 },
      ],
    })
    dto.nodes[0]!.active = false // 文章1 未公開：A 只剩 1 篇，B、C 共 4 篇仍畫
    const s = converge(dto)
    expect(techniqueOfInstance(s)).toEqual(['B'])
    expect(abstractEdges(s).map((e) => e[2])).toEqual([2, 2, 2])
    dto.nodes[2]!.active = false // 文章3 也未公開：B 也沒了，只剩 C 的 2 篇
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

describe('buildBehaviorShapes：版本的實作算在沒有版本的技術上', () => {
  // 3 篇文章都談 topic；Vue 2、Vue 3 用 isVersionOf 連回 Vue；links 是「專案名稱 → 它用 usedBy 連到哪些技術」
  function versionWorld(links: Record<string, string[]>, topic = 'Vue'): GraphDto {
    nextId = 1
    const posts = [1, 2, 3].map((n) => node('documentation', `文章${n}`, 'post'))
    const techniques = ['Vue', 'Vue 2', 'Vue 3'].map((name) => node('technique', name, 'framework'))
    const byName = new Map(techniques.map((t) => [t.label, t.id]))
    const projects = Object.keys(links).map((name) => node('implementation', name))
    return {
      nodes: [...posts, ...techniques, ...projects],
      edges: [
        ...posts.map((p) => edge(p.id, byName.get(topic)!, 'about')),
        edge(byName.get('Vue 2')!, byName.get('Vue')!, 'isVersionOf'),
        edge(byName.get('Vue 3')!, byName.get('Vue')!, 'isVersionOf'),
        ...projects.flatMap((p) =>
          links[p.label]!.map((t) => edge(byName.get(t)!, p.id, 'usedBy')),
        ),
      ],
    }
  }
  const projectsOf = (s: BehaviorShape) =>
    s.instance.nodes.filter((n) => n.type === 'implementation').map((n) => n.label)

  it.each<{ name: string; links: Record<string, string[]>; expected: string[] }>([
    { name: '只連到版本', links: { A: ['Vue 3'] }, expected: ['A'] },
    { name: '同時連到 Vue 和版本', links: { A: ['Vue', 'Vue 3'] }, expected: ['A'] },
    { name: '分別連到兩個版本', links: { A: ['Vue 3'], B: ['Vue 2'] }, expected: ['A', 'B'] },
    { name: '同時連到兩個版本', links: { A: ['Vue 2', 'Vue 3'] }, expected: ['A'] },
  ])('它應該在專案$name時把它算成 Vue 的專案，只算一次', ({ links, expected }) => {
    const s = shapeOf(versionWorld(links), 'converge')
    expect(projectsOf(s)).toEqual(expected)
    expect(
      s.instance.edges
        .filter((e) => labelOfInstance(s, e.source) === 'Vue')
        .map((e) => labelOfInstance(s, e.target)),
    ).toEqual(expected)
  })

  it('它應該只讓版本拿自己的實作，不拿 Vue 或其他版本的', () => {
    const dto = versionWorld({ A: ['Vue'], B: ['Vue 2'], C: ['Vue 3'] }, 'Vue 3')
    expect(projectsOf(shapeOf(dto, 'converge'))).toEqual(['C'])
  })

  it('它應該在專案連到 Vue 的那條邊拿掉、只剩版本的邊時，結果完全一樣', () => {
    // 多一個語言技術，延伸應用才畫得出來（要跨 2 種次分類），兩種形狀一起比
    const withLanguage = (dto: GraphDto) => {
      const php = node('technique', 'PHP', 'language')
      const posts = dto.nodes.filter((n) => n.type === 'documentation')
      dto.nodes.push(php)
      dto.edges.push(...posts.map((p) => edge(p.id, php.id, 'about')))
      return dto
    }
    const both = withLanguage(
      versionWorld({ A: ['Vue', 'Vue 3'], B: ['Vue'], C: ['Vue', 'Vue 2'] }),
    )
    const versionOnly = withLanguage(versionWorld({ A: ['Vue 3'], B: ['Vue'], C: ['Vue 2'] }))
    expect(keysOf(both)).toEqual(['diverge', 'converge'])
    expect(buildBehaviorShapes(versionOnly)).toEqual(buildBehaviorShapes(both))
  })

  it('它應該在技術的實作都只連到版本時，延伸應用不把它畫成停住的路', () => {
    const dto = world({
      postCount: 3,
      techniques: [
        { name: 'Vue', posts: [1, 2, 3], impls: 0, subtype: 'framework' },
        { name: 'PHP', posts: [1, 2, 3], impls: 1, subtype: 'language' },
      ],
    })
    const version = node('technique', 'Vue 3', 'framework')
    const project = node('implementation', 'A')
    dto.nodes.push(version, project)
    dto.edges.push(
      edge(version.id, dto.nodes.find((n) => n.label === 'Vue')!.id, 'isVersionOf'),
      edge(version.id, project.id, 'usedBy'),
    )
    const s = shapeOf(dto, 'diverge')
    expect(s.instance.nodes.filter((n) => n.deadEnd)).toEqual([])
    expect(abstractLabels(s)).toContain('技術：框架')
  })
})

describe('buildBehaviorShapes：文章搬到 implementations 之後', () => {
  const shapesAfterMove = (dto: GraphDto, only?: string[]) =>
    withOriginalIds(buildBehaviorShapes(unifyArticleNodes(moveArticles(dto, only))), dto)

  it('它應該算出跟搬移之前完全相同的三種形狀', () => {
    expect(keysOf(prod())).toEqual(['diverge', 'converge'])
    expect(shapesAfterMove(prod())).toEqual(buildBehaviorShapes(prod()))
    expect(keysOf(dev())).toEqual(['import'])
    expect(shapesAfterMove(dev())).toEqual(buildBehaviorShapes(dev()))
  })

  // 只搬一篇時，它的新編號比還沒搬的都大；文章的先後要照舊編號，才不會換位置
  it.each(prod().nodes.filter((n) => n.subtype === 'post').map((n) => n.id))(
    '它應該在只搬了 %s 時也相同',
    (id) => {
      expect(shapesAfterMove(prod(), [id])).toEqual(buildBehaviorShapes(prod()))
    },
  )

  it('它應該不算搬過的草稿文章', () => {
    const dto = moveArticles(prod())
    for (const n of dto.nodes) if (n.subtype === 'work') n.active = false
    expect(buildBehaviorShapes(unifyArticleNodes(dto))).toEqual([])
  })
})
