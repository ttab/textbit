import { Scrubber } from 'slate'

const KEPT = new Set(['id', 'type', 'class'])

// Slate prints whole nodes into its error messages, and those reach the log store.
Scrubber.setScrubber((key, value) => (
  typeof value === 'string' && !KEPT.has(key) ? '[scrubbed]' : value
))
