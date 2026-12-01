<script setup lang="ts">
// 內容結構沿用 my-dev-grid（Triple 後台）已經 mockup-fidelity 簽核過的登入頁
// （`resources/js/pages/AppLogin.vue`，direction B：品牌/情境說明 + Google/LINE
// OAuth 按鈕，2026-09-13 簽核；email/password 備援表單已停用）——
// 這不是新設計，是同一組 v1 登入需求（D-34）在第二個
// repo 的實作，所以不重新畫一份 mockup，直接用這個專案既有的 Base* 元件
// 跟 CSS token 重建同樣的資訊結構。
import { useRoute } from 'vue-router'
import BaseCard from '@/components/BaseCard.vue'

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

// 後端 OAuth 失敗時帶回來的錯誤代碼（router 守衛把 `/?auth_error=…` 轉來這裡）
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  not_authorized: '登入失敗：這個 Google／LINE 帳號還沒綁定管理員帳號。',
}
const authErrorCode = typeof route.query.auth_error === 'string' ? route.query.auth_error : ''
const authError = authErrorCode
  ? (AUTH_ERROR_MESSAGES[authErrorCode] ?? `登入失敗（錯誤代碼：${authErrorCode}），請再試一次。`)
  : ''
</script>

<template>
  <div class="flex justify-center py-12 px-4">
    <BaseCard variant="panel" class="w-full max-w-sm gap-6">
      <div class="flex flex-col gap-1">
        <h1 class="text-lg font-bold text-(--text-ink-main)">登入</h1>
        <!-- mb-0：蓋掉 .global-page-wrapper p 的 1.25rem 下距（base.css），否則會疊在 card 的 gap-6 上，說明跟按鈕之間變成 44px -->
        <p class="mb-0 text-sm text-(--text-ink-muted)">用 Google／LINE 帳號。</p>
      </div>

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
    </BaseCard>
  </div>
</template>
