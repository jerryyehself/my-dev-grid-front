import type { GraphNodeType } from '@/api/graph'

// 三大類的小圖示（24×24 的線條路徑）：文件是一張摺角的紙、技術是一對角括號、實作是一個視窗。
// 首頁的行為模式圖（畫在色圓裡）和同心圓圖下面的類別說明（單獨的線條圖示）用同一組，
// 讀者在兩個地方看到的是同一個記號。/graph 的圖例不用這組，維持色點。
export const KIND_GLYPH: Record<GraphNodeType, string> = {
  documentation: 'M7 4h7l4 4v12H7z M14 4v4h4 M9.6 12h5.8 M9.6 15.5h5.8',
  technique: 'M9 7l-4.5 5L9 17 M15 7l4.5 5-4.5 5',
  implementation: 'M4.5 6h15v12h-15z M4.5 9.5h15 M7 7.8h.01 M9.2 7.8h.01',
}

/** 圖示路徑的原始邊長（viewBox 0 0 24 24） */
export const KIND_GLYPH_BOX = 24
