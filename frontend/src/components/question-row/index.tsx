import type { Answer } from '../../types'
import { CHOICE_LETTERS, statusLabel, statusShort } from '../../utils/answer-labels'

export default function QuestionRow({
  answer,
  question,
  active,
  selectQuestion,
  onAnswer,
  activeQuestion,
  selectionMode,
  selectedForBulk,
  toggleBulkSelection,
}: {
  answer?: Answer
  question: number
  active: boolean
  selectQuestion: (question: number) => void
  onAnswer: (answer: Answer, choice: string | null) => void
  activeQuestion: boolean
  selectionMode: boolean
  selectedForBulk: boolean
  toggleBulkSelection: (question: number) => void
}) {
  const status = activeQuestion ? (answer?.status ?? 'uncertain') : 'not_applicable'
  const specialManual = answer?.manually_edited && ['W', 'Z'].includes(answer.manual ?? '')
  if (!activeQuestion) {
    return (
      <div className={`question-row not-applicable ${active ? 'active' : ''}`}>
        <button
          className='question-number'
          onClick={() => selectQuestion(question)}
          aria-label={`Selecionar questão ${question}, não aplicável`}
        >
          {String(question).padStart(2, '0')}
        </button>
        <span className='not-applicable-label'>Não aplicável</span>
        <span className='row-status not_applicable'>N/A</span>
      </div>
    )
  }
  return (
    <div
      className={`question-row ${active ? 'active' : ''} ${status} ${answer?.manually_edited ? 'manual' : ''} ${selectedForBulk ? 'bulk-selected' : ''}`}
    >
      {selectionMode ? (
        <label
          className='question-select-cell'
          aria-label={`Incluir questão ${question} na seleção`}
        >
          <input
            type='checkbox'
            checked={selectedForBulk}
            onChange={() => toggleBulkSelection(question)}
          />
          <span>{String(question).padStart(2, '0')}</span>
        </label>
      ) : (
        <button
          className='question-number'
          onClick={() => selectQuestion(question)}
          aria-label={`Selecionar questão ${question}`}
        >
          {String(question).padStart(2, '0')}
        </button>
      )}
      <div className='row-choices' role='group' aria-label={`Alternativas da questão ${question}`}>
        {CHOICE_LETTERS.map((letter) => (
          <button
            key={letter}
            className={`${answer?.selected === letter ? 'selected' : ''} ${answer?.manually_edited && answer.selected === letter ? 'manual-selected' : ''}`}
            aria-pressed={answer?.selected === letter}
            aria-label={`${letter}, escurecimento ${answer?.scores?.[letter]?.toFixed(1) ?? 'indisponível'}`}
            onClick={() => {
              selectQuestion(question)
              if (answer)
                onAnswer(
                  answer,
                  answer.selected === letter && answer.manually_edited ? null : letter,
                )
            }}
          >
            <span>{letter}</span>
            {answer?.scores && <small>{Number(answer.scores[letter] ?? 0).toFixed(0)}</small>}
          </button>
        ))}
      </div>
      <button
        className={`row-status ${status} ${specialManual ? 'special-manual-status' : ''}`}
        onClick={() => selectQuestion(question)}
        aria-label={`Questão ${question}: ${statusLabel(status)}`}
      >
        <span />
        {answer?.manually_edited && answer.manual === 'W'
          ? 'Anulada'
          : answer?.manually_edited && answer.manual === 'Z'
            ? 'Em branco'
            : answer?.manually_edited
              ? 'Manual'
              : statusShort(status)}
      </button>
    </div>
  )
}
