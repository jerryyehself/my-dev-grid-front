// 全站共用的訪客文字：導覽列、頁尾，以及兩個以上元件都會出現的載入／錯誤／空狀態句子。
//
// 規則：
// - src/copy/ 底下的檔案除了型別以外不 import 任何東西，避免循環依賴（元件、router、
//   siteMeta 都可以 import 這裡，這裡不能反過來 import 它們）。
// - 只放「全站共用」的文字。只有一個元件用到的文字留在那個元件裡；頁面標題與副標在
//   src/router/index.ts 的 meta，站名在 src/siteMeta.ts。
// - 改這裡的文字之前先讀 .claude/skills/copy-language/SKILL.md。

/** 導覽列項目的文字（順序與路徑在 TheNavbar.vue） */
export const NAV_LABELS = {
  home: 'HOME',
  articles: 'ARTICLES',
  projects: 'PROJECTS',
  graph: 'GRAPH',
  about: 'ABOUT',
} as const

/** 導覽列各項的中文名（手機選單中英並列用，例如「ARTICLES 文章」）；同一個目的地全站只用一個中文名，「實作」照 copy-language 的定案 */
export const NAV_LABELS_ZH = {
  home: '首頁',
  articles: '文章',
  projects: '實作',
  graph: '圖譜',
  about: '關於',
} as const

/** 主題切換：明亮模式＝淺色、暗黑模式＝深色 */
export const THEME_TOGGLE_LABEL = '顯示模式'
export const THEME_LIGHT_ON_TEXT = '明亮模式'
export const THEME_LIGHT_OFF_TEXT = '暗黑模式'

/** 手機版導覽選單按鈕的 aria-label */
export const NAV_MENU_ARIA_LABEL = '開啟導覽選單'
export const NAV_MENU_CLOSE_ARIA_LABEL = '關閉導覽選單'

/** 頁尾 */
export const FOOTER_TEXT = '© 2026 Jerry Yeh'

/** 載入中 */
export const LOADING_TEXT = '載入中…'
export const LOADING_GRAPH_TEXT = '圖譜載入中…'
export const LOADING_PROJECTS_TEXT = '實作載入中…'

/** 文章清單載入失敗（訪客頁與文章管理頁共用） */
export const ARTICLES_LOAD_FAILED_TEXT = '文章清單載入失敗，重新整理再試一次。'

/**
 * 空狀態（2026-12-02 起，站主選定：面板裡明寫 0；空不是錯誤，不用紅色與驚嘆號）。
 * 篩選後沒有符合的實作見 PROJECTS_NO_MATCH_TEXT；用詞：PROJECTS 一律是「實作」。
 */
export const PROJECTS_EMPTY_LABEL = '已收錄的實作'
export const PROJECTS_EMPTY_HINT = '目前沒有可顯示的實作。'
export const PROJECTS_NO_MATCH_TEXT = '沒有符合以下篩選條件的實作：'
export const PROJECTS_CLEAR_FILTERS_TEXT = '清除全部篩選'
export const ARTICLES_EMPTY_LABEL = '已發布的文章'
export const ARTICLES_EMPTY_HINT = '文章發布後會依月份排在這裡。'
export const ARTICLES_EMPTY_LINK_TEXT = '先看實作 →'

/**
 * 署名：關於頁、文章清單的頁面標題下面、每篇文章的結尾，三處都用這一句。
 * 改字只改這裡。
 */
export const BYLINE = '由 Claude 撰寫，Jerry Yeh 發想並審定'
