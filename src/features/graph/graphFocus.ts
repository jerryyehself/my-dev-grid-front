import type { GraphNodeDto } from '@/api/graph'
import { articleIdOfGraphNode } from '@/components/graphNodeLink'
import { otherArticleId } from '@/data/articleIds'

/**
 * /graph?focus=<節點 id> 指的是圖上哪一個節點，找不到時回 null。
 * 先找完全相同的 id。文章搬過家，節點 id 從 documentation-12 變成 implementation-23，舊連結跟新連結都要能用：
 * 找不到時換成另一個編號再找一次，而且只認文章，數字剛好對上的專案或官方文件不算。
 */
export function resolveFocusNodeId(nodes: GraphNodeDto[], focus: string): string | null {
  if (nodes.some((n) => n.id === focus)) return focus
  const [, type, id] = /^(documentation|implementation)-([1-9]\d*)$/.exec(focus) ?? []
  const otherId = id ? otherArticleId(Number(id)) : null
  if (otherId === null) return null
  const otherNodeId = `${type === 'documentation' ? 'implementation' : 'documentation'}-${otherId}`
  const node = nodes.find((n) => n.id === otherNodeId)
  return node && articleIdOfGraphNode({ ...node, domainType: node.type }) !== null ? node.id : null
}
