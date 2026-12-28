import { onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * 文章換過編號，舊網址要換成目前的：API 用哪個編號都查得到，回應的 id 才是目前的。
 * 文章頁與編輯頁共用，routeName 是頁面自己的路由名稱。
 *
 * 用 replace，按上一頁不會停在舊編號又被轉走；查詢參數與 #段落照帶。
 * 等回應時已經換到別篇的情況由呼叫端擋（過期的回應不要呼叫這裡）；換到別頁由這裡擋。
 * 換完之後呼叫端會看到路由的 id 變了，要自己認出「已經是這一篇」，不要再抓一次。
 */
export function useArticleIdRedirect(routeName: 'article-detail' | 'article-editor') {
  const route = useRoute()
  const router = useRouter()

  // 使用者已經按了別頁的連結、那一頁的程式還在下載時，route 還沒變；這時 replace 會把那次換頁蓋掉
  let leaving = false
  const stopWatchingNavigation = router.beforeEach((to) => {
    leaving = to.name !== routeName
  })
  onUnmounted(stopWatchingNavigation)

  return async (requestedId: number, currentId: number): Promise<void> => {
    if (currentId === requestedId || leaving) return
    await router.replace({
      name: routeName,
      params: { id: currentId },
      query: route.query,
      hash: route.hash,
    })
  }
}
