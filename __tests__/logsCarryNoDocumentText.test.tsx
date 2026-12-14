import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import { render } from '@testing-library/react'
import { createEditor, Scrubber, type Descendant, type Editor, type Element } from 'slate'
import { ReactEditor, Slate, withReact } from 'slate-react'
import { SelectionBoundsProvider } from '../lib/contexts/SelectionBoundsProvider'
import { withSelectionGuard } from '../lib/with/withSelectionGuard'
import { pasteToConsumers } from '../lib/utils/pasteToConsumer'
import { pipeFromDrop } from '../lib/utils/pipes'
import type { PluginDefinition, Resource } from '../lib/types'

const SECRET = 'unpublished draft sentence'

const content = (): Descendant[] => [{
  id: 'block-1',
  type: 'core/text',
  class: 'text',
  properties: {},
  children: [{ text: SECRET }]
} as unknown as Descendant]

const secretNode = {
  id: 'result-1',
  type: 'test/result',
  class: 'block',
  children: [{ text: SECRET }]
} as unknown as Element

let warnSpy: ReturnType<typeof vi.spyOn>

function logged(): string {
  return warnSpy.mock.calls.flat().map((arg: unknown) => (
    arg instanceof Error ? `${arg.message}\n${arg.stack}` : JSON.stringify(arg)
  )).join('\n')
}

const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve()
  }
}

beforeEach(() => {
  Scrubber.setScrubber(undefined)
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('editor warnings carry no document text, even without the slate scrubber', () => {
  test('a block that cannot be measured is named by id and path, not by its text', () => {
    const editor = withReact(createEditor())
    editor.selection = {
      anchor: { path: [0, 0], offset: 0 },
      focus: { path: [0, 0], offset: 3 }
    }
    vi.spyOn(ReactEditor, 'isFocused').mockReturnValue(true)
    vi.spyOn(window, 'getSelection').mockReturnValue({
      rangeCount: 1,
      getRangeAt: () => ({ collapsed: false, getBoundingClientRect: () => new DOMRect() })
    } as unknown as Selection)

    render(
      <Slate editor={editor} initialValue={content()}>
        <SelectionBoundsProvider><div /></SelectionBoundsProvider>
      </Slate>
    )

    expect(warnSpy).toHaveBeenCalled()
    expect(logged()).toContain('block-1')
    expect(logged()).toContain('[0]')
    expect(logged()).not.toContain(SECRET)
  })

  test('a cleared stale selection names the operation type, not the inserted text', () => {
    const editor = withSelectionGuard(createEditor())
    editor.children = content()
    editor.selection = {
      anchor: { path: [3, 0], offset: 0 },
      focus: { path: [3, 0], offset: 0 }
    }

    editor.apply({ type: 'insert_text', path: [0, 0], offset: 0, text: SECRET })

    expect(warnSpy).toHaveBeenCalledOnce()
    expect(logged()).toContain('insert_text')
    expect(logged()).not.toContain(SECRET)
  })

  test('a paste consumer with an unexpected result is named by type, not by its data', async () => {
    const editor = createEditor()
    editor.children = content()
    editor.selection = {
      anchor: { path: [0, 0], offset: 0 },
      focus: { path: [0, 0], offset: 0 }
    }
    const input: Resource = { source: 'html', type: 'text/html', data: SECRET }
    const consumers = [{
      consumes: () => [true, 'test/result'] as [boolean, string],
      consume: () => Promise.resolve({ source: 'html', type: 'text/html', data: secretNode })
    }]

    await pasteToConsumers(editor, consumers, input)

    expect(warnSpy).toHaveBeenCalled()
    expect(logged()).toContain('text/html')
    expect(logged()).not.toContain(SECRET)
  })

  test('a drop consumer with an unexpected result is named by type, not by its data', async () => {
    const plugin = {
      class: 'block',
      name: 'test/dropee',
      componentEntry: { class: 'block', component: () => null },
      consumer: {
        consumes: () => [true, 'test/result', false],
        consume: () => Promise.resolve({ source: 'drop', type: 'wrong/type', data: secretNode })
      }
    } as unknown as PluginDefinition
    const editor: Editor = createEditor()
    editor.children = content()
    const event = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      dataTransfer: {
        types: ['application/x-test'],
        items: [{ kind: 'string', type: 'application/x-test' }],
        getData: () => 'payload'
      }
    } as unknown as React.DragEvent

    pipeFromDrop(editor, [plugin], event, 1)
    await flush()

    expect(warnSpy).toHaveBeenCalled()
    expect(logged()).toContain('wrong/type')
    expect(logged()).not.toContain(SECRET)
  })
})
