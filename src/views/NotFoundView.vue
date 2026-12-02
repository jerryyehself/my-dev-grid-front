<script setup lang="ts">
// 網址對不到任何路由時的頁面（router 最後一條 /:pathMatch(.*)*）。以前沒有這條，打錯網址
// 只剩頁首頁尾、中間空白，看起來像網站壞了。版面選置中的 C 版（2026-10-04 使用者決定，
// 雛形比較過「跟其他頁同一套表頭」的 A 版）：一眼看得出是錯誤頁，連結離視線近。
//
// 2026-12-02（站主答覆）：拿掉小字「404」（技術用語）；主要動作是實心主按鈕——
// 有站內上一頁就是「回上一頁」，直接打網址或從外站連進來、沒有站內上一頁時改成「回首頁」；
// 下面留一份短的去處清單，每個去處帶一句它是什麼，讓人挑得出該去哪。
//
// 單頁應用的 404 頁 HTTP 狀態碼其實是 200（Cloudflare 對任何路徑都回 index.html），搜尋引擎
// 可能當成正常頁面收錄，所以這頁在的時候加 robots noindex，離開就拿掉。
import { onMounted, onUnmounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'

// 描述照各頁自己的說法寫（router 的 subtitle、導覽列用詞），不另外發明
const LINKS = [
  { to: '/', text: '首頁', desc: '路線、新收錄與知識網路' },
  { to: '/articles', text: '文章', desc: '開發筆記與技術文章' },
  { to: '/projects', text: '實作', desc: '做過的實作' },
  { to: '/graph', text: '圖譜', desc: '文件、技術與實作之間的關係' },
]

const router = useRouter()

// vue-router 的 createWebHistory 在每一筆 history.state 記 back（上一個站內位置）；整頁載入的第一筆
// （直接打網址、從外站連進來、書籤）是 null。這時 router.back() 會離開本站或沒有作用，所以改成回首頁。
// 這裡直接讀 window.history.state，而不是 router.options.history.state：後者在 memory history 永遠是空物件，
// 而且重新整理這頁之後 window.history.state 仍保留 back，判斷不會變。
const canGoBack = typeof window.history.state?.back === 'string'

let robots: HTMLMetaElement | null = null
onMounted(() => {
  robots = document.createElement('meta')
  robots.name = 'robots'
  robots.content = 'noindex'
  document.head.appendChild(robots)
})
onUnmounted(() => robots?.remove())
</script>

<template>
  <div class="w-full flex flex-col items-center text-center py-16 lg:py-24">
    <h1
      class="m-0 font-display font-bold text-(length:--type-display-size) leading-(--type-display-leading) text-(--text-ink-main)"
    >
      找不到這個頁面
    </h1>
    <!-- 文案不說「網址打錯了」：從搜尋結果或別人的連結點進來的人根本沒有打字（模擬讀者審查） -->
    <p class="mt-4 mb-0 text-center text-(length:--type-body-size) leading-(--type-body-leading) text-(--text-ink-body)">
      這個網址沒有對應的頁面，可能是連結有誤，或內容已經移走。
    </p>

    <!-- 這個狀態唯一的主要動作 -->
    <BaseButton v-if="canGoBack" type="button" variant="solid" class="mt-6" @click="router.back()">回上一頁</BaseButton>
    <BaseButton v-else to="/" variant="solid" class="mt-6">回首頁</BaseButton>

    <nav aria-labelledby="not-found-links" class="mt-10 w-full max-w-[420px] text-left">
      <p id="not-found-links" class="m-0 mb-1.5 text-left text-(length:--type-label-size) leading-(--type-label-leading) tracking-[0.05em] text-(--text-ink-muted)">
        可以從這裡繼續
      </p>
      <!-- 沿用站上「分隔線、不要卡片」的做法；每列至少 56px 高，手機好點 -->
      <ul class="m-0 list-none border-b border-(--border-shelf) p-0">
        <li v-for="l in LINKS" :key="l.to" class="border-t border-(--border-shelf)">
          <RouterLink
            :to="l.to"
            class="flex min-h-14 items-center gap-3 px-1 py-1.5 text-(--text-ink-main) hover:bg-(--bg-folder)/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--text-accent)"
          >
            <span class="min-w-[3.2em] text-(length:--type-body-size) font-bold">{{ l.text }}</span>
            <span class="flex-1 text-(length:--type-caption-size) leading-(--type-caption-leading) text-(--text-ink-muted)">{{ l.desc }}</span>
            <span aria-hidden="true" class="text-(--text-accent)">→</span>
          </RouterLink>
        </li>
      </ul>
    </nav>
  </div>
</template>
