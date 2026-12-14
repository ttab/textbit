import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import { Content } from '../lib/components/ContentTools/Content'
import { MenuContext } from '../lib/components/ContentTools/MenuContext'
import { GutterContext } from '../lib/components/GutterProvider/GutterContext'

function renderOpenMenu(origin: { x: number, y: number }) {
  const trigger = document.createElement('button')

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    return this === trigger
      ? new DOMRect(100, 200, 32, 32)
      : new DOMRect(origin.x, origin.y, 200, 100)
  })

  render(
    <GutterContext.Provider value={{ triggerRef: { current: trigger }, updateTriggerRef: () => {} }}>
      <MenuContext.Provider value={[true, () => {}]}>
        <Content className='menu'>Actions</Content>
      </MenuContext.Provider>
    </GutterContext.Provider>
  )

  const el = document.body.querySelector<HTMLElement>('.menu')
  if (!el) {
    throw new Error('Menu did not render')
  }
  return el
}

describe('ContentTools.Content positioning', () => {
  beforeEach(() => {
    vi.stubGlobal('innerHeight', 700)
    vi.stubGlobal('innerWidth', 1000)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('opens to the right of the trigger', () => {
    const el = renderOpenMenu({ x: 0, y: 0 })

    expect(el.style.transform).toBe('translate(140px, 200px)')
  })

  test('stays beside the trigger inside a transformed ancestor such as a centred dialog', () => {
    const el = renderOpenMenu({ x: 50, y: 60 })

    expect(el.style.transform).toBe('translate(90px, 140px)')
  })
})
