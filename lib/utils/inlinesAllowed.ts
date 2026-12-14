import { Editor, Element, Range } from 'slate'
import { TextbitElement } from './textbit-element'
import type { PluginRegistryComponent } from '../contexts/PluginRegistry/lib/types'
import { componentConstraints } from './componentConstraints'

/**
 * Whether an inline may be created at the selection: false if either end of it
 * lies in an element whose component sets `allowInlines: false`
 */
export function inlinesAllowed(
  editor: Editor,
  components: Map<string, PluginRegistryComponent>
): boolean {
  const { selection } = editor
  if (!selection) return true

  const points = Range.isCollapsed(selection)
    ? [selection.anchor]
    : [selection.anchor, selection.focus]

  return points.every((point) => {
    for (const [node] of Editor.levels(editor, { at: point })) {
      if (!Element.isElement(node)) continue

      const component = components.get(node.type)
      if (component && !componentConstraints(component.componentEntry).allowInlines) {
        return false
      }
    }

    return true
  })
}

/**
 * Whether the selection touches an existing inline of the type, which stays
 * editable and removable where no new one may be created
 */
export function selectionHoldsInline(editor: Editor, type: string): boolean {
  if (!editor.selection) return false

  return !Editor.nodes(editor, {
    at: editor.selection,
    match: (n) => TextbitElement.isInline(n) && n.type === type
  }).next().done
}
