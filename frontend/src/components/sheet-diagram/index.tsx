export default function SheetDiagram() {
  return (
    <div className='sheet-diagram' aria-label='Esquema da folha com duas colunas de questões'>
      <div className='diagram-top'>
        <span className='diagram-headline' />
        <span className='diagram-id-box' />
      </div>
      <div className='diagram-body'>
        {[0, 1].map((col) => (
          <div className='diagram-col' key={col}>
            {Array.from({ length: 14 }, (_, row) => (
              <div className='diagram-line' key={row}>
                <i />
                {[0, 1, 2, 3, 4].map((item) => (
                  <b key={item} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className='diagram-registration'>
        {Array.from({ length: 7 }, (_, index) => (
          <span key={index}>
            {Array.from({ length: 10 }, (_, digit) => (
              <i key={digit} />
            ))}
          </span>
        ))}
      </div>
    </div>
  )
}
