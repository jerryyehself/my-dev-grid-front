import { otherArticleId } from '@/data/articleIds'
import type { GraphDto, GraphEdgeDto } from './graph'

// 測試共用：把圖譜資料裡的文章改成搬到 implementations 之後 API 會回的樣子。正式程式不用。

const idNumber = (nodeId: string) => Number(nodeId.split('-')[1])

/** 搬移之後的節點 id；不在編號對照裡的文章（本機資料）給一個不會撞號的新編號 */
export function movedNodeId(nodeId: string): string {
  const id = idNumber(nodeId)
  const other = otherArticleId(id)
  return `implementation-${other !== null && other > id ? other : id + 1000}`
}

/**
 * 模擬搬移：文章節點變成 implementation＋work、排到最後面，連到文章的邊換成新述詞與後端實際存的方向
 * （技術、引用的文件是主詞）。only 只搬列出的節點，模擬搬到一半。
 */
export function moveArticles(dto: GraphDto, only?: string[]): GraphDto {
  const moved = new Set(
    dto.nodes
      .filter((n) => n.type === 'documentation' && n.subtype === 'post' && (!only || only.includes(n.id)))
      .map((n) => n.id),
  )
  const idOf = (id: string) => (moved.has(id) ? movedNodeId(id) : id)
  const moveEdge = (e: GraphEdgeDto): GraphEdgeDto => {
    const source = idOf(e.source)
    const target = idOf(e.target)
    const change = (predicate: string, swap: boolean) => ({
      ...e,
      source: swap ? target : source,
      target: swap ? source : target,
      predicate,
      label: predicate,
    })
    if (!moved.has(e.source)) return { ...e, source, target }
    if (e.predicate === 'about') return change('techniqueDiscussedBy', true)
    if (e.predicate === 'aboutProject') return change('discussesProject', false)
    if (e.predicate === 'references')
      return moved.has(e.target) ? change('referencesWork', false) : change('documentReferencedBy', true)
    return { ...e, source, target }
  }
  return {
    ...dto,
    nodes: [
      ...dto.nodes.filter((n) => !moved.has(n.id)),
      ...dto.nodes
        .filter((n) => moved.has(n.id))
        .map((n) => ({ ...n, id: movedNodeId(n.id), type: 'implementation' as const, subtype: 'work' })),
    ],
    edges: dto.edges.map(moveEdge),
  }
}

/** 把結果裡搬過的節點 id 換回舊的，才能跟搬移之前的結果直接比對 */
export function withOriginalIds<T>(value: T, original: GraphDto): T {
  let json = JSON.stringify(value)
  for (const n of original.nodes)
    if (n.type === 'documentation' && n.subtype === 'post')
      json = json.replaceAll(`"${movedNodeId(n.id)}"`, `"${n.id}"`)
  return JSON.parse(json) as T
}
