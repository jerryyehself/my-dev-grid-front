import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import BaseEmptyPanel from './BaseEmptyPanel.vue'

describe('BaseEmptyPanel', () => {
  it('它應該把 0 明寫出來，下面是數的是什麼與提示，slot 放去處', () => {
    const wrapper = mount(BaseEmptyPanel, {
      props: { label: '已發布的文章', hint: '文章發布後會依月份排在這裡。' },
      slots: { default: '<a href="/projects">先看實作 →</a>' },
    })

    expect(wrapper.get('[data-test="empty-count"]').text()).toBe('0')
    expect(wrapper.text()).toContain('已發布的文章')
    expect(wrapper.text()).toContain('文章發布後會依月份排在這裡。')
    expect(wrapper.get('a').text()).toBe('先看實作 →')
  })

  it('它應該不是錯誤：沒有 alert、沒有錯誤色、沒有驚嘆號', () => {
    const wrapper = mount(BaseEmptyPanel, { props: { label: '已發布的文章' } })

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('text-error')
    expect(wrapper.text()).not.toContain('!')
  })

  it('它應該在沒給 hint 時不畫提示那一行', () => {
    const wrapper = mount(BaseEmptyPanel, { props: { label: '已發布的文章' } })

    expect(wrapper.findAll('p')).toHaveLength(1)
  })

  it('它應該預設帶框（跟 BaseLoadingBlock 同外形），framed=false 時不帶框，避免框中框', async () => {
    const wrapper = mount(BaseEmptyPanel, { props: { label: 'x' } })
    expect(wrapper.classes()).toContain('rounded-xl')
    expect(wrapper.classes()).toContain('border')

    await wrapper.setProps({ framed: false })
    expect(wrapper.classes()).not.toContain('rounded-xl')
    expect(wrapper.classes()).not.toContain('border')
  })
})
