import { useRef } from 'react'
import { ArrowRight, Check, FileImage, Info, Plus, RotateCcw } from 'lucide-react'
import type { BlankTemplate } from '../../types'

type ModelSetupProps = {
  templates: BlankTemplate[]
  selectedId: string
  onSelect: (id: string) => void
  name: string
  setName: (name: string) => void
  digits: 5 | 7
  setDigits: (digits: 5 | 7) => void
  referenceFile: File | null
  setReferenceFile: (file: File | null) => void
  onSave: () => void
  onNext: () => void
  onCalibrate: () => void
  onDemo: () => void
  busy: boolean
}

export default function ModelSetup(props: ModelSetupProps) {
  const input = useRef<HTMLInputElement>(null)
  const selected = props.templates.find((item) => item.id === props.selectedId)
  return (
    <main className='model-setup'>
      <div className='setup-intro'>
        <span className='setup-mark'>
          <FileImage size={20} />
        </span>
        <div>
          <h1>Escolha o modelo da folha</h1>
          <p>Salve a referência em branco uma vez e reutilize nos próximos lotes.</p>
        </div>
      </div>
      <div className='model-workspace'>
        <section className='saved-models'>
          <div className='step-section-head'>
            <div>
              <h2>Modelos salvos</h2>
              <p>As referências em branco e a calibração ficam neste computador.</p>
            </div>
            <span className='model-total'>{props.templates.length}</span>
          </div>
          {props.templates.length ? (
            <div className='model-list' role='radiogroup' aria-label='Modelos de gabarito salvos'>
              {props.templates.map((model) => (
                <button
                  type='button'
                  key={model.id}
                  role='radio'
                  aria-checked={props.selectedId === model.id}
                  className={`model-option ${props.selectedId === model.id ? 'selected' : ''}`}
                  onClick={() => props.onSelect(model.id)}
                >
                  <span className='model-option-check'>
                    {props.selectedId === model.id && <Check size={15} />}
                  </span>
                  <span className='model-option-copy'>
                    <strong>{model.name}</strong>
                    <small>{model.registration_digits} dígitos de matrícula</small>
                  </span>
                  <span
                    className={`calibration-state ${model.geometry_calibrated ? 'ready' : 'missing'}`}
                  >
                    {model.geometry_calibrated ? 'Geometria calibrada' : 'Sem geometria'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className='model-empty'>
              <FileImage size={22} />
              <strong>Nenhum modelo salvo</strong>
              <span>Cadastre a referência em branco ao lado para começar.</span>
            </div>
          )}
          {selected && (
            <div className='selected-model-summary'>
              <div className='selected-model-name'>
                <span>Modelo escolhido</span>
                <strong>{selected.name}</strong>
              </div>
              <div className='digit-calibration-row selected-calibration'>
                <label className='sr-only' htmlFor='selected-registration-digits'>
                  Dígitos da matrícula do modelo escolhido
                </label>
                <select
                  id='selected-registration-digits'
                  className='select-control'
                  value={selected.registration_digits}
                  disabled
                >
                  <option value={7}>7 dígitos</option>
                  <option value={5}>5 dígitos</option>
                </select>
                <button
                  type='button'
                  className='button-secondary'
                  onClick={props.onCalibrate}
                  disabled={props.busy}
                >
                  <RotateCcw size={15} />
                  Calibrar agora
                </button>
              </div>
            </div>
          )}
          {selected && selected.registration_digits === 5 && (
            <div className='warning-note model-warning'>
              <Info size={16} />O modelo de 5 dígitos ainda não tem geometria calibrada. A leitura
              pode falhar.
            </div>
          )}
          {selected && !selected.geometry_calibrated && selected.registration_digits === 7 && (
            <div className='warning-note model-warning'>
              Este modelo ainda não tem geometria calibrada. Calibre clicando nos pontos da folha em
              branco.
            </div>
          )}
          <div className='step-actions'>
            <button className='button-quiet' onClick={props.onDemo}>
              Abrir demonstração
            </button>
            <button
              className='button-primary'
              disabled={!selected || props.busy}
              onClick={props.onNext}
            >
              Continuar
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
        <aside className='new-model-panel'>
          <div className='step-section-head'>
            <div>
              <h2>Cadastrar referência</h2>
              <p>Adicione uma folha em branco para reutilizar.</p>
            </div>
            <span className='new-model-symbol'>
              <Plus size={17} />
            </span>
          </div>
          <label className='field-label' htmlFor='template-name'>
            Nome do modelo
          </label>
          <input
            id='template-name'
            className='select-control'
            value={props.name}
            onChange={(event) => props.setName(event.target.value)}
            placeholder='Ex.: Gabarito 90 questões'
          />
          <label className='field-label' htmlFor='registration-digits'>
            Dígitos da matrícula
          </label>
          <div className='digit-calibration-row'>
            <select
              id='registration-digits'
              className='select-control'
              value={props.digits}
              onChange={(event) => props.setDigits(Number(event.target.value) as 5 | 7)}
            >
              <option value={7}>7 dígitos</option>
              <option value={5}>5 dígitos</option>
            </select>
          </div>
          {props.digits === 5 && (
            <div className='warning-note'>
              Ainda não há calibração conhecida para 5 dígitos; a leitura pode falhar.
            </div>
          )}
          <input
            ref={input}
            className='sr-only'
            type='file'
            accept='application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg'
            onChange={(event) => props.setReferenceFile(event.target.files?.[0] ?? null)}
            aria-label='Selecionar imagem ou PDF da referência em branco'
          />
          <button
            type='button'
            className={`template-file ${props.referenceFile ? 'has-file' : ''}`}
            onClick={() => input.current?.click()}
          >
            <FileImage size={18} />
            <span>
              <strong>{props.referenceFile?.name ?? 'Selecionar folha em branco'}</strong>
              <small>
                {props.referenceFile ? 'Será guardada localmente como modelo' : 'PNG, JPG ou PDF'}
              </small>
            </span>
          </button>
          <p className='storage-note'>
            Só esta referência em branco e seus ajustes serão salvos em disco. PDFs e dados dos
            lotes continuam temporários.
          </p>
          <button
            type='button'
            className='button-primary full-width'
            disabled={!props.name.trim() || !props.referenceFile || props.busy}
            onClick={props.onSave}
          >
            <Plus size={15} />
            Salvar modelo
          </button>
        </aside>
      </div>
    </main>
  )
}
