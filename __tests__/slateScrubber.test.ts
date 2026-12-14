import { describe, test, expect } from 'vitest'
import { createEditor, Scrubber, type Element } from 'slate'
import { ReactEditor, withReact } from 'slate-react'

const SECRET = 'unpublished draft sentence'

const node = {
  id: 'block-1',
  type: 'core/text',
  class: 'text',
  properties: { caption: SECRET, width: 3 },
  children: [{ text: SECRET, 'core.bold': true }]
} as unknown as Element

describe('importing textbit installs a slate scrubber', () => {
  test('slate error messages keep a node id, type and class but no text', async () => {
    await import('../lib/main')

    const printed = Scrubber.stringify(node)

    expect(printed).toContain('block-1')
    expect(printed).toContain('core/text')
    expect(printed).toContain('"width":3')
    expect(printed).not.toContain(SECRET)
  })

  test('an error slate-dom throws for an unrendered node carries no text', async () => {
    await import('../lib/main')
    const editor = withReact(createEditor())
    editor.children = [node]

    let thrown: unknown
    try {
      ReactEditor.toDOMNode(editor, node)
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(Error)
    expect(thrown).toMatchObject({ message: expect.stringContaining('block-1') })
    expect(thrown).toMatchObject({ message: expect.not.stringContaining(SECRET) })
  })
})
