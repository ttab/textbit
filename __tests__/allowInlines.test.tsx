import { describe, test, expect, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { ReactEditor, useSlateStatic } from 'slate-react'
import { type PropsWithChildren } from 'react'
import type { Descendant, Editor } from 'slate'
import { Editor as SlateEditor, Transforms } from 'slate'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'
import { Toolbar } from '../lib/main'
import { usePluginRegistry } from '../lib/hooks/usePluginRegistry'
import type { ComponentProps, PluginDefinition } from '../lib/types'

const figurePlugin: PluginDefinition = {
  class: 'block',
  name: 'test/figure',
  componentEntry: {
    class: 'block',
    component: ({ children, attributes }: ComponentProps) => (
      <figure {...attributes}>{children}</figure>
    ),
    children: [
      {
        type: 'caption',
        class: 'text',
        component: ({ attributes, children }) => (
          <figcaption {...attributes}>{children}</figcaption>
        ),
        constraints: { allowBreak: false, allowInlines: false, min: 1, max: 1 }
      }
    ]
  }
}

const linkHandler = vi.fn()

const linkPlugin: PluginDefinition = {
  class: 'inline',
  name: 'test/link',
  componentEntry: {
    class: 'inline',
    component: ({ children, attributes }: ComponentProps) => (
      <span {...attributes}>{children}</span>
    )
  },
  actions: [{
    name: 'link',
    hotkey: 'mod+k',
    tool: [
      () => <span data-testid='link-tool' />,
      () => <span data-testid='link-edit-tool' />
    ],
    handler: linkHandler
  }]
}

const boldPlugin: PluginDefinition = {
  class: 'leaf',
  name: 'test/bold',
  actions: [{
    name: 'toggle-bold',
    hotkey: 'mod+b',
    tool: () => <span data-testid='bold-tool' />,
    handler: () => true
  }]
}

const plugins = [figurePlugin, linkPlugin, boldPlugin]

function link(text: string): Descendant {
  return {
    id: 'link-1',
    class: 'inline',
    type: 'test/link',
    properties: {},
    children: [{ text }]
  } as Descendant
}

function figure(caption: Descendant[]): Descendant {
  return {
    id: 'fig-1',
    class: 'block',
    type: 'test/figure',
    children: [{
      id: 'fig-1-caption',
      class: 'text',
      type: 'test/figure/caption',
      properties: {},
      children: caption
    }]
  } as Descendant
}

function paragraph(children: Descendant[]): Descendant {
  return {
    id: 'p-1',
    class: 'text',
    type: 'core/text',
    properties: {},
    children
  } as Descendant
}

function makeEditor(content: Descendant[]): Editor {
  function Wrapper({ children }: PropsWithChildren) {
    return (
      <TextbitRoot value={content} onChange={() => { }} plugins={plugins}>
        <TextbitEditable>{children}</TextbitEditable>
      </TextbitRoot>
    )
  }
  const { result: { current: editor } } = renderHook(() => useSlateStatic(), { wrapper: Wrapper })
  vi.spyOn(editor, 'onChange').mockImplementation(() => { })
  SlateEditor.normalize(editor, { force: true })
  return editor
}

function renderToolbar(content: Descendant[], pluginName = 'test/link'): Editor {
  let editor: Editor | undefined

  function ToolItem() {
    editor = useSlateStatic()
    const action = usePluginRegistry().actions.find((a) => a.plugin.name === pluginName)
    return action
      ? <Toolbar.Group className='tools'><Toolbar.Item action={action} /></Toolbar.Group>
      : null
  }

  render(
    <TextbitRoot value={content} onChange={() => { }} plugins={plugins}>
      <TextbitEditable />
      <ToolItem />
    </TextbitRoot>
  )

  if (!editor) throw new Error('no editor rendered')
  return editor
}

async function select(editor: Editor, at: number[], length = 2): Promise<void> {
  await act(async () => {
    Transforms.select(editor, {
      anchor: { path: at, offset: 0 },
      focus: { path: at, offset: length }
    })
  })
}

function makeContentEditableForJsdom(editable: HTMLElement): void {
  Object.defineProperty(editable, 'isContentEditable', { value: true, configurable: true })
}

function pressHotkey(editor: Editor, at: number[], key: 'k' | 'b'): void {
  Transforms.select(editor, { anchor: { path: at, offset: 0 }, focus: { path: at, offset: 2 } })
  const editable = ReactEditor.toDOMNode(editor, editor)
  makeContentEditableForJsdom(editable)
  const keyCode = key.toUpperCase().charCodeAt(0)
  fireEvent.keyDown(editable, {
    key, code: `Key${key.toUpperCase()}`, keyCode, which: keyCode, ctrlKey: true
  })
}

describe('allowInlines: false', () => {
  test('leaves an inline already in the value in place when normalizing', () => {
    const editor = makeEditor([figure([{ text: 'Se ' }, link('länk'), { text: ' här' }])])

    expect(SlateEditor.node(editor, [0, 0, 1])[0]).toMatchObject({ type: 'test/link' })
  })

  test('refuses an inline action from its hotkey', () => {
    linkHandler.mockClear()
    const editor = makeEditor([figure([{ text: 'Se länk här' }])])

    pressHotkey(editor, [0, 0, 0], 'k')

    expect(linkHandler).not.toHaveBeenCalled()
  })

  test('runs an inline action from its hotkey where the constraint is not set', () => {
    linkHandler.mockClear()
    const editor = makeEditor([paragraph([{ text: 'Se länk här' }])])

    pressHotkey(editor, [0, 0], 'k')

    expect(linkHandler).toHaveBeenCalledOnce()
  })

  test('hides an inline action from the toolbar', async () => {
    const editor = renderToolbar([figure([{ text: 'Se länk här' }])])

    await select(editor, [0, 0, 0])

    expect(screen.queryByTestId('link-tool')).toBeNull()
  })

  test('shows an inline action in the toolbar where the constraint is not set', async () => {
    const editor = renderToolbar([paragraph([{ text: 'Se länk här' }])])

    await select(editor, [0, 0])

    expect(screen.queryByTestId('link-tool')).not.toBeNull()
  })

  test('drops a toolbar group holding only inline actions', async () => {
    const editor = renderToolbar([figure([{ text: 'Se länk här' }])])

    await select(editor, [0, 0, 0])

    expect(document.querySelector('.tools')).toBeNull()
  })

  test('keeps the tools of an inline already in the value', async () => {
    const editor = renderToolbar([figure([{ text: 'Se ' }, link('länk'), { text: ' här' }])])

    await select(editor, [0, 0, 1, 0], 0)

    expect(screen.queryByTestId('link-edit-tool')).not.toBeNull()
  })

  test('still toggles a leaf from its hotkey', () => {
    const editor = makeEditor([figure([{ text: 'Se länk här' }])])

    pressHotkey(editor, [0, 0, 0], 'b')

    expect(SlateEditor.node(editor, [0, 0, 0])[0]).toEqual({ text: 'Se', 'test/bold': true })
  })

  test('still shows a leaf action in the toolbar', async () => {
    const editor = renderToolbar([figure([{ text: 'Se länk här' }])], 'test/bold')

    await select(editor, [0, 0, 0])

    expect(screen.queryByTestId('bold-tool')).not.toBeNull()
  })
})
