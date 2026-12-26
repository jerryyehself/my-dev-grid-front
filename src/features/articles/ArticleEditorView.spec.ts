import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import ArticleEditorView from './ArticleEditorView.vue'
import { ApiValidationError, apiPut } from '@/api/client'
import { createArticle, fetchArticle, updateArticle } from '@/api/articles'
import { fetchRelations, fetchScopes } from '@/api/ontology'
import { hasUnsavedChanges } from '@/composables/useUnsavedChanges'

const defaultArticle = vi.hoisted(() => ({
  id: 1, type: 3, title: '文章', body: '內文', status: 0,
  creation_date: null, created_at: null, updated_at: null,
  scope: { id: 3, name: 'post', full_call_number: '0030' },
  techniques: [{ id: 8, title: '技術一', relation_id: 1 }, { id: 9, title: '技術二', relation_id: 1 }],
  implementations: [{ id: 10, title: '實作一', relation_id: 1 }],
}))

vi.mock('@/api/articles', () => ({
  fetchArticle: vi.fn().mockResolvedValue(defaultArticle),
  updateArticle: vi.fn(), createArticle: vi.fn(),
}))
vi.mock('@/api/ontology', async (original) => ({
  ...await original<typeof import('@/api/ontology')>(),
  fetchRelations: vi.fn().mockResolvedValue([{ id: 1, name: 'documents', reverse_id: 2 }, { id: 2, name: 'documentedBy', reverse_id: 1 }]),
  fetchScopes: vi.fn().mockResolvedValue([{ id: 3, name: 'post', full_call_number: '0030' }]),
  fetchTechniqueOptions: vi.fn().mockResolvedValue([]),
}))

let graphPage: () => Promise<{ template: string }>

async function mountView(path = '/articles/1/edit') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/articles/new', name: 'article-new', component: ArticleEditorView },
    { path: '/articles/:id/edit', name: 'article-editor', component: ArticleEditorView },
    { path: '/articles/:id', name: 'article-detail', component: { template: '<div />' } },
    { path: '/graph', name: 'graph', component: () => graphPage() },
  ] })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(ArticleEditorView, { global: { plugins: [router], stubs: { MarkdownBody: true, GraphLinkPicker: {
    emits: ['create'],
    template: `<button @click="$emit('create', { family: 'technique', entity: { id: 11, title: '技術三', scope: null }, predicate: 'documents', reverse: 'documentedBy' })">建立測試連結</button>`,
  } } } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(fetchArticle).mockReset().mockResolvedValue(defaultArticle)
  vi.mocked(updateArticle).mockReset()
})

afterEach(() => { vi.unstubAllGlobals() })

describe('ArticleEditorView', () => {
  it('它應該只採用最後選取且完成讀取的檔案', async () => {
    const readers: TestFileReader[] = []
    class TestFileReader {
      result: string | ArrayBuffer | null = null
      onload: (() => void) | null = null
      constructor() { readers.push(this) }
      readAsText() {}
    }
    vi.stubGlobal('FileReader', TestFileReader)
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true))
    const wrapper = await mountView()
    const input = wrapper.get('input[type="file"]')
    const selectFile = async (name: string) => {
      Object.defineProperty(input.element, 'files', { value: [new File([''], name)], configurable: true })
      await input.trigger('change')
    }
    await selectFile('A.md')
    await selectFile('B.md')
    readers[1]!.result = 'B 的內容'
    readers[1]!.onload!()
    readers[0]!.result = 'A 的內容'
    readers[0]!.onload!()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('textarea').element.value).toBe('B 的內容')
    wrapper.unmount()
  })

  it('它應該在讀檔期間手動編輯後再次確認，取消時保留手動內容', async () => {
    const readers: TestFileReader[] = []
    class TestFileReader {
      result: string | ArrayBuffer | null = null
      onload: (() => void) | null = null
      constructor() { readers.push(this) }
      readAsText() {}
    }
    vi.stubGlobal('FileReader', TestFileReader)
    const confirm = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false)
    vi.stubGlobal('confirm', confirm)
    const wrapper = await mountView()
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([''], 'A.md')], configurable: true })
    await input.trigger('change')
    await wrapper.get('textarea').setValue('手動內容')
    const reader = readers[0]!
    reader.result = 'A 的內容'
    reader.onload!()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('textarea').element.value).toBe('手動內容')
    expect(confirm).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('它應該在讀檔期間手動編輯後再次確認，確認時採用檔案內容', async () => {
    const readers: TestFileReader[] = []
    class TestFileReader {
      result: string | ArrayBuffer | null = null
      onload: (() => void) | null = null
      constructor() { readers.push(this) }
      readAsText() {}
    }
    vi.stubGlobal('FileReader', TestFileReader)
    const confirm = vi.fn().mockReturnValue(true)
    vi.stubGlobal('confirm', confirm)
    const wrapper = await mountView()
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([''], 'A.md')], configurable: true })
    await input.trigger('change')
    await wrapper.get('textarea').setValue('手動內容')
    const reader = readers[0]!
    reader.result = 'A 的內容'
    reader.onload!()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('textarea').element.value).toBe('A 的內容')
    expect(confirm).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  describe('插入腳註', () => {
    const findButton = (wrapper: Awaited<ReturnType<typeof mountView>>) =>
      wrapper.findAll('button').find((b) => b.text() === '插入腳註')!

    it('它應該不再顯示本地暫存的邊註區塊', async () => {
      const wrapper = await mountView()
      expect(wrapper.text()).not.toContain('Margins')
      expect(wrapper.text()).not.toContain('新增邊註')
      wrapper.unmount()
    })

    it('它應該在游標處放引用、文末補定義，並把游標移到定義之後', async () => {
      const wrapper = await mountView()
      const textarea = wrapper.get('textarea').element
      await wrapper.get('textarea').setValue('前面後面')
      textarea.setSelectionRange(2, 2)

      await findButton(wrapper).trigger('click')

      expect(textarea.value).toBe('前面[^1]後面\n\n[^1]: ')
      expect(textarea.selectionStart).toBe(textarea.value.length)
      expect(textarea.selectionEnd).toBe(textarea.value.length)
      // v-model 有跟著更新：再按一次會接著用 2，而不是從舊內容算
      textarea.setSelectionRange(0, 0)
      await findButton(wrapper).trigger('click')
      expect(textarea.value).toBe('[^2]前面[^1]後面\n\n[^1]: \n[^2]: ')
      wrapper.unmount()
    })

    describe('execCommand 的結果', () => {
      // jsdom 沒有 document.execCommand，預設走退回路徑；這裡替換成指定行為的版本
      // impl 收到要插入的文字（execCommand 的第三個參數），回傳 execCommand 的回報
      const stubExecCommand = (impl: (text: string) => boolean) => {
        const execCommand = vi.fn((command: string, showUi?: boolean, value?: string) => impl(value ?? ''))
        Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true, writable: true })
      }
      afterEach(() => {
        Reflect.deleteProperty(document, 'execCommand')
      })

      it('它應該在 execCommand 成功且內容正確時照用它的結果，不再重複插入', async () => {
        const wrapper = await mountView()
        const textarea = wrapper.get('textarea').element
        await wrapper.get('textarea').setValue('前面後面')
        textarea.setSelectionRange(2, 2)
        stubExecCommand((text) => {
          textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end')
          textarea.dispatchEvent(new Event('input', { bubbles: true }))
          return true
        })

        await findButton(wrapper).trigger('click')

        expect(document.execCommand).toHaveBeenCalledWith('insertText', false, expect.any(String))
        expect(textarea.value).toBe('前面[^1]後面\n\n[^1]: ')
        wrapper.unmount()
      })

      it.each([
        { kind: '回報成功但 textarea 完全沒動', mutate: () => {} },
        { kind: '回報成功但只插進一半', mutate: (t: HTMLTextAreaElement) => { t.value = '前面[^1]後面' } },
        { kind: '回報成功但文字被改寫', mutate: (t: HTMLTextAreaElement) => { t.value = '前面???後面\n\n[^1]: ' } },
      ])('它應該在 execCommand $kind 時，把 textarea 直接設成預期內容並送 input 事件，v-model 跟上', async ({ mutate }) => {
        const wrapper = await mountView()
        const textarea = wrapper.get('textarea').element
        await wrapper.get('textarea').setValue('前面後面')
        textarea.setSelectionRange(2, 2)
        stubExecCommand(() => {
          mutate(textarea)
          return true
        })
        const onInput = vi.fn()
        textarea.addEventListener('input', onInput)

        await findButton(wrapper).trigger('click')

        expect(textarea.value).toBe('前面[^1]後面\n\n[^1]: ')
        expect(textarea.value.match(/\[\^1\]/g)).toHaveLength(2)
        expect(onInput).toHaveBeenCalled()
        // v-model 有更新：再按一次接著用 2，而不是從舊內容算
        textarea.setSelectionRange(0, 0)
        stubExecCommand(() => false)
        await findButton(wrapper).trigger('click')
        expect(textarea.value).toBe('[^2]前面[^1]後面\n\n[^1]: \n[^2]: ')
        wrapper.unmount()
      })

      it('它應該在 execCommand 回傳 false 時退回 setRangeText 插入一次', async () => {
        const wrapper = await mountView()
        const textarea = wrapper.get('textarea').element
        await wrapper.get('textarea').setValue('前面後面')
        textarea.setSelectionRange(2, 2)
        stubExecCommand(() => false)

        await findButton(wrapper).trigger('click')

        expect(textarea.value).toBe('前面[^1]後面\n\n[^1]: ')
        wrapper.unmount()
      })
    })

    it('它應該有選取文字時保留選取、把引用放在選取範圍後面', async () => {
      const wrapper = await mountView()
      const textarea = wrapper.get('textarea').element
      await wrapper.get('textarea').setValue('這是重點文字，後面')
      textarea.setSelectionRange(2, 6)

      await findButton(wrapper).trigger('click')

      expect(textarea.value).toBe('這是重點文字[^1]，後面\n\n[^1]: ')
      wrapper.unmount()
    })

    it('它應該在剛載入的 CRLF 內文上，依 textarea 的游標位置插入，引用只放一次、定義只有一份', async () => {
      // 後端存的（或匯入的 .md）內文是 \r\n；瀏覽器的 textarea.value 一律正規化成 \n，
      // 游標位置是以 \n 版本算的。若拿 body.value（還是 \r\n）去算插入位置，
      // 引用會落在錯的偏移、文字重複。
      vi.mocked(fetchArticle).mockResolvedValue({ ...defaultArticle, body: '第一行\r\n第二行' })
      const wrapper = await mountView()
      const textarea = wrapper.get('textarea').element
      expect(textarea.value).toBe('第一行\n第二行')
      textarea.setSelectionRange(4, 4) // 換行之後、「第二行」之前

      await findButton(wrapper).trigger('click')

      expect(textarea.value).toBe('第一行\n[^1]第二行\n\n[^1]: ')
      expect(textarea.value.match(/\[\^1\]/g)).toHaveLength(2) // 一個引用＋一個定義
      expect(textarea.selectionStart).toBe(textarea.value.length)
      wrapper.unmount()
    })

    it('它應該在剛載入的文章上只按插入腳註就標成尚未儲存', async () => {
      const wrapper = await mountView()
      // 頂欄狀態點旁的字；頁面別處（建立日期）也會出現「尚未儲存」，不能整頁比對
      const saveMarker = () => wrapper.get('span.w-1\\.5.h-1\\.5').element.parentElement!.textContent!.trim()
      expect(saveMarker()).toBe('未變更')
      wrapper.get('textarea').element.setSelectionRange(0, 0)

      await findButton(wrapper).trigger('click')

      expect(saveMarker()).toBe('尚未儲存')
      wrapper.unmount()
    })

    it('它應該讓按鈕是可用鍵盤操作的 button，在預覽模式停用', async () => {
      const wrapper = await mountView()
      const button = findButton(wrapper)
      expect(button.element.tagName).toBe('BUTTON')
      expect(button.attributes('type')).toBe('button')
      expect(button.attributes('disabled')).toBeUndefined()

      const preview = wrapper.findAll('button, [role="radio"], [role="tab"]').find((b) => b.text() === '預覽')!
      await preview.trigger('click')

      expect(findButton(wrapper).attributes('disabled')).toBeDefined()
      wrapper.unmount()
    })
  })

  it('它應該在述詞不存在時阻止送出並提示刪除連結，刪除後可以儲存', async () => {
    vi.mocked(fetchArticle).mockResolvedValue({
      ...defaultArticle,
      techniques: [{ id: 8, title: '失效技術', relation_id: 999 }],
      implementations: [],
    })
    vi.mocked(updateArticle).mockResolvedValue({ data: { id: 1 } } as never)
    const wrapper = await mountView()
    await wrapper.get('textarea').setValue('更新後的內文')
    await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
    await flushPromises()
    const removeButton = wrapper.get('button[aria-label="移除跟 失效技術 的關聯"]')
    const row = removeButton.element.parentElement!.parentElement!
    expect(updateArticle).not.toHaveBeenCalled()
    expect(row.textContent).toContain('找不到這條連結的述詞，請刪除後重新建立')
    await removeButton.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
    await flushPromises()
    expect(updateArticle).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updateArticle).mock.calls[0]?.[1]).toMatchObject({ techniques: [] })
    wrapper.unmount()
  })

  it('它應該將 422 的第二筆技術與第一筆實作錯誤放在各自連結旁並保留其他欄位錯誤', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 422, ok: false, json: async () => ({
      errors: { 'techniques.1.relation_id': ['技術述詞不符'], 'implementations.0.relation_id': ['實作述詞不符'], title: ['標題錯誤'] },
    }) }))
    vi.mocked(updateArticle).mockImplementation((id, payload) => apiPut(`/articles/${id}`, payload))
    const wrapper = await mountView()
    await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
    await flushPromises()
    const row = (name: string) => wrapper.get(`button[aria-label="移除跟 ${name} 的關聯"]`).element.parentElement!.parentElement!
    expect(row('技術一').textContent).not.toContain('技術述詞不符')
    expect(row('技術二').textContent).toContain('技術述詞不符')
    expect(row('實作一').textContent).toContain('實作述詞不符')
    expect(wrapper.text()).toContain('標題錯誤')
    expect(vi.mocked(updateArticle).mock.calls[0]?.[1]).toMatchObject({ techniques: [{ id: 8, relation_id: 1 }, { id: 9, relation_id: 1 }] })
    await wrapper.get('button[aria-label="移除跟 技術一 的關聯"]').trigger('click')
    expect(row('技術二').textContent).toContain('技術述詞不符')
    wrapper.unmount()
  })
  describe('技術關聯的方向', () => {
    // 文章存成文件時文章是主詞；搬過之後連結表固定以技術為主詞
    const PREDICATES = [
      { id: 18, name: 'about', reverse_id: 19, full_call_number: '0110' },
      { id: 19, name: 'subjectOf', reverse_id: 18, full_call_number: '1010' },
      { id: 37, name: 'discussesTechnique', reverse_id: 38, full_call_number: '2130' },
      { id: 38, name: 'techniqueDiscussedBy', reverse_id: 37, full_call_number: '1230' },
      { id: 39, name: 'discussesProject', reverse_id: 40, full_call_number: '2270' },
      { id: 40, name: 'projectDiscussedBy', reverse_id: 39, full_call_number: '2275' },
    ]
    it.each([
      ['還沒搬', 18, 'about', '反向：visualization subjectOf 這篇文章'],
      ['搬過', 38, 'discussesTechnique', '反向：visualization techniqueDiscussedBy 這篇文章'],
    ])('它應該在文章%s時，述詞從文章念、反向從技術念，存檔送回原本的述詞', async (name, relationId, predicate, reverse) => {
      vi.mocked(fetchRelations).mockResolvedValueOnce(PREDICATES)
      vi.mocked(fetchArticle).mockResolvedValue({
        ...defaultArticle,
        techniques: [{ id: 8, title: 'visualization', relation_id: relationId }],
        implementations: [{ id: 10, title: '實作一', relation_id: 39 }],
      })
      vi.mocked(updateArticle).mockResolvedValue({ data: { id: 1 } } as never)
      const wrapper = await mountView()
      const row = (name: string) =>
        wrapper.get(`button[aria-label="移除跟 ${name} 的關聯"]`).element.parentElement!.parentElement!
      const predicateOf = (name: string) => row(name).querySelector('span.rounded-full.border')!.textContent!.trim()

      expect(predicateOf('visualization')).toBe(predicate)
      expect(row('visualization').textContent).toContain(reverse)
      expect(predicateOf('實作一')).toBe('discussesProject')
      expect(row('實作一').textContent).toContain('反向：實作一 projectDiscussedBy 這篇文章')

      await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
      await flushPromises()
      expect(vi.mocked(updateArticle).mock.calls[0]?.[1].techniques).toEqual([{ id: 8, relation_id: relationId }])
      wrapper.unmount()
    })
  })

  describe('還沒儲存的內容', () => {
    const saveDraft = async (w: Awaited<ReturnType<typeof mountView>>) => {
      await w.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
      await flushPromises()
    }

    it('它應該在改過之後算有，存好之後算沒有', async () => {
      vi.mocked(updateArticle).mockResolvedValue({ data: { id: 1 } } as never)
      const wrapper = await mountView()
      expect(hasUnsavedChanges()).toBe(false)
      await wrapper.get('textarea').setValue('改過')
      expect(hasUnsavedChanges()).toBe(true)
      await saveDraft(wrapper)
      expect(hasUnsavedChanges()).toBe(false)
      wrapper.unmount()
    })

    it('它應該在送出中算有；送出之後又改的，存好了也還算有', async () => {
      let saved!: () => void
      vi.mocked(updateArticle).mockReturnValue(new Promise((r) => (saved = () => r({ data: { id: 1 } } as never))))
      const wrapper = await mountView()
      await saveDraft(wrapper)
      expect(hasUnsavedChanges()).toBe(true)
      await wrapper.get('textarea').setValue('送出之後又改')
      saved()
      await flushPromises()
      expect(hasUnsavedChanges()).toBe(true)
      wrapper.unmount()
      expect(hasUnsavedChanges()).toBe(false)
    })
  })

  it('它應該將一般儲存失敗照原方式顯示', async () => {
    vi.mocked(updateArticle).mockRejectedValue(new Error('連線失敗'))
    const wrapper = await mountView()
    await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('連線失敗')
    wrapper.unmount()
  })
  it('它應該依各族 payload 索引對應交錯新增的連結，且刪除後不錯置訊息', async () => {
    vi.mocked(updateArticle).mockRejectedValue(new ApiValidationError({ 'techniques.2.relation_id': '新增技術不符' }))
    const wrapper = await mountView()
    await wrapper.findAll('button').find((b) => b.text() === '新增關聯')!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === '建立測試連結')!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
    await flushPromises()
    const row = (name: string) => wrapper.get(`button[aria-label="移除跟 ${name} 的關聯"]`).element.parentElement!.parentElement!
    expect(row('技術三').textContent).toContain('新增技術不符')
    expect(row('實作一').textContent).not.toContain('新增技術不符')
    await wrapper.get('button[aria-label="移除跟 技術一 的關聯"]').trigger('click')
    expect(row('技術三').textContent).toContain('新增技術不符')
    wrapper.unmount()
  })
  it('它應該不顯示 422 訊息裡的內部欄位名，對不上位置的欄位改放整頁訊息', async () => {
    vi.mocked(updateArticle).mockRejectedValue(new ApiValidationError({
      'techniques.1.relation_id': 'techniques.1：關係「documents」的主詞端必須屬於分類「post」，但這筆資料的分類是「framework」。',
      'implementations.0.relation_id': 'The selected implementations.0.relation id is invalid.',
      title: ' title 必填',
      type: 'The selected type is invalid.',
      'techniques.0.id': 'The selected techniques.0.id is invalid.',
      status: 'status 格式錯誤',
    }))
    const wrapper = await mountView()
    await wrapper.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
    await flushPromises()
    const row = (name: string) => wrapper.get(`button[aria-label="移除跟 ${name} 的關聯"]`).element.parentElement!.parentElement!
    expect(row('技術二').textContent).toContain('關係「documents」的主詞端必須屬於分類「post」')
    expect(row('實作一').textContent).toContain('這條關聯的述詞沒通過檢查，請換一個述詞，或移除這條關聯。')
    expect(wrapper.text()).toContain('標題 必填')
    expect(wrapper.text()).toContain('分類號沒有通過檢查，請修正後再儲存。；這條關聯連到的對象已經找不到，請移除這條關聯後重新加入。；有欄位沒通過檢查，請確認內容後再儲存。')
    expect(wrapper.text()).not.toMatch(/(techniques|implementations)\.\d|relation id|title 必填|status 格式/i)
    wrapper.unmount()
  })
  describe('分類已被刪除', () => {
    // 詳情的 type 還在、scope 已是 null：後端軟刪除分類之後的樣子。
    const orphanArticle = { ...defaultArticle, type: 7, scope: null }
    const scopeButtons = (w: Awaited<ReturnType<typeof mountView>>) =>
      w.findAll('button').filter((b) => /^00\d0/.test(b.text()))
    const saveDraftButton = (w: Awaited<ReturnType<typeof mountView>>) =>
      w.findAll('button').find((b) => b.text() === '存草稿')!

    it('它應該在 scope 為 null 時不選任何分類號、顯示已刪除的提示，且存草稿不送出請求', async () => {
      vi.mocked(fetchArticle).mockResolvedValue(orphanArticle)
      const wrapper = await mountView()

      expect(scopeButtons(wrapper).length).toBeGreaterThan(0)
      expect(scopeButtons(wrapper).every((b) => !b.classes().includes('bg-(--bg-folder)'))).toBe(true)
      expect(wrapper.text()).toContain('原本的分類已被刪除，請重新選擇')

      await saveDraftButton(wrapper).trigger('click')
      await flushPromises()

      expect(updateArticle).not.toHaveBeenCalled()
      expect(wrapper.get('[role="alert"]').text()).toContain('還沒選分類號')
      expect(wrapper.text()).not.toContain('分類號清單還沒載入完成')
      wrapper.unmount()
    })

    it('它應該只列出文章能用的 post 分類，重選後送出它的 id 並收起提示', async () => {
      vi.mocked(fetchArticle).mockResolvedValue(orphanArticle)
      vi.mocked(fetchScopes).mockResolvedValueOnce([
        { id: 3, name: 'post', full_call_number: '0030' },
        { id: 2, name: 'sourcesite', full_call_number: '0010' },
      ] as never)
      vi.mocked(updateArticle).mockResolvedValue({ data: { id: 1 } } as never)
      const wrapper = await mountView()

      expect(scopeButtons(wrapper)).toHaveLength(1)
      await scopeButtons(wrapper).find((b) => b.text().includes('post'))!.trigger('click')
      expect(wrapper.text()).not.toContain('原本的分類已被刪除')
      await saveDraftButton(wrapper).trigger('click')
      await flushPromises()

      expect(updateArticle).toHaveBeenCalledTimes(1)
      expect(vi.mocked(updateArticle).mock.calls[0]?.[1]).toMatchObject({ type: 3 })
      wrapper.unmount()
    })

    it('它應該在詳情的分類不在載入的可選清單裡時，跟分類被刪除一樣顯示重選提示並擋下存檔', async () => {
      vi.mocked(fetchArticle).mockResolvedValue({
        ...defaultArticle,
        type: 9,
        scope: { id: 9, name: 'legacy', full_call_number: '0090' },
      })
      const wrapper = await mountView()

      expect(scopeButtons(wrapper).every((b) => !b.classes().includes('bg-(--bg-folder)'))).toBe(true)
      expect(wrapper.text()).toContain('原本的分類不在可選清單裡，請重新選擇')

      await saveDraftButton(wrapper).trigger('click')
      await flushPromises()

      expect(updateArticle).not.toHaveBeenCalled()
      expect(wrapper.get('[role="alert"]').text()).toContain('還沒選分類號')
      expect(wrapper.text()).not.toContain('分類號清單還沒載入完成')
      wrapper.unmount()
    })

    it('它應該在可選清單還沒載入完成前不顯示重選提示', async () => {
      vi.mocked(fetchScopes).mockReturnValueOnce(new Promise(() => {}))
      const wrapper = await mountView()

      expect(wrapper.text()).not.toContain('請重新選擇')
      wrapper.unmount()
    })

    it('它應該在重選有效分類後收掉整頁的「還沒選分類號」訊息', async () => {
      vi.mocked(fetchArticle).mockResolvedValue(orphanArticle)
      const wrapper = await mountView()
      await saveDraftButton(wrapper).trigger('click')
      await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(true)

      await scopeButtons(wrapper)[0]!.trigger('click')

      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('還沒選分類號')
      wrapper.unmount()
    })

    it('它應該在重選分類時保留跟分類無關的整頁錯誤', async () => {
      vi.mocked(updateArticle).mockRejectedValue(new Error('連線失敗'))
      const wrapper = await mountView()
      await saveDraftButton(wrapper).trigger('click')
      await flushPromises()

      await scopeButtons(wrapper)[0]!.trigger('click')

      expect(wrapper.get('[role="alert"]').text()).toContain('連線失敗')
      wrapper.unmount()
    })

    it('它應該在 scope 有值時照原樣選中該分類且不顯示已刪除的提示', async () => {
      const wrapper = await mountView()

      expect(wrapper.text()).not.toContain('已被刪除')
      expect(scopeButtons(wrapper).filter((b) => b.classes().includes('bg-(--bg-folder)'))).toHaveLength(1)
      wrapper.unmount()
    })

    it('它應該在新增文章時仍預設選中 0030', async () => {
      const wrapper = await mountView('/articles/new')

      expect(wrapper.text()).not.toContain('已被刪除')
      const selected = scopeButtons(wrapper).filter((b) => b.classes().includes('bg-(--bg-folder)'))
      expect(selected).toHaveLength(1)
      expect(selected[0]!.text()).toContain('0030')
      wrapper.unmount()
    })
  })

  describe('換過編號的文章', () => {
    // 搬到 implementations 的文章：編號加 11，分類是作品
    const moved = { ...defaultArticle, id: 25, type: 13, scope: { id: 13, name: 'work', full_call_number: '2010' } }
    const saveDraft = async (w: Awaited<ReturnType<typeof mountView>>) => {
      await w.findAll('button').find((b) => b.text() === '存草稿')!.trigger('click')
      await flushPromises()
    }

    it('它應該把舊編號的網址換成目前的，留著查詢參數與 #段落，只抓一次', async () => {
      vi.mocked(fetchArticle).mockResolvedValue(moved)
      const wrapper = await mountView('/articles/14/edit?from=import#s1')
      expect(wrapper.vm.$router.currentRoute.value.fullPath).toBe('/articles/25/edit?from=import#s1')
      expect(vi.mocked(fetchArticle).mock.calls).toEqual([[14]])
      expect(wrapper.get('textarea').element.value).toBe('內文')
      expect(wrapper.find('a[href="/articles/25"]').exists()).toBe(true)
      wrapper.unmount()
    })

    it('它應該用目前的編號存檔，分類照文章（post）送', async () => {
      vi.mocked(fetchArticle).mockResolvedValue(moved)
      vi.mocked(updateArticle).mockResolvedValue({ data: moved, message: '' })
      const wrapper = await mountView('/articles/14/edit')
      expect(wrapper.text()).not.toContain('請重新選擇')
      await saveDraft(wrapper)
      expect(vi.mocked(updateArticle).mock.calls[0]).toMatchObject([25, { type: 3 }])
      wrapper.unmount()
    })

    it('它應該在還是同一篇時不重抓，沒存的內容留著', async () => {
      const wrapper = await mountView()
      await wrapper.get('textarea').setValue('還沒存')
      await wrapper.vm.$router.push('/articles/1/edit#s2')
      await flushPromises()
      expect(wrapper.get('textarea').element.value).toBe('還沒存')
      expect(fetchArticle).toHaveBeenCalledTimes(1)
      wrapper.unmount()
    })

    it('它應該丟掉換到別篇之後才回來的舊文章', async () => {
      let answer!: (a: typeof defaultArticle) => void
      vi.mocked(fetchArticle).mockImplementation((id) =>
        id === 1 ? new Promise((r) => (answer = r)) : Promise.resolve({ ...defaultArticle, id, body: '第二篇' }),
      )
      const wrapper = await mountView()
      await wrapper.vm.$router.push('/articles/2/edit')
      await flushPromises()
      answer(defaultArticle)
      await flushPromises()
      expect(wrapper.vm.$router.currentRoute.value.path).toBe('/articles/2/edit')
      expect(wrapper.get('textarea').element.value).toBe('第二篇')
      wrapper.unmount()
    })

    it('它應該在換到別篇之後才等到舊編號的回應時，網址與內容都留在新的那一篇', async () => {
      let answer!: (a: typeof moved) => void
      vi.mocked(fetchArticle).mockImplementation((id) =>
        id === 14 ? new Promise((r) => (answer = r)) : Promise.resolve({ ...defaultArticle, id, body: '第二篇' }),
      )
      const wrapper = await mountView('/articles/14/edit')
      await wrapper.vm.$router.push('/articles/27/edit')
      await flushPromises()
      answer(moved)
      await flushPromises()
      expect(wrapper.vm.$router.currentRoute.value.path).toBe('/articles/27/edit')
      expect(wrapper.get('textarea').element.value).toBe('第二篇')
      wrapper.unmount()
    })

    describe('用舊編號開啟時點了別頁，那一頁的檔案卻載不到', () => {
      it.each([
        ['文章先回來', true],
        ['檔案先載入失敗', false],
      ])('它應該在 #段落 改變時留著沒存的內容，並補換網址：%s', async (name, articleFirst) => {
        let answer!: (a: typeof moved) => void
        let fail!: (e: Error) => void
        vi.mocked(fetchArticle).mockReturnValue(new Promise((r) => (answer = r)))
        graphPage = () => new Promise((resolve, reject) => (fail = reject))
        const wrapper = await mountView('/articles/14/edit?from=import')
        const { $router: router } = wrapper.vm
        router.onError(() => {})
        const leaving = router.push('/graph').catch(() => {})
        await flushPromises()
        const steps = [() => answer(moved), () => fail(new Error('載不到'))]
        for (const step of articleFirst ? steps : steps.reverse()) {
          step()
          await flushPromises()
        }
        await leaving

        await wrapper.get('textarea').setValue('還沒存')
        await router.push('/articles/14/edit?from=import#s2')
        await flushPromises()

        expect(wrapper.get('textarea').element.value).toBe('還沒存')
        expect(fetchArticle).toHaveBeenCalledTimes(1)
        expect(router.currentRoute.value.fullPath).toBe('/articles/25/edit?from=import#s2')
        // 換到真的不同的一篇還是要重抓
        await router.push('/articles/26/edit')
        await flushPromises()
        expect(fetchArticle).toHaveBeenCalledTimes(2)
        wrapper.unmount()
      })
    })

    it('它應該在新增之後換到那篇的編輯頁並讀回來', async () => {
      vi.mocked(createArticle).mockResolvedValue({ data: { ...defaultArticle, id: 40 }, message: '' })
      vi.mocked(fetchArticle).mockResolvedValue({ ...defaultArticle, id: 40, title: '新文章' })
      const wrapper = await mountView('/articles/new')
      await wrapper.get('input').setValue('新文章')
      await wrapper.get('textarea').setValue('內文')
      await saveDraft(wrapper)
      expect(vi.mocked(createArticle).mock.calls[0]?.[0]).toMatchObject({ type: 3, title: '新文章' })
      expect(wrapper.vm.$router.currentRoute.value.fullPath).toBe('/articles/40/edit')
      expect(vi.mocked(fetchArticle).mock.calls).toEqual([[40]])
      wrapper.unmount()
    })
  })
})
