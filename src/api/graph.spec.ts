import { describe, it, expect, vi, beforeEach } from 'vitest'
import { dropUnlinkedDeprecatedTechniques, fetchGraphOrDemo, type GraphDto, type GraphNodeDto } from './graph'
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
