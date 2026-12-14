import { useContext, useEffect, useState } from 'react'
import { SelectionBoundsContext } from '../contexts/SelectionBoundsContext'


/**
 * Reactive hook
 */
export const useSelectionBounds = () => {
  const context = useContext(SelectionBoundsContext)

  if (!context) {
    throw new Error('useTextbitSelectionBoundsState must be used within a TextbitSelectionBoundsProvider')
  }

  const [bounds, setBounds] = useState(context.boundsRef.current)

  useEffect(() => {
    return context.subscribe(setBounds)
  }, [context])

  return bounds
}
