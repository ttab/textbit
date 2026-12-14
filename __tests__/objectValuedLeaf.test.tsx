import { render } from '@testing-library/react'
import { describe, test, expect } from 'vitest'
import type { Descendant, Text } from 'slate'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'
import type { PluginDefinition } from '../lib/types'
import { StandardPlugins } from '../lib/components/core'

const highlight: PluginDefinition = {
  class: 'leaf',
  name: 'core/comment',
  getStyle: () => 'highlighted'
}

const content: Descendant[] = [{
  type: 'core/text',
  class: 'text',
  id: 'p1',
  properties: {},
  children: [
    { text: 'plain ' },
    { text: 'commented', 'core/comment': { id: '1234', kind: 'factcheck' } } as unknown as Text,
    { text: ' off', 'core/comment': false }
  ]
}]

describe('a leaf plugin', () => {
  test('styles a leaf whose mark value is an object, and not one whose value is false', () => {
    const { container } = render(
      <TextbitRoot value={content} plugins={[...StandardPlugins.map((p) => p()), highlight]} onChange={() => { return }}>
        <TextbitEditable />
      </TextbitRoot>
    )

    const marked = Array.from(container.querySelectorAll('span.highlighted'))
    expect(marked.map((el) => el.textContent)).toEqual(['commented'])
  })
})
