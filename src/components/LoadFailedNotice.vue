<script setup lang="ts">
// 全站共用的「載入失敗」狀態（2026-12-02，站主選定）。以前有三套各寫各的：一行紅字（這個元件）、
// 專案頁自己的置中「載入失敗＋原始錯誤句＋重試」、文章詳情把伺服器錯誤說成「找不到這篇文章」。
//
// 兩種長相，共用同一組字：
// - notice（預設）：資料取不到、但頁面照樣放內建示範資料時（2026-10-02 站主決定：出錯照樣用示範資料頂替，
//   但要顯示錯誤），放在示範資料上方的提示框。紅框、圓圈驚嘆號（不只靠顏色）、粗體標題、
//   「以下是示範資料，不是最新內容。」、右邊「重新載入」。
// - panel：取不到、也沒有示範資料可頂替時（專案頁、文章詳情），一整塊置中的狀態面板，
//   外形跟 BaseLoadingBlock 一樣（rounded-xl、框線），載入中與失敗長得一樣大，版面不跳；
//   唯一的主要動作「重新載入」用實心主按鈕（BaseButton solid）。
//
// message 是失敗原因的白話細節（例如「伺服器錯誤（500）」，由 api/client.ts 的 describeLoadError() 產生，
// 不帶 API 路徑），降成一行等寬小字；沒有細節可講的錯誤是空字串，這一行就整行不畫（元件仍然顯示，
// 呼叫端判斷「有沒有失敗」要用 `!== null`，不能用字串真假值）；標題與說明是給訪客看的白話。邊距由呼叫端用 class 加。
// 沒傳 retry 時「重新載入」重新整理整個頁面。
import BaseButton from '@/components/BaseButton.vue'

const props = withDefaults(
  defineProps<{
    /** 失敗原因的白話細節，例如「伺服器錯誤（500）」；空字串＝沒有細節，不畫那一行 */
    message: string
    /** 白話標題，說明什麼載不到 */
    title?: string
    /** panel 樣式的說明句；沒給就用通用的 PANEL_TEXT。notice 樣式固定是示範資料那句，不看這個 */
    text?: string
    variant?: 'notice' | 'panel'
    /** 按「重新載入」要做的事；沒給就重新整理整個頁面 */
    retry?: () => void
  }>(),
  { title: '資料暫時載不到', text: undefined, variant: 'notice', retry: undefined },
)

const NOTICE_TEXT = '以下是示範資料，不是最新內容。'
const PANEL_TEXT = '資料暫時取不到，過一會兒再試一次。'

function reload() {
  if (props.retry) props.retry()
  else window.location.reload()
}
</script>

<template>
  <div
    v-if="variant === 'notice'"
    role="alert"
    class="flex flex-wrap items-start gap-3 rounded-[6px] border border-(--text-error) bg-(--bg-paper-light) py-3 pr-2 pl-3.5 sm:flex-nowrap"
  >
    <span
      aria-hidden="true"
      class="mt-0.5 inline-grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] border-current text-xs leading-none font-bold text-(--text-error)"
      >!</span
    >
    <div class="min-w-0 flex-1 basis-[calc(100%-2rem)] sm:basis-0">
      <p class="m-0 text-left text-(length:--type-caption-size) leading-(--type-caption-leading) font-bold text-(--text-error)">{{ title }}</p>
      <p class="m-0 text-left text-(length:--type-caption-size) leading-(--type-caption-leading) text-(--text-ink-body)">{{ NOTICE_TEXT }}</p>
      <p v-if="message" data-test="load-failed-detail" class="m-0 break-all text-left font-mono text-(length:--type-mono-size) leading-(--type-mono-leading) text-(--text-ink-muted)">{{ message }}</p>
    </div>
    <!-- 提示框裡的「重新載入」用站上既有的 6px 圓角框線鈕（同登入頁的登入鈕），不用實心主按鈕：
         這一塊是附屬提示，頁面主角是下面的示範資料 -->
    <button
      type="button"
      class="ml-8 inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-[6px] border border-(--border-shelf) bg-(--bg-paper-light) px-4 text-(length:--type-caption-size) text-(--text-ink-main) transition-colors duration-hover-out hover:border-(--text-accent)/40 hover:duration-hover-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--text-accent) sm:ml-0 sm:self-center"
      @click="reload"
    >
      重新載入
    </button>
  </div>

  <div
    v-else
    role="alert"
    class="flex min-h-[240px] w-full flex-col items-center justify-center rounded-xl border border-(--border-shelf) bg-(--bg-paper-light) px-6 py-8 text-center"
  >
    <span
      aria-hidden="true"
      class="inline-grid size-7 place-items-center rounded-full border-[1.5px] border-current text-base leading-none font-bold text-(--text-error)"
      >!</span
    >
    <p class="m-0 mt-3 text-center text-base leading-6 font-bold text-(--text-ink-main)">{{ title }}</p>
    <p class="m-0 mt-1 max-w-[36ch] text-center text-(length:--type-caption-size) leading-(--type-caption-leading) text-(--text-ink-body)">{{ text ?? PANEL_TEXT }}</p>
    <BaseButton type="button" variant="solid" class="mt-4" @click="reload">重新載入</BaseButton>
    <p v-if="message" data-test="load-failed-detail" class="m-0 mt-3 break-all text-center font-mono text-(length:--type-mono-size) leading-(--type-mono-leading) text-(--text-ink-muted)">{{ message }}</p>
  </div>
</template>
