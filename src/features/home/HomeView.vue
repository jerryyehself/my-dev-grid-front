<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { fetchGraphOrDemo, type GraphDto } from '@/api/graph'
import HomeBehaviorPanel from './HomeBehaviorPanel.vue'
import HomeNewEntries from './HomeNewEntries.vue'
import KnowledgeGraphPanel from './KnowledgeGraphPanel.vue'

// 首頁。由上往下：主題句（H1）、最新收錄、知識網路（同心圓）、行為模式（同一種路徑出現在多篇文章裡）。
// 圖譜資料在這裡取一次，同心圓跟行為模式共用同一份。
// 頁底不放「全部實作／全部文章」連結：導覽列已經有 ARTICLES、PROJECTS（站主 12-08）。
const loading = ref(true)
const loadError = ref<string | null>(null)
const dto = shallowRef<GraphDto | null>(null)

onMounted(async () => {
  // fetchGraphOrDemo() 正常打真的 API；載入失敗時才退回存好的資料快照，並回報 loadError
  const { dto: data, loadError: error } = await fetchGraphOrDemo()
  loadError.value = error
  dto.value = data
  loading.value = false
})

// 兩個區塊的 H2：跟 H1 同一套展示字，28px／手機 24px（首頁預覽第 5 版）。
// font-bold、block 要寫明：全站 .global-page-wrapper h2 預設是 800 字重、flex 排版
const SECTION_TITLE =
  'block m-0 mb-4 font-display font-bold break-keep tracking-[0.01em] text-[28px] leading-9 max-sm:text-2xl max-sm:leading-8 text-(--text-ink-main)'
</script>

<template>
  <main class="flex flex-col gap-3 sm:gap-4">
    <!-- 主題句就是 H1（沒有 kicker、沒有副標）。用展示字 --font-display（Cactus Classical Serif，後備 Noto Serif TC 700）。
         手機 36px 一行放不下 18 個字，用 <wbr> 加 break-keep 讓斷行只會落在 6／6／6 三段之間，不會把「工程師」拆開。
         Chromium 算可及名稱時會把 <wbr> 當成空白（實測名稱變成「一位圖資背景 後端工程師的 工作心智模式」，
         報讀器可能念成三段），所以用 aria-label 明寫整句 -->
    <!-- 導覽列底到 H1：桌機 40（MainLayout 的 hideHeader 已留 32，這裡補 8）、手機 24（已留 24）；
         H1 到下一塊：桌機 40、手機 24。flex 的 gap 另外算，所以 mb 要扣掉 gap -->
    <h1
      aria-label="一位圖資背景後端工程師的工作心智模式"
      class="font-display break-keep !font-bold text-(--text-ink-main) text-(length:--type-display-size) leading-(--type-display-leading) sm:mt-2 mb-3 sm:mb-6"
    >
      一位圖資背景<wbr />後端工程師的<wbr />工作心智模式
    </h1>

    <HomeNewEntries />

    <!-- 最新收錄到「知識網路」：40px。扣掉 flex 的 gap（手機 12、桌機 16）與最新收錄自己的下邊距（手機 4、桌機 8） -->
    <section aria-labelledby="home-graph-title" class="mt-6 sm:mt-4">
      <h2 id="home-graph-title" :class="SECTION_TITLE">知識網路</h2>
      <!-- 標題到圖：標題下邊距 16＋24（首頁預覽第 5 版） -->
      <KnowledgeGraphPanel class="mt-6" :dto="dto" :loading="loading" :load-error="loadError" />
    </section>

    <section aria-labelledby="home-shapes-title">
      <h2 id="home-shapes-title" :class="SECTION_TITLE">行為模式</h2>
      <HomeBehaviorPanel :dto="dto" :loading="loading" :load-error="loadError" />
    </section>
  </main>
</template>
