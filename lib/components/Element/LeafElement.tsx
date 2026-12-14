import { type CSSProperties, Ref, useLayoutEffect, useRef, useState } from 'react'
import { type RenderLeafProps } from 'slate-react'
import { usePluginRegistry } from '../../hooks/usePluginRegistry'
import { TextbitPlugin } from '../../utils/textbit-plugin'
import type { SpellingError } from '../../types'

/**
 * Render a leaf
 * All rendered leafs are decorated with custom style and class.
 *
 * @param props RenaderLeafProps
 * @param registeredLeafs any[]
 * @returns JSX.Element
 */
export function LeafElement(props: RenderLeafProps) {
  const { leaf } = props
  const { plugins } = usePluginRegistry()

  if (!leaf) {
    return <></>
  }

  // A mark's value is true, or the object a mark with attributes carries (core/comment).
  const pluginNames = Object.keys(leaf).reduce((previous, current) => {
    const value: unknown = leaf[current]
    const active = value === true || (typeof value === 'object' && value !== null)
    return active ? [...previous, current] : previous
  }, [] as string[])

  let className = 'leaf'
  let style: CSSProperties = {}
  for (const plugin of plugins) {
    if (pluginNames.includes(plugin.name) && TextbitPlugin.isLeafPlugin(plugin)) {
      const leafStyle = plugin.getStyle()
      if (typeof leafStyle === 'string') {
        className += leafStyle ? ` ${leafStyle}` : ''
      } else {
        style = {
          ...style,
          ...leafStyle
        }
      }
    }
  }

  if (leaf.text === '') {
    // The following is a workaround for a Chromium bug where, if you have an inline at
    // the end of a block, clicking the end of a block puts the cursor inside the inline
    // instead of inside the final {text: ''} node.
    // https://github.com/ianstormtaylor/slate/issues/4704#issuecomment-1006696364
    style.paddingLeft = '0.1px'
  }

  if (leaf.spellingError) {
    return <MisspelledLeaf {...props} className={className} style={style} />
  } else if (leaf.placeholder) {
    return <EmptyLeaf {...props} className={className} style={style} />
  } else if (leaf.newline) {
    return <NewlineLeaf {...props} className={className} style={style} />
  } else if (leaf.nonBreakingSpace) {
    return <NonBreakingSpaceLeaf {...props} className={className} style={style} />
  } else {
    return <OrdinaryLeaf {...props} className={className} style={style} />
  }
}

function NewlineLeaf(props: RenderLeafProps & { className: string, style: CSSProperties }) {
  const { attributes, style, className } = props

  // The chip look lives in injectStyles (tb-newline), so it stays theme-agnostic
  // and host-overridable via CSS custom properties.
  return (
    <span
      style={style}
      className={`${className} tb-newline`}
      data-newline={true}
      {...attributes}
    >
      {props.children}
    </span>
  )
}

function NonBreakingSpaceLeaf(props: RenderLeafProps & { className: string, style: CSSProperties }) {
  const { attributes, style, className } = props

  // Derive the marker from currentColor (the field's own text color) so it is
  // visible on any field background, light or dark, and adapts to dark mode
  // without extra rules. A filled tint plus a crisp inset ring keeps it legible
  // even where the tint blends into the background.
  return (
    <span
      style={{
        ...style,
        backgroundColor: 'color-mix(in srgb, currentColor 24%, transparent)',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 55%, transparent)',
        borderRadius: '2px'
      }}
      className={`${className} textbit-nbsp`}
      data-nbsp={true}
      {...attributes}
    >
      {props.children}
    </span>
  )
}

function OrdinaryLeaf(props: RenderLeafProps & { className: string, style: CSSProperties }) {
  const { attributes, style, className } = props

  return (
    <span
      style={style}
      className={className}
      {...attributes}
    >
      {props.children}
    </span>
  )
}

function EmptyLeaf(props: RenderLeafProps & { className: string, style: CSSProperties }) {
  const { leaf, attributes, style, className } = props
  const placeholderRef = useRef<HTMLDivElement>(null)
  const [minWidth, setMinWidth] = useState<number | undefined>(undefined)

  useLayoutEffect(() => {
    if (placeholderRef.current) {
      setMinWidth(placeholderRef.current.offsetWidth)
    }
  }, [leaf.placeholder])

  return (
    <div
      style={{
        ...style,
        width: '100%',
        position: 'relative',
        minWidth,
      }}
      className={className}
      {...attributes}
    >
      {props.children}
      {leaf.placeholder && <Placeholder ref={placeholderRef} value={leaf.placeholder} style={style} />}
    </div>
  )
}

function MisspelledLeaf(props: RenderLeafProps & { className: string, style: CSSProperties }) {
  const { leaf, attributes, style, className } = props
  const spellingError = leaf.spellingError as unknown as SpellingError | undefined

  return (
    <span
      style={style}
      className={className}
      data-spelling-error={spellingError?.id || ''}
      data-spelling-level={spellingError?.level || undefined}
      // Present when the implementor has said the word is fine here, so it can
      // be styled as settled rather than as a correction, and taken back.
      data-spelling-accepted={leaf.spellingAccepted ? '' : undefined}
      {...attributes}
    >
      {props.children}
    </span>
  )
}

function Placeholder({ value, style, ref }: { value: string, style: CSSProperties, ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      data-slate-placeholder={true}
      style={{
        ...style,
        opacity: 0.333,
        position: 'absolute',
        top: 0,
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
      }}
      contentEditable={false}
    >
      {value}
    </div>
  )
}
