import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import TechniqueDetailView from './TechniqueDetailView.vue'
import TechniqueListView from './TechniqueListView.vue'
import TechniqueMergeView from './TechniqueMergeView.vue'

/** 測試用：掛一個只有技術管理頁（其他路由放空殼）的 router-view，從指定網址開始 */
export async function mountAt(path: string) {
  const blank = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin', name: 'admin', component: blank },
      { path: '/admin/techniques', name: 'technique-list', component: TechniqueListView },
      { path: '/admin/techniques/:id', name: 'technique-detail', component: TechniqueDetailView },
      {
        path: '/admin/techniques/:id/merge',
        name: 'technique-merge',
        component: TechniqueMergeView,
      },
      { path: '/articles/:id/edit', name: 'article-editor', component: blank },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(RouterView, { global: { plugins: [router] } })
  await flushPromises()
  const text = () => wrapper.text().replace(/\s+/g, ' ')
  const button = (name: string) => wrapper.findAll('button').find((b) => b.text() === name)
  const click = async (name: string) => {
    await button(name)!.trigger('click')
    await flushPromises()
  }
  return { wrapper, router, text, button, click }
}
