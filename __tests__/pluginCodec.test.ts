import { describe, it, expect } from 'vitest'
import type { TBPluginCodec } from '../lib/main'

interface FakeBlock {
  id: string
  type: string
  uuid: string
  title: string
  data: Record<string, string>
}

describe('PluginCodec generic slot', () => {
  it('accepts a codec over a block with required keys, as method shorthand allows', () => {
    const codec: TBPluginCodec<FakeBlock> = {
      toElement: (block) => ({
        id: block.id,
        class: 'text',
        type: 'core/text',
        children: [{ text: '' }]
      }),
      fromElement: (element) => ({
        id: element.id ?? '',
        type: 'core/text',
        uuid: '',
        title: '',
        data: {}
      })
    }
    const wide: TBPluginCodec = codec
    expect(wide).toBe(codec)
  })
})
