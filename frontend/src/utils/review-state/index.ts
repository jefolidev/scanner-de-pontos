import type { Answer, SheetSummary, SheetState } from '../../types'

export function toggleAnswer(answer: Answer, selected: string | null): Answer {
  if (selected !== null && !['A', 'B', 'C', 'D', 'E'].includes(selected))
    throw new Error('Alternativa inválida')
  return {
    ...answer,
    manual: selected,
    selected: selected ?? answer.automatic,
    manually_edited: selected !== null,
    automatic_status: answer.automatic_status ?? answer.status,
    status: selected !== null ? 'manual' : (answer.automatic_status ?? answer.status),
  }
}

export function countSheets(sheets: SheetSummary[]) {
  return sheets.reduce(
    (counts, sheet) => {
      counts.loaded += 1
      counts[sheet.state] += 1
      if (sheet.state !== 'removed') counts.active += 1
      return counts
    },
    { loaded: 0, active: 0, checked: 0, pending: 0, later: 0, removed: 0 } as Record<
      string,
      number
    >,
  )
}

export function nextVisibleSheet(
  sheets: SheetSummary[],
  currentId: string,
  excluded: SheetState[] = ['removed'],
) {
  const visible = sheets.filter((sheet) => !excluded.includes(sheet.state))
  const index = visible.findIndex((sheet) => sheet.id === currentId)
  return visible[Math.min(Math.max(index + 1, 0), visible.length - 1)] ?? null
}
