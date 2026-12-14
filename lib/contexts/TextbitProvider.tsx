import { useCallback, useMemo, useState } from 'react'
import {
  TextbitContext,
  type PlaceholdersVisibility,
  type TextbitState,
  type TextbitStats
} from './TextbitContext'

interface TextbitProps {
  children: React.ReactNode
  verbose?: boolean
  readOnly?: boolean
  collaborative?: boolean
  dir?: 'ltr' | 'rtl'
  lang?: string
  debounce?: number
  spellcheckDebounce?: number
  placeholder?: string
  placeholders?: PlaceholdersVisibility
}

const emptyStats: TextbitStats = {
  full: { words: 0, characters: 0 },
  short: { words: 0, characters: 0 }
}

export function TextbitProvider({
  children,
  verbose,
  readOnly,
  collaborative,
  dir,
  lang,
  debounce,
  spellcheckDebounce,
  placeholder,
  placeholders
}: TextbitProps) {
  const [stats, setStats] = useState<TextbitStats>(emptyStats)

  const dispatch = useCallback((action: Partial<TextbitState>) => {
    if (action.stats) {
      setStats(action.stats)
    }
  }, [])

  // Not seeded into state, so a prop changed after mount, such as a late readOnly, reaches
  // consumers.
  const value = useMemo<TextbitState>(() => ({
    verbose: verbose ?? false,
    readOnly: readOnly ?? false,
    collaborative: collaborative ?? false,
    dir: dir ?? 'ltr',
    lang: lang ?? 'en',
    debounce: debounce ?? 250,
    spellcheckDebounce: spellcheckDebounce ?? 1250,
    placeholder: placeholder ?? '',
    placeholders: placeholders ?? 'none',
    stats,
    dispatch
  }), [
    verbose,
    readOnly,
    collaborative,
    dir,
    lang,
    debounce,
    spellcheckDebounce,
    placeholder,
    placeholders,
    stats,
    dispatch
  ])

  return (
    <TextbitContext.Provider value={value}>
      {children}
    </TextbitContext.Provider>
  )
}
