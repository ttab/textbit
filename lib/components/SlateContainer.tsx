import type { PlaceholdersVisibility } from '../contexts/TextbitContext'
import type { PluginDefinition, SpellingError } from '../types'
import { Awareness } from 'y-protocols/awareness'

import { createEditor, Descendant, Editor, Node, type Point, type Range, Text } from 'slate'
import * as Y from 'yjs'
import { Slate, withReact } from 'slate-react'
import { usePluginRegistry, useTextbit } from '../main'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { calculateStats } from '../utils/calculateStats'
import { debounce as debounceCall } from '../utils/debounce'
import {
  CursorEditor, withCursors, withYHistory, withYjs, YHistoryEditor, YjsEditor, yTextToSlateElement
} from '@slate-yjs/core'
import { withHistory } from 'slate-history'
import { withLang } from '../with/withLang'
import { withSpeling } from '../with/withSpeling'
import { withTextbitElements } from '../with/withTextbitElements'
import { withInsertText } from '../with/withInsertText'
import { withNormalizeNode } from '../with/withNormalizeNode'
import { withEditableVoids } from '../with/withEditableVoids'
import { withInsertBreak } from '../with/withInsertBreak'
import { withInsertSoftBreak } from '../with/withInsertSoftBreak'
import { withInsertHtml } from '../with/withInsertHtml'
import { withUniqueIds } from '../with/withUniqueIds'
import { withDeletionManagement } from '../with/withDeletionManagement'
import { withInsertFragment } from '../with/withInsertFragment'
import { withTrimWhitespace } from '../with/withTrimWhitespace'
import { withBlockBoundaryGuard } from '../with/withBlockBoundaryGuard'
import { withSelectionGuard } from '../with/withSelectionGuard'

interface SlateContainerBaseProps {
  children: React.ReactNode
  verbose?: boolean
  readOnly?: boolean
  debounce?: number
  spellcheckDebounce?: number
  placeholders?: PlaceholdersVisibility
  plugins?: PluginDefinition[]
  className?: string
  style?: React.CSSProperties
  onSpellcheck?: (texts: { lang: string, text: string }[]) => Promise<Omit<SpellingError, 'id'>[][]>
}

interface SlateContainerStringProps extends SlateContainerBaseProps {
  value: string
  onChange?: (value: string) => void
}
interface SlateContainerDefaultProps extends SlateContainerBaseProps {
  value: Descendant[]
  onChange?: (value: Descendant[]) => void
}
interface SlateContainerYjsProps extends SlateContainerBaseProps {
  value: Y.XmlText
  onChange?: (value: Descendant[]) => void
}
interface SlateContainerCollaborationProps extends SlateContainerYjsProps {
  awareness: Awareness | null
  cursor?: {
    stateField?: string
    dataField?: string
    autoSend?: boolean
    data: Record<string, unknown>
  }
}
type SlateContainerProps = SlateContainerStringProps | SlateContainerDefaultProps | SlateContainerYjsProps | SlateContainerCollaborationProps

export function SlateContainer(props: SlateContainerStringProps): React.ReactElement
export function SlateContainer(props: SlateContainerDefaultProps): React.ReactElement
export function SlateContainer(props: SlateContainerYjsProps): React.ReactElement
export function SlateContainer(props: SlateContainerCollaborationProps): React.ReactElement
export function SlateContainer(props: SlateContainerProps) {
  const { children, value, readOnly } = props
  const { debounce, spellcheckDebounce, dispatch, lang } = useTextbit()
  const { plugins, components } = usePluginRegistry()

  // Preserve editor across HMR
  const editorRef = useRef<Editor | null>(null)

  // Create stable localOrigin symbol per component instance
  const localOrigin = useRef<symbol>(Symbol('textbit-editor'))

  const onSpellcheck = readOnly ? undefined : props.onSpellcheck
  const onSpellcheckRef = useRef(onSpellcheck)

  // Holds the cursor layer while there is no awareness, so it never sends to a stale one.
  const detachedRef = useRef<Awareness | null>(null)
  const detachedAwareness = useCallback((): Awareness => {
    detachedRef.current ??= new Awareness(new Y.Doc())
    return detachedRef.current
  }, [])

  // Read at mount, as the rest of the cursor configuration is.
  const cursorData = useRef(
    isSlateContainerCollaborationProps(props) && (props.cursor?.autoSend ?? true)
      ? props.cursor?.data
      : undefined
  )

  if (!editorRef.current) {
    let editor = withReact(createEditor())

    if (!isSlateContainerYjsProps(props)) {
      editor = withHistory(editor)
    } else {
      // Create Yjs editor with unique localOrigin to prevent cross-view sync issues
      editor = withYHistory(withYjs(editor, props.value, {
        localOrigin: localOrigin.current
      }))

      // Add cursors if awareness is provided
      if (YjsEditor.isYjsEditor(editor) && isSlateContainerCollaborationProps(props)) {
        // autoSend wraps onChange again on every connect, and a rebind reconnects, so each rebind
        // would add another cursor broadcast per keystroke.
        editor = withCursors(editor, props.awareness ?? detachedAwareness(), {
          autoSend: false,
          cursorStateField: props.cursor?.stateField,
          cursorDataField: props.cursor?.dataField
        })

        if (CursorEditor.isCursorEditor(editor) && (props.cursor?.autoSend ?? true)) {
          sendCursorOnChange(editor)
        }
      }
    }

    withLang(editor, lang)
    withSpeling(editor, () => onSpellcheckRef.current, spellcheckDebounce)
    withTextbitElements(editor)
    withInsertText(editor, plugins)
    withInsertFragment(editor, components)
    withNormalizeNode(editor, plugins, components)
    withEditableVoids(editor, components)
    withTrimWhitespace(editor)
    withInsertBreak(editor, components)
    withInsertSoftBreak(editor, components)
    withInsertHtml(editor, components, plugins)
    withUniqueIds(editor)
    withDeletionManagement(editor)
    // After the command plugins, so it wraps their final versions and its guard
    // runs first; blocks editing a selection that crosses a block boundary.
    withBlockBoundaryGuard(editor)
    // Last, so its after-apply check sees the final state of every inner plugin.
    withSelectionGuard(editor)

    editorRef.current = editor
  }

  const editor = editorRef.current

  // A replaced Y.XmlText or awareness is followed in place: remounting would lose the selection.
  const awareness = isSlateContainerCollaborationProps(props) ? props.awareness : null
  useEffect(() => {
    if (YjsEditor.isYjsEditor(editor)) {
      if (value instanceof Y.XmlText && value !== editor.sharedRoot) {
        rebind(editor, value)
      }
      if (CursorEditor.isCursorEditor(editor)) {
        const nextAwareness = awareness ?? detachedAwareness()
        if (editor.awareness !== nextAwareness) {
          // Disconnecting leaves the cursor behind, and peers would see it frozen there.
          CursorEditor.sendCursorPosition(editor, null)
          editor.awareness = nextAwareness
        }
        // Its Y.Doc and awareness timer would otherwise live as long as the editor.
        if (awareness && detachedRef.current) {
          detachedRef.current.destroy()
          detachedRef.current = null
        }
      }

      YjsEditor.connect(editor)

      if (cursorData.current && CursorEditor.isCursorEditor(editor)) {
        CursorEditor.sendCursorData(editor, cursorData.current)
      }

      return () => {
        YjsEditor.disconnect(editor)
      }
    }
  }, [editor, value, awareness, detachedAwareness])

  useEffect(() => () => {
    detachedRef.current?.destroy()
    detachedRef.current = null
  }, [])

  // Initialize the editor with the provided value.
  const initialValue = useMemo(() => {
    if (value instanceof Y.XmlText) {
      return [] // Empty initial value for yjs editor
    } else if (typeof value === 'string') {
      return stringToDescentant(value)
    } else {
      return value
    }
  }, [value])

  // Debounced onChange callback
  const handleChange = useCallback((newValue: Descendant[]) => {
    if (props.onChange) {
      if (isSlateContainerDefaultProps(props) || isSlateContainerYjsProps(props)) {
        props.onChange(newValue)
      } else if (isSlateContainerStringProps(props)) {
        props.onChange(newValue
          .map(node => Node.string(node))
          .join('\n'))
      }
    }

    dispatch({ stats: calculateStats(editor) })

    // Specifically only depend on onChange, value and dispatch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.onChange, props.value, dispatch])

  // Debounced onChange callback
  const onChangeCallback = useMemo(
    () => readOnly ? () => { } : debounceCall(handleChange, debounce || 1250),
    [handleChange, readOnly, debounce]
  )

  // A change still waiting is delivered now rather than by a timer that outlives the editor.
  useEffect(() => () => {
    if ('flush' in onChangeCallback) {
      onChangeCallback.flush()
    }
  }, [onChangeCallback])

  // A layout effect, so the check below reads the new callback whatever the order of effects.
  useLayoutEffect(() => {
    onSpellcheckRef.current = onSpellcheck
  }, [onSpellcheck])

  // Initialize spellcheck and stats, and again for a replaced shared text, which connecting
  // applies no operations for, or a change of write access. After the connect effect above,
  // so both read the new text.
  const sharedRoot = value instanceof Y.XmlText ? value : null
  useEffect(() => {
    editor.spellcheck.force()
    dispatch({ stats: calculateStats(editor) })

    return () => {
      // Cancel any pending spellcheck debounce timeouts
      editor.spellcheck.cancel()
    }
  }, [editor, sharedRoot, dispatch, readOnly])

  return (
    <Slate editor={editor} initialValue={initialValue} onChange={onChangeCallback}>
      {children}
    </Slate>
  )
}

// Only while disconnected, so no listener is left on the old type. The undo history names items
// in the old type, so it is not carried over.
function rebind(editor: Editor & YjsEditor, sharedRoot: Y.XmlText): void {
  editor.sharedRoot = sharedRoot
  // connect() replaces the children too, but its onChange reads the selection against them,
  // and a selection the new text cannot hold throws there.
  editor.children = yTextToSlateElement(sharedRoot).children
  editor.selection = clampSelection(editor)
  // Left behind by a flush that threw against the old type, they would stop connect() from
  // calling onChange, and nothing would render the new children.
  editor.operations = []

  if (YHistoryEditor.isYHistoryEditor(editor)) {
    const previous = editor.undoManager
    // An UndoManager adds itself to the set it is given, so the old one is left out.
    const trackedOrigins = new Set([...previous.trackedOrigins].filter((o) => o !== previous))

    editor.undoManager = new Y.UndoManager(sharedRoot, {
      trackedOrigins,
      captureTimeout: previous.captureTimeout
    })
    previous.destroy()
  }
}

function sendCursorOnChange(editor: Editor & CursorEditor): void {
  const { onChange } = editor

  editor.onChange = (options) => {
    onChange(options)

    if (YjsEditor.connected(editor)) {
      CursorEditor.sendCursorPosition(editor)
    }
  }
}

// A range with one end gone collapses onto the survivor rather than selecting to the end.
function clampSelection(editor: Editor): Range | null {
  const { selection } = editor

  if (!selection) {
    return null
  }

  const anchor = clampPoint(editor, selection.anchor)
  const focus = clampPoint(editor, selection.focus)
  const point = anchor ?? focus ?? Editor.end(editor, [])

  return anchor && focus ? { anchor, focus } : { anchor: point, focus: point }
}

function clampPoint(editor: Editor, point: Point): Point | null {
  if (!Editor.hasPath(editor, point.path)) {
    return null
  }

  const node = Node.get(editor, point.path)

  return Text.isText(node)
    ? { path: point.path, offset: Math.min(point.offset, node.text.length) }
    : null
}

function stringToDescentant(value: string): Descendant[] {
  return value.split('\n').map((text) => {
    return {
      id: crypto.randomUUID(),
      type: 'core/text',
      class: 'text',
      children: [{ text }]
    }
  })
}

function isSlateContainerYjsProps(
  props: SlateContainerProps
): props is SlateContainerYjsProps {
  return props.value instanceof Y.XmlText
}

function isSlateContainerCollaborationProps(
  props: SlateContainerProps
): props is SlateContainerCollaborationProps {
  return props.value instanceof Y.XmlText && 'awareness' in props && props.awareness !== undefined
}

function isSlateContainerStringProps(
  props: SlateContainerProps
): props is SlateContainerStringProps {
  return typeof props.value === 'string'
}

function isSlateContainerDefaultProps(
  props: SlateContainerProps
): props is SlateContainerDefaultProps {
  return !isSlateContainerYjsProps(props) && !isSlateContainerStringProps(props)
}
