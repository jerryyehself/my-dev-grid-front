import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  dropUnlinkedDeprecatedTechniques,
  fetchGraphOrDemo,
  unifyArticleNodes,
  unifyPathArticles,
  type GraphDto,
  type GraphNodeDto,
  type GraphPathDto,
} from './graph'
import graphDemoFixture from '@/data/graphDemoFixture.json'

const mockFetch = vi.fn()

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal('fetch', mockFetch)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

describe('fetchGraphOrDemo', () => {
  it('它應該在成功時回傳真實資料且 loadError 為 null', async () => {
    const real = { nodes: [], edges: [] }
    mockFetch.mockResolvedValue(jsonResponse(real))
    expect(await fetchGraphOrDemo()).toEqual({ dto: real, loadError: null })
  })

  it('它應該在網路錯誤時退回快照並回報 loadError', async () => {
    mockFetch.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await fetchGraphOrDemo()).toEqual({
      dto: graphDemoFixture,
      loadError: '連不上網路',
    })
  })

  it('它應該在 HTTP 500 時退回快照並回報 loadError', async () => {
    mockFetch.mockResolvedValue(jsonResponse({}, 500))
    expect(await fetchGraphOrDemo()).toEqual({
      dto: graphDemoFixture,
      loadError: '伺服器錯誤（500）',
    })
  })
})

describe('dropUnlinkedDeprecatedTechniques', () => {
  const node = (id: string, deprecated?: boolean): GraphNodeDto => ({
    id,
    type: id.split('-')[0] as GraphNodeDto['type'],
    label: id,
    created_at: null,
    deprecated,
  })
  const edge = (source: string, target: string) => ({ source, target, predicate: 'usedBy', label: null, relation_id: 4 })
  const ids = (dto: GraphDto) => dto.nodes.map((n) => n.id)

  it('它應該拿掉停用而且沒有連線的技術', () => {
    const dto = { nodes: [node('technique-1', true), node('technique-2', false)], edges: [] }
    expect(ids(dropUnlinkedDeprecatedTechniques(dto))).toEqual(['technique-2'])
  })

  it('它應該保留還有連線的停用技術，不管它在邊的哪一端', () => {
    const dto = {
      nodes: [node('technique-1', true), node('technique-2', true), node('implementation-1')],
      edges: [edge('technique-1', 'implementation-1'), edge('implementation-1', 'technique-2')],
    }
    expect(dropUnlinkedDeprecatedTechniques(dto)).toBe(dto)
  })

  it('它應該不動啟用中、沒有 deprecated 欄位或不是技術的孤立節點', () => {
    const dto = {
      nodes: [node('technique-1', false), node('technique-2'), node('implementation-1', true)],
      edges: [],
    }
    expect(dropUnlinkedDeprecatedTechniques(dto)).toBe(dto)
  })

  it('它應該在資料缺欄位時原樣回傳，不丟錯', () => {
    const dto = { nodes: [node('technique-1', true)] } as unknown as GraphDto
    expect(dropUnlinkedDeprecatedTechniques(dto)).toBe(dto)
  })

  it('它應該套用在 fetchGraphOrDemo() 抓到的資料上（首頁與 /graph 都走這裡）', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ nodes: [node('technique-1', true), node('technique-2', false)], edges: [] }))
    expect(ids((await fetchGraphOrDemo()).dto)).toEqual(['technique-2'])
  })
})

describe('unifyArticleNodes', () => {
  const node = (id: string, subtype: string | null = null, extra: Partial<GraphNodeDto> = {}): GraphNodeDto => ({
    id,
    type: id.split('-')[0] as GraphNodeDto['type'],
    label: id,
    created_at: null,
    subtype,
    url: null,
    active: true,
    ...extra,
  })
  const edge = (source: string, target: string, predicate: string | null) => ({
    source,
    target,
    predicate,
    label: predicate,
    relation_id: 50,
  })
  const nodes = [
    node('documentation-1', 'sourcesite'),
    node('technique-1', 'framework'),
    node('implementation-14'),
    node('implementation-25', 'work', { x: 1, y: 2 }),
    node('implementation-26', 'work', { active: false, x: null, y: null }),
  ]

  it('它應該把搬過的文章換成文件類的文章，排到最前面，其他欄位不變', () => {
    const out = unifyArticleNodes({ nodes, edges: [] })

    expect(out.nodes).toEqual([
      { ...nodes[3], type: 'documentation', subtype: 'post' },
      { ...nodes[4], type: 'documentation', subtype: 'post' },
      nodes[0],
      nodes[1],
      nodes[2],
    ])
  })

  it.each([
    ['technique-1', 'techniqueDiscussedBy', 'discussesTechnique'],
    ['implementation-14', 'projectDiscussedBy', 'discussesProject'],
    ['documentation-1', 'documentReferencedBy', 'referencesDocument'],
    ['implementation-26', 'workReferencedBy', 'referencesWork'],
    ['implementation-14', 'influencedByWork', 'influencesProject'],
  ])('它應該把 %s 的 %s 邊改成從文章出發的 %s', (other, predicate, fromArticle) => {
    const out = unifyArticleNodes({ nodes, edges: [edge(other, 'implementation-25', predicate)] })

    expect(out.edges).toEqual([
      { ...edge('implementation-25', other, fromArticle), relation_id: null },
    ])
  })

  it('它應該不動已經從文章出發的邊、不認得的述詞、沒有述詞的邊，以及不是連到文章的邊', () => {
    const edges = [
      edge('implementation-25', 'implementation-14', 'discussesProject'),
      edge('technique-1', 'implementation-25', 'somethingNew'),
      edge('technique-1', 'implementation-25', 'constructor'),
      edge('technique-1', 'implementation-25', null),
      edge('technique-1', 'implementation-14', 'techniqueDiscussedBy'),
      edge('technique-1', 'implementation-14', 'usedBy'),
    ]
    expect(unifyArticleNodes({ nodes, edges }).edges).toEqual(edges)
  })

  it('它應該在沒有搬過的文章時原樣回傳同一個物件（subtype 不是 work、或 work 不是實作都不算）', () => {
    const dto = {
      nodes: [node('documentation-14', 'post'), node('implementation-1'), node('implementation-2', 'Work'), node('technique-2', 'work')],
      edges: [edge('documentation-14', 'technique-2', 'about')],
    }
    expect(unifyArticleNodes(dto)).toBe(dto)
  })

  it('它應該讓 fetchGraphOrDemo 回傳統一過的圖', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ nodes, edges: [] }))
    const { dto } = await fetchGraphOrDemo()
    expect(dto.nodes[0]).toMatchObject({ id: 'implementation-25', type: 'documentation', subtype: 'post' })
  })

  describe('unifyPathArticles', () => {
    const pathOf = (...pathNodes: GraphPathDto['nodes']): GraphPathDto => ({ found: true, nodes: pathNodes, edges: [] })
    const article = { id: 'implementation-25', type: 'implementation' as const, label: '文章' }
    const project = { id: 'implementation-14', type: 'implementation' as const, label: '專案' }

    it('它應該只把路徑上的文章換成文件類，專案不變', () => {
      const out = unifyPathArticles(pathOf(article, project), unifyArticleNodes({ nodes, edges: [] }))
      expect(out.nodes).toEqual([{ ...article, type: 'documentation' }, project])
    })

    it('它應該在沒有要換的節點、節點不在圖上、或找不到路徑時原樣回傳同一個物件', () => {
      const graph = unifyArticleNodes({ nodes, edges: [] })
      for (const path of [pathOf(project), pathOf({ ...article, id: 'implementation-99' }), { ...pathOf(), found: false }])
        expect(unifyPathArticles(path, graph)).toBe(path)
    })
  })
})
