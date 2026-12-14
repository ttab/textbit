import { describe, test, expect } from 'vitest'
import { render } from '@testing-library/react'
import type { Descendant } from 'slate'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { slateNodesToInsertDelta } from '@slate-yjs/core'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'
import { basicEditorContent } from './_fixtures'

const value: Descendant[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    type: 'core/text',
    class: 'text',
    children: [{ text: 'Some text' }]
  }
]

const emptyValue: Descendant[] = [
  {
    id: '22222222-2222-2222-2222-222222222222',
    type: 'core/text',
    class: 'text',
    children: [{ text: '' }]
  }
]

type RootProps = {
  value?: Descendant[]
  readOnly?: boolean
  dir?: 'ltr' | 'rtl'
  placeholder?: string
  placeholders?: 'none' | 'single' | 'multiple'
}

function root(props: RootProps = {}) {
  const { value: content = value, ...rest } = props

  return (
    <TextbitRoot value={content} onChange={() => {}} {...rest}>
      <TextbitEditable />
    </TextbitRoot>
  )
}

function collaborativeRoot(sharedType: Y.XmlText, awareness: Awareness, readOnly: boolean) {
  return (
    <TextbitRoot value={sharedType} awareness={awareness} readOnly={readOnly}>
      <TextbitEditable />
    </TextbitRoot>
  )
}

function makeSharedType(): Y.XmlText {
  const doc = new Y.Doc()
  const sharedType = doc.get('content', Y.XmlText) as Y.XmlText
  sharedType.applyDelta(slateNodesToInsertDelta(basicEditorContent))
  return sharedType
}

function editorOf(container: HTMLElement) {
  const editable = container.querySelector('[data-slate-editor]')
  if (!editable) {
    throw new Error('no slate editor rendered')
  }
  return editable
}

describe('TextbitRoot readOnly after mount, as a publish gate sets it', () => {
  test('turned on, it disables the editor', () => {
    const { container, rerender } = render(root({ readOnly: false }))

    expect(editorOf(container)).toHaveAttribute('contenteditable', 'true')

    rerender(root({ readOnly: true }))

    expect(editorOf(container)).toHaveAttribute('contenteditable', 'false')
  })

  test('turned off, it re-enables the editor', () => {
    const { container, rerender } = render(root({ readOnly: true }))

    expect(editorOf(container)).toHaveAttribute('contenteditable', 'false')

    rerender(root({ readOnly: false }))

    expect(editorOf(container)).toHaveAttribute('contenteditable', 'true')
  })

  test('turned on, it keeps the remote cursor overlay and the editor inside it', () => {
    const sharedType = makeSharedType()
    const awareness = new Awareness(new Y.Doc())

    const { container, rerender } = render(
      collaborativeRoot(sharedType, awareness, false)
    )
    const overlay = container.querySelector('.textbit-y-overlay')
    const editor = editorOf(container)

    expect(overlay).not.toBeNull()

    rerender(collaborativeRoot(sharedType, awareness, true))

    expect(container.querySelector('.textbit-y-overlay')).toBe(overlay)
    expect(editorOf(container)).toBe(editor)
  })
})

describe('TextbitRoot dir after mount', () => {
  test('a change reaches the editor', () => {
    const { container, rerender } = render(root({ dir: 'ltr' }))

    expect(editorOf(container)).toHaveAttribute('dir', 'ltr')

    rerender(root({ dir: 'rtl' }))

    expect(editorOf(container)).toHaveAttribute('dir', 'rtl')
  })
})

describe('TextbitRoot placeholder after mount', () => {
  test('a change reaches the rendered placeholder', () => {
    const { container, rerender } = render(root({
      value: emptyValue,
      placeholders: 'single',
      placeholder: 'First'
    }))

    expect(container.querySelector('[data-slate-placeholder]')).toHaveTextContent('First')

    rerender(root({
      value: emptyValue,
      placeholders: 'single',
      placeholder: 'Second'
    }))

    expect(container.querySelector('[data-slate-placeholder]')).toHaveTextContent('Second')
  })
})
