import { reactive } from 'vue'

// 換頁之間要帶著走的兩件事，只放在記憶體裡（重新整理就沒了）。

/** 清單的篩選條件：看完單一技術回到清單時保留 */
export const listFilters = reactive({
  status: 'all' as 'all' | 'on' | 'off',
  classNumber: '',
  query: '',
})

let pendingNotice: string | null = null

/** 寫入成功後要在下一頁顯示的一句話 */
export function leaveNotice(text: string) {
  pendingNotice = text
}

/** 拿走那句話：只顯示一次 */
export function takeNotice(): string | null {
  const notice = pendingNotice
  pendingNotice = null
  return notice
}
