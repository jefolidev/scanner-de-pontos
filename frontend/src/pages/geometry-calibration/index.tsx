import { useMemo, useState } from 'react'
import type { MouseEvent } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { BlankTemplate, TemplateReference } from '../../types'

type Point = { x: number; y: number }
type PointMap = Record<string, Point>
type Target = { key: string; label: string; shortLabel: string }

type GeometryCalibrationProps = {
  template: BlankTemplate
  reference: TemplateReference
  points: PointMap
  setPoints: (points: PointMap) => void
  onSave: () => void
  onCancel: () => void
  busy: boolean
}

function targetsFor(digits: 5 | 7): Target[] {
  return [
    { key: 'q01_a', label: 'Questão 1 · alternativa A', shortLabel: 'Q1-A' },
    { key: 'q01_e', label: 'Questão 1 · alternativa E', shortLabel: 'Q1-E' },
    { key: 'q45_a', label: 'Questão 45 · alternativa A', shortLabel: 'Q45-A' },
    { key: 'q46_a', label: 'Questão 46 · alternativa A', shortLabel: 'Q46-A' },
    { key: 'q90_e', label: 'Questão 90 · alternativa E', shortLabel: 'Q90-E' },
    {
      key: 'inscricao_pos1_digito0',
      label: 'Inscrição · posição 1 · dígito 0',
      shortLabel: 'Inscrição 1·0',
    },
    {
      key: 'inscricao_pos1_digito9',
      label: 'Inscrição · posição 1 · dígito 9',
      shortLabel: 'Inscrição 1·9',
    },
    {
      key: `inscricao_pos${digits}_digito0`,
      label: `Inscrição · posição ${digits} · dígito 0`,
      shortLabel: `Inscrição ${digits}·0`,
    },
    { key: 'prova_1', label: 'Campo PROVA · opção 1', shortLabel: 'PROVA 1' },
    { key: 'prova_4', label: 'Campo PROVA · opção 4', shortLabel: 'PROVA 4' },
  ]
}

export default function GeometryCalibration({
  template,
  reference,
  points,
  setPoints,
  onSave,
  onCancel,
  busy,
}: GeometryCalibrationProps) {
  const targets = useMemo(
    () => targetsFor(template.registration_digits),
    [template.registration_digits],
  )
  const [zoom, setZoom] = useState(100)
  const currentIndex = targets.findIndex((target) => !points[target.key])
  const current = currentIndex >= 0 ? targets[currentIndex] : undefined
  const completed = targets.filter((target) => points[target.key]).length
  const canSave = completed === targets.length

  const markPoint = (event: MouseEvent<HTMLDivElement>) => {
    if (!current) return
    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    setPoints({
      ...points,
      [current.key]: {
        x: Math.round(((event.clientX - bounds.left) / bounds.width) * reference.width),
        y: Math.round(((event.clientY - bounds.top) / bounds.height) * reference.height),
      },
    })
  }

  const undoLastPoint = () => {
    const last = [...targets].reverse().find((target) => points[target.key])
    if (!last) return
    const next = { ...points }
    delete next[last.key]
    setPoints(next)
  }

  const moveTo = (index: number) => {
    const target = targets[Math.max(0, Math.min(targets.length - 1, index))]
    if (!target) return
    const next = { ...points }
    for (const item of targets.slice(targets.indexOf(target))) delete next[item.key]
    setPoints(next)
  }

  return (
    <main className='geometry-calibration-screen'>
      <button className='back-link' onClick={onCancel}>
        <ArrowLeft size={15} />
        Voltar aos modelos
      </button>
      <div className='geometry-calibration-head'>
        <div>
          <span className='eyebrow'>Modelo · {template.name}</span>
          <h1>Calibre a geometria da folha</h1>
          <p>
            Clique no centro de cada ponto indicado. O círculo é desenhado automaticamente; não
            precisa contornar a bolha com o mouse.
          </p>
        </div>
        <div className='geometry-progress' aria-live='polite'>
          <strong>
            {completed} / {targets.length}
          </strong>
          <span>pontos marcados</span>
        </div>
      </div>

      <section className='geometry-calibration-card'>
        <div className='geometry-target-bar'>
          <div className='geometry-target-copy'>
            <small>
              {current ? `Ponto ${currentIndex + 1} de ${targets.length}` : 'Calibração pronta'}
            </small>
            <strong>{current?.label ?? 'Todos os pontos foram marcados'}</strong>
          </div>
          <div className='geometry-tools'>
            <button
              className='mini-icon'
              aria-label='Diminuir zoom da folha de referência'
              onClick={() => setZoom((value) => Math.max(60, value - 10))}
            >
              <ZoomOut size={16} />
            </button>
            <span>{zoom}%</span>
            <button
              className='mini-icon'
              aria-label='Aumentar zoom da folha de referência'
              onClick={() => setZoom((value) => Math.min(200, value + 10))}
            >
              <ZoomIn size={16} />
            </button>
          </div>
        </div>

        <div className='geometry-reference-viewport'>
          <div
            className='geometry-reference-frame'
            style={{ width: `${zoom}%` }}
            onClick={markPoint}
            aria-label={
              current
                ? `Área da referência. Clique para marcar ${current.label}`
                : 'Pontos de calibração marcados'
            }
          >
            <img src={reference.image} alt='Folha de gabarito em branco para calibração' />
            <svg
              className='geometry-point-overlay'
              viewBox={`0 0 ${reference.width} ${reference.height}`}
              preserveAspectRatio='none'
              aria-hidden='true'
            >
              {targets.map((target, index) => {
                const point = points[target.key]
                if (!point) return null
                return (
                  <g key={target.key} className={index === currentIndex ? 'current' : ''}>
                    <circle cx={point.x} cy={point.y} r='22' />
                    <circle cx={point.x} cy={point.y} r='4' className='point-center' />
                    <text x={point.x + 25} y={point.y - 22}>
                      {target.shortLabel}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>
        </div>

        <div className='geometry-calibration-footer'>
          <button className='button-quiet' onClick={undoLastPoint} disabled={completed === 0}>
            <RotateCcw size={15} />
            Desfazer último ponto
          </button>
          <div>
            <button
              className='button-secondary'
              onClick={() => moveTo(current ? currentIndex - 1 : targets.length - 1)}
              disabled={currentIndex === 0 && Boolean(current)}
            >
              <ChevronLeft size={15} />
              Refazer ponto anterior
            </button>
            <button className='button-primary' disabled={!canSave || busy} onClick={onSave}>
              Salvar calibração
              {canSave ? <Check size={15} /> : <ChevronRight size={15} />}
            </button>
          </div>
        </div>
      </section>
      <p className='geometry-calibration-note'>
        A referência deve estar em 946 × 3425 px a 300 dpi. Os pontos são guardados apenas com o
        modelo em branco, neste computador.
      </p>
    </main>
  )
}
