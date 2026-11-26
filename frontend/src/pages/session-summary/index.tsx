import { ArrowDown, ArrowLeft, CheckCheck, FileJson, FileText } from 'lucide-react'
import type { Session, SheetSummary } from '../../types'
import { countSheets } from '../../utils/review-state'
import { stateLabel } from '../../utils/answer-labels'

export default function SummaryScreen({
  session,
  sheets,
  onExport,
  onReview,
  onNew,
}: {
  session: Session
  sheets: SheetSummary[]
  onExport: (format: 'json' | 'txt') => void
  onReview: () => void
  onNew: () => void
}) {
  const counts = countSheets(sheets)
  return (
    <main className='summary-screen'>
      <div className='summary-heading'>
        <div className='summary-check'>
          <CheckCheck size={24} />
        </div>
        <h1>Revisão do lote concluída</h1>
        <p>Exporte as respostas conferidas em JSON ou no formato TXT de integração.</p>
      </div>
      <section className='summary-overview'>
        <div>
          <span>Folhas</span>
          <strong>{counts.loaded}</strong>
        </div>
        <div>
          <span>Conferidas</span>
          <strong className='green-number'>{counts.checked}</strong>
        </div>
        <div>
          <span>Revisar depois</span>
          <strong className='amber-number'>{counts.later}</strong>
        </div>
        <div>
          <span>Pendentes</span>
          <strong>{counts.pending}</strong>
        </div>
        <div>
          <span>Removidas</span>
          <strong>{counts.removed}</strong>
        </div>
      </section>
      <div className='summary-content'>
        <section className='summary-table-panel'>
          <div className='summary-section-head'>
            <div>
              <h2>Folhas do lote</h2>
              <p>
                {session.question_count} questões ativas · duas colunas · matrícula de{' '}
                {session.registration_digits} dígitos
              </p>
            </div>
            <span className={`mode-pill ${session.mode}`}>
              {session.mode === 'demo' ? 'Dados fictícios' : 'Leitura local'}
            </span>
          </div>
          <div className='summary-table'>
            <div className='summary-tr header'>
              <span>Folha</span>
              <span>Matrícula</span>
              <span>Estado</span>
              <span>Leitura</span>
            </div>
            {sheets.map((sheet) => (
              <div className='summary-tr' key={sheet.id}>
                <span>
                  <strong>{sheet.display_name}</strong>
                  <small>Página {String(sheet.page_number).padStart(2, '0')}</small>
                </span>
                <span>{sheet.student?.inscription ?? '0'.repeat(session.registration_digits)}</span>
                <span className={`state-chip ${sheet.state}`}>{stateLabel(sheet.state)}</span>
                <span>{sheet.review_reasons[0] ?? 'Sem apontamentos'}</span>
              </div>
            ))}
          </div>
        </section>
        <aside className='summary-aside'>
          <h2>Exportar resultado</h2>
          <p>
            Os arquivos contêm respostas lidas e correções manuais. Não incluem o gabarito oficial
            nem imagens.
          </p>
          <button className='button-primary full-width' onClick={() => onExport('json')}>
            <FileJson size={16} />
            Baixar JSON
            <ArrowDown size={14} />
          </button>
          <button
            className='button-secondary full-width export-txt'
            onClick={() => onExport('txt')}
          >
            <FileText size={16} />
            Baixar TXT
            <ArrowDown size={14} />
          </button>
          <span className='export-format'>
            TXT: uma questão por linha · matrícula repetida · Z vazia · W dupla
          </span>
          <div className='summary-divider' />
          <button className='button-secondary full-width' onClick={onReview}>
            <ArrowLeft size={15} />
            Voltar à revisão
          </button>
          <button className='text-button new-session' onClick={onNew}>
            Encerrar e iniciar outro lote
          </button>
        </aside>
      </div>
    </main>
  )
}
