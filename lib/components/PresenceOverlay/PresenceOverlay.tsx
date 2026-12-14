import React, { type PropsWithChildren } from 'react'
import { useSlateStatic } from 'slate-react'
import { CursorEditor } from '@slate-yjs/core'
import { RemoteCursorOverlay } from './RemoteCursorOverlay'
import { useTextbit } from '../../hooks/useTextbit'

type PresenceOverylayProps = PropsWithChildren<{ isCollaborative: boolean }>

export function PresenceOverlay({ children, isCollaborative }: PresenceOverylayProps): React.ReactElement {
  const { readOnly } = useTextbit()
  const editor = useSlateStatic()

  // Not on readOnly: swapping the wrapper remounts the editable and loses the selection. An
  // editor built without cursors makes the remote-cursor hook throw.
  if (!isCollaborative || !CursorEditor.isCursorEditor(editor)) {
    return <>{children}</>
  }

  return <RemoteCursorOverlay showCursors={!readOnly}>{children}</RemoteCursorOverlay>
}
