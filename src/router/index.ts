// src/router/index.ts
import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'
import { BYLINE } from '@/copy/common'
import { installChunkReload } from './chunkReload'
import { recordNavigation } from './navigationCount'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/features/auth/LoginView.vue'),
      meta: {
        tag: 'Login',
        title: '登入',
        subtitle: 'Google／LINE 帳號',
        hideHeader: true,
      },
    },
    {
      // 後端 TokenSocialAuthController 登入成功後導回這裡（token 放在
      // URL fragment）。不需要 meta.tag 這類頁面裝飾——使用者只會在這裡
      // 停留幾百毫秒，掛載完就被導走。
      path: '/auth/callback',
      name: 'auth-callback',
      component: () => import('@/features/auth/AuthCallbackView.vue'),
      meta: { hideHeader: true },
    },
    {
      path: '/',
      name: 'home',
      component: () => import('@/features/home/HomeView.vue'),
      meta: {
        tag: 'Home',
        title: 'IN / ARCHIVE',
        // 首頁沒有 kicker 也沒有副標：主題句就是 H1，由 HomeView 自己畫，
        // 通用表頭不再畫一次。title 仍留著給分頁標題與捲動追蹤列用
        hideHeader: true,
      },
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('@/features/about/AboutView.vue'),
      meta: {
        tag: 'About',
        title: '關於',
        subtitle: '文章、技術與實作的目錄，條目之間以雙向關係連結',
        // About 頁自己畫了頁首（名字、職涯句、按鈕與線稿），跟 MainLayout 的通用表頭是同一件事，
        // 兩個都顯示會重複，所以這頁把通用表頭關掉，只留捲動追蹤列用同一組文字
        hideHeader: true,
        // 內容欄寬度與上下留白由頁面自己決定（1120 寬、頁首上留白 64），不套 MainLayout 的欄寬與
        // .global-page-wrapper 的文件排版預設值。只有這頁需要，其他 hideHeader 頁面仍要上留白
        fullBleed: true,
      },
    },
    {
      path: '/projects',
      name: 'projects',
      component: () => import('@/features/projects/ProjectsView.vue'),
      meta: {
        tag: 'Projects',
        title: 'Production Artifacts',
      },
    },
    {
      // 後台入口：寫入相關的頁面（文章管理、本體論編輯）原本散在各頁的 AuthOnly 按鈕後面，
      // 沒有一個地方能一次看到全部。這頁只放連結與計數，不自己做任何寫入。
      path: '/admin',
      name: 'admin',
      component: () => import('@/features/admin/AdminView.vue'),
      meta: {
        tag: 'Admin',
        title: '管理',
        subtitle: '文章、分類與述詞的編輯入口',
        // 這頁自己畫表頭，跟文章管理頁同一個理由
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/admin/techniques',
      name: 'technique-list',
      component: () => import('@/features/techniques/TechniqueListView.vue'),
      meta: {
        tag: 'Techniques',
        title: '技術一覽',
        requiresAuth: true,
        hideHeader: true,
      },
    },
    {
      path: '/admin/techniques/:id',
      name: 'technique-detail',
      component: () => import('@/features/techniques/TechniqueDetailView.vue'),
      meta: {
        tag: 'Technique',
        title: '技術',
        requiresAuth: true,
        hideHeader: true,
      },
    },
    {
      path: '/admin/techniques/:id/merge',
      name: 'technique-merge',
      component: () => import('@/features/techniques/TechniqueMergeView.vue'),
      meta: {
        tag: 'Merge',
        title: '合併技術',
        requiresAuth: true,
        hideHeader: true,
      },
    },
    {
      path: '/articles',
      name: 'articles',
      component: () => import('@/features/articles/ArticlesView.vue'),
      meta: {
        tag: 'Articles',
        title: 'Articles',
        // 標題下面那一行是文章署名，不是頁面說明；放在副標的位置，才會貼在標題正下方
        subtitle: BYLINE,
      },
    },
    {
      // 放在 /articles/:id 前面:vue-router 的靜態片段本來就排在動態片段之前，
      // 順序不影響比對結果，但排在前面才讀得出「manage 不是某篇文章的 id」
      path: '/articles/manage',
      name: 'article-manage',
      component: () => import('@/features/articles/ArticleManageView.vue'),
      meta: {
        tag: 'Manage Articles',
        title: '文章管理',
        subtitle: '文章清單與草稿狀態',
        // 這頁自己畫了表頭與動作列，通用表頭會把同一組標題再顯示一次
        hideHeader: true,
        // 會看到草稿狀態、連去編輯頁——D-56 token 模式上線後才有意義擋，
        // 之前沒有登入機制，這條路由本來就沒有真的被保護過。
        requiresAuth: true,
      },
    },
    {
      // 從文章來源 repo 匯入。排在 /articles/:id 前面，理由同 /articles/manage。
      // 跟文章管理頁一樣自己畫表頭，要登入（後端兩支 API 也都要登入）。
      path: '/articles/import',
      name: 'article-import',
      component: () => import('@/features/article-import/ArticleImportView.vue'),
      meta: {
        tag: 'Import Articles',
        title: '匯入文章',
        subtitle: '從文章來源匯入',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      // 排在 /articles/:id 前面，跟 /articles/manage 同一個理由：靜態片段
      // 本來就排在動態片段之前，但排在前面才讀得出「new 不是某篇文章的 id」。
      // 跟編輯頁共用同一個元件（ArticleEditorView 用 route.params.id 有沒有
      // 值判斷新增／編輯），比照 /ontology/scopes/new 已經在用的模式。
      path: '/articles/new',
      name: 'article-new',
      component: () => import('@/features/articles/ArticleEditorView.vue'),
      meta: {
        tag: 'Article Editor',
        title: '新增文章',
        subtitle: '內文用 Markdown',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/articles/:id',
      name: 'article-detail',
      component: () => import('@/features/articles/ArticleDetailView.vue'),
      meta: {
        // title 留空：載入後 ArticleDetailView 用 siteMeta.ts 的 pageTitleOverride 換成真正的文章標題
        // （不直接改這裡的 meta，原因見 siteMeta.ts）。以前寫「Article Detail」當佔位，載入前會在分頁
        // 標題跟捲動追蹤列閃一下；留空時分頁標題退回站名。tag 是固定值，直接寫在這
        tag: 'ARTICLES',
        title: '',
        hideHeader: true,
        // 註腳邊注要在正文右邊留一欄（≥1240px 時再加左欄目錄），全站預設的 1120px 放不下，欄寬的算法見 ArticleDetailView
        contentWidth: '1216px',
      },
    },
    {
      path: '/articles/:id/edit',
      name: 'article-editor',
      component: () => import('@/features/articles/ArticleEditorView.vue'),
      meta: {
        tag: 'Article Editor',
        title: '編輯文章',
        subtitle: '內文用 Markdown，腳註用 [^n] 標記',
        // 編輯頁自己畫了表頭與動作列，通用表頭會把同一組標題再顯示一次
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      // 本體論詳情頁（規格「本體論編輯規格」第 4 步）。前綴 `/ontology` 是這次新開的，
      // 站上其他路由都是單層（/articles、/projects、/graph），沒有前綴慣例可循——
      // 分成兩層是因為本體論後面還會長出清單與編輯頁（規格第 6、8 步），
      // 現在不分層之後就得把三種頁面平鋪在根目錄。
      //
      // 一覽是規格第 6 步補上的。在它之前，詳情頁只能用網址直接開，站上沒有任何
      // 連結指進來——那是規格的順序（先詳情後清單），現在入口補上了。
      //
      // 本體論的讀取頁（一覽、詳情）也掛 requiresAuth（2026-11-13 決定）：這些是
      // 管理用的頁面，唯一入口是 /admin，不是給訪客看的。後端讀取 API 仍是公開的
      // （圖譜頁要用），這裡只擋前端頁面。
      path: '/ontology/scopes',
      name: 'ontology-scopes',
      component: () => import('@/features/ontology/OntologyScopesView.vue'),
      meta: {
        tag: 'Ontology',
        title: '分類一覽',
        subtitle: '頂層分類與其子分類',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      // 排在 `/ontology/scopes/:id` 前面。跟上面 `/articles/manage` 那條註解是同一個
      // 理由：靜態片段本來就排在動態片段之前，順序不影響比對結果，但排在前面才
      // 讀得出「new 不是某個分類的 id」。
      path: '/ontology/scopes/new',
      name: 'ontology-scope-new',
      component: () => import('@/features/ontology/OntologyScopeEditView.vue'),
      meta: {
        tag: 'Ontology',
        title: '新增分類',
        subtitle: '選一個頂層分類當父層',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/ontology/scopes/:id',
      name: 'ontology-scope',
      component: () => import('@/features/ontology/OntologyScopeDetailView.vue'),
      meta: {
        tag: 'Ontology',
        title: '分類詳情',
        subtitle: '子類、兄弟、述詞定義與實體計數',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/ontology/scopes/:id/edit',
      name: 'ontology-scope-edit',
      component: () => import('@/features/ontology/OntologyScopeEditView.vue'),
      meta: {
        tag: 'Ontology',
        title: '編輯分類',
        subtitle: '父類、子類號、名稱與說明',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/ontology/relations',
      name: 'ontology-relations',
      component: () => import('@/features/ontology/OntologyRelationsView.vue'),
      meta: {
        tag: 'Ontology',
        title: '述詞一覽',
        subtitle: '主詞、述詞與受詞，成對可逆',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      // 排在 `/ontology/relations/:id` 前面，跟 `/ontology/scopes/new` 同一個理由：
      // 靜態片段本來就排在動態片段之前，排在前面才讀得出「new 不是某個述詞的 id」。
      path: '/ontology/relations/new',
      name: 'ontology-relation-new',
      component: () => import('@/features/ontology/OntologyRelationEditView.vue'),
      meta: {
        tag: 'Ontology',
        title: '新增述詞',
        subtitle: '主詞、受詞與述詞名稱',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/ontology/relations/:id',
      name: 'ontology-relation',
      component: () => import('@/features/ontology/OntologyRelationDetailView.vue'),
      meta: {
        tag: 'Ontology',
        title: '述詞詳情',
        subtitle: '使用這個述詞的邊，以及它為什麼被鎖定',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/ontology/relations/:id/edit',
      name: 'ontology-relation-edit',
      component: () => import('@/features/ontology/OntologyRelationEditView.vue'),
      meta: {
        tag: 'Ontology',
        title: '編輯述詞',
        subtitle: '被引用後主詞、受詞與名稱會鎖定',
        hideHeader: true,
        requiresAuth: true,
      },
    },
    {
      path: '/graph',
      name: 'graph',
      component: () => import('@/features/graph/GraphView.vue'),
      meta: {
        tag: 'Knowledge Graph',
        title: '知識圖譜',
        subtitle: '文件、技術與實作之間的關係',
      },
    },
    // 兜底：上面都對不到的網址。一定要放最後（vue-router 依排序權重比對，這條權重最低）
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: {
        // title 給瀏覽器分頁標題；頁面自己畫置中的大標題，通用表頭關掉免得重複
        title: '找不到這個頁面',
        hideHeader: true,
      },
    },
  ],
})

// 網站更新後，舊分頁載不到頁面檔案時重新載入一次。要排在下面的登入守衛前面：守衛會等換發，
// 排在後面的話，換頁開始了一陣子才記得到
installChunkReload(router)

// Token 是記憶體狀態，整頁重新整理後要等 restore()（用 refresh cookie 換回
// 登入狀態，main.ts 開機時就開始跑）做完才知道有沒有登入——requiresAuth 的頁面
// 先 await 它，不然重新整理 /admin 會在換回來之前就被導去 /login。不需要登入的
// 頁面不等，照常立刻顯示。這裡只做「有沒有 token」的前端層級檢查——真正的權限
// 判斷永遠在後端 Policy（見 app/Policies），這道 guard 只是不讓使用者先看到一個
// 註定會 401 的頁面。
router.beforeEach(async (to) => {
  // OAuth 登入失敗時，後端（TokenSocialAuthController）導回 `/?auth_error=not_authorized`。
  // 以前前端沒接，畫面什麼都沒變，只有網址多一串（2026-10-03 使用者回報）。統一轉去登入頁，
  // 由登入頁說明原因
  if (typeof to.query.auth_error === 'string' && to.name !== 'login') {
    return { name: 'login', query: { auth_error: to.query.auth_error } }
  }
  if (to.meta.requiresAuth) {
    const auth = useAuthStore()
    await auth.restore()
    if (!auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
  }
})

// 記下導航次數，首頁分得出「整頁載入的第一個頁面」跟「站內換頁過來」（見 navigationCount.ts）
router.afterEach(recordNavigation)

export default router
