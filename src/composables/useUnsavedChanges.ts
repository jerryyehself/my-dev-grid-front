import { onScopeDispose } from 'vue'

// 目前畫面上有表單的元件各登記一支「有沒有還沒儲存的內容」。整頁重新載入之前先問 hasUnsavedChanges()，
// 有就不能重新載入（見 router/chunkReload.ts）。新增有表單的頁面時也要登記。
const checks = new Set<() => boolean>()

/** 登記到元件卸載為止。送出中也算還沒儲存：結果還不知道，失敗時內容要留著 */
export function useUnsavedChanges(isUnsaved: () => boolean): void {
  checks.add(isUnsaved)
  onScopeDispose(() => checks.delete(isUnsaved))
}

export function hasUnsavedChanges(): boolean {
  return [...checks].some((isUnsaved) => isUnsaved())
}
