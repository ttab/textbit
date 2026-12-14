import { afterEach, describe, test, expect, vi, beforeEach } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { TextbitRoot } from '../lib/components/TextbitRoot'
import { TextbitEditable } from '../lib/components/TextbitEditable/TextbitEditable'
import type { SpellingError } from '../lib/types'
import type { Descendant } from 'slate'

describe('Spellcheck', () => {
  const mockSpellchecker = vi.fn((texts: { lang: string, text: string }[]) => {
    return Promise.resolve(texts.map((text) => {
      const errors: Omit<SpellingError, 'id'>[] = []

      if (text.text.includes('teh')) {
        errors.push({
          text: 'teh',
          level: 'error',
          suggestions: [
            { text: 'the', description: 'article' },
            { text: 'tea', description: 'beverage' }
          ]
        })
      }

      if (text.text.includes('wrld')) {
        errors.push({
          text: 'wrld',
          level: 'error',
          suggestions: [
            { text: 'world', description: 'noun' }
          ]
        })
      }

      return errors
    }))
  })

  beforeEach(() => {
    mockSpellchecker.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('marks spelling errors in text', async () => {
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-1',
        properties: {},
        children: [{ text: 'This is teh world' }]
      }
    ]

    const { container } = render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await waitFor(() => {
      expect(mockSpellchecker).toHaveBeenCalled()
    }, { timeout: 500 })

    const errorElements = container.querySelectorAll('[data-spelling-error]')
    expect(errorElements.length).toBeGreaterThan(0)
  })

  test('provides spelling suggestions', async () => {
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-3',
        properties: {},
        children: [{ text: 'teh' }]
      }
    ]

    render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await waitFor(() => {
      expect(mockSpellchecker).toHaveBeenCalled()
    }, { timeout: 500 })

    const lastCall = mockSpellchecker.mock.results[mockSpellchecker.mock.results.length - 1]
    const errors = await lastCall.value

    expect(errors[0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          text: 'teh',
          suggestions: expect.arrayContaining([
            expect.objectContaining({ text: 'the' }),
            expect.objectContaining({ text: 'tea' })
          ])
        })
      ])
    )
  })

  test('handles multiple spelling errors in same node', async () => {
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-4',
        properties: {},
        children: [{ text: 'teh wrld is big' }]
      }
    ]

    const { container } = render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await waitFor(() => {
      expect(mockSpellchecker).toHaveBeenCalled()
    }, { timeout: 500 })

    const errorElements = container.querySelectorAll('[data-spelling-error]')
    expect(errorElements.length).toBeGreaterThanOrEqual(2)
  })

  test('sends no document of only empty paragraphs to the spellchecker', async () => {
    vi.useFakeTimers()
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-6',
        properties: {},
        children: [{ text: '' }]
      }
    ]

    render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await act(() => vi.advanceTimersByTimeAsync(300))

    expect(mockSpellchecker).not.toHaveBeenCalled()
  })

  test('sends the paragraphs with text to the spellchecker, and no blank one', async () => {
    vi.useFakeTimers()
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-7',
        properties: {},
        children: [{ text: '  ' }]
      },
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-8',
        properties: {},
        children: [{ text: 'teh end' }]
      }
    ]

    render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await act(() => vi.advanceTimersByTimeAsync(300))

    const sent = mockSpellchecker.mock.calls.flatMap(([texts]) => texts.map((t) => t.text))
    expect(sent).toEqual(['teh end'])
  })

  test('spellcheck works across multiple nodes', async () => {
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-8',
        properties: {},
        children: [{ text: 'First teh' }]
      },
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-9',
        properties: {},
        children: [{ text: 'Second wrld' }]
      }
    ]

    void render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await waitFor(() => {
      expect(mockSpellchecker).toHaveBeenCalled()
    }, { timeout: 500 })

    const lastCall = mockSpellchecker.mock.calls[mockSpellchecker.mock.calls.length - 1]
    expect(lastCall[0]).toHaveLength(2)
    expect(lastCall[0][0].text).toContain('teh')
    expect(lastCall[0][1].text).toContain('wrld')
  })

  test('respects different error levels', async () => {
    const mockWithLevels = vi.fn(() => {
      return Promise.resolve([[
        {
          text: 'teh',
          level: 'error' as const,
          suggestions: [{ text: 'the', description: 'article' }]
        },
        {
          text: 'gonna',
          level: 'suggestion' as const,
          suggestions: [{ text: 'going to', description: 'formal' }]
        }
      ]])
    })

    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-10',
        properties: {},
        children: [{ text: 'teh gonna work' }]
      }
    ]

    const { container } = render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockWithLevels}
        spellcheckDebounce={100}
      >
        <TextbitEditable />
      </TextbitRoot>
    )

    await waitFor(() => {
      expect(mockWithLevels).toHaveBeenCalled()
    }, { timeout: 500 })

    const errorElements = container.querySelectorAll('[data-spelling-error]')
    expect(errorElements.length).toBeGreaterThanOrEqual(2)
  })

  test('marks an accepted word as settled and the others as corrections', async () => {
    const content: Descendant[] = [
      {
        type: 'core/text',
        class: 'text',
        id: 'spell-accepted-1',
        properties: {},
        children: [{ text: 'This is teh wrld' }]
      }
    ]

    const { container } = render(
      <TextbitRoot
        value={content}
        onChange={() => {}}
        onSpellcheck={mockSpellchecker}
        spellcheckDebounce={100}
      >
        <TextbitEditable isSpellingAccepted={(error) => error.text === 'teh'} />
      </TextbitRoot>
    )

    await waitFor(() => {
      expect(mockSpellchecker).toHaveBeenCalled()
    }, { timeout: 500 })

    await waitFor(() => {
      const accepted = Array.from(container.querySelectorAll('[data-spelling-accepted]'))
        .map((element) => element.textContent)
      const corrections = Array.from(
        container.querySelectorAll('[data-spelling-error]:not([data-spelling-accepted])')
      ).map((element) => element.textContent)

      expect(accepted).toEqual(['teh'])
      expect(corrections).toContain('wrld')
      expect(corrections).not.toContain('teh')
    }, { timeout: 500 })
  })
})
