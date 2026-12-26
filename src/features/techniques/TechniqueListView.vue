<script setup lang="ts">
// 技術一覽（/admin/techniques）。技術由 GitHub 同步建立，這裡只能看、改述詞、停用與合併。
// 分類與搜尋在前端篩：清單一次全部拿回來，幾十筆而已。
import { computed, ref } from 'vue'
import BaseEyebrow from '@/components/BaseEyebrow.vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import BaseSegmented from '@/components/BaseSegmented.vue'
import { describeLoadError } from '@/api/client'
import { fetchTechniques, type Technique } from '@/api/techniques'
import { LOADING_TEXT } from '@/copy/common'
import TechniqueStatusTag from './TechniqueStatusTag.vue'
import { listFilters } from './techniqueState'
import './techniques.css'

const techniques = ref<Technique[] | null>(null)
const loadError = ref<string | null>(null)

async function load() {
  loadError.value = null
  techniques.value = null
  try {
    techniques.value = await fetchTechniques()
  } catch (e) {
    loadError.value = describeLoadError(e)
  }
}
load()

const all = computed(() => techniques.value ?? [])
const byId = computed(() => new Map(all.value.map((t) => [t.id, t])))

const statusOptions = computed(() => {
  const off = all.value.filter((t) => t.deprecated).length
  return [
    { value: 'all' as const, label: `全部 ${all.value.length}` },
    { value: 'on' as const, label: `啟用中 ${all.value.length - off}` },
    { value: 'off' as const, label: `已停用 ${off}` },
  ]
})

/** 有技術的分類才列，照類號排 */
const categories = computed(() => {
  const found = new Map<string, { classNumber: string; name: string; count: number }>()
  for (const t of all.value) {
    const entry = found.get(t.classNumber) ?? {
      classNumber: t.classNumber,
      name: t.category,
      count: 0,
    }
    entry.count++
    found.set(t.classNumber, entry)
  }
  return [...found.values()].sort((a, b) => a.classNumber.localeCompare(b.classNumber))
})

const rows = computed(() => {
  const query = listFilters.query.trim().toLowerCase()
  return all.value.filter(
    (t) =>
      (listFilters.status === 'all' || (listFilters.status === 'off') === t.deprecated) &&
      (!listFilters.classNumber || t.classNumber === listFilters.classNumber) &&
      (!query || t.label.toLowerCase().includes(query)),
  )
})

const emptyText = computed(() => {
  if (!all.value.length) return '還沒有任何技術。GitHub 同步之後，專案用到的技術會列在這裡。'
  if (listFilters.status === 'off' && !listFilters.query.trim() && !listFilters.classNumber)
    return '目前沒有停用的技術。'
  return '沒有符合的技術。'
})
const canClear = computed(
  () => all.value.length > 0 && Boolean(listFilters.query.trim() || listFilters.classNumber),
)

function clearFilters() {
  listFilters.status = 'all'
  listFilters.classNumber = ''
  listFilters.query = ''
}
</script>

<template>
  <div class="ta">
    <nav class="ta-crumb" aria-label="麵包屑">
      <router-link :to="{ name: 'admin' }"><span>管理</span></router-link>
      <span aria-hidden="true">/</span>
      <span>技術</span>
    </nav>
    <div class="ta-head">
      <div>
        <BaseEyebrow class="!tracking-[0.2em]">Techniques</BaseEyebrow>
        <h1>技術一覽</h1>
      </div>
    </div>
    <div v-if="loadError !== null" class="ta-block" role="alert">
      <b class="ta-err">技術清單暫時載不到</b>
      <span>資料暫時取不到，過一會兒再試一次。</span>
      <button type="button" class="ta-btn ta-box" @click="load">重新載入</button>
      <span v-if="loadError">{{ loadError }}</span>
    </div>
    <BaseLoadingBlock v-else-if="!techniques" height="240px" role="status">{{
      LOADING_TEXT
    }}</BaseLoadingBlock>

    <template v-else>
      <div class="ta-filters">
        <BaseSegmented
          v-model="listFilters.status"
          :options="statusOptions"
          label="狀態"
          class="[&>button]:min-h-11"
        />
        <label class="ta-sel">
          <span class="sr-only">分類</span>
          <select v-model="listFilters.classNumber">
            <option value="">全部分類</option>
            <option v-for="c in categories" :key="c.classNumber" :value="c.classNumber">
              {{ c.name }}　類號 {{ c.classNumber }}（{{ c.count }}）
            </option>
          </select>
        </label>
        <label>
          <span class="sr-only">搜尋名稱</span>
          <input v-model="listFilters.query" class="ta-inp" type="search" placeholder="搜尋名稱" />
        </label>
      </div>

      <div v-if="!rows.length" class="ta-block !min-h-[180px]">
        <span>{{ emptyText }}</span>
        <button v-if="canClear" type="button" class="ta-btn ta-pri" @click="clearFilters">
          清除條件
        </button>
      </div>
      <div v-else class="ta-panel ta-list">
        <div class="ta-row ta-row-head" aria-hidden="true">
          <span>名稱</span><span>分類</span><span>專案</span><span>文章</span><span>狀態</span>
        </div>
        <div v-for="t in rows" :key="t.id" class="ta-row">
          <router-link class="ta-name" :to="{ name: 'technique-detail', params: { id: t.id } }">{{
            t.label
          }}</router-link>
          <div class="ta-meta">
            <span>{{ t.category }}　類號 {{ t.classNumber }}</span>
            <span
              ><i class="md:sr-only">專案 </i><span class="ta-num">{{ t.projectCount }}</span></span
            >
            <span
              ><i class="md:sr-only">文章 </i><span class="ta-num">{{ t.articleCount }}</span></span
            >
          </div>
          <span class="ta-status"><TechniqueStatusTag :deprecated="t.deprecated" /></span>
          <div v-if="t.replacedById && byId.get(t.replacedById)" class="ta-into">
            已合併到 {{ byId.get(t.replacedById)!.label }}
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
