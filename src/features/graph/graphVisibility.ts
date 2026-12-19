import type { GraphDto } from '@/api/graph'

/**
 * /graph 要不要顯示未公開的文件節點（active 為 false 的 documentation，沒登入時標題是「未公開」）。
 * 2026-12 站主在 summary#708 決定先不發布、先把它們藏起來：false＝藏起來。
 * 之後要公開，把這個值改回 true 就行，不用動別的地方。
 * 只影響 /graph（2D、3D、路徑查詢的節點清單）；首頁的圖有自己的篩法，後端 API 也不變。
 */
export const SHOW_UNPUBLISHED_ON_GRAPH = false

/**
 * 跟首頁圖（homeGraphMap.ts）同一個判斷：只有「文件，而且 active 明確是 false」才算未公開。
 * 沒有 active 欄位（2026-10 以前的示範資料快照、舊後端）無從判斷，當作公開，不然示範資料的文件會全部消失。
 */
export function isUnpublishedNode(n: { type: string; active?: boolean }): boolean {
  return n.type === 'documentation' && n.active === false
}

/**
 * 依 SHOW_UNPUBLISHED_ON_GRAPH 把未公開的文件節點與連到它們的邊拿掉，回傳新的 dto。
 * 只拿掉未公開節點本身與它的邊：只因為鄰居被藏起來而變成沒有任何連線的已公開節點照樣留著，不連鎖隱藏。
 * 開關打開時原樣回傳同一個物件。第二個參數只給測試驗證開關兩種狀態用，正式程式不傳。
 */
export function hideUnpublishedNodes(dto: GraphDto, show = SHOW_UNPUBLISHED_ON_GRAPH): GraphDto {
  if (show) return dto
  const hidden = new Set(dto.nodes.filter(isUnpublishedNode).map((n) => n.id))
  if (hidden.size === 0) return dto
  return {
    ...dto,
    nodes: dto.nodes.filter((n) => !hidden.has(n.id)),
    edges: dto.edges.filter((e) => !hidden.has(e.source) && !hidden.has(e.target)),
  }
}
