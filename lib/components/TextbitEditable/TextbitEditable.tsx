import { useCallback, useEffect, useRef, useState } from 'react'
import { Editor, Element, Node, type NodeEntry, Range, Transforms } from 'slate'
import { Editable, ReactEditor, useFocused, useSlateSelector, type RenderElementProps, type RenderLeafProps } from 'slate-react'
import { getDecorationRanges } from '../../utils/getDecorationRanges'
import { ElementComponent } from '../Element/Element'
import { LeafElement } from '../Element/LeafElement'
import { usePluginRegistry } from '../../hooks/usePluginRegistry'
import { useTextbit } from '../../hooks/useTextbit'
import { useContextMenu } from '../../hooks/useContextMenu'
import { useSlateStatic } from 'slate-react'
import { DragStateProvider } from '../../contexts/DragStateProvider'
import { PendingDropsProvider } from '../../contexts/PendingDropsProvider'
import { PresenceOverlay } from '../PresenceOverlay'
import type { SpellcheckLookupTable, SpellingError } from '../../types'
import { SelectionBoundsDetails } from '../SelectionBoundsDetails'
import { type AdjacentBlockState } from '../../contexts/AdjacentBlockContext'
import { AdjacentBlockProvider } from '../../contexts/AdjacentBlockProvider'
import { type BlockSelectionState } from '../../contexts/BlockSelectionContext'
import { BlockSelectionProvider } from '../../contexts/BlockSelectionProvider'
import { handleOnKeyDown } from './handleOnKeyDown/handleOnKeyDown'
import { trimWhitespace } from '../../utils/trimWhitespace'
import { inlinesAllowed } from '../../utils/inlinesAllowed'
import { prepareBlockAwarePaste } from '../../utils/blockAwarePaste'

interface TextbitEditableProps {
  autoFocus?: boolean | 'start' | 'end'
  onFocus?: React.FocusEventHandler<HTMLDivElement>
  onBlur?: React.FocusEventHandler<HTMLDivElement>
  constraints?: {
    allowEdgeWhitespace?: boolean
  }
  className?: string
  style?: React.CSSProperties
  children?: React.ReactNode
  'aria-label'?: string
  /**
   * Decides whether a spelling error has been accepted. Called for every error
   * the spellchecker reported, and a true answer marks the word
   * `data-spelling-accepted` instead of leaving it to read as a correction.
   *
   * This is how an implementor says a word is fine here without the
   * spellchecker having to agree. Textbit knows nothing about why, only that
   * the word has been settled.
   *
   * Filtering in the onSpellcheck callback instead would not do the same thing:
   * results are kept per node until that node's text changes, so a word
   * accepted while reading would keep its old mark until the paragraph is
   * edited. This runs on render, so the mark changes at once.
   *
   * Memoize it, it takes part in the decorate callback's identity.
   */
  isSpellingAccepted?: (error: SpellingError) => boolean
}

export function TextbitEditable(props: TextbitEditableProps) {
  const editor = useSlateStatic()
  const { placeholders, placeholder, readOnly, dir, collaborative, verbose } = useTextbit()
  const { components, actions } = usePluginRegistry()
  const isFocused = useFocused()
  const handleContextMenu = useContextMenu()
  const [spellingLookupTable, setSpellingLookupTable] = useState<SpellcheckLookupTable>(new Map())
  const [adjacentBlock, setAdjacentBlock] = useState<AdjacentBlockState | null>(null)
  const [blockSelection, setBlockSelection] = useState<BlockSelectionState | null>(null)
  const { onFocus, onBlur, constraints, autoFocus = false, isSpellingAccepted } = props

  useEffect(() => {
    editor.allowEdgeWhitespace = constraints?.allowEdgeWhitespace !== false
  }, [editor, constraints?.allowEdgeWhitespace])

  // Track mounted state
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Tracks whether a mousedown happened immediately before the focus event.
  // A click flow is mousedown -> focus; Tab and programmatic focus are not
  // preceded by a mousedown. This lets us tell them apart inside handleFocus.
  const focusFromMouseRef = useRef(false)

  // Place an initial caret when the editor gains focus via Tab, autoFocus, or
  // programmatic focus without a prior selection. Clicks are left alone: the
  // browser places the DOM caret on mousedown, and slate-react's
  // selectionchange handler syncs that to editor.selection shortly after.
  const handleFocus = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    const fromMouse = focusFromMouseRef.current
    focusFromMouseRef.current = false

    queueMicrotask(() => {
      if (fromMouse || editor.selection) {
        return
      }

      Transforms.select(
        editor,
        autoFocus === 'end' ? Editor.end(editor, []) : Editor.start(editor, [])
      )
    })

    onFocus?.(e)
  }, [editor, autoFocus, onFocus])

  useEffect(() => {
    if (typeof editor.onSpellcheckComplete !== 'function') {
      return
    }

    editor.onSpellcheckComplete((newLookupTable) => {
      if (!isMountedRef.current) {
        return
      }

      setSpellingLookupTable(newLookupTable)
    })
  }, [editor])

  // Render element callback
  const renderElement = useCallback((props: RenderElementProps) => {
    return ElementComponent({
      ...props
    })
  }, [])

  // Render leaf callback
  const renderLeaf = useCallback((props: RenderLeafProps) => {
    return LeafElement(props)
  }, [])

  // Track editor emptiness so the global 'single' placeholder turns off as
  // soon as content appears anywhere — even on a non-first block. Threading
  // this through the decorate dep list also flips the callback's identity
  // on emptiness change, which is what makes slate-react's per-element
  // decoration cache (useDecorations) re-invoke our decorator for unchanged
  // blocks like a leading empty one.
  const editorIsEmpty = useSlateSelector(
    (e) => e.children.every((c) => Node.string(c) === '')
  )

  // Render decorate callback
  const decorate = useCallback((entry: NodeEntry) => {
    return getDecorationRanges(
      editor,
      spellingLookupTable,
      entry,
      components,
      placeholders,
      placeholder,
      editorIsEmpty,
      isSpellingAccepted
    )
  }, [editor, components, placeholders, placeholder, spellingLookupTable, editorIsEmpty, isSpellingAccepted])

  const handleBlur = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    if (constraints?.allowEdgeWhitespace !== false) {
      onBlur?.(e)
      return
    }

      // queueMicrotask schedules a function to run after the current JavaScript task finishes,
      // so it's added here to give Slate a chance to handle timing issues
      queueMicrotask(() => {
        trimWhitespace({ editor })
      })

    onBlur?.(e)
  }, [editor, constraints, onBlur])

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const isInlineHotkey = actions.some((a) => a.plugin.class === 'inline' && a.isHotkey(event))
    if (isInlineHotkey && !inlinesAllowed(editor, components)) {
      // Swallowed rather than passed on, or the browser acts on a shortcut the user aimed here
      event.preventDefault()
      return
    }

    handleOnKeyDown(editor, actions, event, adjacentBlock, setAdjacentBlock, blockSelection, setBlockSelection)
  }, [
    editor, actions, components, adjacentBlock, setAdjacentBlock, blockSelection, setBlockSelection
  ])

  // A DOM selection with no Slate range, as one running out of the editor, would have
  // slate-react write a stale editor.selection. True makes it skip a copy; a cut is cancelled.
  const hasNoSlateRange = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    const { target } = event
    const isInput = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
    // Block selection set editor.selection on keydown
    if (blockSelection || isInput) {
      return false
    }

    const domSelection = ReactEditor.getWindow(editor).getSelection()
    const touchesEditor = [domSelection?.anchorNode, domSelection?.focusNode]
      .some((node) => node && ReactEditor.hasDOMNode(editor, node))
    if (!domSelection || !touchesEditor) {
      return false
    }

    return !ReactEditor.toSlateRange(editor, domSelection, {
      exactMatch: false,
      suppressThrow: true
    })
  }, [editor, blockSelection])

  const onCut = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    if (hasNoSlateRange(event)) {
      event.preventDefault()
    }
  }, [hasNoSlateRange])

  /**
   * Redirect paste when block caret or block selection is active so the
   * clipboard content lands adjacent to (or replaces) the affected
   * block(s), rather than inside the block the hidden Slate selection
   * happens to point at. See utils/blockAwarePaste.ts for details.
   */
  const onPaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    if (!adjacentBlock && !blockSelection) {
      return
    }

    const data = event.clipboardData
    if (!data) {
      return
    }

    const result = prepareBlockAwarePaste(editor, data, adjacentBlock, blockSelection)

    if (result === 'unhandled') {
      return
    }

    // Clear block-level states; from here on the editor is in a normal
    // collapsed-selection state.
    if (adjacentBlock) setAdjacentBlock(null)
    if (blockSelection) setBlockSelection(null)

    if (result === 'handled') {
      // Slate fragment was inserted directly — stop slate-react from also
      // running its default paste handler.
      event.preventDefault()
    }
    // For 'prepared' we leave the event alone so slate-react's default
    // paste handler populates the placeholder via editor.insertData.
  }, [editor, adjacentBlock, blockSelection, setAdjacentBlock, setBlockSelection])

  /**
   * Fixefox does not set the caret position correctly when clicking
   * in an unfocused Editable area. If the gecko rendering engine is
   * detected we help the user by setting the caret position.
   *
   * Also handles clicks in the horizontal gutter beside non-text blocks
   * by setting the adjacent block state instead of letting Slate try to
   * resolve a click position outside any editable text.
   */
  const onMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    // Signal to handleFocus that the upcoming focus event came from a click.
    focusFromMouseRef.current = true

    const clickX = event.clientX
    const clickY = event.clientY

    // Check if the click is horizontally beside a top-level non-text block
    for (let i = 0; i < editor.children.length; i++) {
      const block = editor.children[i]
      if (!Element.isElement(block) || block.class === 'text') continue

      let domNode: HTMLElement
      try {
        domNode = ReactEditor.toDOMNode(editor, block) as HTMLElement
      } catch {
        continue
      }

      const rect = domNode.getBoundingClientRect()
      if (clickY < rect.top || clickY > rect.bottom) continue
      if (clickX >= rect.left && clickX <= rect.right) continue // click is on the block itself

      event.preventDefault()
      ReactEditor.focus(editor)

      const direction: 'before' | 'after' = clickX < (rect.left + rect.right) / 2 ? 'before' : 'after'

      // Keep the selection inside the clicked block so useSelected() stays true
      // only for this block (prevents focus rings on neighbouring blocks).
      if (direction === 'before') {
        Transforms.select(editor, Editor.start(editor, [i]))
      } else {
        Transforms.select(editor, Editor.end(editor, [i]))
      }
      setAdjacentBlock({ blockId: block.id, direction })
      if (blockSelection) {
        setBlockSelection(null)
      }

      return
    }

    // Default: clear adjacent block and block selection state on any other click
    if (adjacentBlock) {
      setAdjacentBlock(null)
    }
    if (blockSelection) {
      setBlockSelection(null)
    }

    // We only need to handle this for Firefox (Gecko rendering engine)
    if (!navigator.userAgent.includes('Gecko/')) {
      return
    }

    if (!isFocused) {
      const range = ReactEditor.findEventRange(editor, event)
      if (Range.isRange(range)) {
        Transforms.select(editor, range)
      }
    }
  }, [editor, isFocused, adjacentBlock, setAdjacentBlock, blockSelection, setBlockSelection])

  return (
    <>
<BlockSelectionProvider value={blockSelection}>
        <AdjacentBlockProvider value={adjacentBlock}>
          <DragStateProvider>
            <PresenceOverlay isCollaborative={collaborative}>
              <PendingDropsProvider editor={editor}>
                <Editable
                  autoFocus={!!autoFocus}
                  data-state={isFocused ? 'focused' : ''}
                  readOnly={readOnly}
                  renderElement={renderElement}
                  renderLeaf={renderLeaf}
                  onFocus={handleFocus}
                  onBlur={handleBlur}
                  onKeyDown={onKeyDown}
                  onPaste={onPaste}
                  onCopy={hasNoSlateRange}
                  onCut={onCut}
                  decorate={decorate}
                  className={props.className}
                  style={adjacentBlock || blockSelection
                    ? { ...props.style, caretColor: 'transparent' }
                    : props.style
                  }
                  spellCheck={false}
                  dir={dir}
                  onContextMenu={handleContextMenu}
                  onMouseDown={onMouseDown}
                  aria-label={props['aria-label']}
                />
                {props.children}
              </PendingDropsProvider>
            </PresenceOverlay>
          </DragStateProvider>
        </AdjacentBlockProvider>
      </BlockSelectionProvider>

      {verbose && <SelectionBoundsDetails />}
    </>
  )
}
