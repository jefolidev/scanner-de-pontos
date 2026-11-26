import type { AnswerStatus, SheetState } from '../../types'

export const CHOICE_LETTERS = ['A', 'B', 'C', 'D', 'E']

export function statusLabel(status: AnswerStatus) {
  const labels: Record<AnswerStatus, string> = {
    confirmed: 'Leitura normal',
    empty: 'Vazia',
    double: 'Dupla (W)',
    improbable: 'Improvável',
    uncertain: 'Incerta',
    manual: 'Confirmada manualmente',
    not_applicable: 'Não aplicável',
  }
  return labels[status]
}

export function statusShort(status: AnswerStatus) {
  const labels: Record<AnswerStatus, string> = {
    confirmed: 'OK',
    empty: 'Vazia',
    double: 'W',
    improbable: 'Improvável',
    uncertain: 'Incerta',
    manual: 'Manual',
    not_applicable: 'N/A',
  }
  return labels[status]
}

export function stateLabel(state: SheetState) {
  const labels: Record<SheetState, string> = {
    pending: 'Pendente',
    checked: 'Conferida',
    later: 'Revisar depois',
    removed: 'Removida',
  }
  return labels[state]
}
