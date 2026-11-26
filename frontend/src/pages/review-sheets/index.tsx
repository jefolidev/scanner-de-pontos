import {
  ArrowDown,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  IdCard,
  Info,
  Keyboard,
  LoaderCircle,
  Minus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react'
import { useEffect, useRef, useState } from 'react'
import FullSheetDiagram from '../../components/full-sheet-diagram'
import QuestionRow from '../../components/question-row'
import type {
  Answer,
  RegistrationPreview,
  Session,
  Sheet,
  SheetState,
  SheetSummary,
} from '../../types'
import { CHOICE_LETTERS, stateLabel, statusLabel } from '../../utils/answer-labels'
import { countSheets } from '../../utils/review-state'

type ReviewProps = {
  session: Session
  sheets: SheetSummary[]
  visibleSheets: SheetSummary[]
  detail: Sheet
  selectedQuestion: number
  setSelectedQuestion: (question: number) => void
  query: string
  setQuery: (query: string) => void
  filter: string
  setFilter: (filter: string) => void
  onSelect: (sheet: SheetSummary) => void
  onAnswer: (answer: Answer, choice: string | null) => void
  onBulkAnswer: (questions: number[], choice: string) => void
  onRegistrationChange: (value: string) => Promise<boolean>
  onRegistrationPreview: (
    x: number,
    y: number,
    includeImage?: boolean,
  ) => Promise<RegistrationPreview | null>
  onRegistrationAlignment: (x: number, y: number) => Promise<boolean>
  onState: (state: SheetState) => void
  preview: string | null
  gridRef: RefObject<HTMLDivElement>
  onFinish: () => void
}

export default function ReviewScreen(props: ReviewProps) {
  const [panelWidths, setPanelWidths] = useState({ queue: 220, inspector: 260 })
  const [minimapZoom, setMinimapZoom] = useState(100)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedQuestions, setSelectedQuestions] = useState<number[]>([])
  const [registrationInput, setRegistrationInput] = useState('')
  const [registrationAlignOpen, setRegistrationAlignOpen] = useState(false)
  const [registrationOffset, setRegistrationOffset] = useState({ x: 0, y: 0 })
  const [registrationPreview, setRegistrationPreview] = useState<RegistrationPreview | null>(null)
  const [registrationPreviewBusy, setRegistrationPreviewBusy] = useState(false)
  const registrationScoreRequest = useRef(0)
  const reviewLayoutRef = useRef<HTMLDivElement>(null)
  const resizeStart = useRef<{
    panel: 'queue' | 'inspector'
    pointerX: number
    queue: number
    inspector: number
  } | null>(null)
  const {
    session,
    sheets,
    visibleSheets,
    detail,
    selectedQuestion,
    setSelectedQuestion,
    query,
    setQuery,
    filter,
    setFilter,
    onSelect,
    onAnswer,
    onBulkAnswer,
  } = props
  const answer = detail.answers.find((item) => item.question === selectedQuestion)
  const counts = countSheets(sheets)
  const selectedIndex = visibleSheets.findIndex((item) => item.id === detail.id)
  const activeAnswers = detail.answers.filter(
    (item) => item.question <= session.question_count && item.status !== 'not_applicable',
  )
  const attentionCount = activeAnswers.filter(
    (item) => !['confirmed', 'manual'].includes(item.status),
  ).length
  const manualCount = detail.answers.filter((item) => item.manually_edited).length
  useEffect(() => {
    setSelectionMode(false)
    setSelectedQuestions([])
  }, [detail.id])

  useEffect(() => {
    setRegistrationInput(detail.registration?.selected ?? '')
  }, [detail.registration?.selected, detail.id])

  useEffect(() => {
    setRegistrationOffset(detail.registration_offset ?? { x: 0, y: 0 })
  }, [detail.id, detail.registration_offset])

  useEffect(() => {
    if (!registrationAlignOpen) return
    let cancelled = false
    setRegistrationPreviewBusy(true)
    void props
      .onRegistrationPreview(registrationOffset.x, registrationOffset.y, true)
      .then((result) => {
        if (!cancelled) setRegistrationPreview(result)
      })
      .finally(() => {
        if (!cancelled) setRegistrationPreviewBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [registrationAlignOpen, detail.id, props.onRegistrationPreview])

  const refreshRegistrationScores = () => {
    const requestId = ++registrationScoreRequest.current
    void props
      .onRegistrationPreview(registrationOffset.x, registrationOffset.y, false)
      .then((result) => {
        if (requestId === registrationScoreRequest.current && result?.registration) {
          setRegistrationPreview((current) =>
            current ? { ...current, registration: result.registration } : current,
          )
        }
      })
  }

  const toggleBulkSelection = (question: number) => {
    setSelectedQuestion(question)
    setSelectedQuestions((current) =>
      current.includes(question)
        ? current.filter((item) => item !== question)
        : [...current, question].sort((left, right) => left - right),
    )
  }

  const applyBulkAnswer = (choice: string) => {
    if (selectedQuestions.length === 0) return
    onBulkAnswer(selectedQuestions, choice)
    setSelectedQuestions([])
    setSelectionMode(false)
  }
  const resizePanel = (
    panel: 'queue' | 'inspector',
    delta: number,
    start: { queue: number; inspector: number },
  ) => {
    const layoutWidth = reviewLayoutRef.current?.clientWidth ?? window.innerWidth
    const available = layoutWidth - 20
    const minAnswers = 380
    if (panel === 'queue') {
      const maxQueue = available - start.inspector - minAnswers
      if (maxQueue < 180) return
      setPanelWidths({
        queue: Math.max(180, Math.min(maxQueue, start.queue + delta)),
        inspector: start.inspector,
      })
    } else {
      const maxInspector = available - start.queue - minAnswers
      if (maxInspector < 210) return
      setPanelWidths({
        queue: start.queue,
        inspector: Math.max(210, Math.min(maxInspector, start.inspector - delta)),
      })
    }
  }
  const beginResize = (panel: 'queue' | 'inspector', event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    resizeStart.current = { panel, pointerX: event.clientX, ...panelWidths }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const continueResize = (
    panel: 'queue' | 'inspector',
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const start = resizeStart.current
    if (!start || start.panel !== panel) return
    resizePanel(panel, event.clientX - start.pointerX, start)
  }
  const endResize = () => {
    resizeStart.current = null
  }
  const resizeByKeyboard = (
    panel: 'queue' | 'inspector',
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) => {
    const delta = event.key === 'ArrowLeft' ? -12 : event.key === 'ArrowRight' ? 12 : 0
    if (!delta) return
    event.preventDefault()
    resizePanel(panel, delta, panelWidths)
  }
  const dividerEvents = (panel: 'queue' | 'inspector', label: string) => ({
    role: 'separator' as const,
    tabIndex: 0,
    'aria-label': label,
    'aria-orientation': 'vertical' as const,
    'aria-valuenow': panel === 'queue' ? panelWidths.queue : panelWidths.inspector,
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => beginResize(panel, event),
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => continueResize(panel, event),
    onPointerUp: endResize,
    onPointerCancel: endResize,
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => resizeByKeyboard(panel, event),
  })
  return (
    <main className='review-screen'>
      <div className='review-titlebar'>
        <div>
          <div className='crumb'>
            Lote {session.template_name} <ChevronRight size={13} />
            <span>Revisão</span>
          </div>
          <h1>Revise as respostas</h1>
        </div>
        <div className='review-title-actions'>
          <span className='queue-count'>
            <strong>{counts.pending}</strong> pendentes
          </span>
          <button className='button-secondary' onClick={() => props.onState('later')}>
            <ArrowDown size={15} />
            Revisar depois
          </button>
          <button className='button-primary' onClick={() => props.onState('checked')}>
            <CheckCheck size={16} />
            Conferida <kbd>Enter</kbd>
          </button>
        </div>
      </div>
      {(session.qr_notice || !session.layout_calibrated) && (
        <div className='inline-notice'>
          <Info size={15} />
          <span>{session.qr_notice ?? 'Este modelo ainda não está calibrado.'}</span>
        </div>
      )}
      <div
        className='review-layout'
        ref={reviewLayoutRef}
        style={
          {
            '--queue-width': `${panelWidths.queue}px`,
            '--inspector-width': `${panelWidths.inspector}px`,
          } as CSSProperties
        }
      >
        <aside className='queue-panel'>
          <div className='queue-panel-head'>
            <div>
              <strong>Folhas do lote</strong>
              <span>{counts.active} na fila</span>
            </div>
            <span className='queue-count-small'>{counts.checked} conferidas</span>
          </div>
          <label className='search-box'>
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder='Buscar folha'
              aria-label='Buscar folha'
            />
            <kbd>/</kbd>
          </label>
          <div className='filter-row' role='group' aria-label='Filtrar folhas'>
            {[
              { id: 'all', label: 'Todas' },
              { id: 'pending', label: 'Pendentes' },
              { id: 'checked', label: 'Conferidas' },
              { id: 'later', label: 'Depois' },
              { id: 'removed', label: 'Removidas' },
            ].map((item) => (
              <button
                key={item.id}
                className={filter === item.id ? 'active' : ''}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className='queue-list' role='list' aria-label='Folhas para conferência'>
            {visibleSheets.length ? (
              visibleSheets.map((item) => (
                <button
                  role='listitem'
                  key={item.id}
                  className={`queue-item ${item.id === detail.id ? 'active' : ''} ${item.state}`}
                  onClick={() => onSelect(item)}
                >
                  <span className={`queue-state ${item.state}`}>
                    {item.state === 'checked' ? (
                      <Check size={13} />
                    ) : item.state === 'later' ? (
                      <ArrowDown size={13} />
                    ) : item.state === 'removed' ? (
                      <Minus size={13} />
                    ) : (
                      <span />
                    )}
                  </span>
                  <span className='queue-item-copy'>
                    <strong>{item.student?.name ?? item.display_name}</strong>
                    <small>
                      {item.student?.inscription
                        ? `Matrícula ${item.student.inscription}`
                        : `Página ${String(item.page_number).padStart(2, '0')}`}
                    </small>
                    <span className='queue-reasons'>
                      {item.review_reasons.slice(0, 1).join('')}
                    </span>
                  </span>
                  <span className={`qr-mini ${item.qr_status}`}>
                    {item.qr_status === 'disabled'
                      ? '—'
                      : item.qr_status === 'matched'
                        ? 'QR'
                        : 'QR?'}
                  </span>
                </button>
              ))
            ) : (
              <div className='empty-queue'>
                <Search size={19} />
                <strong>Nenhuma folha nesta busca</strong>
                <span>Troque o filtro ou a busca.</span>
              </div>
            )}
          </div>
          <div className='queue-footer'>
            <span>
              {selectedIndex >= 0 ? `${selectedIndex + 1} de ${visibleSheets.length}` : '—'}
            </span>
            <button
              className='mini-icon'
              aria-label='Folha anterior'
              disabled={selectedIndex <= 0}
              onClick={() => onSelect(visibleSheets[selectedIndex - 1])}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className='mini-icon'
              aria-label='Próxima folha'
              disabled={selectedIndex < 0 || selectedIndex >= visibleSheets.length - 1}
              onClick={() => onSelect(visibleSheets[selectedIndex + 1])}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </aside>
        <div
          className='panel-resizer'
          {...dividerEvents('queue', 'Redimensionar lista de folhas')}
        />
        <section className='answers-panel'>
          <div className='sheet-detail-header'>
            <div>
              <div className='sheet-name-line'>
                <h2>{detail.student?.name ?? detail.display_name}</h2>
                <span className={`state-chip ${detail.state}`}>{stateLabel(detail.state)}</span>
              </div>
              <p>
                {detail.student?.inscription
                  ? `Matrícula ${detail.student.inscription}`
                  : `Folha ${String(detail.page_number).padStart(2, '0')}`}{' '}
                · {session.question_count} questões ativas · matrícula de{' '}
                {session.registration_digits} dígitos
              </p>
            </div>
            <div className='sheet-detail-meta'>
              <span>
                {detail.qr_status === 'disabled'
                  ? 'Sem identificação'
                  : detail.qr_status === 'matched'
                    ? 'QR associado'
                    : 'QR sem associação'}
              </span>
              <span className='manual-edits'>
                <i />
                {manualCount} ajustes manuais
              </span>
            </div>
          </div>
          <div className='read-status-strip'>
            <span className='attention-dot' />
            <div>
              <strong>{detail.review_reasons[0] ?? 'Leitura pronta para conferência'}</strong>
              <small>{attentionCount} questões ativas precisam de atenção</small>
            </div>
            <button
              className='text-button'
              onClick={() =>
                setSelectedQuestion(
                  activeAnswers.find((item) => !['confirmed', 'manual'].includes(item.status))
                    ?.question ?? 1,
                )
              }
            >
              Ver primeira <ArrowRight size={14} />
            </button>
          </div>
          <div className={`question-bulk-toolbar ${selectionMode ? 'active' : ''}`}>
            <button
              className={`bulk-select-toggle ${selectionMode ? 'selected' : ''}`}
              aria-pressed={selectionMode}
              onClick={() => {
                setSelectionMode((current) => !current)
                if (selectionMode) setSelectedQuestions([])
              }}
            >
              {selectionMode ? 'Cancelar seleção' : 'Selecionar várias'}
            </button>
            {selectionMode && (
              <>
                <button
                  className='bulk-select-all'
                  onClick={() =>
                    setSelectedQuestions(
                      Array.from({ length: session.question_count }, (_, index) => index + 1),
                    )
                  }
                >
                  Selecionar todas
                </button>
                <span className='bulk-selected-count'>{selectedQuestions.length} selecionadas</span>
                {selectedQuestions.length > 0 && (
                  <div
                    className='bulk-actions'
                    role='group'
                    aria-label='Aplicar resposta às questões selecionadas'
                  >
                    {CHOICE_LETTERS.map((letter) => (
                      <button
                        key={letter}
                        onClick={() => applyBulkAnswer(letter)}
                        aria-label={`Marcar todas como ${letter}`}
                      >
                        {letter}
                      </button>
                    ))}
                    <button className='bulk-special' onClick={() => applyBulkAnswer('W')}>
                      Anular W
                    </button>
                    <button className='bulk-special' onClick={() => applyBulkAnswer('Z')}>
                      Em branco Z
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
          <div className='question-grid-scroll' ref={props.gridRef}>
            <div
              className={`question-columns ${session.question_count <= 45 ? 'single-column' : ''} ${selectionMode ? 'multi-selection' : ''}`}
            >
              {(session.question_count > 45 ? [0, 1] : [0]).map((columnIndex) => {
                const first = columnIndex * 45 + 1
                const questionCount = Math.min(45, session.question_count - columnIndex * 45)

                return (
                  <div className='question-column' key={columnIndex}>
                    <div className='question-column-head'>
                      <span>Questão</span>
                      <div>
                        {CHOICE_LETTERS.map((letter) => (
                          <span key={letter}>{letter}</span>
                        ))}
                      </div>
                      <span>Leitura</span>
                    </div>
                    {Array.from({ length: questionCount }, (_, index) => first + index).map(
                      (question) => (
                        <QuestionRow
                          key={question}
                          answer={detail.answers.find((item) => item.question === question)}
                          question={question}
                          active={selectedQuestion === question}
                          selectQuestion={setSelectedQuestion}
                          onAnswer={onAnswer}
                          activeQuestion={question <= session.question_count}
                          selectionMode={selectionMode}
                          selectedForBulk={selectedQuestions.includes(question)}
                          toggleBulkSelection={toggleBulkSelection}
                        />
                      ),
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          <div className='grid-footer'>
            <span>
              <b className='status-swatch confirmed-swatch' />
              Normal
            </span>
            <span>
              <b className='status-swatch improbable-swatch' />
              Improvável &lt; {session.threshold_improbable}
            </span>
            <span>
              <b className='status-swatch uncertain-swatch' />
              Incerta {session.threshold_improbable}–100
            </span>
            <span>
              <b className='status-swatch double-swatch' />
              Dupla (W)
            </span>
            <span>
              <b className='status-swatch manual-swatch' />
              Manual
            </span>
            <span className='grid-shortcuts'>
              <Keyboard size={13} />
              A–E marca · setas navegam
            </span>
          </div>
        </section>
        <div
          className='panel-resizer'
          {...dividerEvents('inspector', 'Redimensionar minimapa e ações')}
        />
        <aside className='inspector-panel full-sheet-inspector'>
          <div className='inspector-head'>
            <div>
              <strong>Folha completa</strong>
              <span>Q{String(selectedQuestion).padStart(2, '0')} em destaque</span>
            </div>
            <span className='status-chip'>
              {answer ? statusLabel(answer.status) : 'Não aplicável'}
            </span>
          </div>
          <div className='minimap-toolbar' aria-label='Controles de zoom do minimapa'>
            <span>Zoom do minimapa</span>
            <button
              className='mini-icon'
              aria-label='Diminuir zoom do minimapa'
              disabled={minimapZoom <= 75}
              onClick={() => setMinimapZoom((value) => Math.max(75, value - 25))}
            >
              <ZoomOut size={15} />
            </button>
            <output>{minimapZoom}%</output>
            <button
              className='mini-icon'
              aria-label='Aumentar zoom do minimapa'
              disabled={minimapZoom >= 300}
              onClick={() => setMinimapZoom((value) => Math.min(300, value + 25))}
            >
              <ZoomIn size={15} />
            </button>
          </div>
          <div
            className='full-sheet-view'
            aria-label={`Folha completa com destaque na questão ${selectedQuestion}`}
          >
            <div className='full-sheet-zoom-stage' style={{ height: `${minimapZoom}%` }}>
              {props.preview ? (
                <img
                  src={props.preview}
                  alt={`Gabarito inteiro, questão ${selectedQuestion} destacada`}
                />
              ) : session.mode === 'demo' ? (
                <FullSheetDiagram question={selectedQuestion} choice={answer?.selected} />
              ) : (
                <div className='preview-placeholder'>
                  <Info size={18} />
                  <span>Prévia não disponível</span>
                </div>
              )}
            </div>
          </div>
          <p className='sheet-preview-hint'>
            O contorno acompanha a questão selecionada. O restante da folha fica esmaecido.
          </p>
          <section className='registration-card' aria-labelledby='registration-title'>
            <div className='registration-card-title'>
              <IdCard size={15} />
              <strong id='registration-title'>Matrícula transcrita</strong>
              <span className={`registration-state ${detail.registration?.status ?? 'empty'}`}>
                {detail.registration?.status === 'read'
                  ? 'Lida'
                  : detail.registration?.status === 'manual'
                    ? 'Conferida'
                    : 'Conferir'}
              </span>
            </div>
            <div className='registration-card-row'>
              <label className='registration-input-label'>
                <span className='visually-hidden'>Matrícula do aluno</span>
                <input
                  value={registrationInput}
                  onChange={(event) =>
                    setRegistrationInput(
                      event.target.value.replace(/\D/g, '').slice(0, session.registration_digits),
                    )
                  }
                  inputMode='numeric'
                  maxLength={session.registration_digits}
                  placeholder={'•'.repeat(session.registration_digits)}
                  aria-label='Matrícula transcrita'
                />
              </label>
              <button
                type='button'
                className='mini-icon registration-save'
                disabled={
                  !/^\d+$/.test(registrationInput) ||
                  registrationInput.length !== session.registration_digits ||
                  registrationInput === detail.registration?.selected
                }
                onClick={() => void props.onRegistrationChange(registrationInput)}
                aria-label='Salvar matrícula conferida'
              >
                <Check size={15} />
              </button>
              {session.mode === 'reader' && (
                <button
                  type='button'
                  className='mini-icon registration-align-button'
                  onClick={() => {
                    setRegistrationOffset(detail.registration_offset ?? { x: 0, y: 0 })
                    setRegistrationAlignOpen(true)
                  }}
                  aria-label='Ajustar alinhamento da matrícula'
                  title='Ajustar alinhamento da matrícula'
                >
                  <SlidersHorizontal size={15} />
                </button>
              )}
            </div>
            {detail.registration?.rows?.some(
              (row) => row.status !== 'confirmed' && row.status !== 'manual',
            ) && (
              <p className='registration-warning'>
                Conferir:{' '}
                {detail.registration.rows
                  .filter((row) => row.status !== 'confirmed' && row.status !== 'manual')
                  .map((row) => {
                    const strongest = Math.max(0, ...Object.values(row.scores))
                    return `${row.position}: ${row.selected} (${strongest.toFixed(0)})`
                  })
                  .join(' · ')}
              </p>
            )}
          </section>
          <div className='selected-question-info'>
            <span className='field-label'>Leitura da questão {selectedQuestion}</span>
            <div className='detected-answer'>
              {answer?.manually_edited && ['W', 'Z'].includes(answer.manual ?? '')
                ? answer.manual
                : (answer?.selected ?? '—')}
              <span className={`status-chip ${answer?.status ?? 'not_applicable'}`}>
                {answer ? statusLabel(answer.status) : 'Não aplicável'}
              </span>
            </div>
            <p>
              {answer?.manually_edited
                ? 'Resposta confirmada manualmente.'
                : answer?.scores
                  ? 'Valores de escuridão fornecidos pelo leitor:'
                  : 'Sem valores de leitura para esta questão.'}
            </p>
            {answer?.scores && (
              <div className='score-list'>
                {CHOICE_LETTERS.map((letter) => (
                  <span key={letter}>
                    {letter}
                    <b>{Number(answer.scores?.[letter] ?? 0).toFixed(1)}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className='manual-action-box'>
            <span className='field-label'>Confirmar alternativa</span>
            <div
              className='choice-buttons'
              role='group'
              aria-label={`Marcar alternativa da questão ${selectedQuestion}`}
            >
              {CHOICE_LETTERS.map((letter) => (
                <button
                  key={letter}
                  className={`${answer?.selected === letter ? 'chosen' : ''} ${answer?.manually_edited && answer.selected === letter ? 'manual-choice' : ''}`}
                  aria-pressed={answer?.selected === letter}
                  disabled={!answer || answer.status === 'not_applicable'}
                  onClick={() => answer && onAnswer(answer, letter)}
                >
                  {letter}
                </button>
              ))}
            </div>
            <div
              className='special-answer-actions'
              role='group'
              aria-label='Marcar resposta especial'
            >
              <button
                className={answer?.manual === 'W' ? 'selected' : ''}
                aria-pressed={answer?.manual === 'W'}
                disabled={!answer || answer.status === 'not_applicable'}
                onClick={() => answer && onAnswer(answer, 'W')}
              >
                Anular <b>W</b>
              </button>
              <button
                className={answer?.manual === 'Z' ? 'selected' : ''}
                aria-pressed={answer?.manual === 'Z'}
                disabled={!answer || answer.status === 'not_applicable'}
                onClick={() => answer && onAnswer(answer, 'Z')}
              >
                Deixar em branco <b>Z</b>
              </button>
            </div>
            <button
              className='clear-choice'
              onClick={() => answer && onAnswer(answer, null)}
              disabled={!answer?.manually_edited}
            >
              <RotateCcw size={13} />
              Reverter para leitura automática
            </button>
          </div>
          <button
            className='button-secondary full-width remove-action'
            onClick={() => props.onState(detail.state === 'removed' ? 'pending' : 'removed')}
          >
            <Minus size={15} />
            {detail.state === 'removed' ? 'Restaurar para pendentes' : 'Remover da listagem'}
          </button>
        </aside>
      </div>
      <div className='review-bottom-bar'>
        <span>
          <span className='local-dot' />
          Sessão temporária · exporte antes de sair
        </span>
        <div>
          <button className='button-quiet' onClick={() => props.onState('later')}>
            <ArrowDown size={15} />
            Revisar depois
          </button>
          <button className='button-primary' onClick={() => props.onState('checked')}>
            <CheckCheck size={16} />
            Marcar conferida e avançar
          </button>
          <button className='finish-link' onClick={props.onFinish}>
            Ver resumo <ArrowRight size={14} />
          </button>
        </div>
      </div>
      {registrationAlignOpen && (
        <div className='registration-align-backdrop' role='presentation'>
          <section
            className='registration-align-dialog'
            role='dialog'
            aria-modal='true'
            aria-labelledby='registration-align-title'
          >
            <header>
              <div>
                <span className='field-label'>Ajuste independente por folha</span>
                <h2 id='registration-align-title'>Alinhar matrícula</h2>
              </div>
              <button
                type='button'
                className='mini-icon'
                aria-label='Fechar ajuste'
                onClick={() => setRegistrationAlignOpen(false)}
              >
                <X size={17} />
              </button>
            </header>
            <p>
              Desloque apenas a grade de matrícula. O alinhamento das questões não será alterado.
            </p>
            <div className='registration-align-preview' aria-live='polite'>
              {registrationPreview?.reference_image && registrationPreview?.scan_image ? (
                <div
                  className='registration-preview-stack'
                  style={{
                    aspectRatio: `${registrationPreview.crop_bounds?.width ?? 1} / ${registrationPreview.crop_bounds?.height ?? 1}`,
                  }}
                >
                  <img
                    className='registration-reference-layer'
                    src={registrationPreview.reference_image}
                    alt='Posições calibradas da matrícula'
                  />
                  <img
                    className='registration-scan-layer'
                    src={registrationPreview.scan_image}
                    alt='Scan da matrícula movido sobre as posições calibradas'
                    style={{
                      transform: `translate(${((registrationOffset.x - (registrationPreview.registration_offset?.x ?? 0)) / (registrationPreview.crop_bounds?.width ?? 1)) * 100}%, ${((registrationOffset.y - (registrationPreview.registration_offset?.y ?? 0)) / (registrationPreview.crop_bounds?.height ?? 1)) * 100}%)`,
                    }}
                  />
                </div>
              ) : registrationPreview?.image ? (
                <img
                  src={registrationPreview.image}
                  alt='Sobreposição da grade de matrícula com o scan'
                />
              ) : registrationPreviewBusy ? (
                <LoaderCircle size={21} className='spin' />
              ) : (
                <span>Prévia disponível somente para folhas escaneadas.</span>
              )}
            </div>
            <div className='registration-align-readout'>
              <span>Matrícula detectada</span>
              <strong>
                {registrationPreview?.registration?.selected ??
                  detail.registration?.selected ??
                  '—'}
              </strong>
            </div>
            <label className='registration-slider'>
              <span>
                Horizontal <output>{registrationOffset.x}px</output>
              </span>
              <input
                type='range'
                min='-600'
                max='600'
                step='1'
                value={registrationOffset.x}
                onPointerUp={refreshRegistrationScores}
                onKeyUp={refreshRegistrationScores}
                onChange={(event) =>
                  setRegistrationOffset((value) => ({ ...value, x: Number(event.target.value) }))
                }
              />
            </label>
            <label className='registration-slider'>
              <span>
                Vertical <output>{registrationOffset.y}px</output>
              </span>
              <input
                type='range'
                min='-600'
                max='600'
                step='1'
                value={registrationOffset.y}
                onPointerUp={refreshRegistrationScores}
                onKeyUp={refreshRegistrationScores}
                onChange={(event) =>
                  setRegistrationOffset((value) => ({ ...value, y: Number(event.target.value) }))
                }
              />
            </label>
            <footer>
              <button
                type='button'
                className='button-secondary'
                onClick={() => setRegistrationAlignOpen(false)}
              >
                Cancelar
              </button>
              <button
                type='button'
                className='button-primary'
                onClick={async () => {
                  if (
                    await props.onRegistrationAlignment(registrationOffset.x, registrationOffset.y)
                  )
                    setRegistrationAlignOpen(false)
                }}
              >
                Aplicar ajuste
              </button>
            </footer>
          </section>
        </div>
      )}
    </main>
  )
}
