// 文章的新舊編號對照。文章從 documentations 搬到 implementations 時換了編號：舊編號 12–22 固定變成
// 23–33（加 11），兩段不重疊，所以一個編號只對得到一篇文章。整個前端只有這一份對照，要換算都用這裡的函式。
// 搬移之後才新增的文章只有一個編號，不在對照裡。
//
// 只看編號、不看是不是文章：同一個數字在別的資料表可能是專案或官方文件（例如 14 也是一個專案的 id），
// 呼叫端要先確定手上的編號是文章的。

const FIRST_OLD_ID = 12
const LAST_OLD_ID = 22
const ID_OFFSET = 11

const isOldId = (id: number) => Number.isInteger(id) && id >= FIRST_OLD_ID && id <= LAST_OLD_ID

/** 新編號 → 舊編號（23 → 12）；不是搬過的新編號就回 null */
export function oldArticleId(id: number): number | null {
  const old = id - ID_OFFSET
  return isOldId(old) ? old : null
}

/** 這篇文章的另一個編號，兩個方向都換（12 → 23、23 → 12）；只有一個編號的文章回 null */
export function otherArticleId(id: number): number | null {
  return isOldId(id) ? id + ID_OFFSET : oldArticleId(id)
}
