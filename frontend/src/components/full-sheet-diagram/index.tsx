export default function FullSheetDiagram({
  question,
  choice,
}: {
  question: number
  choice?: string | null
}) {
  const questionPosition =
    question <= 45 ? { column: 0, row: question - 1 } : { column: 1, row: question - 46 }
  const selectedAlternative = ['A', 'B', 'C', 'D', 'E'].indexOf(choice ?? '')
  const rowY = 170 + questionPosition.row * 15.1
  const rowX = 18 + questionPosition.column * 130
  const markX = rowX + 31 + Math.max(0, selectedAlternative) * 17
  return (
    <svg
      className='full-sheet-diagram'
      viewBox='0 0 280 900'
      role='img'
      aria-label={`Esquema fictício da folha completa com a questão ${question} destacada`}
    >
      <rect x='5' y='5' width='270' height='890' rx='4' fill='#fff' stroke='#cbd5dc' />
      <rect x='18' y='22' width='145' height='18' rx='2' fill='#edf1f3' />
      <rect x='190' y='20' width='70' height='42' rx='2' fill='#f2f5f7' stroke='#d8e0e5' />
      <text x='18' y='58' fontSize='6' fill='#85929c'>
        NOME · MATRÍCULA · TURMA
      </text>
      <rect x='18' y='70' width='242' height='24' rx='2' fill='#f6f8f9' />
      <text x='23' y='80' fontSize='5' fill='#82909a'>
        INSCRIÇÃO
      </text>
      {Array.from({ length: 7 }, (_, row) => (
        <g key={row} transform={`translate(23,${99 + row * 7})`}>
          {Array.from({ length: 10 }, (_, digit) => (
            <circle
              key={digit}
              cx={digit * 8}
              cy={0}
              r='2'
              fill='none'
              stroke='#c4cdd3'
              strokeWidth='.7'
            />
          ))}
        </g>
      ))}
      <text x='191' y='77' fontSize='5' fill='#82909a'>
        PROVA
      </text>
      {Array.from({ length: 4 }, (_, index) => (
        <circle
          key={index}
          cx={198 + index * 15}
          cy='88'
          r='3'
          fill='none'
          stroke='#c4cdd3'
          strokeWidth='.8'
        />
      ))}
      {[0, 1].map((column) => (
        <g key={column}>
          {Array.from({ length: 45 }, (_, row) => {
            const number = column === 0 ? row + 1 : row + 46
            const y = 170 + row * 15.1
            const x = 18 + column * 130
            return (
              <g key={number}>
                <text x={x} y={y + 2} fontSize='4.6' fill='#89959d'>
                  {String(number).padStart(2, '0')}
                </text>
                {['A', 'B', 'C', 'D', 'E'].map((letter, index) => (
                  <circle
                    key={letter}
                    cx={x + 31 + index * 17}
                    cy={y}
                    r='3.4'
                    fill='none'
                    stroke='#bac4ca'
                    strokeWidth='.8'
                  />
                ))}
              </g>
            )
          })}
        </g>
      ))}
      <rect
        x={selectedAlternative < 0 ? rowX + 25 : markX - 6}
        y={rowY - 6}
        width={selectedAlternative < 0 ? 103 : 12}
        height='12'
        rx='1'
        fill='rgba(40,121,138,.12)'
        stroke='#28798a'
        strokeWidth='1.7'
      />
      <text x='19' y='872' fontSize='5' fill='#89959d'>
        ESQUEMA DE DEMONSTRAÇÃO · SEM DADOS DE ALUNO
      </text>
    </svg>
  )
}
