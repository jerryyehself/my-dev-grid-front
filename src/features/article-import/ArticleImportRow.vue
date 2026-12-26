<script setup lang="ts">
// 匯入清單的一列：一個來源檔案、它在站上的狀態，以及這一列要做什麼。
// 能選哪些動作由狀態決定（allowedActions）；invalid、removed、site_deleted、unchanged 只是資訊，
// 沒有動作可選。警告只顯示規則說明與行號，後端不會帶比對到的文字，這裡也不去猜。
import { computed } from 'vue'
import BaseHint from '@/components/BaseHint.vue'
import BaseSegmented from '@/components/BaseSegmented.vue'
import BaseSelect, { type SelectOption } from '@/components/BaseSelect.vue'
import BaseSwitch from '@/components/BaseSwitch.vue'
import type { ImportAction, SourceItem } from './articleImportApi'
import {
  ACTION_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  allowedActions,
  describeChangeReason,
  describeParagraphCounts,
  overwritesPublished,
  type RowChoice,
} from './articleImportRules'

const props = defineProps<{
  item: SourceItem
  /** 對應的站上文章標題；載入不到時是 null，只顯示編號。 */
  siteTitle: string | null
  /** 「連結既有文章」可以選的文章。 */
  linkOptions: SelectOption[]
  /** 站上文章清單載入失敗，沒辦法選要連結的文章。 */
  linkUnavailable: boolean
  /** 後端說判斷不出這一版是否比站上上次匯入的新，更新前要使用者確認。 */
  unverified?: boolean
  /** 同時站上內容又改過：確認後再送也會被退回，不開放確認，只提醒重新整理清單。 */
  refreshOnly?: boolean
}>()

const choice = defineModel<RowChoice>({ required: true })

const actions = computed(() => allowedActions(props.item.status))
const actionOptions = computed(() =>
  (['none', ...actions.value] as (ImportAction | 'none')[]).map((value) => ({
    value,
    label: ACTION_LABEL[value],
  })),
)

const action = computed<ImportAction | 'none'>({
  get: () => choice.value.action,
  set: (value) => {
    choice.value = { ...choice.value, action: value }
  },
})
const target = computed<number | null>({
  get: () => choice.value.articleId,
  set: (value) => {
    choice.value = { ...choice.value, articleId: value }
  },
})
const overwrite = computed<boolean>({
  get: () => choice.value.overwrite,
  set: (value) => {
    choice.value = { ...choice.value, overwrite: value }
  },
})

const confirmUnverified = computed<boolean>({
  get: () => choice.value.confirmUnverified,
  set: (value) => {
    choice.value = { ...choice.value, confirmUnverified: value }
  },
})
const needsConfirm = computed(() => props.unverified === true && action.value === 'update')
// refreshOnly 的列沒有 unverified 標記（view 只標可以確認的），但不論有沒有，都不能開放確認
const needsRefresh = computed(() => props.refreshOnly === true && action.value === 'update')

const displayTitle = computed(() => props.item.title ?? props.item.key ?? props.item.path)
const isConflict = computed(() => props.item.status === 'conflict')
// 變動原因與段落摘要只有 changed、conflict 才有；後端對其他狀態一律是 null，這裡再比對一次狀態，
// 免得哪天別的狀態帶了值就跑出一行不屬於它的說明。段落摘要是 null（站上還沒有段落資料）就不顯示段落那一行。
const showsChange = computed(() => props.item.status === 'changed' || props.item.status === 'conflict')
const changeReasonText = computed(() =>
  showsChange.value && props.item.change_reason ? describeChangeReason(props.item.change_reason) : null,
)
const paragraphCountsText = computed(() =>
  showsChange.value && props.item.paragraph_summary ? describeParagraphCounts(props.item.paragraph_summary) : null,
)
const changedTitles = computed(() => (showsChange.value ? (props.item.paragraph_summary?.changed_titles ?? []) : []))
// 標題最多 20 個；段落改得更多時，補一句還有幾段沒列
const hiddenTitleCount = computed(() =>
  showsChange.value && props.item.paragraph_summary
    ? Math.max(0, props.item.paragraph_summary.changed - changedTitles.value.length)
    : 0,
)
const badgeClass = computed(
  () =>
    ({
      accent: 'border-(--border-shelf) bg-(--bg-folder) text-(--text-accent) font-bold',
      plain: 'border-(--border-shelf) text-(--text-ink-body)',
      muted: 'border-dashed border-(--border-shelf) text-(--text-ink-muted)',
      error: 'border-(--text-error) text-(--text-error) font-bold',
    })[STATUS_TONE[props.item.status]],
)
</script>

<template>
  <li
    class="flex flex-col gap-3 px-4 sm:px-5 py-[18px] border-b border-(--border-shelf) last:border-b-0"
    :data-status="item.status"
  >
    <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 items-start">
      <div class="flex flex-col gap-[5px] min-w-0">
        <span class="text-[15px] font-bold text-(--text-ink-main) break-words">{{ displayTitle }}</span>
        <BaseHint class="!tracking-[0.04em] break-all">
          <template v-if="item.key">{{ item.key }} · </template>{{ item.path }}
        </BaseHint>
        <p v-if="(item.article_id ?? item.documentation_id) !== null" class="m-0 text-(length:--type-label-size) text-(--text-ink-body)">
          站上文章：
          <!-- 對到的文件不是文章時沒有編輯頁可以開，只寫編號 -->
          <template v-if="item.article_id === null">#{{ item.documentation_id }}</template>
          <router-link
            v-else
            :to="{ name: 'article-editor', params: { id: item.article_id } }"
            class="font-bold text-(--text-accent) hover:underline"
          >
            {{ siteTitle ?? `#${item.article_id}` }}
          </router-link>
          <template v-if="item.published !== null"
            > · {{ item.published ? '已發布' : '草稿' }}</template
          >
        </p>
      </div>
      <span
        class="font-mono text-[11px] tracking-[0.08em] rounded-full border px-[9px] py-[3px] whitespace-nowrap"
        :class="badgeClass"
        data-test="status-badge"
      >
        {{ STATUS_LABEL[item.status] }}
      </span>
    </div>

    <!-- 無法匯入：只顯示原因，沒有動作 -->
    <p v-if="item.status === 'invalid'" class="m-0 text-(length:--type-label-size) text-(--text-error)" data-test="invalid-reason">
      {{ item.reason_message ?? item.reason ?? '這個檔案不能匯入。' }}
    </p>
    <p v-else-if="item.status === 'removed'" class="m-0 text-(length:--type-label-size) text-(--text-ink-muted)">
      來源已經沒有這篇，站上的文章不受影響。
    </p>
    <p v-else-if="item.status === 'site_deleted'" class="m-0 text-(length:--type-label-size) text-(--text-ink-muted)">
      對應的文章在站上已刪除，不會再匯入。
    </p>

    <div v-if="actions.length" class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      <BaseSegmented v-model="action" :options="actionOptions" :label="`「${displayTitle}」的處理方式`" />

      <div v-if="action === 'link'" class="sm:min-w-[260px] sm:max-w-[420px] flex flex-col gap-1.5">
        <!-- <label> 包住 select 才有無障礙名稱（多列時要分得出是哪一篇）；錯誤提示放在 label 外，不混進名稱 -->
        <label class="flex flex-col">
          <span class="sr-only">「{{ displayTitle }}」要連結的文章</span>
          <BaseSelect
            v-model="target"
            :options="linkOptions"
            :disabled="linkUnavailable"
            placeholder="選擇要連結的文章"
          />
        </label>
        <BaseHint v-if="linkUnavailable" tone="error">站上文章清單載入失敗，無法選擇。</BaseHint>
      </div>

      <BaseSwitch v-if="isConflict && action === 'update'" v-model="overwrite" label="覆蓋站上的修改" />
      <BaseSwitch v-if="needsConfirm && !needsRefresh" v-model="confirmUnverified" label="仍要用這一版更新" />
    </div>

    <p v-if="needsRefresh" class="m-0 text-(length:--type-label-size) text-(--text-error)" data-test="refresh-only-note">
      站上的內容在清單載入之後又改過，這一版也無法確認是否比站上上次匯入的新。請先重新整理清單，再決定要不要更新。
    </p>
    <p v-else-if="needsConfirm" class="m-0 text-(length:--type-label-size) text-(--text-error)" data-test="unverified-note">
      無法確認來源這一版是否比站上上次匯入的新（來源的歷史可能被改寫過）。確認後，會用這一版更新。
    </p>

    <p v-if="isConflict && action === 'update'" class="m-0 text-(length:--type-label-size) text-(--text-ink-body)">
      站上的標題、日期或內文可能在上次匯入之後改過，更新會用來源的內容覆蓋。
    </p>
    <p v-if="overwritesPublished(item, choice)" class="m-0 text-(length:--type-label-size) text-(--text-ink-body)" data-test="published-note">
      這篇已發布，更新後站上會直接換成來源的內容。
    </p>
    <p v-if="action === 'create'" class="m-0 text-(length:--type-label-size) text-(--text-ink-muted)">新增後是草稿，不會自動發布。</p>
    <p v-if="action === 'link'" class="m-0 text-(length:--type-label-size) text-(--text-ink-muted)">
      只把來源記到這篇文章上，標題與內文維持站上的版本。
    </p>

    <!-- 這次更新會改什麼：只顯示欄位名稱、段落數量與改過的段落標題，不顯示內文 -->
    <div v-if="changeReasonText || paragraphCountsText" class="flex flex-col gap-1" data-test="change-summary">
      <p v-if="changeReasonText" class="m-0 text-(length:--type-label-size) text-(--text-ink-body)" data-test="change-reason">
        {{ changeReasonText }}
      </p>
      <p v-if="paragraphCountsText" class="m-0 text-(length:--type-label-size) text-(--text-ink-body)" data-test="paragraph-counts">
        {{ paragraphCountsText }}
      </p>
      <ul v-if="changedTitles.length" class="m-0 p-0 list-none flex flex-col gap-0.5" data-test="changed-titles">
        <li
          v-for="(title, index) in changedTitles"
          :key="index"
          class="text-(length:--type-label-size) text-(--text-ink-muted) break-words"
        >
          改過：{{ title }}
        </li>
        <li v-if="hiddenTitleCount" class="text-(length:--type-label-size) text-(--text-ink-muted)">
          另有 {{ hiddenTitleCount }} 段沒有列出
        </li>
      </ul>
    </div>

    <!-- 發布前要人工確認的內容：只提醒不阻擋，也不顯示比對到的文字 -->
    <div v-if="item.warnings.length" class="flex flex-col gap-1" data-test="warnings">
      <BaseHint tone="error">發布前請確認</BaseHint>
      <ul class="m-0 p-0 list-none flex flex-col gap-0.5">
        <li
          v-for="(warning, index) in item.warnings"
          :key="index"
          class="text-(length:--type-label-size) text-(--text-error)"
        >
          <template v-if="warning.line !== null">第 {{ warning.line }} 行：</template>{{ warning.message }}
        </li>
      </ul>
    </div>
  </li>
</template>
