import { describe, expect, it } from 'vitest'
import { countSheets, toggleAnswer } from './index'

describe('estado da revisão', () => {
  it('mantém leitura automática ao aplicar e desfazer correção', () => {
    const original = {
      question: 1,
      automatic: 'B',
      selected: 'B',
      manual: null,
      manually_edited: false,
      status: 'confirmed' as const,
    }
    const changed = toggleAnswer(original, 'E')
    expect(changed).toMatchObject({
      automatic: 'B',
      selected: 'E',
      manually_edited: true,
      status: 'manual',
      automatic_status: 'confirmed',
    })
    expect(toggleAnswer(changed, null)).toMatchObject({
      automatic: 'B',
      selected: 'B',
      manually_edited: false,
      status: 'confirmed',
    })
  })

  it('conta estados da fila', () => {
    const result = countSheets([
      { id: '1', state: 'pending' } as never,
      { id: '2', state: 'checked' } as never,
      { id: '3', state: 'later' } as never,
      { id: '4', state: 'removed' } as never,
    ])
    expect(result).toMatchObject({
      loaded: 4,
      active: 3,
      pending: 1,
      checked: 1,
      later: 1,
      removed: 1,
    })
  })
})
