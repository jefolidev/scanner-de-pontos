export default function AlignmentSheetIcon({
  blockIndex,
  blocks,
  offset,
}: {
  blockIndex: number
  blocks: number
  offset: { x: number; y: number }
}) {
  const zoneY = 74 + blockIndex * (300 / blocks)
  const zoneH = 300 / blocks
  return (
    <svg
      className='sheet-svg'
      viewBox='0 0 760 460'
      role='img'
      aria-label='Prévia esquemática de um bloco de questões'
    >
      <rect x='30' y='18' width='700' height='424' rx='7' fill='#fff' stroke='#cfd6dc' />
      <rect x='54' y='35' width='280' height='24' rx='3' fill='#edf1f4' />
      <rect x='542' y='34' width='160' height='52' rx='3' fill='#f2f5f7' stroke='#dbe0e5' />
      {[0, 1].map((col) => (
        <g key={col}>
          {Array.from({ length: 18 }, (_, row) => (
            <g key={row} transform={`translate(${64 + col * 330},${98 + row * 18})`}>
              <text x='0' y='8' fontSize='8' fill='#74818c'>
                {String(row + 1 + blockIndex * 15).padStart(2, '0')}
              </text>
              {[0, 1, 2, 3, 4].map((choice) => (
                <circle
                  key={choice}
                  cx={38 + choice * 25}
                  cy='5'
                  r='5.8'
                  fill='none'
                  stroke='#aab4bd'
                  strokeWidth='1'
                />
              ))}
            </g>
          ))}
        </g>
      ))}
      <rect
        x='45'
        y={zoneY}
        width='670'
        height={zoneH}
        fill='rgba(31,117,132,.08)'
        stroke='#28798a'
        strokeWidth='2'
        strokeDasharray='7 5'
      />
      <g transform={`translate(${offset.x},${offset.y})`} opacity='.54'>
        {Array.from({ length: 12 }, (_, row) => (
          <g key={row} transform={`translate(${64 + (row % 2) * 330},${98 + row * 18})`}>
            {[0, 1, 2, 3, 4].map((choice) => (
              <circle
                key={choice}
                cx={38 + choice * 25}
                cy='5'
                r='5.8'
                fill='none'
                stroke='#b75140'
                strokeWidth='1.3'
              />
            ))}
          </g>
        ))}
      </g>
      <text x='50' y='428' fontSize='10' fill='#7c8791'>
        ESQUEMA DE DEMONSTRAÇÃO · SEM DADOS DE ALUNO
      </text>
    </svg>
  )
}
