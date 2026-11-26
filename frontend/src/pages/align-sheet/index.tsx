import { useEffect } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import * as Slider from '@radix-ui/react-slider'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { Alignment, Session } from '../../types'
import AlignmentIllustration from '../../components/alignment-illustration'

const ALIGNMENT_Y_LIMIT = 600

type AlignmentProps = {
  session: Session
  alignment: Alignment | null
  pageIndex: number
  blockIndex: number
  offset: { x: number; y: number }
  setOffset: Dispatch<SetStateAction<{ x: number; y: number }>>
  overlayScale: number
  setOverlayScale: (scale: number) => void
  zoom: number
  setZoom: (value: number) => void
  busy: boolean
  calibrationOnly: boolean
  confirm: () => void
  back: () => void
  cancel: () => void
}

export default function AlignmentScreen({
  session,
  alignment,
  pageIndex,
  blockIndex,
  offset,
  setOffset,
  overlayScale,
  setOverlayScale,
  zoom,
  setZoom,
  busy,
  calibrationOnly,
  confirm,
  back,
  cancel,
}: AlignmentProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
        return
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (!busy) confirm()
        return
      }
      if (event.key === 'Backspace') {
        event.preventDefault()
        event.stopPropagation()
        if (!busy) back()
        return
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault()
        event.stopPropagation()
        setOffset((current) => {
          if (event.key === 'ArrowLeft') return { ...current, x: current.x - 1 }
          if (event.key === 'ArrowRight') return { ...current, x: current.x + 1 }
          if (event.key === 'ArrowUp')
            return { ...current, y: Math.max(-ALIGNMENT_Y_LIMIT, current.y - 1) }
          return { ...current, y: Math.min(ALIGNMENT_Y_LIMIT, current.y + 1) }
        })
        return
      }
      if (event.key === '+' || event.key === '=')
        setOverlayScale(Math.min(1.2, Number((overlayScale + 0.01).toFixed(2))))
      if (event.key === '-')
        setOverlayScale(Math.max(0.8, Number((overlayScale - 0.01).toFixed(2))))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [back, busy, confirm, overlayScale, setOffset, setOverlayScale])

  const block = alignment ?? {
    block_index: blockIndex,
    block_count: session.blocks,
    first_question: 1,
    last_question: 15,
    paired_first_question: 46,
    paired_last_question: 60,
    offset,
    scale: overlayScale,
    image: null,
  }
  const totalSteps = session.sheets.length * session.blocks
  const currentStep = pageIndex * session.blocks + blockIndex + 1
  return (
    <main className='align-screen'>
      <div className='screen-head'>
        <div>
          <div className='crumb'>
            Modelo {session.template_name} <ChevronRight size={13} />
            <span>Alinhamento</span>
          </div>
          <h1>{calibrationOnly ? 'Calibre a referência' : 'Ajuste a sobreposição'}</h1>
          <p>Use a mira dos blocos e os controles para encaixar o scan na folha em branco.</p>
        </div>
        <button className='button-quiet' onClick={cancel}>
          <ArrowLeft size={15} />
          Sair do alinhamento
        </button>
      </div>
      <div className='align-meta'>
        <div className='align-progress-label'>
          <span>
            Folha {pageIndex + 1} de {session.sheets.length}
          </span>
          <b>
            Bloco {blockIndex + 1} de {session.blocks}
          </b>
        </div>
        <div className='progress-track'>
          <i style={{ width: `${(currentStep / totalSteps) * 100}%` }} />
        </div>
        <span className='question-range'>
          Q{block.first_question}–{block.last_question} <span>+</span> Q
          {block.paired_first_question}–{block.paired_last_question}
        </span>
      </div>
      <section className='align-board'>
        <div className='canvas-toolbar'>
          <div>
            <strong>Prévia do bloco</strong>
            <span>O scan muda conforme X, Y e escala</span>
          </div>
          <div className='canvas-tools'>
            <button
              className='mini-icon'
              aria-label='Diminuir zoom de visualização'
              onClick={() => setZoom(Math.max(50, zoom - 10))}
            >
              <ZoomOut size={16} />
            </button>
            <span className='zoom-value'>Página {zoom}%</span>
            <button
              className='mini-icon'
              aria-label='Aumentar zoom de visualização'
              onClick={() => setZoom(Math.min(150, zoom + 10))}
            >
              <ZoomIn size={16} />
            </button>
          </div>
        </div>
        <div className='alignment-viewport'>
          <div className='alignment-image' style={{ transform: `scale(${zoom / 100})` }}>
            {block.image ? (
              <img
                src={block.image}
                alt={`Sobreposição do bloco ${blockIndex + 1} da página ${pageIndex + 1}`}
              />
            ) : (
              <AlignmentIllustration
                blockIndex={blockIndex}
                blocks={session.blocks}
                offset={offset}
              />
            )}
          </div>
          <div className='y-slider-rail'>
            <span className='y-slider-label'>Y</span>
            <span className='y-slider-value'>
              {offset.y > 0 ? '+' : ''}
              {offset.y} px
            </span>
            <Slider.Root
              id='align-y'
              orientation='vertical'
              className='slider-root vertical-slider'
              min={-ALIGNMENT_Y_LIMIT}
              max={ALIGNMENT_Y_LIMIT}
              value={[offset.y]}
              onValueChange={([y]) => setOffset((current) => ({ ...current, y }))}
            >
              <Slider.Track className='slider-track y-axis-track'>
                <Slider.Range className='slider-range y-axis-range' />
              </Slider.Track>
              <Slider.Thumb className='slider-thumb' aria-label='Deslocamento vertical Y' />
            </Slider.Root>
            <span className='y-slider-end-label'>
              −{ALIGNMENT_Y_LIMIT}
              <br />+{ALIGNMENT_Y_LIMIT}
            </span>
          </div>
          {busy && <span className='preview-refresh'>Atualizando prévia…</span>}
        </div>
        <div className='align-control-strip'>
          <div className='axis-control x-control'>
            <label htmlFor='align-x'>
              X{' '}
              <span>
                {offset.x > 0 ? '+' : ''}
                {offset.x} px
              </span>
            </label>
            <Slider.Root
              id='align-x'
              className='slider-root'
              min={-120}
              max={120}
              value={[offset.x]}
              onValueChange={([x]) => setOffset((current) => ({ ...current, x }))}
            >
              <Slider.Track className='slider-track'>
                <Slider.Range className='slider-range' />
              </Slider.Track>
              <Slider.Thumb className='slider-thumb' aria-label='Deslocamento horizontal X' />
            </Slider.Root>
          </div>
          <div className='axis-control scale-control'>
            <label htmlFor='align-scale'>
              Escala do scan <span>{Math.round(overlayScale * 100)}%</span>
            </label>
            <Slider.Root
              id='align-scale'
              className='slider-root'
              min={0.8}
              max={1.2}
              step={0.01}
              value={[overlayScale]}
              onValueChange={([value]) => setOverlayScale(value)}
            >
              <Slider.Track className='slider-track'>
                <Slider.Range className='slider-range' />
              </Slider.Track>
              <Slider.Thumb
                className='slider-thumb'
                aria-label='Escala da sobreposição'
                aria-valuetext={`${Math.round(overlayScale * 100)} por cento`}
              />
            </Slider.Root>
            <small>
              <kbd>+</kbd>/<kbd>−</kbd> altera a escala · zoom da página é separado
            </small>
          </div>
          <button
            className='mini-icon reset-align'
            aria-label='Redefinir ajustes do bloco'
            onClick={() => {
              setOffset({ x: 0, y: 0 })
              setOverlayScale(1)
            }}
          >
            <RotateCcw size={16} />
          </button>
        </div>
        <div className='align-bottom'>
          <span>
            <Info size={14} />
            Ajustes salvos no modelo ao concluir a calibração.
          </span>
          <div>
            <button
              className='button-secondary'
              disabled={currentStep === 1 || busy}
              onClick={back}
            >
              <ChevronLeft size={16} />
              Voltar bloco
            </button>
            <button className='button-primary' disabled={busy || !alignment} onClick={confirm}>
              {currentStep === totalSteps
                ? calibrationOnly
                  ? 'Salvar calibração'
                  : 'Concluir alinhamento'
                : 'Confirmar bloco'}
              {currentStep === totalSteps ? <Check size={15} /> : <ChevronRight size={16} />}
            </button>
          </div>
        </div>
      </section>
      <div className='alignment-caution'>
        <Info size={15} />
        <span>
          O modelo de 5 dígitos não tem calibração geométrica confirmada. Confira a folha real antes
          de usar em produção.
        </span>
      </div>
    </main>
  )
}
