<script setup lang="ts">
// 全站的角落提示：要開的頁面載不到（router/chunkReload.ts），以及登入／登出的結果（2026-10-03 起，登入成功與否都要有提示）。以前 Google 登入成功
// 只是安靜地回到首頁，失敗則是網址多一串 ?auth_error=not_authorized、畫面什麼都沒有。
//
// 放在畫面右下角（手機是底部整條）：不用知道導覽列多高，也不會蓋住頁面標題。成功的提示 5 秒
// 後自己消失；失敗的留著，等使用者按關閉——錯誤訊息自己消失的話，沒看到就不知道發生什麼事。
//
// 外層的 aria-live 區塊一直都在，裡面的文字換掉時螢幕報讀器才會唸出來（區塊跟文字同時出現
// 的話，很多報讀器不會唸）。
import { onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/useAuthStore'

const SUCCESS_DISMISS_MS = 5000

const auth = useAuthStore()
const router = useRouter()
let timer: ReturnType<typeof setTimeout> | undefined

watch(
  () => auth.notice,
  (notice) => {
    clearTimeout(timer)
    if (notice?.tone === 'success') {
      timer = setTimeout(() => auth.setNotice(null), SUCCESS_DISMISS_MS)
    }
  },
  { immediate: true },
)

onUnmounted(() => clearTimeout(timer))

// 登出失敗卡片上的「再按一次登出」：跟導覽列的登出鈕做同一件事（AuthStatus.vue），成功才回首頁。
// 使用者不用自己找回頁首的登出鈕（頁首離這張角落卡最遠）
async function retryLogout() {
  if (await auth.logout()) router.push('/')
}
</script>

<template>
  <div
    aria-live="polite"
    class="fixed z-50 bottom-4 left-4 right-4 sm:left-auto sm:max-w-sm pointer-events-none"
  >
    <!-- 提示出現／消失用 panel-open／panel-close（main.css 的 .panel-up-*）：貼在畫面底部，從下方升上來。
         5 秒自動消失的計時跟動畫無關，到時間就開始淡出 -->
    <Transition name="panel-up">
      <div
        v-if="auth.notice"
        :role="auth.notice.tone === 'error' ? 'alert' : 'status'"
        class="pointer-events-auto flex gap-3 rounded-[6px] border bg-(--bg-paper-light) pl-4 pr-1 py-1 shadow-lg"
        :class="[
          auth.notice.tone === 'error' ? 'border-(--text-error)' : 'border-(--border-shelf)',
          auth.notice.title ? 'items-start' : 'items-center',
        ]"
      >
        <!-- 錯誤用圓圈驚嘆號（不只靠顏色），成功用打勾 -->
        <span
          v-if="auth.notice.tone === 'error'"
          aria-hidden="true"
          class="inline-grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] border-current text-xs leading-none font-bold text-(--text-error)"
          :class="auth.notice.title && 'mt-1.5'"
          >!</span
        >
        <span v-else aria-hidden="true" class="text-[15px] leading-none text-(--accent-brass)">✓</span>
        <div class="min-w-0 flex-1" :class="auth.notice.title && 'py-1'">
          <p
            v-if="auth.notice.title"
            class="m-0 text-left text-(length:--type-caption-size) leading-(--type-caption-leading) font-bold text-(--text-error)"
          >
            {{ auth.notice.title }}
          </p>
          <p
            class="m-0 text-left text-(length:--type-caption-size)"
            :class="
              auth.notice.title
                ? 'leading-(--type-caption-leading) text-(--text-ink-body)'
                : auth.notice.tone === 'error'
                  ? 'text-(--text-error)'
                  : 'text-(--text-ink-main)'
            "
          >
            {{ auth.notice.text }}
          </p>
          <button
            v-if="auth.notice.action === 'logout'"
            type="button"
            class="inline-flex min-h-11 cursor-pointer items-center text-(length:--type-caption-size) text-(--text-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--text-accent)"
            @click="retryLogout"
          >
            再按一次登出
          </button>
        </div>
        <button
          type="button"
          aria-label="關閉提示"
          class="inline-flex items-center justify-center w-11 h-11 rounded-[6px] text-(--text-ink-muted) hover:text-(--text-ink-main) focus-visible:outline-2 focus-visible:outline-(--text-accent)"
          @click="auth.setNotice(null)"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="w-4 h-4" fill="none">
            <path
              d="M5 5l10 10M15 5L5 15"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>
    </Transition>
  </div>
</template>
