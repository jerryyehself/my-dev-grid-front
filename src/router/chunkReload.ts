// 分頁開著的期間網站更新過：舊的頁面檔案已經不在（伺服器改回 index.html），點到還沒載入過的頁面時
// 檔案載不到，換頁就沒有反應。這裡改成重新載入一次、直接開到要去的網址，拿到的就是新版。
//
// - 判斷：Vite 在動態載入失敗時送出 vite:preloadError（https://vite.dev/guide/build#load-error-handling），
//   記下那個錯誤；router.onError 收到同一個錯誤才處理，這裡才知道使用者要去哪一頁。其他錯誤不管。
// - 不會一直重新載入：重新載入前在 sessionStorage 記一筆，下一次換頁成功才清掉。還有那一筆時又載不到，
//   代表重新載入沒有用，只顯示訊息。
// - 重新載入前先確認連得上網站，連不上就留在原本的頁面，不要換成瀏覽器的斷線畫面。
// - 有還沒儲存的內容時不重新載入，請使用者先儲存（useUnsavedChanges）。
import { START_LOCATION, type Router } from 'vue-router'
import { hasUnsavedChanges } from '@/composables/useUnsavedChanges'
import { useAuthStore } from '@/stores/useAuthStore'

const RELOADED_KEY = 'mdg_chunk_reload'
const REACH_TIMEOUT_MS = 5000

export const CHUNK_ERROR_TITLE = '要開的頁面暫時載不到'
export const CHUNK_ERROR_RETRY = '過一會兒再試一次。'
export const CHUNK_ERROR_UNSAVED = '要重新載入網站才打得開，但這裡有還沒儲存的內容。先儲存，再開一次。'

/** 儲存空間不能用時當成已經重新載入過：記不住次數就不自動重新載入 */
function hasReloaded(): boolean {
  try {
    return window.sessionStorage.getItem(RELOADED_KEY) !== null
  } catch {
    return true
  }
}

function rememberReload(): boolean {
  try {
    window.sessionStorage.setItem(RELOADED_KEY, '1')
    return true
  } catch {
    return false
  }
}

function forgetReload() {
  try {
    window.sessionStorage.removeItem(RELOADED_KEY)
  } catch {
    // 儲存空間不能用時本來就沒有記
  }
}

async function canReach(url: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(REACH_TIMEOUT_MS)
    return (await fetch(url, { method: 'HEAD', cache: 'no-store', signal })).ok
  } catch {
    return false
  }
}

type PageLoader = Pick<Location, 'assign' | 'replace' | 'reload'>

/** 要在 app.use(router) 之前呼叫，第一次換頁才接得到。page 只有測試會傳 */
export function installChunkReload(router: Router, page: PageLoader = window.location): void {
  const chunkErrors = new WeakSet<Error>()
  window.addEventListener('vite:preloadError', (event) => chunkErrors.add(event.payload))

  // 這次換頁是上一頁／下一頁時走了幾步，其他換頁是 0。被守衛轉去別頁的不算：router 不會把網址退回來
  let popped: { path: string; steps: number } | null = null
  let steps = 0
  let navigation = 0
  router.options.history.listen((path, from, info) => {
    popped = { path, steps: info.delta }
  })
  router.beforeEach((to) => {
    navigation += 1
    steps = popped && router.resolve(popped.path).fullPath === to.fullPath ? popped.steps : 0
    popped = null
  })

  const showError = (text: string) =>
    useAuthStore().setNotice({ tone: 'error', title: CHUNK_ERROR_TITLE, text })

  router.afterEach((to, from, failure) => {
    if (failure) return
    forgetReload()
    const auth = useAuthStore()
    if (auth.notice?.title === CHUNK_ERROR_TITLE) auth.setNotice(null)
  })

  router.onError(async (error, to, from) => {
    // 有登記 onError 之後 router 就不再自己印錯誤
    console.error(error)
    if (!chunkErrors.has(error)) return

    const failed = navigation
    const back = steps
    // 上一頁／下一頁失敗時 router 會把網址退回原本那一頁，等它退完才能再走過去
    const returned =
      back === 0
        ? null
        : new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    const url = new URL(router.resolve(to).href, window.location.href)
    const reachable = !hasReloaded() && (await canReach(url.href))
    await returned
    // 等的時候使用者又去了別頁，以那一次為準
    if (failed !== navigation) return

    if (!reachable) return showError(CHUNK_ERROR_RETRY)
    if (hasUnsavedChanges()) return showError(CHUNK_ERROR_UNSAVED)
    if (!rememberReload()) return showError(CHUNK_ERROR_RETRY)

    if (back !== 0) {
      // 走到那一筆瀏覽紀錄再重新載入，上一頁／下一頁的順序才不會變。
      // 這時不讓 router 跟著換頁：它會再載入失敗一次，把網址退回來、蓋掉重新載入
      router.listening = false
      window.addEventListener('popstate', () => page.reload(), { once: true })
      window.history.go(back)
    } else if (url.pathname + url.search === window.location.pathname + window.location.search) {
      // 開網站的第一頁就載不到：網址已經是那一頁，assign 遇到只有 #段落 的網址不會重新載入
      page.reload()
    } else if (from === START_LOCATION) {
      page.replace(url.href)
    } else {
      page.assign(url.href)
    }
  })
}
