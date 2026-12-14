import { describe, test, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSlateStatic } from 'slate-react'
import { type PropsWithChildren } from 'react'
import type { Descendant, Editor, Element } from 'slate'
import { Transforms, Editor as SlateEditor } from 'slate'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'
import type {
  PluginDefinition,
  ComponentEntry,
  ChildComponentEntry,
  ComponentProps
} from '../lib/types'

const testImagePlugin: PluginDefinition = {
  class: 'block',
  name: 'test/image',
  componentEntry: {
    class: 'block',
    component: ({ children }: ComponentProps) => <figure>{children}</figure>,
    children: [
      {
        type: 'content',
        class: 'void',
        component: ({ attributes, children }) => (
          <div contentEditable={false} {...attributes}>content{children}</div>
        ),
        constraints: { min: 1, max: 1 }
      },
      {
        type: 'caption',
        class: 'text',
        component: ({ attributes, children }) => <figcaption {...attributes}>{children}</figcaption>,
        constraints: { allowBreak: false, min: 1, max: 1 }
      }
    ]
  }
}

const testMultiBodyPlugin: PluginDefinition = {
  class: 'block',
  name: 'test/multi',
  componentEntry: {
    class: 'block',
    component: ({ children }: ComponentProps) => <div>{children}</div>,
    children: [
      {
        type: 'body',
        class: 'text',
        component: ({ attributes, children }) => <p {...attributes}>{children}</p>,
        constraints: { min: 1, max: 3 }
      }
    ]
  }
}

const testMinTwoPlugin: PluginDefinition = {
  class: 'block',
  name: 'test/mintwo',
  componentEntry: {
    class: 'block',
    component: ({ children }: ComponentProps) => <div>{children}</div>,
    children: [
      {
        type: 'body',
        class: 'text',
        component: ({ attributes, children }) => <p {...attributes}>{children}</p>,
        constraints: { min: 2, max: 5 }
      }
    ]
  }
}

const testMaxOnlyPlugin: PluginDefinition = {
  class: 'block',
  name: 'test/maxonly',
  componentEntry: {
    class: 'block',
    component: ({ children }: ComponentProps) => <div>{children}</div>,
    children: [
      {
        type: 'slot',
        class: 'text',
        component: ({ attributes, children }) => <p {...attributes}>{children}</p>,
        constraints: { max: 1 }
      }
    ]
  }
}

function makeImageWithSpyPlugin(spy: () => void): PluginDefinition {
  return {
    class: 'block',
    name: 'test/spyimage',
    componentEntry: {
      class: 'block',
      component: ({ children }: ComponentProps) => <figure>{children}</figure>,
      constraints: {
        normalizeNode: () => {
          spy()
          return undefined
        }
      },
      children: [
        {
          type: 'slot',
          class: 'text',
          component: ({ attributes, children }) => <p {...attributes}>{children}</p>,
          constraints: { min: 1, max: 1 }
        }
      ]
    }
  }
}

function imageBlock(id: string, caption: string): Descendant {
  return {
    type: 'test/image',
    id,
    class: 'block',
    children: [
      {
        id: `${id}-content`,
        type: 'test/image/content',
        class: 'void',
        children: [{ text: '' }]
      },
      {
        id: `${id}-caption`,
        type: 'test/image/caption',
        class: 'text',
        properties: {},
        children: [{ text: caption }]
      }
    ]
  } as Descendant
}

function multiBodyBlock(id: string, bodies: string[]): Descendant {
  return {
    type: 'test/multi',
    id,
    class: 'block',
    children: bodies.map((text, i) => ({
      id: `${id}-body-${i}`,
      type: 'test/multi/body',
      class: 'text',
      properties: {},
      children: [{ text }]
    }))
  } as Descendant
}

function makeEditor(content: Descendant[], plugins: PluginDefinition[] = [testImagePlugin]): Editor {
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

describe('child constraints — normalizer (excess)', () => {
  test('removes excess children beyond max', () => {
    const content = [
      {
        type: 'test/image',
        id: 'img-1',
        class: 'block',
        children: [
          { id: 'c1', type: 'test/image/content', class: 'void', children: [{ text: '' }] },
          { id: 'cap1', type: 'test/image/caption', class: 'text', properties: {}, children: [{ text: 'first' }] },
          { id: 'cap2', type: 'test/image/caption', class: 'text', properties: {}, children: [{ text: 'extra' }] }
        ]
      } as Descendant
    ]
    const editor = makeEditor(content)

    const img = editor.children[0] as Element
    const captions = img.children.filter(
      (c) => (c as Element).type === 'test/image/caption'
    )
    expect(captions).toHaveLength(1)
    expect((captions[0] as Element).children).toMatchObject([{ text: 'first' }])
  })
})

describe('child constraints — normalizer (missing)', () => {
  test('inserts missing text child with min:1 (form-field behavior)', () => {
    const content = [
      {
        type: 'test/image',
        id: 'img-1',
        class: 'block',
        children: [
          { id: 'c1', type: 'test/image/content', class: 'void', children: [{ text: '' }] }
        ]
      } as Descendant
    ]
    const editor = makeEditor(content)

    const img = editor.children[0] as Element
    const captions = img.children.filter(
      (c) => (c as Element).type === 'test/image/caption'
    )
    expect(captions).toHaveLength(1)
    expect((captions[0] as Element).class).toBe('text')
  })

  test('inserts missing void child with min:1 — parent is never removed', () => {
    const content = [
      {
        type: 'test/image',
        id: 'img-1',
        class: 'block',
        children: [
          { id: 'cap1', type: 'test/image/caption', class: 'text', properties: {}, children: [{ text: 'hello' }] }
        ]
      } as Descendant
    ]
    const editor = makeEditor(content)

    expect(editor.children).toHaveLength(1)
    const img = editor.children[0] as Element
    expect(img.type).toBe('test/image')

    const contents = img.children.filter(
      (c) => (c as Element).type === 'test/image/content'
    )
    expect(contents).toHaveLength(1)
    expect((contents[0] as Element).class).toBe('void')
  })

  test('re-inserts a deleted min:1 caption after user removes it', () => {
    const editor = makeEditor([imageBlock('img-1', 'hello')])

    Transforms.removeNodes(editor, { at: [0, 1] })

    const img = editor.children[0] as Element
    const captions = img.children.filter(
      (c) => (c as Element).type === 'test/image/caption'
    )
    expect(captions).toHaveLength(1)
  })
})

describe('child constraints — normalizer (ordering)', () => {
  test('reorders children to match children-array order', () => {
    const content = [
      {
        type: 'test/image',
        id: 'img-1',
        class: 'block',
        children: [
          { id: 'cap1', type: 'test/image/caption', class: 'text', properties: {}, children: [{ text: 'hello' }] },
          { id: 'c1', type: 'test/image/content', class: 'void', children: [{ text: '' }] }
        ]
      } as Descendant
    ]
    const editor = makeEditor(content)

    const img = editor.children[0] as Element
    expect((img.children[0] as Element).type).toBe('test/image/content')
    expect((img.children[1] as Element).type).toBe('test/image/caption')
  })
})

describe('child constraints — no constraints means no interference', () => {
  test('top-level core/text paragraphs are unaffected', () => {
    const content: Descendant[] = [
      {
        type: 'core/text',
        id: 'p1',
        class: 'text',
        properties: {},
        children: [{ text: 'hello' }]
      }
    ]
    const editor = makeEditor(content, [])

    expect(editor.children).toHaveLength(1)
    expect((editor.children[0] as Element).type).toBe('core/text')
  })
})

describe('child constraints — break prevention', () => {
  test('Enter inside max:1 child does not split (count would exceed max)', () => {
    const editor = makeEditor([imageBlock('img-1', 'Before caption')])
    Transforms.select(editor, {
      anchor: { path: [0, 1, 0], offset: 6 },
      focus: { path: [0, 1, 0], offset: 6 }
    })

    editor.insertBreak()

    const img = editor.children[0] as Element
    const captions = img.children.filter(
      (c) => (c as Element).type === 'test/image/caption'
    )
    expect(captions).toHaveLength(1)
  })

  test('Enter inside max:3 child at count 2 is allowed', () => {
    const editor = makeEditor(
      [multiBodyBlock('m-1', ['A', 'B'])],
      [testMultiBodyPlugin]
    )
    Transforms.select(editor, SlateEditor.end(editor, [0, 0]))

    editor.insertBreak()

    const block = editor.children[0] as Element
    const bodies = block.children.filter(
      (c) => (c as Element).type === 'test/multi/body'
    )
    expect(bodies).toHaveLength(3)
  })

  test('Enter inside max:3 child at count 3 is blocked', () => {
    const editor = makeEditor(
      [multiBodyBlock('m-1', ['A', 'B', 'C'])],
      [testMultiBodyPlugin]
    )
    Transforms.select(editor, SlateEditor.end(editor, [0, 0]))

    editor.insertBreak()

    const block = editor.children[0] as Element
    const bodies = block.children.filter(
      (c) => (c as Element).type === 'test/multi/body'
    )
    expect(bodies).toHaveLength(3)
  })
})

describe('child constraints — paste flattening', () => {
  test('pasting a block fragment into a caption flattens to plain text', () => {
    const editor = makeEditor([imageBlock('img-1', 'start ')])
    Transforms.select(editor, SlateEditor.end(editor, [0, 1]))

    const fragment = [imageBlock('pasted', 'PASTED CAPTION')]
    editor.insertFragment(fragment)

    const img = editor.children[0] as Element
    expect(editor.children).toHaveLength(1)

    const caption = img.children[1] as Element
    const captionText = (caption.children[0] as { text: string }).text
    expect(captionText).toContain('start ')
    expect(captionText).toContain('PASTED CAPTION')
  })

  test('pasting a block fragment into a top-level paragraph still splits (existing behavior)', () => {
    const content: Descendant[] = [
      { type: 'core/text', id: 'p1', class: 'text', properties: {}, children: [{ text: 'BeforeAfter' }] }
    ]
    const editor = makeEditor(content, [])

    Transforms.select(editor, {
      anchor: { path: [0, 0], offset: 6 },
      focus: { path: [0, 0], offset: 6 }
    })

    const fragment: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'block',
        properties: {},
        children: [{ text: 'MID' }]
      },
      {
        type: 'core/text',
        class: 'text',
        id: 'block-x',
        properties: {},
        children: [{ text: 'X' }]
      } as Descendant
    ]
    ;(fragment[1] as unknown as { class: string }).class = 'block'

    editor.insertFragment(fragment)

    expect(editor.children.length).toBeGreaterThan(1)
  })
})

describe('child constraints — intent coverage', () => {
  test('min: 2 inserts a second placeholder when only one child exists', () => {
    const content = [
      {
        type: 'test/mintwo',
        id: 'mt-1',
        class: 'block',
        children: [
          { id: 'b1', type: 'test/mintwo/body', class: 'text', properties: {},
            children: [{ text: 'only one' }] }
        ]
      } as Descendant
    ]
    const editor = makeEditor(content, [testMinTwoPlugin])

    const block = editor.children[0] as Element
    const bodies = block.children.filter(
      (c) => (c as Element).type === 'test/mintwo/body'
    )
    expect(bodies).toHaveLength(2)
  })

  test('removing a body above min (3 → 2, min is 1) leaves count at 2', () => {
    const editor = makeEditor(
      [multiBodyBlock('m-1', ['A', 'B', 'C'])],
      [testMultiBodyPlugin]
    )

    Transforms.removeNodes(editor, { at: [0, 1] })

    const block = editor.children[0] as Element
    const bodies = block.children.filter(
      (c) => (c as Element).type === 'test/multi/body'
    )
    expect(bodies).toHaveLength(2)
    expect((bodies[0] as Element).children).toMatchObject([{ text: 'A' }])
    expect((bodies[1] as Element).children).toMatchObject([{ text: 'C' }])
  })

  test('max: 1 alone (no allowBreak) blocks Enter at count 1', () => {
    const content = [
      {
        type: 'test/maxonly',
        id: 'mo-1',
        class: 'block',
        children: [
          { id: 's1', type: 'test/maxonly/slot', class: 'text', properties: {},
            children: [{ text: 'some text' }] }
        ]
      } as Descendant
    ]
    const editor = makeEditor(content, [testMaxOnlyPlugin])

    Transforms.select(editor, {
      anchor: { path: [0, 0, 0], offset: 4 },
      focus: { path: [0, 0, 0], offset: 4 }
    })

    editor.insertBreak()

    const block = editor.children[0] as Element
    const slots = block.children.filter(
      (c) => (c as Element).type === 'test/maxonly/slot'
    )
    expect(slots).toHaveLength(1)
  })

  test("custom normalizeNode is called after declarative enforcement converges", () => {
    const spy = vi.fn()
    const plugin = makeImageWithSpyPlugin(spy)

    const content = [
      {
        type: 'test/spyimage',
        id: 'si-1',
        class: 'block',
        children: []
      } as Descendant
    ]
    makeEditor(content, [plugin])

    expect(spy).toHaveBeenCalled()
  })

  test('text-only fragment pasted into a caption does NOT go through the flatten path', () => {
    const editor = makeEditor([imageBlock('img-1', 'caption: ')])
    Transforms.select(editor, SlateEditor.end(editor, [0, 1]))

    const insertTextSpy = vi.spyOn(editor, 'insertText')

    const textFragment: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'f1',
        properties: {},
        children: [{ text: 'appended' }]
      }
    ]
    editor.insertFragment(textFragment)

    expect(insertTextSpy).not.toHaveBeenCalled()

    const img = editor.children[0] as Element
    const captions = img.children.filter(
      (c) => (c as Element).type === 'test/image/caption'
    )
    expect(captions).toHaveLength(1)
  })
})

type _TopLevelMinField = Exclude<NonNullable<ComponentEntry['constraints']>['min'], undefined>
type _TopLevelMaxField = Exclude<NonNullable<ComponentEntry['constraints']>['max'], undefined>

type _AssertTopLevelMinIsNotNumber = [number] extends [_TopLevelMinField] ? 'FAIL' : 'OK'
type _AssertTopLevelMaxIsNotNumber = [number] extends [_TopLevelMaxField] ? 'FAIL' : 'OK'
const _probeTopMin: _AssertTopLevelMinIsNotNumber = 'OK'
const _probeTopMax: _AssertTopLevelMaxIsNotNumber = 'OK'
void _probeTopMin
void _probeTopMax

type _ChildMinField = Exclude<NonNullable<ChildComponentEntry['constraints']>['min'], undefined>
type _AssertChildAcceptsNumber = [number] extends [_ChildMinField] ? 'OK' : 'FAIL'
const _probeChild: _AssertChildAcceptsNumber = 'OK'
void _probeChild
