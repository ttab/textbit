import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import { createEditor, Node, type Descendant, type Editor, type Element } from 'slate'
import { pasteToConsumers } from '../lib/utils/pasteToConsumer'
import { withInsertText } from '../lib/with/withInsertText'
import type { PluginDefinition, Resource } from '../lib/types'

const input: Resource = {
  source: 'html',
  type: 'text/html',
  data: 'payload'
}

const resultNode = {
  id: 'result-1',
  type: 'test/result',
  class: 'block',
  children: [{ text: 'RESULT' }]
} as unknown as Element

function makeEditor(): Editor {
  const editor = createEditor()
  editor.children = [
    {
      id: 'p',
      type: 'core/text',
      class: 'text',
      properties: {},
      children: [{ text: '' }]
    } as unknown as Descendant
  ]
  editor.selection = {
    anchor: { path: [0, 0], offset: 0 },
    focus: { path: [0, 0], offset: 0 }
  }
  return editor
}

const consumers = (consume: (args: unknown) => Promise<Resource | undefined>) => [{
  consumes: () => [true, 'test/result'] as [boolean, string],
  consume
}]

let warnSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  warnSpy.mockRestore()
})

describe('pasteToConsumers', () => {
  test('a throwing consume settles and warns instead of rejecting, as a drop does', async () => {
    const editor = makeEditor()

    const handle = pasteToConsumers(editor, consumers(() => Promise.reject(new Error('boom'))), input)

    await expect(handle).resolves.toBeUndefined()
    expect(warnSpy).toHaveBeenCalledWith('boom')
    expect(editor.children).toHaveLength(1)
  })

  test('a successful consume inserts the produced node', async () => {
    const editor = makeEditor()

    const handle = pasteToConsumers(
      editor,
      consumers(() => Promise.resolve({ source: 'html', type: 'test/result', data: resultNode })),
      input
    )

    await expect(handle).resolves.toBeUndefined()
    expect(editor.children.some((n) => (n as Element).type === 'test/result')).toBe(true)
  })

  test('a consume producing text resolves with the text for further handling', async () => {
    const editor = makeEditor()
    const textConsumers = [{
      consumes: () => [true, 'text/plain'] as [boolean, string],
      consume: () => Promise.resolve({ ...input, type: 'text/plain', data: 'transformed' })
    }]

    await expect(pasteToConsumers(editor, textConsumers, input)).resolves.toBe('transformed')
  })

  test('a result of the wrong type warns and resolves without inserting', async () => {
    const editor = makeEditor()

    const handle = pasteToConsumers(
      editor,
      consumers(() => Promise.resolve({ source: 'html', type: 'text/html', data: resultNode })),
      input
    )

    await expect(handle).resolves.toBeUndefined()
    expect(warnSpy).toHaveBeenCalled()
    expect(editor.children).toHaveLength(1)
  })

  test('returns false when no consumer accepts the input', () => {
    const editor = makeEditor()
    const noConsumers = [{
      consumes: () => [false] as [boolean],
      consume: () => Promise.resolve(undefined)
    }]

    expect(pasteToConsumers(editor, noConsumers, input)).toBe(false)
  })
})

describe('withInsertText via a throwing consumer', () => {
  const throwingPlugin = (message: string) => ([{
    class: 'text',
    name: 'test/throwing',
    consumer: {
      consumes: () => [true, 'test/result'] as [boolean, string],
      consume: () => Promise.reject(new Error(message))
    }
  }] as unknown as PluginDefinition[])

  test('a typed character is still inserted when the consumer throws', async () => {
    const editor = withInsertText(makeEditor(), throwingPlugin('consumer failed'))

    editor.insertText('"')

    await vi.waitFor(() => {
      expect(Node.string(editor)).toBe('"')
    })
    expect(warnSpy).toHaveBeenCalledWith('consumer failed')
  })

  test('typing keeps working after a consumer has thrown', async () => {
    const editor = withInsertText(makeEditor(), throwingPlugin('consumer failed'))

    editor.insertText('"')
    await vi.waitFor(() => {
      expect(Node.string(editor)).toBe('"')
    })

    editor.insertText('a')
    await vi.waitFor(() => {
      expect(Node.string(editor)).toBe('"a')
    })
  })
})
