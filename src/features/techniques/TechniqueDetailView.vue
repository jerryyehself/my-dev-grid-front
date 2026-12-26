<script setup lang="ts">
// 單一技術（/admin/techniques/:id）：完整的連結清單、改專案連結的述詞、停用與取消停用。
//
// 每次寫入之後都重新向後端讀一次，畫面照讀回來的結果畫，不照「應該會變成怎樣」推：
// 寫入回錯誤但其實寫成功了（例如回應逾時），讀回來的資料會說實話。
//
// 網址參數（合併頁的衝突清單連過來用）：?edit=<專案 id> 直接打開那一條的編輯，?back=<技術 id> 多一個「回到合併」。
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import BaseEyebrow from '@/components/BaseEyebrow.vue'
import BaseLoadingBlock from '@/components/BaseLoadingBlock.vue'
import BaseStatTile from '@/components/BaseStatTile.vue'
import { ApiHttpError, ApiValidationError, describeLoadError } from '@/api/client'
import { fetchRelations, type RelationDto } from '@/api/ontology'
import { fetchTechniques, type Technique } from '@/api/techniques'
import { LOADING_TEXT } from '@/copy/common'
import TechniqueLinkEditor from './TechniqueLinkEditor.vue'
import TechniqueStatusTag from './TechniqueStatusTag.vue'
import {
  fetchTechniqueLinks,
  releaseLinkToSync,
  setDeprecated,
  setLinkPredicate,
  type TechniqueLink,
} from './techniqueApi'
import { takeNotice } from './techniqueState'
import {
  isDefiniteRejection,
  linkEnds,
  linkName,
  linksByKind,
  predicateLabel,
  uncertainReason,
  withoutPeriod,
  writeFailureReason,
} from './techniqueText'
import './techniques.css'

const route = useRoute()

const techniques = ref<Technique[] | null>(null)
const links = ref<TechniqueLink[]>([])
const relations = ref<RelationDto[]>([])
const loadError = ref<string | null>(null)
const notFound = ref(false)
const notice = ref<string | null>(null)

const panel = ref<'off' | 'on' | null>(null)
const panelError = ref<string | null>(null)
/** 有寫入進行中：其他寫入的按鈕一起鎖住 */
const busy = ref(false)
const editing = ref<number | null>(null)
const editorError = ref<string | null>(null)
const saved = ref<{ linkId: number; text: string } | null>(null)
/** 編輯中的那一條在重讀之後不見了，錯誤改放在專案那一區上面 */
const sectionError = ref<string | null>(null)

const id = computed(() => Number(route.params.id))
const technique = computed(() => techniques.value?.find((t) => t.id === id.value) ?? null)
const ready = computed(() => technique.value !== null && !loadError.value && !notFound.value)
const byKind = computed(() => linksByKind(links.value))
const total = computed(() => links.value.length)
const siblings = computed(() =>
  (techniques.value ?? []).filter((t) => t.title === technique.value?.title && t.id !== id.value),
)
const replacement = computed(
  () => techniques.value?.find((t) => t.id === technique.value?.replacedById) ?? null,
)
const backId = computed(() => {
  const back = Number(route.query.back)
  return techniques.value?.some((t) => t.id === back) ? back : null
})
const readOnlyKinds = computed(() =>
  [byKind.value.documentation.length && '官方文件', byKind.value.technique.length && '其他技術']
    .filter(Boolean)
    .join('和'),
)

/** 換了一個技術就加一，晚到的回應對不上就丟掉 */
let generation = 0

async function read(target: number) {
  return Promise.all([fetchTechniques(), fetchTechniqueLinks(target), fetchRelations()])
}

function apply([list, found, predicates]: Awaited<ReturnType<typeof read>>) {
  techniques.value = list
  links.value = found
  relations.value = predicates
  notFound.value = !list.some((t) => t.id === id.value)
}

async function load() {
  const run = ++generation
  techniques.value = null
  links.value = []
  loadError.value = null
  notFound.value = false
  notice.value = takeNotice()
  panel.value = null
  panelError.value = null
  busy.value = false
  editing.value = null
  editorError.value = null
  saved.value = null
  sectionError.value = null
  try {
    const result = await read(id.value)
    if (run !== generation) return
    apply(result)
    const wanted = Number(route.query.edit)
    const link = byKind.value.implementation.find((l) => l.object_id === wanted)
    if (link) editing.value = link.id
    // 剛合併完跳過來的：合併鈕在頁面下方，捲回那句結果
    if (notice.value) {
      await nextTick()
      root.value?.querySelector('.ta-ok')?.scrollIntoView?.({ block: 'center' })
    }
  } catch (e) {
    if (run !== generation) return
    if (e instanceof ApiHttpError && e.status === 404) notFound.value = true
    else loadError.value = describeLoadError(e)
  }
}

/** 寫入之後重讀。讀不到回 false，畫面保留原本的資料 */
async function refresh(run: number): Promise<boolean> {
  try {
    const result = await read(id.value)
    if (run !== generation) return false
    apply(result)
    return true
  } catch {
    return false
  }
}

watch(
  id,
  () => {
    // 離開這一頁時路由參數先變、元件才卸載，那一下不用再讀
    if (route.name === 'technique-detail') load()
  },
  { immediate: true },
)

const heading = ref<HTMLElement>()
const root = ref<HTMLElement>()
const focus = (selector: string) =>
  root.value?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })

async function openPanel(which: 'off' | 'on') {
  panel.value = which
  panelError.value = null
  notice.value = null
  editing.value = null
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}

async function closePanel() {
  const which = panel.value
  panel.value = null
  await nextTick()
  focus(`[data-panel="${which}"]`)
}

async function changeDeprecation(value: boolean) {
  const current = technique.value
  if (!current || busy.value) return
  const run = generation
  const verb = value ? '停用' : '取消停用'
  busy.value = true
  panelError.value = null
  let failure: unknown = null
  try {
    const updated = await setDeprecated(current.id, value)
    if (run !== generation) return
    // 重讀失敗時至少照寫入的回應畫
    techniques.value = (techniques.value ?? []).map((t) =>
      t.id === updated.id
        ? {
            ...t,
            deprecated: updated.deprecated,
            deprecatedAt: updated.deprecatedAt,
            replacedById: updated.replacedById,
          }
        : t,
    )
  } catch (e) {
    failure = e
  }
  const fresh = await refresh(run)
  if (run !== generation) return
  busy.value = false
  if (technique.value?.deprecated === value) {
    panel.value = null
    notice.value = `${current.label} 已${verb}。`
    return
  }
  if (isDefiniteRejection(failure)) {
    const reason = withoutPeriod(writeFailureReason(failure))
    panelError.value = `沒有${verb}成功：${reason}。資料沒有變，過一會兒再試一次。`
    return
  }
  // 斷線、逾時、5xx：有沒有生效不知道，只能說重讀到什麼
  const state = technique.value?.deprecated ? '已停用' : '啟用中'
  panelError.value = `不確定有沒有${verb}成功：${uncertainReason(failure)}。${
    fresh ? `剛重新讀到的還是「${state}」，過一會兒重新整理頁面確認。` : '重新整理頁面確認。'
  }`
}

function openEditor(link: TechniqueLink) {
  editing.value = link.id
  editorError.value = null
  sectionError.value = null
  saved.value = null
  notice.value = null
  panel.value = null
}

async function closeEditor() {
  const linkId = editing.value
  editing.value = null
  editorError.value = null
  await nextTick()
  focus(`[data-edit="${linkId}"]`)
}

/** relationId 是 null 代表「交還給 GitHub 同步」 */
async function writeLink(link: TechniqueLink, relationId: number | null) {
  const current = technique.value
  if (!current || busy.value) return
  const run = generation
  busy.value = true
  editorError.value = null
  // 送出前同一個專案就已經有這個述詞的話，重讀看到它不代表這次寫成功
  const sameProject = (l: TechniqueLink) =>
    l.kind === 'implementation' && l.object_id === link.object_id
  const alreadyThere = links.value.some((l) => sameProject(l) && l.relation_id === relationId)
  let failure: unknown = null
  try {
    if (relationId === null) await releaseLinkToSync(link.object_id, current.id)
    else await setLinkPredicate(link.object_id, current.id, relationId)
  } catch (e) {
    failure = e
  }
  const fresh = await refresh(run)
  if (run !== generation) return
  busy.value = false

  const project = linkName(link)
  // 後端照「專案與技術這一對」決定改哪一列，所以同一個專案的列都要看
  const rows = links.value.filter(sameProject)
  const row = rows.find((l) => l.id === link.id)
  const result =
    relationId === null
      ? rows.every((l) => l.manually_set_at === null)
        ? (row ?? rows[0])
        : undefined
      : rows.find((l) => l.relation_id === relationId)
  // 回了錯誤、但重讀發現已經是要的樣子（例如回應逾時），照成功處理
  const succeeded =
    failure === null ||
    (fresh && !(failure instanceof ApiValidationError) && !alreadyThere && result !== undefined)

  if (succeeded) {
    editing.value = null
    const shown = fresh ? result : undefined
    saved.value = {
      linkId: shown?.id ?? link.id,
      text: !shown
        ? '已儲存，但讀不到最新的資料。重新整理頁面確認。'
        : relationId === null
          ? `已改回由 GitHub 同步決定，目前是「${predicateLabel(shown.predicate)}」。`
          : `已儲存，改成「${predicateLabel(shown.predicate)}」。`,
    }
    await nextTick()
    root.value?.querySelector('.ta-saved')?.scrollIntoView?.({ block: 'center' })
    focus(`[data-edit="${saved.value.linkId}"]`)
    return
  }

  let message: string
  const taken =
    fresh &&
    failure instanceof ApiValidationError &&
    rows.find((l) => l.relation_id === relationId && l.id !== link.id)
  if (taken && row) {
    message = `沒有儲存。${project} 和 ${current.label} 之間已經另外有一條「${predicateLabel(taken.predicate)}」，同樣的不能有兩條。這一條維持「${predicateLabel(row.predicate)}」。`
  } else if (isDefiniteRejection(failure)) {
    const reason = withoutPeriod(writeFailureReason(failure))
    message = `沒有儲存：${reason}。${row ? `這一條維持「${predicateLabel(row.predicate)}」。` : ''}`
  } else {
    const current = row ? `剛重新讀到的這一條是「${predicateLabel(row.predicate)}」。` : ''
    message = `不確定有沒有儲存成功：${uncertainReason(failure)}。${fresh ? current : ''}重新整理頁面確認。`
  }
  if (row) editorError.value = message
  else {
    editing.value = null
    sectionError.value = message
  }
}
</script>

<template>
  <div ref="root" class="ta">
    <nav class="ta-crumb" aria-label="麵包屑">
      <router-link :to="{ name: 'admin' }"><span>管理</span></router-link>
      <span aria-hidden="true">/</span>
      <router-link :to="{ name: 'technique-list' }"><span>技術</span></router-link>
      <template v-if="ready">
        <span aria-hidden="true">/</span>
        <span>{{ technique!.label }}</span>
      </template>
    </nav>

    <div v-if="loadError !== null" class="ta-block" role="alert">
      <b class="ta-err">技術資料暫時載不到</b>
      <span>資料暫時取不到，過一會兒再試一次。</span>
      <button type="button" class="ta-btn ta-box" @click="load">重新載入</button>
      <span v-if="loadError">{{ loadError }}</span>
    </div>
    <div v-else-if="notFound" class="ta-block" role="alert">
      <span>找不到這個技術。</span>
      <router-link class="ta-link" :to="{ name: 'technique-list' }">回到技術一覽</router-link>
    </div>
    <BaseLoadingBlock v-else-if="!technique" height="240px" role="status">{{
      LOADING_TEXT
    }}</BaseLoadingBlock>

    <template v-else>
      <div v-if="notice" class="ta-ok" role="status">{{ notice }}</div>
      <div class="ta-head">
        <div>
          <BaseEyebrow class="!tracking-[0.2em]">Technique</BaseEyebrow>
          <div class="ta-title">
            <h1>{{ technique.label }}</h1>
            <TechniqueStatusTag :deprecated="technique.deprecated" />
          </div>
          <p class="ta-body !mt-1">
            {{ technique.category }}　類號 {{ technique.classNumber }}　{{
              technique.version ? `版本 ${technique.version}` : '未分版本'
            }}<template v-if="technique.deprecatedAt">
              　停用日期
              <span class="ta-num whitespace-nowrap">{{
                technique.deprecatedAt.slice(0, 10)
              }}</span>
            </template>
          </p>
          <p v-if="replacement" class="ta-body">
            已合併到
            <router-link
              class="ta-link"
              :to="{ name: 'technique-detail', params: { id: replacement.id } }"
            >
              {{ replacement.label }}
            </router-link>
          </p>
          <p v-if="siblings.length" class="ta-body">
            同名的還有：<router-link
              v-for="s in siblings"
              :key="s.id"
              class="ta-link mr-3"
              :to="{ name: 'technique-detail', params: { id: s.id } }"
              >{{ s.label }}</router-link
            >
          </p>
        </div>
        <div v-if="!panel" class="ta-acts">
          <button
            v-if="technique.deprecated"
            type="button"
            class="ta-btn ta-pri"
            data-panel="on"
            :disabled="busy"
            @click="openPanel('on')"
          >
            取消停用
          </button>
          <template v-else>
            <router-link
              class="ta-btn ta-pri"
              :to="{ name: 'technique-merge', params: { id: technique.id } }"
            >
              合併到另一個技術
            </router-link>
            <button
              type="button"
              class="ta-btn ta-pri"
              data-panel="off"
              :disabled="busy"
              @click="openPanel('off')"
            >
              停用
            </button>
          </template>
        </div>
      </div>

      <div
        v-if="panel === 'off'"
        class="ta-panel ta-pad ta-note ta-form"
        role="region"
        aria-labelledby="panel-heading"
      >
        <h2 id="panel-heading" ref="heading" tabindex="-1">停用「{{ technique.label }}」？</h2>
        <ul class="ta-dots ta-body !mt-2">
          <li>停用只影響之後：GitHub 同步和匯入文章會略過 {{ technique.label }}。</li>
          <li v-if="total">
            現有的 {{ total }} 條連結都留著。就算連錯了，專案頁上還是看得到 {{ technique.label }}。
          </li>
          <li v-else>它沒有任何連結，停用後圖譜上不會再顯示。</li>
          <li>資料不會刪除，之後可以取消停用。</li>
        </ul>
        <p class="ta-body !mt-2">
          GitHub 常見的誤判，同步時會自動略過。要把連結整批搬到別的技術，請用合併。
        </p>
        <router-link class="ta-link" :to="{ name: 'technique-merge', params: { id: technique.id } }"
          >合併到另一個技術</router-link
        >
        <p v-if="panelError" class="ta-err" role="alert">{{ panelError }}</p>
        <div class="ta-acts">
          <button
            type="button"
            class="ta-btn ta-pri"
            :disabled="busy"
            @click="changeDeprecation(true)"
          >
            {{ busy ? '停用中…' : '停用' }}
          </button>
          <button type="button" class="ta-btn ta-gho" :disabled="busy" @click="closePanel">
            取消
          </button>
        </div>
      </div>
      <div
        v-if="panel === 'on'"
        class="ta-panel ta-pad ta-note ta-form"
        role="region"
        aria-labelledby="panel-heading"
      >
        <h2 id="panel-heading" ref="heading" tabindex="-1">取消停用「{{ technique.label }}」？</h2>
        <p class="ta-body !mt-2">
          {{
            replacement
              ? `它會回到「啟用中」，但合併時搬到 ${replacement.label} 的連結和刪掉的連結都不會回來。`
              : '它會回到「啟用中」，GitHub 同步和匯入文章會再更新它的連結。'
          }}
        </p>
        <p v-if="panelError" class="ta-err" role="alert">{{ panelError }}</p>
        <div class="ta-acts">
          <button
            type="button"
            class="ta-btn ta-pri"
            :disabled="busy"
            @click="changeDeprecation(false)"
          >
            {{ busy ? '處理中…' : '取消停用' }}
          </button>
          <button type="button" class="ta-btn ta-gho" :disabled="busy" @click="closePanel">
            先不要
          </button>
        </div>
      </div>

      <div class="ta-tiles">
        <BaseStatTile
          v-for="[label, list] in [
            ['專案', byKind.implementation],
            ['文章', byKind.article],
            ['官方文件', byKind.documentation],
            ['其他技術', byKind.technique],
          ] as const"
          :key="label"
          :label="label"
          :value="list.length"
          :class="!list.length && '[&>span:first-child]:!text-(--text-ink-muted)'"
        />
      </div>

      <section class="ta-section">
        <h2>
          專案 · <span class="ta-num">{{ byKind.implementation.length }}</span>
        </h2>
        <p v-if="sectionError" class="ta-err !mb-2" role="alert">{{ sectionError }}</p>
        <div v-if="byKind.implementation.length" class="ta-panel ta-links">
          <div v-for="link in byKind.implementation" :key="link.id" class="ta-row">
            <div class="ta-who">
              {{ linkName(link) }}
              <div v-if="link.skipped_in_reads && link.covered_by_versions?.length" class="ta-hint">
                也連到 {{ link.covered_by_versions.map((v) => v.title).join('、') }}，專案頁只顯示
                {{ link.covered_by_versions.map((v) => v.title).join('、') }}
              </div>
            </div>
            <div class="ta-pred">
              <b>{{ predicateLabel(link.predicate) }}</b>
              <span v-if="link.manually_set_at" class="ta-hint">你改過</span>
            </div>
            <div class="ta-do">
              <button
                v-if="editing !== link.id"
                type="button"
                class="ta-btn ta-gho"
                :data-edit="link.id"
                :aria-label="`改 ${linkName(link)} 的述詞`"
                :disabled="busy"
                @click="openEditor(link)"
              >
                改述詞
              </button>
            </div>
            <TechniqueLinkEditor
              v-if="editing === link.id"
              :link="link"
              :relations="relations"
              :busy="busy"
              :error="editorError"
              @save="writeLink(link, $event)"
              @release="writeLink(link, null)"
              @change="editorError = null"
              @cancel="closeEditor"
            >
              <router-link
                v-if="backId"
                class="ta-link"
                :to="{
                  name: 'technique-merge',
                  params: { id: technique.id },
                  query: { into: backId },
                }"
              >
                回到合併
              </router-link>
            </TechniqueLinkEditor>
            <div v-else-if="saved?.linkId === link.id" class="ta-saved" role="status">
              {{ saved.text }}
              <router-link
                v-if="backId"
                class="ta-link"
                :to="{
                  name: 'technique-merge',
                  params: { id: technique.id },
                  query: { into: backId },
                }"
              >
                回到合併
              </router-link>
            </div>
          </div>
        </div>
        <div v-else class="ta-panel ta-pad ta-body">沒有連到任何專案。</div>
      </section>

      <section class="ta-section">
        <h2>
          文章 · <span class="ta-num">{{ byKind.article.length }}</span>
        </h2>
        <div v-if="byKind.article.length" class="ta-panel ta-links">
          <!-- 文章可能來自兩張連結表，id 只在同一張表裡不重複 -->
          <div v-for="link in byKind.article" :key="`${link.source}-${link.id}`" class="ta-row">
            <div class="ta-who">{{ linkName(link) }}</div>
            <div class="ta-pred">
              <b>{{ predicateLabel(link.predicate) }}</b>
            </div>
            <div class="ta-do">
              <router-link
                class="ta-btn ta-gho"
                :aria-label="`編輯文章 ${linkName(link)}`"
                :to="{ name: 'article-editor', params: { id: linkEnds(link).other.id } }"
              >
                編輯文章
              </router-link>
            </div>
          </div>
        </div>
        <div v-else class="ta-panel ta-pad ta-body">沒有連到任何文章。</div>
        <p v-if="byKind.article.length" class="ta-hint !mt-2">文章的述詞在文章編輯頁改。</p>
      </section>

      <section v-if="byKind.documentation.length" class="ta-section">
        <h2>
          官方文件 · <span class="ta-num">{{ byKind.documentation.length }}</span>
        </h2>
        <div class="ta-panel ta-links">
          <div v-for="link in byKind.documentation" :key="link.id" class="ta-row">
            <div class="ta-who">{{ linkName(link) }}</div>
            <div class="ta-pred">
              <b>{{ predicateLabel(link.predicate) }}</b>
            </div>
          </div>
        </div>
      </section>
      <section v-if="byKind.technique.length" class="ta-section">
        <h2>
          其他技術 · <span class="ta-num">{{ byKind.technique.length }}</span>
        </h2>
        <div class="ta-panel ta-links">
          <div v-for="link in byKind.technique" :key="link.id" class="ta-row">
            <div class="ta-who">{{ linkName(link) }}</div>
            <div class="ta-pred">
              <b>{{ predicateLabel(link.predicate) }}</b>
            </div>
          </div>
        </div>
      </section>
      <p v-if="readOnlyKinds" class="ta-hint !mt-2">{{ readOnlyKinds }}只列出來，不能在這裡改。</p>
    </template>
  </div>
</template>
