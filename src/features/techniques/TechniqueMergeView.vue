<script setup lang="ts">
// 合併技術（/admin/techniques/:id/merge?into=<技術 id>）。
//
// 選好對象先向後端要預覽，預覽讀到而且 can_merge 為 true 才有「合併到 X」這顆按鈕；能不能合併、
// 會搬會刪哪些，全部照後端的回答。送出之後同樣以後端為準：回了錯誤會再讀一次，確認到底有沒有合併。
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseEyebrow from '@/components/BaseEyebrow.vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import { ApiHttpError, ApiValidationError, describeLoadError } from '@/api/client'
import { fetchTechniques, type Technique } from '@/api/techniques'
import { LOADING_TEXT } from '@/copy/common'
import {
  fetchMergePreview,
  fetchTechniqueLinks,
  mergeTechnique,
  type MergeLink,
  type MergePreview,
  type MovedLink,
} from './techniqueApi'
import { leaveNotice } from './techniqueState'
import {
  isDefiniteRejection,
  isVersionPair,
  linkEnds,
  linkName,
  linkType,
  predicateLabel,
  previewChange,
  splitConflicts,
  techniqueSentence,
  uncertainReason,
  versionPairReason,
  withoutPeriod,
  writeFailureReason,
} from './techniqueText'
import './techniques.css'

const route = useRoute()
const router = useRouter()

type Check =
  | { status: 'checking' }
  | { status: 'ready'; preview: MergePreview }
  | { status: 'rejected'; message: string }
  | { status: 'failed'; reason: string }

const id = computed(() => Number(route.params.id))
const techniques = ref<Technique[] | null>(null)
const loadError = ref<string | null>(null)
const check = ref<Check | null>(null)
const busy = ref(false)
/** 按下合併之後沒有成功的說明；換對象就清掉。blocked：同一個對象不能再送 */
const mergeError = ref<{ title: string; message: string; blocked?: boolean } | null>(null)

let alive = true
onUnmounted(() => (alive = false))

const from = computed(() => techniques.value?.find((t) => t.id === id.value) ?? null)
const into = computed(() => {
  const wanted = Number(route.query.into)
  return wanted === id.value ? null : (techniques.value?.find((t) => t.id === wanted) ?? null)
})

/** 啟用中的其他技術，照分類分組；目前選的那個就算剛被停用也留著，選單才不會變空白 */
const groups = computed(() => {
  const found = new Map<string, { classNumber: string; name: string; items: Technique[] }>()
  for (const t of techniques.value ?? []) {
    if (t.id === id.value || (t.deprecated && t.id !== into.value?.id)) continue
    const group = found.get(t.classNumber) ?? {
      classNumber: t.classNumber,
      name: t.category,
      items: [],
    }
    group.items.push(t)
    found.set(t.classNumber, group)
  }
  return [...found.values()].sort((a, b) => a.classNumber.localeCompare(b.classNumber))
})

const conflicts = computed(() =>
  check.value?.status === 'ready' && !check.value.preview.can_merge && into.value
    ? splitConflicts(check.value.preview.conflicts, into.value.id)
    : null,
)
const preview = computed(() =>
  check.value?.status === 'ready' && check.value.preview.can_merge ? check.value.preview : null,
)

/** 換了一個來源技術就加一，晚到的回應對不上就丟掉 */
let generation = 0

async function load() {
  const run = ++generation
  const target = id.value
  loadError.value = null
  techniques.value = null
  busy.value = false
  mergeError.value = null
  try {
    const list = await fetchTechniques()
    if (!alive || run !== generation) return
    // 已經停用的不能再合併，回單一技術頁
    if (list.find((t) => t.id === target)?.deprecated) {
      router.replace({ name: 'technique-detail', params: { id: target } })
      return
    }
    techniques.value = list
  } catch (e) {
    if (run === generation) loadError.value = describeLoadError(e)
  }
}
watch(
  id,
  () => {
    // 離開這一頁時路由參數先變、元件才卸載，那一下不用再讀
    if (route.name === 'technique-merge') load()
  },
  { immediate: true },
)

let previewRun = 0

async function runPreview() {
  const run = ++previewRun
  const a = from.value
  const b = into.value
  if (!a || !b) {
    check.value = null
    return
  }
  check.value = { status: 'checking' }
  let next: Check
  try {
    next = { status: 'ready', preview: await fetchMergePreview(a.id, b.id) }
  } catch (e) {
    if (e instanceof ApiHttpError && e.status === 422) {
      next = { status: 'rejected', message: await rejection(e, a, b) }
    } else {
      next = { status: 'failed', reason: describeLoadError(e) }
    }
  }
  if (run === previewRun && alive) check.value = next
}

/** 後端擋下時的理由。只差版本的兩個再多抓兩邊的連結，講清楚會錯在哪；抓不到就用後端的原句 */
async function rejection(error: ApiHttpError, a: Technique, b: Technique): Promise<string> {
  const field = error.body?.errors?.replaced_by_id
  const message =
    (Array.isArray(field) ? field.join(' ') : field) ||
    error.body?.message ||
    '後端不接受這個合併對象。'
  if (!isVersionPair(a, b)) return message
  try {
    const [mine, theirs] = await Promise.all([fetchTechniqueLinks(a.id), fetchTechniqueLinks(b.id)])
    return versionPairReason(a, b, mine, theirs, techniques.value ?? [])
  } catch {
    return message
  }
}

watch([() => from.value?.id, () => into.value?.id], () => {
  mergeError.value = null
  runPreview()
})

function choose(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  router.replace({ query: { into: value } })
}

const targetGone = (label: string) => `${label} 已經停用或不存在，請在上面的選單改選。`

/** 換上重讀的清單；對象整筆不見了也留著，預覽和原因才不會跟著消失 */
function showList(list: Technique[], b: Technique) {
  techniques.value = list.some((t) => t.id === b.id) ? list : [...list, { ...b, deprecated: true }]
}

/** 來源技術已經在別處停用或合併：回它的單一技術頁，那裡是現在的狀態 */
function leaveForSource(now: Technique, b: Technique) {
  const other = techniques.value?.find((t) => t.id === now.replacedById)
  leaveNotice(
    now.replacedById === b.id
      ? `${now.label} 已經合併到 ${b.label}，這次沒有再送出。`
      : `${now.label} 已經${other ? `合併到 ${other.label}` : '停用'}，沒有合併到 ${b.label}。`,
  )
  router.replace({ name: 'technique-detail', params: { id: now.id } })
}

const notSent = (message: string) => {
  mergeError.value = { title: '沒有送出合併。', message }
}

/**
 * 送出前重讀來源技術和預覽，跟畫面上的一樣才回 true。
 * 不一樣就不送：畫面換成現在的狀態，並說明差在哪
 */
async function stillAsShown(
  a: Technique,
  b: Technique,
  shown: MergePreview,
  abandoned: () => boolean,
): Promise<boolean> {
  const unreadable = (e: unknown) =>
    `送出前讀不到最新的資料：${withoutPeriod(writeFailureReason(e))}。過一會兒再試一次。`
  let list: Technique[]
  try {
    list = await fetchTechniques()
  } catch (e) {
    if (!abandoned()) notSent(unreadable(e))
    return false
  }
  if (abandoned()) return false
  showList(list, b)
  const now = list.find((t) => t.id === a.id)
  // 來源整筆不見了：畫面會顯示「找不到這個技術。」
  if (!now) return false
  if (now.deprecated) {
    leaveForSource(now, b)
    return false
  }
  const target = techniques.value!.find((t) => t.id === b.id)!
  if (target.deprecated) {
    mergeError.value = {
      title: '沒有合併，什麼都沒有改。',
      message: targetGone(target.label),
      blocked: true,
    }
    return false
  }

  let next: MergePreview
  try {
    next = await fetchMergePreview(a.id, b.id)
  } catch (e) {
    if (!(e instanceof ApiHttpError && e.status === 422)) {
      if (!abandoned()) notSent(unreadable(e))
      return false
    }
    const message = await rejection(e, now, target)
    if (abandoned()) return false
    check.value = { status: 'rejected', message }
    notSent('預覽之後資料變了，下面是現在的狀態。')
    return false
  }
  if (abandoned()) return false
  if (JSON.stringify(next) === JSON.stringify(shown)) return true
  check.value = { status: 'ready', preview: next }
  notSent(previewChange(shown, next))
  return false
}

async function confirm() {
  const a = from.value
  const b = into.value
  const shown = preview.value
  if (!a || !b || !shown || busy.value || mergeError.value?.blocked) return
  const run = generation
  // 離開這一頁、或換了來源技術：結果不再寫進畫面
  const stale = () => !alive || run !== generation
  busy.value = true
  mergeError.value = null
  // 送出前連對象換了（例如按上一頁）也不送
  if (!(await stillAsShown(a, b, shown, () => stale() || into.value?.id !== b.id))) {
    if (!stale()) busy.value = false
    return
  }
  let failure: unknown = null
  let done = false
  try {
    const updated = await mergeTechnique(a.id, b.id)
    done = updated.deprecated && updated.replacedById === b.id
  } catch (e) {
    failure = e
  }
  let fresh = false
  let now: Technique | undefined
  if (!done) {
    try {
      const list = await fetchTechniques()
      if (stale()) return
      fresh = true
      showList(list, b)
      now = list.find((t) => t.id === a.id)
      done = Boolean(now?.deprecated && now.replacedById === b.id)
    } catch {
      // 讀不到就當不確定
    }
  }
  if (stale()) return
  if (done) {
    leaveNotice(`${a.label} 已合併到 ${b.label}。`)
    router.push({ name: 'technique-detail', params: { id: b.id } })
    return
  }
  if (now?.deprecated) {
    leaveForSource(now, b)
    return
  }
  if (isDefiniteRejection(failure)) {
    busy.value = false
    // 422：預覽留在畫面上，按鈕停用；原因後面接下一步要做什麼
    const invalid = failure instanceof ApiValidationError
    const reason = writeFailureReason(failure)
    mergeError.value = {
      title: '沒有合併，什麼都沒有改。',
      message: invalid
        ? rejectedAfterSubmit(a, b, reason)
        : `${withoutPeriod(reason)}。過一會兒再試一次。`,
      blocked: invalid,
    }
    return
  }
  // 斷線、逾時、5xx：有沒有生效不知道。預覽也重讀，畫面照後端現在的樣子
  await runPreview()
  if (stale()) return
  busy.value = false
  const reason = uncertainReason(failure)
  mergeError.value = {
    title: '不確定有沒有合併成功。',
    message: fresh
      ? `${reason}。剛重新讀到的資料裡還沒有合併，過一會兒重新整理頁面確認。`
      : `${reason}。重新整理頁面確認。`,
  }
}

/**
 * 送出後被後端擋下的說明。對象已經不能用、或變成只差版本，改選別的對象就好；
 * 其他原因（述詞不同、上下位衝突等）要先處理資料，重新整理後預覽會逐條列出
 */
function rejectedAfterSubmit(a: Technique, b: Technique, reason: string): string {
  const now = techniques.value?.find((t) => t.id === b.id) ?? b
  if (now.deprecated) return targetGone(now.label)
  const next = isVersionPair(a, now) ? '請在上面的選單改選。' : '重新整理頁面，看哪些地方要先處理。'
  return `${withoutPeriod(reason)}。${next}`
}

/** 搬過去之後兩端是誰（只有技術之間的關係需要再念一次） */
const after = (link: MovedLink) => techniqueSentence({ ...link, ...link.after })
const rowKey = (link: MergeLink) => `${link.source}-${link.id}`
</script>

<template>
  <div class="ta">
    <nav class="ta-crumb" aria-label="麵包屑">
      <router-link :to="{ name: 'admin' }"><span>管理</span></router-link>
      <span aria-hidden="true">/</span>
      <router-link :to="{ name: 'technique-list' }"><span>技術</span></router-link>
      <template v-if="from">
        <span aria-hidden="true">/</span>
        <router-link :to="{ name: 'technique-detail', params: { id: from.id } }"
          ><span>{{ from.label }}</span></router-link
        >
        <span aria-hidden="true">/</span>
        <span>合併</span>
      </template>
    </nav>

    <div v-if="loadError !== null" class="ta-block" role="alert">
      <b class="ta-err">技術資料暫時載不到</b>
      <span>資料暫時取不到，過一會兒再試一次。</span>
      <button type="button" class="ta-btn ta-box" @click="load">重新載入</button>
      <span v-if="loadError">{{ loadError }}</span>
    </div>
    <BaseLoadingBlock v-else-if="!techniques" height="240px" role="status">{{
      LOADING_TEXT
    }}</BaseLoadingBlock>
    <div v-else-if="!from" class="ta-block" role="alert">
      <span>找不到這個技術。</span>
      <router-link class="ta-link" :to="{ name: 'technique-list' }">回到技術一覽</router-link>
    </div>

    <div v-else class="ta-form">
      <BaseEyebrow class="!tracking-[0.2em]">Merge</BaseEyebrow>
      <h1 class="!mt-1 !mb-4">合併 {{ from.label }}</h1>
      <label>
        <span class="ta-lab">合併到哪個技術</span>
        <span class="ta-sel">
          <select :value="into?.id ?? ''" :disabled="busy" @change="choose">
            <option value="" disabled>選一個啟用中的技術</option>
            <optgroup
              v-for="g in groups"
              :key="g.classNumber"
              :label="`${g.name}　類號 ${g.classNumber}`"
            >
              <option v-for="t in g.items" :key="t.id" :value="t.id">{{ t.label }}</option>
            </optgroup>
          </select>
        </span>
      </label>

      <template v-if="!into">
        <p class="ta-body !mt-2.5">選好之後，會先列出哪些連結會搬、哪些會刪，確認了才會動。</p>
        <div class="ta-acts !mt-4">
          <router-link
            class="ta-btn ta-gho"
            :to="{ name: 'technique-detail', params: { id: from.id } }"
            >取消</router-link
          >
        </div>
      </template>

      <BaseLoadingBlock
        v-else-if="check?.status === 'checking'"
        height="120px"
        class="mt-5"
        role="status"
      >
        正在檢查哪些連結會搬動…
      </BaseLoadingBlock>

      <div v-else-if="check" class="ta-result">
        <div v-if="mergeError && !preview" class="ta-errbox !mb-3.5" role="alert">
          <p class="ta-err">
            <b>{{ mergeError.title }}</b>
          </p>
          <p class="ta-body">{{ mergeError.message }}</p>
        </div>

        <template v-if="check.status === 'rejected'">
          <div class="ta-errbox" role="alert">
            <p class="ta-err">
              <b>{{ from.label }} 和 {{ into.label }} 不能合併</b>
            </p>
            <p class="ta-body">{{ check.message }}</p>
          </div>
          <div class="ta-acts">
            <router-link
              class="ta-btn ta-gho"
              :to="{ name: 'technique-detail', params: { id: from.id } }"
              >取消</router-link
            >
          </div>
        </template>

        <div v-else-if="check.status === 'failed'" class="ta-block" role="alert">
          <b class="ta-err">合併預覽暫時載不到</b>
          <span>資料暫時取不到，過一會兒再試一次。</span>
          <button type="button" class="ta-btn ta-box" @click="runPreview">重新載入</button>
          <span v-if="check.reason">{{ check.reason }}</span>
        </div>

        <template v-else-if="conflicts">
          <div class="ta-errbox" role="alert">
            <p class="ta-err"><b>還不能合併</b></p>
            <p v-if="conflicts.fixable.length" class="ta-body">
              {{ [...new Set(conflicts.fixable.map((c) => c.name))].join('、') }} 同時連到
              {{ from.label }} 和
              {{ into.label }}，兩邊述詞不同。先把述詞改成一樣，再回來合併。目前什麼都沒有改。
            </p>
            <p v-for="message in conflicts.messages" :key="message" class="ta-body">
              {{ message }}
            </p>
            <p v-if="!conflicts.fixable.length" class="ta-body">目前什麼都沒有改。</p>
          </div>
          <ul v-if="conflicts.fixable.length" class="ta-rows !mt-3.5">
            <li v-for="c in conflicts.fixable" :key="c.key">
              <span>
                {{ c.name }}<br />
                <small
                  >{{ from.label }}：{{ predicateLabel(c.link.predicate) }}　{{ into.label }}：{{
                    predicateLabel(c.other.predicate)
                  }}</small
                >
              </span>
              <router-link
                v-if="c.link.kind === 'implementation'"
                class="ta-link"
                :to="{
                  name: 'technique-detail',
                  params: { id: from.id },
                  query: { edit: c.link.object_id, back: into.id },
                }"
              >
                改 {{ from.label }} 的述詞
              </router-link>
              <router-link
                v-else
                class="ta-link"
                :to="{ name: 'article-editor', params: { id: linkEnds(c.link).other.id } }"
              >
                編輯文章
              </router-link>
            </li>
          </ul>
          <div class="ta-acts">
            <router-link
              class="ta-btn ta-gho"
              :to="{ name: 'technique-detail', params: { id: from.id } }"
              >取消</router-link
            >
          </div>
        </template>

        <div v-else-if="preview" class="ta-panel ta-pad ta-note">
          <h2>把 {{ from.label }} 合併到 {{ into.label }}</h2>
          <p class="ta-body !mt-1">
            搬 {{ preview.moved.length }} 條連結，刪 {{ preview.removed.length }} 條重複的；{{
              from.label
            }}
            會停用。合併之後不能自動復原。
          </p>

          <h3>搬到 {{ into.label }} 的連結：{{ preview.moved.length }} 條</h3>
          <ul v-if="preview.moved.length" class="ta-rows">
            <li v-for="link in preview.moved" :key="rowKey(link)">
              <span>
                {{ linkName(link) }}
                <template v-if="link.kind === 'technique'"
                  ><br /><b>→ {{ after(link) }}</b></template
                >
              </span>
              <small>{{ linkType(link) }}{{ link.end_deleted ? '；有一端已刪除' : '' }}</small>
            </li>
          </ul>

          <h3>刪掉的重複連結：{{ preview.removed.length }} 條</h3>
          <ul v-if="preview.removed.length" class="ta-rows">
            <li v-for="link in preview.removed" :key="rowKey(link)">
              <span>{{ linkName(link) }}</span>
              <small>
                {{ linkType(link) }}；{{
                  link.reason === 'self_link'
                    ? '合併後兩端會是同一個技術'
                    : `${into.label} 已經有同一條`
                }}
              </small>
            </li>
          </ul>

          <h3>{{ from.label }} 本身</h3>
          <ul class="ta-dots ta-body">
            <li>標成「已停用」，不會刪除。</li>
            <li>之後 GitHub 同步或匯入文章遇到「{{ from.label }}」，會連到 {{ into.label }}。</li>
            <li>圖譜上不會再顯示 {{ from.label }}。</li>
          </ul>

          <h3 class="ta-err">不能自動復原</h3>
          <p class="ta-body">
            取消停用只會讓
            {{ from.label }}
            回到「啟用中」。搬走的和刪掉的連結都不會回來，要自己查後端的操作紀錄，一條一條補回。
          </p>

          <div v-if="mergeError" class="ta-errbox !mt-3.5" role="alert">
            <p class="ta-err">
              <b>{{ mergeError.title }}</b>
            </p>
            <p class="ta-body">{{ mergeError.message }}</p>
          </div>
          <div class="ta-acts">
            <button
              type="button"
              class="ta-btn ta-box"
              :disabled="busy || mergeError?.blocked"
              @click="confirm"
            >
              {{ busy ? '合併中…' : `合併到 ${into.label}` }}
            </button>
            <router-link
              v-if="!busy"
              class="ta-btn ta-gho"
              :to="{ name: 'technique-detail', params: { id: from.id } }"
              >取消</router-link
            >
            <span v-else class="ta-btn ta-gho" aria-disabled="true">取消</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
