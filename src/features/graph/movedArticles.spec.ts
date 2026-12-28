import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchGraphOrDemo, type GraphDto, type GraphNodeDto } from '@/api/graph'
import { moveArticles, withOriginalIds } from '@/api/graphFixtures'
import { articleIdOfGraphNode, graphNodeLink } from '@/components/graphNodeLink'
import { computeDerivedEdges } from './derivedEdges'
import { buildGraphDetailIndex, indirectRelationsOf, relationGroupsOf } from './graphDetail'
import { fetchGraphPocData } from './graphPocData'
import { nodeKindLabel } from './graphTypes'
import { hideUnpublishedNodes } from './graphVisibility'

// 同一份資料搬移之前、之後、只搬一篇，從 API 回應一路跑到 /graph 各處用的結果，三種都要相同。
// 兩篇文章共用一個技術（文章的間接關聯門檻是 1）；兩個專案也只共用一個技術（專案的門檻是 3，不該有間接關聯）；
// 15 是登入時才看得到標題的草稿。
const node = (id: string, subtype: string | null, active = true): GraphNodeDto => ({
  id,
  type: id.split('-')[0] as GraphNodeDto['type'],
  label: `名稱 ${id.split('-')[1]} ${subtype ?? ''}`,
  created_at: null,
  subtype,
  url: subtype === 'sourcesite' ? 'https://example.com/' : null,
  active,
})
const edge = (source: string, target: string, predicate: string) => ({
  source,
  target,
  predicate,
  label: predicate,
  relation_id: 1,
})
const BEFORE: GraphDto = {
  nodes: [
    node('documentation-12', 'post'),
    node('documentation-13', 'post'),
    node('documentation-14', 'post'),
    node('documentation-15', 'post', false),
    node('documentation-200', 'sourcesite'),
    node('technique-1', 'framework'),
    node('implementation-12', null),
    node('implementation-13', null),
  ],
  edges: [
    edge('documentation-12', 'technique-1', 'about'),
    edge('documentation-13', 'technique-1', 'about'),
    edge('documentation-15', 'technique-1', 'about'),
    edge('documentation-12', 'documentation-200', 'references'),
    edge('documentation-12', 'documentation-14', 'references'),
    edge('documentation-12', 'implementation-12', 'aboutProject'),
    edge('technique-1', 'implementation-12', 'usedBy'),
    edge('technique-1', 'implementation-13', 'usedBy'),
  ],
}

const mockFetch = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', mockFetch))
afterEach(() => vi.unstubAllGlobals())
const respondWith = (dto: GraphDto) =>
  mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => structuredClone(dto) })

/** /graph 各處拿這份回應算出來的結果；清單不看先後，只看內容 */
async function graphResults(response: GraphDto) {
  respondWith(response)
  const dto = hideUnpublishedNodes((await fetchGraphOrDemo()).dto)
  const poc = await fetchGraphPocData()
  const index = buildGraphDetailIndex(dto)
  const sorted = (list: unknown[]) => list.map((x) => JSON.stringify(x)).sort()
  const original = <T>(value: T) => withOriginalIds(value, BEFORE)
  const phraseNode = (n: GraphNodeDto) => ({ id: n.id, domainType: n.type, subtype: n.subtype, url: n.url })
  return {
    kinds: sorted(original(dto.nodes.map((n) => [n.id, n.type, nodeKindLabel(phraseNode(n))]))),
    edgeEnds: sorted(original(dto.edges.map((e) => [e.source, e.target]))),
    indirect: sorted(
      original(
        computeDerivedEdges(dto.nodes.map(phraseNode), dto.edges).map((e) => [[e.source, e.target].sort(), e.via]),
      ).map(([ends, via]) => [[...(ends as string[])].sort(), via]),
    ),
    cards: sorted(
      original(
        dto.nodes.map((n) => [n.id, relationGroupsOf(index, n.id), indirectRelationsOf(index, n.id)]),
      ),
    ),
    pathCandidates: sorted(original(poc.nodes)),
    links3d: sorted(original(poc.links.map((l) => [l.source, l.target, l.kind]))),
  }
}

describe('文章搬到 implementations 前後的 /graph', () => {
  it.each([
    ['全部搬完', undefined],
    ['只搬了一篇', ['documentation-12']],
  ])('它應該讓類別、連線方向、間接關聯、詳情卡、路徑候選與 3D 連線都跟搬移前相同：%s', async (caseName, only) => {
    expect(await graphResults(moveArticles(BEFORE, only)), caseName).toEqual(await graphResults(BEFORE))
  })

  it('它應該讓兩篇文章只共用 1 個技術就有間接關聯，專案不會，草稿不出現', async () => {
    const { indirect, kinds } = await graphResults(moveArticles(BEFORE))
    expect(indirect).toEqual(['[["documentation-12","documentation-13"],["technique-1"]]'])
    expect(kinds.some((k) => k.includes('documentation-15'))).toBe(false)
    expect(kinds.filter((k) => k.includes('文章'))).toHaveLength(3)
    expect(kinds.filter((k) => k.includes('實作'))).toHaveLength(2)
  })

  it('它應該把搬過的文章連到新編號的文章頁，編輯也用新編號', async () => {
    respondWith(moveArticles(BEFORE))
    const n = (await fetchGraphOrDemo()).dto.nodes.find((x) => x.id === 'implementation-25')!
    const linkable = { id: n.id, domainType: n.type, subtype: n.subtype, url: n.url }

    expect(graphNodeLink(linkable)).toMatchObject({ to: { name: 'article-detail', params: { id: 25 } } })
    expect(articleIdOfGraphNode(linkable)).toBe(25)
  })
})
