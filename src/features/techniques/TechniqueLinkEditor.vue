<script setup lang="ts">
// 改一條專案連結的述詞。只管表單；送出、重讀與錯誤訊息由單一技術頁處理。
import { computed, onMounted, ref, watch } from 'vue'
import type { RelationDto } from '@/api/ontology'
import { useUnsavedChanges } from '@/composables/useUnsavedChanges'
import type { TechniqueLink } from './techniqueApi'
import { PROJECT_PREDICATES, predicateLabel } from './techniqueText'

const props = defineProps<{
  link: TechniqueLink
  relations: RelationDto[]
  busy: boolean
  /** 上一次沒有儲存成功的說明 */
  error: string | null
}>()
const emit = defineEmits<{ save: [relationId: number]; release: []; cancel: []; change: [] }>()

const value = ref(props.link.relation_id)
watch(
  () => props.link.relation_id,
  (id) => (value.value = id),
)
useUnsavedChanges(() => value.value !== props.link.relation_id)

const options = computed(() => {
  const list: { id: number; name: string; label: string; hint: string }[] = []
  for (const p of PROJECT_PREDICATES) {
    const relation = props.relations.find((r) => r.name === p.name)
    if (relation) list.push({ id: relation.id, name: p.name, label: p.label, hint: p.hint })
  }
  // 目前是這三個以外的述詞時也要看得到現值
  if (!list.some((o) => o.id === props.link.relation_id)) {
    list.push({
      id: props.link.relation_id,
      name: props.link.predicate ?? '',
      label: predicateLabel(props.link.predicate),
      hint: '',
    })
  }
  return list
})

const hint = computed(() => options.value.find((o) => o.id === value.value)?.hint ?? '')
const manual = computed(() => props.link.manually_set_at !== null)
// AI 輔助只有手動指定才會有，同步不會改回來，所以不給「交還」
const isAssist = computed(() => props.link.predicate === 'assists')

const select = ref<HTMLSelectElement>()
const root = ref<HTMLElement>()
onMounted(() => {
  select.value?.focus({ preventScroll: true })
  root.value?.scrollIntoView?.({ block: 'center' })
})
</script>

<template>
  <div ref="root" class="ta-editor">
    <label>
      <span class="ta-lab">述詞</span>
      <span class="ta-sel">
        <select
          ref="select"
          v-model="value"
          :disabled="busy"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? 'predicate-error' : undefined"
          @change="emit('change')"
        >
          <option v-for="o in options" :key="o.id" :value="o.id">{{ o.label }}</option>
        </select>
      </span>
    </label>
    <p v-if="error" id="predicate-error" class="ta-err !mt-2" role="alert">{{ error }}</p>
    <p class="ta-body !mt-2">{{ hint }}</p>
    <p class="ta-hint">
      <template v-if="!manual">儲存之後會標成「你改過」，GitHub 同步不會再動它。</template>
      <template v-else-if="isAssist">
        這一條你改過，GitHub 同步不會再動它。要改回由 GitHub 同步決定，請先改成「使用」並儲存。
      </template>
      <template v-else>
        這一條你改過，GitHub
        同步不會再動它。改回由同步決定之後，會先維持現在的述詞；同步只會把「關於」改成「使用」，不會反過來改。
      </template>
    </p>
    <div class="ta-acts">
      <button
        type="button"
        class="ta-btn ta-pri"
        :disabled="busy || value === link.relation_id"
        @click="emit('save', value)"
      >
        {{ busy ? '儲存中…' : '儲存' }}
      </button>
      <button type="button" class="ta-btn ta-gho" :disabled="busy" @click="emit('cancel')">
        取消
      </button>
    </div>
    <div v-if="manual && !isAssist">
      <button type="button" class="ta-btn ta-gho" :disabled="busy" @click="emit('release')">
        改回由 GitHub 同步決定
      </button>
    </div>
    <slot />
  </div>
</template>
