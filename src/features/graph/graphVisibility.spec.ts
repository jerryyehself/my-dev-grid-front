import { describe, expect, it } from 'vitest'
import type { GraphDto, GraphNodeDto } from '@/api/graph'
import { SHOW_UNPUBLISHED_ON_GRAPH, hideUnpublishedNodes, isUnpublishedNode } from './graphVisibility'

const node = (id: string, type: GraphNodeDto['type'], extra: Partial<GraphNodeDto> = {}): GraphNodeDto => ({
  id,
  type,
  label: id,
  created_at: null,
  ...extra,
})
const edge = (source: string, target: string) => ({
  source,
  target,
  predicate: 'about',
  label: null,
  relation_id: 1,
})

// 一篇未公開文件連到技術 php 與已公開文件 doc-ok；doc-ok 也連到 php；tech-lonely 只連到未公開文件
const build = (): GraphDto => ({
  nodes: [
    node('documentation-draft', 'documentation', { active: false, subtype: null, label: '未公開' }),
    node('documentation-ok', 'documentation', { active: true, subtype: 'post' }),
    node('technique-php', 'technique', { active: true }),
    node('technique-lonely', 'technique', { active: true }),
  ],
  edges: [
    edge('documentation-draft', 'technique-php'),
    edge('documentation-draft', 'technique-lonely'),
    edge('documentation-ok', 'technique-php'),
  ],
})

describe('SHOW_UNPUBLISHED_ON_GRAPH', () => {
  it('它應該目前是 false（站主決定先藏起來）', () => {
    expect(SHOW_UNPUBLISHED_ON_GRAPH).toBe(false)
  })
})

describe('hideUnpublishedNodes', () => {
  it('它應該拿掉未公開的文件節點與連到它的所有邊', () => {
    const out = hideUnpublishedNodes(build())

    expect(out.nodes.map((n) => n.id)).not.toContain('documentation-draft')
    expect(out.edges.some((e) => e.source === 'documentation-draft' || e.target === 'documentation-draft')).toBe(false)
    expect(out.edges).toEqual([edge('documentation-ok', 'technique-php')])
  })

  it('它應該留下跟未公開節點相連的已公開節點，包含因此沒有任何連線的那個', () => {
    const out = hideUnpublishedNodes(build())

    expect(out.nodes.map((n) => n.id)).toEqual(['documentation-ok', 'technique-php', 'technique-lonely'])
  })

  it('它應該在沒有未公開節點時原樣回傳', () => {
    const dto = build()
    dto.nodes = dto.nodes.filter((n) => n.active !== false)
    dto.edges = dto.edges.filter((e) => e.source !== 'documentation-draft')

    expect(hideUnpublishedNodes(dto)).toBe(dto)
  })

  it('它應該在開關打開時原樣回傳（改回 true 就恢復顯示）', () => {
    const dto = build()

    expect(hideUnpublishedNodes(dto, true)).toBe(dto)
    expect(hideUnpublishedNodes(dto, false).nodes).toHaveLength(3)
  })

  it('它應該不改動傳進來的資料，也不丟掉 layout 等其他欄位', () => {
    const dto = { ...build(), layout: null }
    const out = hideUnpublishedNodes(dto)

    expect(dto.nodes).toHaveLength(4)
    expect(dto.edges).toHaveLength(3)
    expect(out.layout).toBeNull()
  })
})

describe('isUnpublishedNode', () => {
  it.each([
    { name: '未公開的文件', n: { type: 'documentation', active: false }, expected: true },
    { name: '已公開的文件', n: { type: 'documentation', active: true }, expected: false },
    { name: '沒有 active 欄位的文件（舊快照）', n: { type: 'documentation' }, expected: false },
    {
      name: 'active 是 false 的技術（不會發生，但不能被當成文件藏掉）',
      n: { type: 'technique', active: false },
      expected: false,
    },
    { name: '實作', n: { type: 'implementation', active: true }, expected: false },
  ])('它應該判斷$name', ({ n, expected }) => {
    expect(isUnpublishedNode(n)).toBe(expected)
  })
})
