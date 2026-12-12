<script setup lang="ts">
// 內容結構沿用 my-dev-grid（Triple 後台）已經 mockup-fidelity 簽核過的登入頁
// （`resources/js/pages/AppLogin.vue`，direction B：品牌/情境說明 + Google/LINE
// OAuth 按鈕，2026-09-13 簽核；email/password 備援表單已停用）——
// 這不是新設計，是同一組 v1 登入需求（D-34）在第二個
// repo 的實作，所以不重新畫一份 mockup，直接用這個專案既有的 Base* 元件
// 跟 CSS token 重建同樣的資訊結構。
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import BaseButton from '@/components/BaseButton.vue'
import BaseCard from '@/components/BaseCard.vue'
import { safeRedirect } from '@/router/safeRedirect'

const route = useRoute()

// OAuth 導向後端的 /auth/token/{provider}/redirect（routes/web.php，
// TokenSocialAuthController）——不是 /api 底下的路徑，所以要把
// VITE_API_BASE_URL 的 /api 去掉，換算回後端的網址根。
const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api').replace(
  /\/api\/?$/,
  '',
)

function oauthRedirectUrl(provider: 'google' | 'line'): string {
  return `${API_ORIGIN}/auth/token/${provider}/redirect`
}

// 後端 OAuth 失敗時帶回來的錯誤代碼（router 守衛把 `/?auth_error=…` 轉來這裡）。
// 站上只有兩種登入相關的狀態，沒有「登入了但沒權限」：
// 1. 沒登入就開後台網址 → 被導來這裡（網址帶 redirect）：加一句說明為什麼來這裡。
// 2. 帳號沒綁定管理員（後端關閉註冊，沒綁定的 Google／LINE 帳號不會登入，直接導回 not_authorized）：
//    重新登入同一個帳號沒有用，所以只說一句「這個帳號沒有開放登入。」加回首頁，不放登入鈕、不另做頁面。
const NOT_AUTHORIZED_CODE = 'not_authorized'
const NOT_AUTHORIZED_TEXT = '這個帳號沒有開放登入。'
// 被導來的說明。登入成功一律去 /admin（AuthCallbackView 固定 replace 到 /admin），
// redirect 參數不會跟著 OAuth 流程帶回來，所以這句不承諾「登入後會回到原本的頁面」，只說為什麼會在這裡。
const LOGIN_REQUIRED_TEXT = '這個頁面需要登入。'
// 以下由網址推出來的狀態都是 computed：同一個登入頁元件會被重用（RouterView 沒有 key），
// 在 /login 的不同網址之間換（導覽列「登入」、上一頁／下一頁）時，元件不會重建，一次性讀值會留著舊畫面。
const authErrorCode = computed(() => (typeof route.query.auth_error === 'string' ? route.query.auth_error : ''))
const notAuthorized = computed(() => authErrorCode.value === NOT_AUTHORIZED_CODE)
// 其他錯誤：登入可以再試一次，照舊顯示錯誤框，登入鈕留著。網址上的 auth_error 是任何人都能改的字串，
// 所以只認後端實際會送的代碼（TokenSocialAuthController：state_expired、not_authorized），
// 認得的才顯示各自的說明；其他任何值一律顯示同一句，代碼不回顯到畫面上。
const AUTH_ERROR_TEXTS: Record<string, string> = {
  state_expired: '登入沒有完成，請再試一次。',
}
const AUTH_ERROR_GENERIC_TEXT = '登入失敗，請再試一次。'
const authError = computed(() =>
  !authErrorCode.value || notAuthorized.value
    ? ''
    : Object.hasOwn(AUTH_ERROR_TEXTS, authErrorCode.value)
      ? AUTH_ERROR_TEXTS[authErrorCode.value]
      : AUTH_ERROR_GENERIC_TEXT,
)
// redirect 要是站內路徑才算「被導來」：同 safeRedirect 的規則，不認得的值不顯示說明
const redirected = computed(() => !authErrorCode.value && safeRedirect(route.query.redirect, '') !== '')
</script>

<template>
  <div class="flex justify-center py-12 px-4">
    <BaseCard variant="panel" class="w-full max-w-sm gap-6">
      <!-- 帳號沒開放登入：一句話加回首頁，沒有登入鈕（重新登入同一個帳號沒有用） -->
      <template v-if="notAuthorized">
        <h1 class="m-0 text-lg font-bold text-(--text-ink-main)">登入</h1>
        <p role="alert" class="mb-0 rounded-[6px] border border-(--text-error) px-3 py-2 text-left text-(length:--type-caption-size) text-(--text-error)">
          {{ NOT_AUTHORIZED_TEXT }}
        </p>
        <BaseButton to="/" variant="solid">回首頁</BaseButton>
      </template>

      <template v-else>
        <div class="flex flex-col gap-1">
          <h1 class="text-lg font-bold text-(--text-ink-main)">登入</h1>
          <!-- mb-0：蓋掉 .global-page-wrapper p 的 1.25rem 下距（base.css），否則會疊在 card 的 gap-6 上，說明跟按鈕之間變成 44px -->
          <p class="mb-0 text-sm text-(--text-ink-muted)">用 Google／LINE 帳號。</p>
        </div>

        <!-- 被導來登入頁是正常流程，不是錯誤：不用紅色，用資訊框的底色與框線（同篩選面板的 --bg-folder） -->
        <p
          v-if="redirected"
          role="status"
          class="mb-0 rounded-[6px] border border-(--border-shelf) bg-(--bg-folder) px-3 py-2 text-left text-(length:--type-caption-size) text-(--text-ink-main)"
        >
          {{ LOGIN_REQUIRED_TEXT }}
        </p>

        <!-- 不用 BaseHint：那是 10px 的欄位提示，整頁唯一的登入結果放那麼小會看不到 -->
        <p
          v-if="authError"
          role="alert"
          class="mb-0 rounded-[6px] border border-(--text-error) px-3 py-2 text-(length:--type-caption-size) text-(--text-error)"
        >
          {{ authError }}
        </p>

        <div class="flex flex-col gap-2">
          <a
            :href="oauthRedirectUrl('google')"
            class="flex items-center justify-center rounded-[6px] border border-(--border-shelf) bg-(--bg-paper-light) py-2.5 text-sm text-(--text-ink-main) hover:border-(--text-accent)/40 transition-colors duration-hover-out hover:duration-hover-in"
          >
            用 Google 登入
          </a>
          <a
            :href="oauthRedirectUrl('line')"
            class="flex items-center justify-center rounded-[6px] border border-(--border-shelf) bg-(--bg-paper-light) py-2.5 text-sm text-(--text-ink-main) hover:border-(--text-accent)/40 transition-colors duration-hover-out hover:duration-hover-in"
          >
            用 LINE 登入
          </a>
        </div>
      </template>
    </BaseCard>
  </div>
</template>
