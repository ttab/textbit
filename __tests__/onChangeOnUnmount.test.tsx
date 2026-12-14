import { afterEach, beforeEach, describe, test, expect, vi } from 'vitest'
import { act, render, renderHook } from '@testing-library/react'
import { useSlateStatic } from 'slate-react'
import { type PropsWithChildren } from 'react'
import { Editor, Node, Transforms, type Descendant } from 'slate'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'

const content: Descendant[] = [
  {
    id: 'p1',
    type: 'core/text',
    class: 'text',
    properties: {},
    children: [{ text: 'saved' }]
  }
]

function renderEditor(onChange: (value: Descendant[]) => void) {
  const wrapper = ({ children }: PropsWithChildren) => (
    <TextbitRoot value={content} onChange={onChange}>
      <TextbitEditable>{children}</TextbitEditable>
    </TextbitRoot>
  )
  return renderHook(() => useSlateStatic(), { wrapper })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('an editor unmounted while a change waits out the debounce', () => {
  test('delivers the change as it unmounts, and not again once its timer would be due',
    async () => {
      const onChange = vi.fn<(value: Descendant[]) => void>()
      const { result, unmount } = renderEditor(onChange)

      await act(async () => {
        Transforms.insertText(result.current, ' typed', { at: Editor.end(result.current, []) })
        await Promise.resolve()
      })
      expect(onChange).not.toHaveBeenCalled()

      unmount()

      expect(onChange).toHaveBeenCalledOnce()
      expect(onChange.mock.calls[0][0].map((n) => Node.string(n))).toEqual(['saved typed'])

      vi.runAllTimers()
      expect(onChange).toHaveBeenCalledOnce()
    })

  test('does not deliver a change its timer already delivered a second time', async () => {
    const onChange = vi.fn<(value: Descendant[]) => void>()
    const { result, unmount } = renderEditor(onChange)

    await act(async () => {
      Transforms.insertText(result.current, ' typed', { at: Editor.end(result.current, []) })
      await Promise.resolve()
    })
    await act(() => vi.advanceTimersByTimeAsync(1250))
    expect(onChange).toHaveBeenCalledOnce()

    unmount()

    expect(onChange).toHaveBeenCalledOnce()
  })

  test('delivers to the onChange it was given last, after that prop changed', async () => {
    const first = vi.fn<(value: Descendant[]) => void>()
    const second = vi.fn<(value: Descendant[]) => void>()
    let editor: Editor | undefined
    const Grab = () => {
      editor = useSlateStatic()
      return null
    }
    const view = (onChange: (value: Descendant[]) => void) => (
      <TextbitRoot value={content} onChange={onChange}>
        <TextbitEditable><Grab /></TextbitEditable>
      </TextbitRoot>
    )
    const { rerender, unmount } = render(view(first))
    rerender(view(second))

    await act(async () => {
      if (editor) {
        Transforms.insertText(editor, ' typed', { at: Editor.end(editor, []) })
      }
      await Promise.resolve()
    })
    unmount()

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
  })
})
