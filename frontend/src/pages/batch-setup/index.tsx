import { useRef } from 'react'
import { ArrowLeft, ArrowRight, FileText, Info, ScanLine } from 'lucide-react'
import type { BlankTemplate } from '../../types'

type BatchSetupProps = {
  template: BlankTemplate
  scanFile: File | null
  setScanFile: (file: File | null) => void
  questionCount: number
  setQuestionCount: (value: number) => void
  blocks: number
  setBlocks: (value: number) => void
  readQr: boolean
  setReadQr: (value: boolean) => void
  threshold: number
  setThreshold: (value: number) => void
  calibrationOnly: boolean
  canUseSavedCalibration: boolean
  busy: boolean
  onBack: () => void
  onStart: () => void
  onStartSaved: () => void
  onDemo: () => void
}

export default function BatchSetup(props: BatchSetupProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <main className='batch-setup'>
      <button className='back-link' onClick={props.onBack}>
        <ArrowLeft size={15} />
        Voltar aos modelos
      </button>
      <div className='setup-intro'>
        <span className='setup-mark'>
          <ScanLine size={20} />
        </span>
        <div>
          <h1>{props.calibrationOnly ? 'Calibrar este modelo' : 'Carregar o lote'}</h1>
          <p>
            {props.calibrationOnly
              ? 'Use uma folha preenchida de teste para ajustar os blocos.'
              : 'Defina as questões ativas e prepare o PDF para alinhamento.'}
          </p>
        </div>
      </div>
      <section className='batch-card'>
        <div className='batch-template'>
          <span className='template-dot' />
          <div>
            <small>Modelo selecionado</small>
            <strong>{props.template.name}</strong>
          </div>
          <span>{props.template.registration_digits} dígitos</span>
        </div>
        <input
          ref={input}
          className='sr-only'
          type='file'
          accept='application/pdf,.pdf'
          onChange={(event) => props.setScanFile(event.target.files?.[0] ?? null)}
          aria-label='Selecionar PDF escaneado'
        />
        <button
          type='button'
          className={`scan-file-choice ${props.scanFile ? 'has-file' : ''}`}
          onClick={() => input.current?.click()}
        >
          <FileText size={21} />
          <span>
            <strong>
              {props.scanFile?.name ??
                (props.calibrationOnly
                  ? 'Selecionar PDF da folha de teste'
                  : 'Selecionar PDF escaneado')}
            </strong>
            <small>
              {props.scanFile
                ? `${(props.scanFile.size / 1024 / 1024).toFixed(1)} MB · apenas nesta sessão`
                : 'O PDF será mantido em memória e descartado ao encerrar'}
            </small>
          </span>
        </button>
        {!props.calibrationOnly && (
          <div className='batch-settings'>
            <div className='batch-setting'>
              <label className='field-label' htmlFor='active-question-count'>
                Questões ativas
              </label>
              <div className='number-input-wrap'>
                <input
                  id='active-question-count'
                  type='number'
                  min={1}
                  max={90}
                  value={props.questionCount}
                  onChange={(event) =>
                    props.setQuestionCount(
                      Math.max(1, Math.min(90, Number(event.target.value) || 1)),
                    )
                  }
                />
                <span>de 90</span>
              </div>
              <small>
                A grade segue em duas colunas; questões extras ficam como não aplicáveis.
              </small>
            </div>
            <div className='batch-setting'>
              <span className='field-label'>Divisão de alinhamento</span>
              <div className='segmented-control' role='group' aria-label='Quantidade de blocos'>
                {[3, 4].map((count) => (
                  <button
                    type='button'
                    key={count}
                    aria-pressed={props.blocks === count}
                    className={props.blocks === count ? 'selected' : ''}
                    onClick={() => props.setBlocks(count)}
                  >
                    {count} blocos
                  </button>
                ))}
              </div>
              <small>Divisão visual da página para ajuste por faixa.</small>
            </div>
            <div className='batch-setting threshold-setting'>
              <label className='field-label' htmlFor='improbable-threshold'>
                Limiar de marcação improvável
              </label>
              <div className='number-input-wrap'>
                <input
                  id='improbable-threshold'
                  type='number'
                  min={0}
                  max={99}
                  value={props.threshold}
                  onChange={(event) =>
                    props.setThreshold(Math.max(0, Math.min(99, Number(event.target.value) || 0)))
                  }
                />
                <span>pontos</span>
              </div>
              <small>Abaixo deste valor a leitura recebe o aviso “improvável”.</small>
            </div>
          </div>
        )}
        <label className='checkbox-line batch-qr'>
          <input
            type='checkbox'
            checked={props.readQr}
            onChange={(event) => props.setReadQr(event.target.checked)}
          />
          <span>
            <strong>Ler QR de identificação Scitus</strong>
            <small>Opcional. O leitor ainda não associa IDs a metadados locais.</small>
          </span>
        </label>
        {props.template.registration_digits === 5 && (
          <div className='warning-note'>
            <Info size={15} />
            Modelo de 5 dígitos sem calibração conhecida. A leitura pode falhar.
          </div>
        )}
        <div className='batch-actions'>
          <button className='button-quiet' onClick={props.onDemo}>
            Usar dados de demonstração
          </button>
          {props.canUseSavedCalibration && !props.calibrationOnly && (
            <button
              className='button-secondary'
              disabled={!props.scanFile || props.busy}
              onClick={props.onStartSaved}
            >
              Processar com calibração salva
              <ArrowRight size={16} />
            </button>
          )}
          <button
            className='button-primary'
            disabled={!props.scanFile || props.busy}
            onClick={props.onStart}
          >
            {props.calibrationOnly ? 'Abrir alinhamento' : 'Ajustar alinhamento'}
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </main>
  )
}
