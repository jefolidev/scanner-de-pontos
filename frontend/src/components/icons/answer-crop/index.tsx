import type { Answer } from '../../../types'
import { CHOICE_LETTERS } from '../../../utils/answer-labels'

export default function AnswerCropIcon({
  question,
  answer,
}: {
  question: number
  answer?: Answer
}) {
  return (
    <svg
      viewBox='0 0 360 190'
      role='img'
      aria-label={`Esquema demonstrativo do recorte da questão ${question}`}
    >
      <rect x='0' y='0' width='360' height='190' rx='8' fill='#fff' />
      <path d='M0 36H360M0 152H360' stroke='#e4e8eb' />
      <text x='22' y='24' fill='#75828d' fontSize='11'>
        QUESTÃO {String(question).padStart(2, '0')}
      </text>
      {CHOICE_LETTERS.map((choice, index) => (
        <g key={choice} transform={`translate(${36 + index * 64},90)`}>
          <circle
            r='20'
            fill={answer?.selected === choice ? '#d7eef0' : '#fff'}
            stroke={answer?.selected === choice ? '#28798a' : '#b9c3ca'}
            strokeWidth='2'
          />
          <text textAnchor='middle' y='5' fill='#48555f' fontSize='13'>
            {choice}
          </text>
          {answer?.selected === choice && <circle r='8' fill='#28798a' />}
        </g>
      ))}
      <text x='22' y='177' fill='#86929c' fontSize='10'>
        RECORTE ILUSTRATIVO · DADOS FICTÍCIOS
      </text>
    </svg>
  )
}
