import { Check, Grid2X2, Info, LoaderCircle, Minus, Moon, Sun } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AlignmentScreen from '../pages/align-sheet'
import BatchSetup from '../pages/batch-setup'
import GeometryCalibration from '../pages/geometry-calibration'
import ModelSetup from '../pages/model-setup'
import ReviewScreen from '../pages/review-sheets'
import SummaryScreen from '../pages/session-summary'
import type {
  Alignment,
  Answer,
  BlankTemplate,
  Session,
  Sheet,
  SheetState,
  SheetSummary,
  TemplateReference,
} from '../types'
import * as api from '../utils/api-client'
import { nextVisibleSheet } from '../utils/review-state'

type Screen = 'model' | 'geometry' | 'batch' | 'align' | 'review' | 'summary'
type ToastState = { text: string; undo?: () => void } | null
const choiceLetters = ['A', 'B', 'C', 'D', 'E']
const routeByScreen: Record<Screen, string> = {
  model: '/modelo',
  geometry: '/calibracao',
  batch: '/lote',
  align: '/alinhamento',
  review: '/revisao',
  summary: '/resumo',
}
const screenByRoute = Object.fromEntries(
  Object.entries(routeByScreen).map(([screen, path]) => [path, screen as Screen]),
) as Record<string, Screen>

export default function App() {
  const navigate = useNavigate()
  const location = useLocation()
  const pathname = location.pathname.replace(/\/+$/, '') || '/'
  const screen = screenByRoute[pathname] ?? 'model'
  const setScreen = useCallback(
    (next: Screen, replace = false) => {
      navigate(routeByScreen[next], { replace })
    },
    [navigate],
  )
  const [templates, setTemplates] = useState<BlankTemplate[]>([])
  const [templateId, setTemplateId] = useState('')
  const [templateName, setTemplateName] = useState('')
  const [registrationDigits, setRegistrationDigits] = useState<5 | 7>(7)
  const [referenceFile, setReferenceFile] = useState<File | null>(null)
  const [geometryReference, setGeometryReference] = useState<TemplateReference | null>(null)
  const [geometryPoints, setGeometryPoints] = useState<Record<string, { x: number; y: number }>>({})
  const [scanFile, setScanFile] = useState<File | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [sheets, setSheets] = useState<SheetSummary[]>([])
  const [currentSheetId, setCurrentSheetId] = useState('')
  const [detail, setDetail] = useState<Sheet | null>(null)
  const [alignment, setAlignment] = useState<Alignment | null>(null)
  const [pageIndex, setPageIndex] = useState(0)
  const [blockIndex, setBlockIndex] = useState(0)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [overlayScale, setOverlayScale] = useState(1)
  const [zoom, setZoom] = useState(100)
  const [selectedQuestion, setSelectedQuestion] = useState(1)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [toast, setToast] = useState<ToastState>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)
  const [dark, setDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  )
  const [preview, setPreview] = useState<string | null>(null)
  const [questionCount, setQuestionCount] = useState(90)
  const [blocks, setBlocks] = useState(3)
  const [readQr, setReadQr] = useState(false)
  const [threshold, setThreshold] = useState(80)
  const [calibrationOnly, setCalibrationOnly] = useState(false)
  const questionGridRef = useRef<HTMLDivElement>(null)

  const selectedTemplate = templates.find((template) => template.id === templateId) ?? null

  useEffect(() => {
    const isKnownRoute = pathname in screenByRoute
    const requiresSession = ['align', 'review', 'summary'].includes(screen)
    if (!isKnownRoute || (requiresSession && !session)) {
      setScreen('model', true)
      return
    }
    if (
      (screen === 'geometry' && (!selectedTemplate || !geometryReference)) ||
      (screen === 'batch' && templates.length > 0 && !selectedTemplate)
    ) {
      setScreen('model', true)
    }
  }, [pathname, screen, session, selectedTemplate, geometryReference, templates.length, setScreen])

  const refreshTemplates = useCallback(async () => {
    const data = await api.getTemplates()
    setTemplates(data)
    setTemplateId((current) => current || data[0]?.id || '')
  }, [])

  useEffect(() => {
    void refreshTemplates().catch((reason: Error) => setError(reason.message))
  }, [refreshTemplates])

  const refreshSession = useCallback(async (id: string) => {
    const data = await api.getSession(id)
    setSession(data)
    setSheets(data.sheets)
    return data
  }, [])

  const loadDetail = useCallback(
    async (sheetId: string) => {
      if (!session) return
      setCurrentSheetId(sheetId)
      setSelectedQuestion(1)
      setPreview(null)
      const data = await api.getSheet(session.id, sheetId)
      setDetail(data)
    },
    [session],
  )

  useEffect(() => {
    if (!session || !currentSheetId || screen !== 'align') return
    let cancelled = false
    setBusy(true)
    api
      .getAlignment(session.id, pageIndex, blockIndex)
      .then((result) => {
        if (!cancelled) {
          setAlignment(result)
          setOffset(result.offset)
          setOverlayScale(result.scale)
        }
      })
      .catch((reason: Error) => {
        if (!cancelled) setError(reason.message)
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [session, pageIndex, blockIndex, screen, currentSheetId])

  useEffect(() => {
    if (
      !session ||
      !alignment ||
      alignment.block_index !== blockIndex ||
      screen !== 'align' ||
      session.mode !== 'reader'
    )
      return
    let cancelled = false
    const timer = window.setTimeout(() => {
      api
        .getAlignment(session.id, pageIndex, blockIndex, offset, overlayScale)
        .then((result) => {
          if (!cancelled) setAlignment(result)
        })
        .catch((reason: Error) => {
          if (!cancelled) setError(reason.message)
        })
    }, 80)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [session, pageIndex, blockIndex, offset, overlayScale, alignment?.block_index, screen])

  useEffect(() => {
    if (!session || !detail || detail.source !== 'reader' || screen !== 'review') return
    let cancelled = false
    const selected = detail.answers.find((item) => item.question === selectedQuestion)
    const highlightedQuestion =
      selectedQuestion <= session.question_count ? selectedQuestion : undefined
    api
      .getPreview(session.id, detail.id, highlightedQuestion, selected?.selected)
      .then((item) => {
        if (!cancelled) setPreview(item.image)
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [session, detail, selectedQuestion, screen])

  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const startDemo = async () => {
    setBusy(true)
    setError('')
    try {
      const data = await api.createDemo({
        question_count: questionCount,
        blocks,
        read_qr: readQr,
        registration_digits: selectedTemplate?.registration_digits ?? registrationDigits,
      })
      setSession(data)
      setSheets(data.sheets)
      setCurrentSheetId(data.sheets[0]?.id ?? '')
      setPageIndex(0)
      setBlockIndex(0)
      setDirty(false)
      setCalibrationOnly(false)
      setScreen('align')
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const startReader = async (useSavedCalibration = false) => {
    if (!scanFile || !selectedTemplate) {
      setError('Selecione um modelo salvo e o PDF escaneado.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = await api.createReader({
        scan: scanFile,
        templateId: selectedTemplate.id,
        questionCount,
        blocks,
        readQr,
        thresholdImprobable: threshold,
        calibrationOnly,
      })
      setSession(data)
      setSheets(data.sheets)
      setCurrentSheetId(data.sheets[0]?.id ?? '')
      setPageIndex(0)
      setBlockIndex(0)
      setDirty(false)
      if (useSavedCalibration) {
        await api.completeAlignment(data.id)
        const completed = await api.getSession(data.id)
        setSession(completed)
        setSheets(completed.sheets)
        if (completed.sheets[0]) {
          setCurrentSheetId(completed.sheets[0].id)
          setDetail(await api.getSheet(data.id, completed.sheets[0].id))
        }
        setScreen('review')
        setDirty(true)
      } else {
        setScreen('align')
      }
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const saveNewTemplate = async () => {
    if (!referenceFile || !templateName.trim()) return
    setBusy(true)
    setError('')
    try {
      const data = await api.createTemplate({
        name: templateName,
        registrationDigits,
        reference: referenceFile,
      })
      setTemplates((current) => [...current, data])
      setTemplateId(data.id)
      setTemplateName('')
      setReferenceFile(null)
      setNotice(`Modelo “${data.name}” salvo neste computador.`)
      window.setTimeout(() => setNotice(''), 4500)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const beginCalibration = async () => {
    if (!selectedTemplate) {
      setError('Selecione ou salve um modelo antes de calibrar.')
      return
    }
    setBusy(true)
    setError('')
    try {
      setCalibrationOnly(false)
      const reference = await api.getTemplateReference(selectedTemplate.id)
      setGeometryReference(reference)
      setGeometryPoints(selectedTemplate.geometry?.points ?? {})
      setScreen('geometry')
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const saveGeometryCalibration = async () => {
    if (!selectedTemplate) return
    setBusy(true)
    setError('')
    try {
      await api.saveTemplateGeometry(selectedTemplate.id, geometryPoints)
      await refreshTemplates()
      setGeometryReference(null)
      setNotice('Geometria da folha salva no modelo.')
      window.setTimeout(() => setNotice(''), 4500)
      setScreen('model')
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const cancelAlignment = async () => {
    if (session) await api.deleteSession(session.id).catch(() => undefined)
    setSession(null)
    setSheets([])
    setDetail(null)
    setAlignment(null)
    setPreview(null)
    setCalibrationOnly(false)
    setScreen('model')
  }

  const confirmBlock = async () => {
    if (!session) return
    setBusy(true)
    setError('')
    try {
      await api.saveAlignment(session.id, pageIndex, blockIndex, offset.x, offset.y, overlayScale)
      const nextBlock = blockIndex + 1
      if (nextBlock < session.blocks) {
        setBlockIndex(nextBlock)
        return
      }
      const nextPage = pageIndex + 1
      if (nextPage < sheets.length) {
        setPageIndex(nextPage)
        setBlockIndex(0)
        return
      }
      const result = await api.completeAlignment(session.id)
      if (calibrationOnly) {
        setSession(null)
        setSheets([])
        setDetail(null)
        setCalibrationOnly(false)
        await refreshTemplates()
        setNotice('Calibração salva no modelo e pronta para reutilização.')
        window.setTimeout(() => setNotice(''), 5000)
        setScreen('model')
        return
      }
      const data = await refreshSession(session.id)
      setDirty(true)
      if (data.sheets[0]) await loadDetail(data.sheets[0].id)
      setScreen('review')
      if (result.calibration_saved) setNotice('A calibração deste lote foi salva no modelo.')
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const goBackBlock = () => {
    if (blockIndex > 0) setBlockIndex(blockIndex - 1)
    else if (pageIndex > 0 && session) {
      setPageIndex(pageIndex - 1)
      setBlockIndex(session.blocks - 1)
    }
  }

  const updateAnswer = async (answer: Answer, choice: string | null) => {
    if (!session || !detail) return
    try {
      const updated = (await api.setAnswer(
        session.id,
        detail.id,
        answer.question,
        choice,
      )) as Answer
      setDetail((current) =>
        current
          ? {
              ...current,
              answers: current.answers.map((item) =>
                item.question === answer.question ? updated : item,
              ),
            }
          : current,
      )
      setDirty(true)
      setToast({
        text:
          choice === 'W'
            ? `Questão ${answer.question} anulada (W)`
            : choice === 'Z'
              ? `Questão ${answer.question} deixada em branco (Z)`
              : choice
                ? `Questão ${answer.question} confirmada manualmente`
                : `Leitura da questão ${answer.question} restaurada`,
      })
      window.setTimeout(() => setToast(null), 2600)
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const updateAnswers = async (questions: number[], choice: string) => {
    if (!session || !detail || questions.length === 0) return
    try {
      const { answers } = await api.setAnswers(session.id, detail.id, questions, choice)
      const byQuestion = new Map(answers.map((answer) => [answer.question, answer]))
      setDetail((current) =>
        current
          ? {
              ...current,
              answers: current.answers.map((answer) => byQuestion.get(answer.question) ?? answer),
            }
          : current,
      )
      setDirty(true)
      const label =
        choice === 'W' ? 'anuladas (W)' : choice === 'Z' ? 'em branco (Z)' : `marcadas ${choice}`
      setToast({ text: `${questions.length} questões ${label}` })
      window.setTimeout(() => setToast(null), 2600)
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const updateRegistration = useCallback(
    async (value: string) => {
      if (!session || !detail) return false
      try {
        const registration = await api.setRegistration(session.id, detail.id, value)
        setDetail((current) => (current ? { ...current, registration } : current))
        setSheets((current) =>
          current.map((sheet) =>
            sheet.id === detail.id
              ? {
                  ...sheet,
                  review_reasons: sheet.review_reasons.filter(
                    (reason) => reason !== 'Matrícula precisa de conferência',
                  ),
                }
              : sheet,
          ),
        )
        setDirty(true)
        setToast({ text: 'Matrícula conferida nesta sessão' })
        window.setTimeout(() => setToast(null), 2600)
        return true
      } catch (reason) {
        setError((reason as Error).message)
        return false
      }
    },
    [session, detail],
  )

  const previewRegistration = useCallback(
    async (x: number, y: number, includeImage = true) => {
      if (!session || !detail) return null
      try {
        return await api.getRegistrationPreview(session.id, detail.id, x, y, includeImage)
      } catch (reason) {
        setError((reason as Error).message)
        return null
      }
    },
    [session, detail],
  )

  const alignRegistration = useCallback(
    async (x: number, y: number) => {
      if (!session || !detail) return false
      try {
        const result = await api.setRegistrationOffset(session.id, detail.id, x, y)
        setDetail((current) =>
          current
            ? {
                ...current,
                registration: result.registration ?? current.registration,
                registration_offset: result.registration_offset,
              }
            : current,
        )
        setSheets((current) =>
          current.map((sheet) => {
            if (sheet.id !== detail.id) return sheet
            const reasons = sheet.review_reasons.filter(
              (reason) => reason !== 'Matrícula precisa de conferência',
            )
            if (result.registration?.status === 'needs_review')
              reasons.push('Matrícula precisa de conferência')
            return { ...sheet, review_reasons: reasons }
          }),
        )
        setDirty(true)
        setToast({ text: 'Alinhamento da matrícula atualizado nesta folha' })
        window.setTimeout(() => setToast(null), 2600)
        return true
      } catch (reason) {
        setError((reason as Error).message)
        return false
      }
    },
    [session, detail],
  )

  const updateState = async (state: SheetState) => {
    if (!session || !detail) return
    const oldState = detail.state
    try {
      await api.setSheetState(session.id, detail.id, state)
      setSheets((current) =>
        current.map((item) => (item.id === detail.id ? { ...item, state } : item)),
      )
      setDetail((current) => (current ? { ...current, state } : current))
      setDirty(true)
      const labels: Record<SheetState, string> = {
        pending: 'Folha voltou para pendentes',
        checked: 'Folha marcada como conferida',
        later: 'Folha marcada para revisar depois',
        removed: 'Folha removida da listagem',
      }
      setToast({ text: labels[state], undo: () => void updateState(oldState) })
      if (state === 'checked' || state === 'later' || state === 'removed') {
        const next = nextVisibleSheet(sheets, detail.id)
        if (next && next.id !== detail.id) await loadDetail(next.id)
      }
      window.setTimeout(() => setToast(null), 5000)
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const downloadExport = async (format: 'json' | 'txt') => {
    if (!session) return
    try {
      const response = await fetch(api.getExportUrl(session.id, format))
      if (!response.ok) throw new Error('Não foi possível exportar esta sessão.')
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = format === 'json' ? 'revisao-gabaritos.json' : 'revisao-gabaritos.txt'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setDirty(false)
      setToast({ text: `${format.toUpperCase()} exportado para este computador` })
      window.setTimeout(() => setToast(null), 2600)
    } catch (reason) {
      setError((reason as Error).message)
    }
  }

  const endSession = async () => {
    if (
      dirty &&
      !window.confirm(
        'Há alterações não exportadas. Encerrar a sessão vai apagá-las da memória. Continuar?',
      )
    )
      return
    if (session) {
      try {
        await api.deleteSession(session.id)
      } catch (reason) {
        setError((reason as Error).message)
        return
      }
    }
    setSession(null)
    setSheets([])
    setDetail(null)
    setPreview(null)
    setDirty(false)
    setError('')
    setScreen('model')
  }

  useEffect(() => {
    if (screen !== 'review' || !detail || !session) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        target.isContentEditable ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      if (choiceLetters.includes(event.key.toUpperCase()) && !event.repeat) {
        const current = detail.answers.find((item) => item.question === selectedQuestion)
        if (current && current.status !== 'not_applicable') {
          event.preventDefault()
          void updateAnswer(current, event.key.toUpperCase())
        }
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        event.preventDefault()
        setSelectedQuestion((question) => Math.min(question + 1, session.question_count))
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        event.preventDefault()
        setSelectedQuestion((question) => Math.max(question - 1, 1))
      } else if (event.key === 'Enter') {
        event.preventDefault()
        void updateState('checked')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [screen, detail, selectedQuestion, session])

  const visibleSheets = useMemo(
    () =>
      sheets.filter((sheet) => {
        const matchesFilter = filter === 'all' || sheet.state === filter
        const text = `${sheet.display_name} ${sheet.page_number}`.toLocaleLowerCase('pt-BR')
        return matchesFilter && text.includes(query.toLocaleLowerCase('pt-BR'))
      }),
    [sheets, filter, query],
  )

  const stepNames =
    screen === 'geometry'
      ? ['Modelo', 'Calibrar', 'Lote', 'Alinhar', 'Revisar', 'Resumo']
      : ['Modelo', 'Lote', 'Alinhar', 'Revisar', 'Resumo']
  const stepPosition =
    screen === 'model'
      ? 0
      : screen === 'geometry'
        ? 1
        : screen === 'batch'
          ? 1
          : screen === 'align'
            ? 2
            : screen === 'review'
              ? 3
              : 4

  return (
    <div className={dark ? 'app dark' : 'app'}>
      <header className='topbar'>
        <div className='brand'>
          <div className='brand-mark'>
            <Grid2X2 size={17} strokeWidth={2.5} />
          </div>
          <span>scitus</span>
          <span className='brand-divider' />
          <span className='product-name'>Conferência de gabaritos</span>
        </div>
        <div className='topbar-right'>
          <div className='local-indicator'>
            <span className='local-dot' />
            Processamento local
          </div>
          {session && (
            <span className={`mode-pill ${session.mode}`}>
              {session.mode === 'demo' ? 'Demonstração' : 'PDF local'}
            </span>
          )}
          <button
            className='icon-button'
            aria-label={dark ? 'Usar tema claro' : 'Usar tema escuro'}
            onClick={() => setDark((value) => !value)}
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>
      <div className='workflow-bar' aria-label='Etapas do fluxo'>
        {stepNames.map((name, index) => (
          <div
            key={name}
            className={`workflow-step ${index === stepPosition ? 'active' : ''} ${index < stepPosition ? 'complete' : ''}`}
          >
            <span className='step-mark'>
              {index < stepPosition ? <Check size={13} /> : index + 1}
            </span>
            {name}
          </div>
        ))}
      </div>
      {error && (
        <div className='error-banner' role='alert'>
          <Info size={16} />
          {error}
          <button onClick={() => setError('')} aria-label='Fechar aviso'>
            <Minus size={15} />
          </button>
        </div>
      )}
      {notice && (
        <div className='success-banner' role='status'>
          <Check size={15} />
          {notice}
          <button onClick={() => setNotice('')} aria-label='Fechar aviso'>
            <Minus size={15} />
          </button>
        </div>
      )}
      {screen === 'model' && (
        <ModelSetup
          templates={templates}
          selectedId={templateId}
          onSelect={(id) => {
            setTemplateId(id)
            const selected = templates.find((item) => item.id === id)
            if (selected?.calibration) setBlocks(selected.calibration.block_count)
          }}
          name={templateName}
          setName={setTemplateName}
          digits={registrationDigits}
          setDigits={setRegistrationDigits}
          referenceFile={referenceFile}
          setReferenceFile={setReferenceFile}
          onSave={() => void saveNewTemplate()}
          onNext={() => {
            setCalibrationOnly(false)
            setScreen('batch')
          }}
          onCalibrate={beginCalibration}
          onDemo={() => void startDemo()}
          busy={busy}
        />
      )}
      {screen === 'geometry' && selectedTemplate && geometryReference && (
        <GeometryCalibration
          template={selectedTemplate}
          reference={geometryReference}
          points={geometryPoints}
          setPoints={setGeometryPoints}
          onSave={() => void saveGeometryCalibration()}
          onCancel={() => setScreen('model')}
          busy={busy}
        />
      )}
      {screen === 'batch' && selectedTemplate && (
        <BatchSetup
          template={selectedTemplate}
          scanFile={scanFile}
          setScanFile={setScanFile}
          questionCount={questionCount}
          setQuestionCount={setQuestionCount}
          blocks={blocks}
          setBlocks={setBlocks}
          readQr={readQr}
          setReadQr={setReadQr}
          threshold={threshold}
          setThreshold={setThreshold}
          calibrationOnly={calibrationOnly}
          canUseSavedCalibration={Boolean(
            selectedTemplate.calibrated && selectedTemplate.calibration?.block_count === blocks,
          )}
          busy={busy}
          onBack={() => setScreen('model')}
          onStart={() => void startReader()}
          onStartSaved={() => void startReader(true)}
          onDemo={() => void startDemo()}
        />
      )}
      {screen === 'align' && session && (
        <AlignmentScreen
          session={session}
          alignment={alignment}
          pageIndex={pageIndex}
          blockIndex={blockIndex}
          offset={offset}
          setOffset={setOffset}
          overlayScale={overlayScale}
          setOverlayScale={setOverlayScale}
          zoom={zoom}
          setZoom={setZoom}
          busy={busy}
          calibrationOnly={calibrationOnly}
          confirm={() => void confirmBlock()}
          back={goBackBlock}
          cancel={() => void cancelAlignment()}
        />
      )}
      {screen === 'review' && session && detail && (
        <ReviewScreen
          session={session}
          sheets={sheets}
          visibleSheets={visibleSheets}
          detail={detail}
          selectedQuestion={selectedQuestion}
          setSelectedQuestion={setSelectedQuestion}
          query={query}
          setQuery={setQuery}
          filter={filter}
          setFilter={setFilter}
          onSelect={(item) => void loadDetail(item.id)}
          onAnswer={updateAnswer}
          onBulkAnswer={(questions, choice) => void updateAnswers(questions, choice)}
          onRegistrationChange={updateRegistration}
          onRegistrationPreview={previewRegistration}
          onRegistrationAlignment={alignRegistration}
          onState={updateState}
          preview={preview}
          gridRef={questionGridRef}
          onFinish={() => setScreen('summary')}
        />
      )}
      {screen === 'summary' && session && (
        <SummaryScreen
          session={session}
          sheets={sheets}
          onExport={(format) => void downloadExport(format)}
          onReview={() => {
            const first = sheets.find((item) => item.state !== 'removed')
            if (first) void loadDetail(first.id)
            setScreen('review')
          }}
          onNew={() => void endSession()}
        />
      )}
      {toast && (
        <div className='toast' role='status'>
          <Check size={15} />
          <span>{toast.text}</span>
          {toast.undo && <button onClick={toast.undo}>Desfazer</button>}
        </div>
      )}
      {busy && (
        <div className='busy-indicator' role='status'>
          <LoaderCircle size={15} className='spin' />
          Processando localmente
        </div>
      )}
      <footer className='app-footer'>
        <span>
          <span className='footer-lock'>⌑</span> PDFs e dados ficam temporários nesta máquina
        </span>
        <span>Modelos em branco salvos localmente</span>
      </footer>
    </div>
  )
}
