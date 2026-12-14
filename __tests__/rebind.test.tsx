import { afterEach, describe, test, expect, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { Editor, Node, Transforms, type Descendant } from 'slate'
import { useSlateStatic } from 'slate-react'
import type { ReactNode } from 'react'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import {
  slatePointToRelativePosition, slateNodesToInsertDelta, YHistoryEditor, yTextToSlateElement
} from '@slate-yjs/core'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'
import { usePendingDrops } from '../lib/hooks/usePendingDrops'
import { useTextbit } from '../lib/hooks/useTextbit'
import type { TextbitStats } from '../lib/contexts/TextbitContext'
import type { OnSpellcheckCallback } from '../lib/with/withSpeling'
import type { PendingDrop } from '../lib/contexts/PendingDropsContext'

function paragraph(id: string, text: string): Descendant {
  const children = [{ text }]

  return { id, type: 'core/text', class: 'text', properties: {}, children } as Descendant
}

function sharedText(...texts: string[]): Y.XmlText {
  const xml = new Y.Doc().get('content', Y.XmlText)

  xml.applyDelta(slateNodesToInsertDelta(texts.map((text, i) => paragraph(`p${i}`, text))))

  return xml
}

function textOf(xml: Y.XmlText): string {
  return Node.string(yTextToSlateElement(xml))
}

async function typeAtEnd(editor: Editor, text: string): Promise<void> {
  await act(async () => {
    Transforms.select(editor, Editor.end(editor, []))
    Transforms.insertText(editor, text)
    await Promise.resolve()
  })
}

interface FieldProps {
  value: Y.XmlText
  awareness?: Awareness | null
  readOnly?: boolean
  onSpellcheck?: OnSpellcheckCallback
  children?: ReactNode
}

function Field({ value, awareness = null, readOnly, onSpellcheck, onEditor, children }: FieldProps & {
  onEditor: (editor: Editor) => void
}) {
  return (
    <TextbitRoot
      value={value}
      awareness={awareness}
      readOnly={readOnly}
      onSpellcheck={onSpellcheck}
      debounce={1}
      spellcheckDebounce={1}
    >
      <EditorProbe onEditor={onEditor} />
      <TextbitEditable>{children}</TextbitEditable>
    </TextbitRoot>
  )
}

function EditorProbe({ onEditor }: { onEditor: (editor: Editor) => void }) {
  onEditor(useSlateStatic())
  return null
}

function StatsProbe({ onStats }: { onStats: (stats: TextbitStats) => void }) {
  onStats(useTextbit().stats)
  return null
}

function DropsProbe({ onDrops }: { onDrops: (drops: PendingDrop[]) => void }) {
  onDrops(usePendingDrops())
  return null
}

async function renderField(props: FieldProps, shows: string) {
  const editors = new Set<Editor>()
  const field = (p: FieldProps) => <Field {...p} onEditor={(e) => editors.add(e)} />
  const { rerender } = render(field(props))
  await screen.findByText(shows)
  const [editor] = editors

  return {
    editor,
    editors,
    switchTo: async (next: FieldProps, nextShows: string) => {
      rerender(field(next))
      await screen.findByText(nextShows)
    }
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('a field whose shared text is replaced', () => {
  test('follows the new text in the same editor', async () => {
    const { editors, switchTo } = await renderField({ value: sharedText('before the race') },
      'before the race')
    const textbox = screen.getByRole('textbox')

    await switchTo({ value: sharedText('after the race') }, 'after the race')

    expect(screen.queryByText('before the race')).toBeNull()
    expect(screen.getByRole('textbox')).toBe(textbox)
    expect(editors.size).toBe(1)
  })

  test('undoes and redoes only what was typed after the switch', async () => {
    const first = sharedText('before')
    const winner = sharedText('after')
    const { editor, switchTo } = await renderField({ value: first }, 'before')
    await typeAtEnd(editor, ' lost')

    await switchTo({ value: winner }, 'after')
    await typeAtEnd(editor, ' kept')
    expect(textOf(winner)).toBe('after kept')

    if (!YHistoryEditor.isYHistoryEditor(editor)) {
      throw new Error('expected a Yjs history editor')
    }

    act(() => editor.undo())
    expect(textOf(winner)).toBe('after')

    act(() => editor.undo())
    expect(textOf(winner)).toBe('after')
    expect(textOf(first)).toBe('before lost')

    act(() => editor.redo())
    expect(textOf(winner)).toBe('after kept')
  })

  test('keeps the selection where the new text still has it', async () => {
    const { editor, switchTo } = await renderField({ value: sharedText('one two') }, 'one two')
    act(() => Transforms.select(editor, { path: [0, 0], offset: 3 }))

    await switchTo({ value: sharedText('one three') }, 'one three')

    expect(editor.selection).toEqual({
      anchor: { path: [0, 0], offset: 3 },
      focus: { path: [0, 0], offset: 3 }
    })
  })

  test('clamps a selection the new text is too short for', async () => {
    const { editor, switchTo } = await renderField(
      { value: sharedText('first', 'a longer second') }, 'a longer second'
    )
    act(() => Transforms.select(editor, {
      anchor: { path: [0, 0], offset: 4 },
      focus: { path: [1, 0], offset: 12 }
    }))

    await switchTo({ value: sharedText('fir') }, 'fir')

    expect(editor.selection).toEqual({
      anchor: { path: [0, 0], offset: 3 },
      focus: { path: [0, 0], offset: 3 }
    })
  })

  test('collapses a selection whose far end the new text lacks onto the end it kept', async () => {
    const { editor, switchTo } = await renderField(
      { value: sharedText('one', 'two', 'three') }, 'three'
    )
    act(() => Transforms.select(editor, {
      anchor: { path: [0, 0], offset: 1 },
      focus: { path: [2, 0], offset: 2 }
    }))

    await switchTo({ value: sharedText('alpha', 'beta') }, 'beta')

    expect(editor.selection).toEqual({
      anchor: { path: [0, 0], offset: 1 },
      focus: { path: [0, 0], offset: 1 }
    })
  })

  test('counts the new text in a read-only field', async () => {
    let stats: TextbitStats | undefined
    const children = <StatsProbe onStats={(s) => { stats = s }} />
    const { switchTo } = await renderField(
      { value: sharedText('one two'), readOnly: true, children }, 'one two'
    )
    expect(stats?.full.words).toBe(2)

    await switchTo({ value: sharedText('one two three four'), readOnly: true, children },
      'one two three four')

    expect(stats?.full.words).toBe(4)
  })

  test('spellchecks the new text without waiting for an edit', async () => {
    const onSpellcheck = vi.fn<OnSpellcheckCallback>(async (texts) => texts.map(() => []))
    const { switchTo } = await renderField({ value: sharedText('before'), onSpellcheck }, 'before')

    await switchTo({ value: sharedText('after'), onSpellcheck }, 'after')

    await waitFor(() => {
      expect(onSpellcheck.mock.calls.map(([texts]) => texts.map((t) => t.text)))
        .toContainEqual(['after'])
    })
  })

  test('renders the new text when a failed flush left operations behind', async () => {
    const { editor, switchTo } = await renderField({ value: sharedText('before') }, 'before')
    editor.operations.push({ type: 'set_selection', properties: {}, newProperties: {} })

    await switchTo({ value: sharedText('after') }, 'after')

    expect(editor.operations).toEqual([])
  })

  test('writes nothing into a normalized text it switches to', async () => {
    const winner = sharedText('after the race')
    const { editor, switchTo } = await renderField({ value: sharedText('before the race') },
      'before the race')
    act(() => Transforms.select(editor, Editor.end(editor, [])))

    const updates: Uint8Array[] = []
    winner.doc!.on('update', (update: Uint8Array) => updates.push(update))

    await switchTo({ value: winner }, 'after the race')
    await act(async () => { await Promise.resolve() })

    expect(updates).toEqual([])
  })

  test('sends the cursor to the awareness that came with the new text', async () => {
    const first = sharedText('before the reset')
    const rebuilt = sharedText('after the reset')
    const stale = new Awareness(first.doc!)
    const fresh = new Awareness(rebuilt.doc!)
    const { editor, switchTo } = await renderField({ value: first, awareness: stale },
      'before the reset')

    await switchTo({ value: rebuilt, awareness: fresh }, 'after the reset')
    stale.setLocalStateField('selection', null)

    await act(async () => {
      Transforms.select(editor, { path: [0, 0], offset: 2 })
      await Promise.resolve()
    })

    expect(fresh.getLocalState()?.selection).toBeTruthy()
    expect(stale.getLocalState()?.selection).toBeNull()
  })

  test('shows a peer drop announced on the awareness that came with the new text', async () => {
    let drops: PendingDrop[] = []
    const children = <DropsProbe onDrops={(d) => { drops = d }} />
    const first = sharedText('before the reset')
    const rebuilt = sharedText('after the reset')
    const fresh = new Awareness(rebuilt.doc!)
    const { editor, switchTo } = await renderField(
      { value: first, awareness: new Awareness(first.doc!), children }, 'before the reset'
    )

    await switchTo({ value: rebuilt, awareness: fresh, children }, 'after the reset')

    const relPos = slatePointToRelativePosition(rebuilt, editor, Editor.start(editor, [0]))
    const peer = fresh.clientID + 1
    await act(async () => {
      fresh.states.set(peer, {
        pendingDrops: [{ id: 'drop', relPos: Array.from(Y.encodeRelativePosition(relPos)) }]
      })
      fresh.emit('change', [{ added: [peer], updated: [], removed: [] }, 'test'])
      await Promise.resolve()
    })

    expect(drops.filter((d) => d.source === 'peer').map((d) => d.peerId)).toEqual([peer])
  })

  test('sends one cursor update per selection change however often it has switched', async () => {
    const awareness = new Awareness(new Y.Doc())
    const { editor, switchTo } = await renderField({ value: sharedText('one'), awareness }, 'one')
    await switchTo({ value: sharedText('two'), awareness }, 'two')
    await switchTo({ value: sharedText('three'), awareness }, 'three')

    let updates = 0
    awareness.on('update', () => { updates += 1 })
    await act(async () => {
      Transforms.select(editor, { path: [0, 0], offset: 2 })
      await Promise.resolve()
    })

    expect(updates).toBe(1)
  })
})

describe('a collaborative field whose write access changes', () => {
  test('keeps its editable when it turns read-only and back', async () => {
    const value = sharedText('one two')
    const awareness = new Awareness(value.doc!)
    const { switchTo } = await renderField({ value, awareness }, 'one two')
    const editable = document.querySelector('[data-slate-editor]')

    await switchTo({ value, awareness, readOnly: true }, 'one two')
    expect(document.querySelector('[data-slate-editor]')).toBe(editable)

    await switchTo({ value, awareness }, 'one two')
    expect(document.querySelector('[data-slate-editor]')).toBe(editable)
  })

  test('renders when an awareness arrives for an editor built without one', async () => {
    const first = sharedText('before')
    const live = sharedText('after')
    const { switchTo } = await renderField({ value: first, readOnly: true }, 'before')

    await switchTo({ value: live, awareness: new Awareness(live.doc!) }, 'after')

    expect(screen.getByRole('textbox')).toBeTruthy()
  })

  test('spellchecks once it turns writable after being built read-only', async () => {
    const value = sharedText('one two')
    const onSpellcheck = vi.fn<OnSpellcheckCallback>(async (texts) => texts.map(() => []))
    const { switchTo } = await renderField({ value, readOnly: true, onSpellcheck }, 'one two')
    expect(onSpellcheck).not.toHaveBeenCalled()

    await switchTo({ value, onSpellcheck }, 'one two')

    await waitFor(() => {
      expect(onSpellcheck.mock.calls.map(([texts]) => texts.map((t) => t.text)))
        .toContainEqual(['one two'])
    })
  })

  test('spellchecks nothing typed after it turns read-only', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const value = sharedText('one two')
    const onSpellcheck = vi.fn<OnSpellcheckCallback>(async (texts) => texts.map(() => []))
    const { editor, switchTo } = await renderField({ value, onSpellcheck }, 'one two')
    await waitFor(() => expect(onSpellcheck).toHaveBeenCalled())

    await switchTo({ value, readOnly: true, onSpellcheck }, 'one two')
    onSpellcheck.mockClear()
    await typeAtEnd(editor, ' three')
    await screen.findByText('one two three')
    await act(() => vi.advanceTimersByTimeAsync(20))

    expect(onSpellcheck).not.toHaveBeenCalled()
  })
  test('keeps no spelling result that arrives after it turned read-only', async () => {
    const value = sharedText('teh cat')
    let resolve!: (errors: Awaited<ReturnType<OnSpellcheckCallback>>) => void
    const onSpellcheck = vi.fn<OnSpellcheckCallback>(() => new Promise((r) => { resolve = r }))
    const { switchTo } = await renderField({ value, onSpellcheck }, 'teh cat')
    await waitFor(() => expect(onSpellcheck).toHaveBeenCalled())

    await switchTo({ value, readOnly: true, onSpellcheck }, 'teh cat')
    await act(async () => {
      resolve([[{ text: 'teh', level: 'error', suggestions: [{ text: 'the' }] }]])
      await Promise.resolve()
    })

    expect(document.querySelector('[data-spelling-error]')).toBeNull()
  })
})

describe('a collaborative field whose awareness comes and goes', () => {
  test('sends the cursor to an awareness that arrives after it was built without one', async () => {
    const value = sharedText('one two')
    const awareness = new Awareness(value.doc!)
    const { editor, switchTo } = await renderField({ value, awareness: null }, 'one two')
    const editable = document.querySelector('[data-slate-editor]')

    await switchTo({ value, awareness }, 'one two')
    await act(async () => {
      Transforms.select(editor, { path: [0, 0], offset: 2 })
      await Promise.resolve()
    })

    expect(awareness.getLocalState()?.selection).toBeTruthy()
    expect(document.querySelector('[data-slate-editor]')).toBe(editable)
  })

  test('sends no cursor to an awareness it no longer has', async () => {
    const value = sharedText('one two')
    const awareness = new Awareness(value.doc!)
    const { editor, switchTo } = await renderField({ value, awareness }, 'one two')
    await act(async () => {
      Transforms.select(editor, { path: [0, 0], offset: 1 })
      await Promise.resolve()
    })
    expect(awareness.getLocalState()?.selection).toBeTruthy()

    await switchTo({ value, awareness: null }, 'one two')
    expect(awareness.getLocalState()?.selection).toBeNull()

    await act(async () => {
      Transforms.select(editor, { path: [0, 0], offset: 2 })
      await Promise.resolve()
    })

    expect(awareness.getLocalState()?.selection).toBeNull()
  })
})
