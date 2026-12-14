import React, {
  Children,
  useCallback,
  type ReactNode
} from 'react'
import { useSlateSelection, useSlateStatic } from 'slate-react'
import { Editor, Range } from 'slate'
import type { PluginRegistryAction } from '../../contexts/PluginRegistry/lib/types'
import { usePluginRegistry } from '../../hooks/usePluginRegistry'
import { inlinesAllowed, selectionHoldsInline } from '../../utils/inlinesAllowed'

export function Group({ children, className }: {
  children: React.ReactNode
  className?: string
}) {
  const editor = useSlateStatic()
  const selection = useSlateSelection()
  const { components } = usePluginRegistry()
  const leafEntry = Editor.nodes(editor, {
    mode: 'lowest'
  }).next().value || undefined

  const filter = useCallback((children: ReactNode) => {
    if (!leafEntry || !selection) {
      return children
    }

    const refusesInlines = !inlinesAllowed(editor, components)

    return Children.toArray(children).filter((child) => {
      const action = React.isValidElement(child)
        ? (child.props as { action?: PluginRegistryAction }).action
        : undefined
      const isInline = action?.plugin.class === 'inline'

      if (isInline && refusesInlines && !selectionHoldsInline(editor, action.plugin.name)) {
        return false
      }

      return !Range.isCollapsed(selection) || isInline
    })
  }, [editor, components, leafEntry, selection])

  const filteredChildren = filter(children)
  const hasChildren = Children.count(filteredChildren) > 0

  return (
    <>
      {hasChildren
        ? <div className={className || ''}>{children}</div>
        : <></>
      }
    </>
  )
}
