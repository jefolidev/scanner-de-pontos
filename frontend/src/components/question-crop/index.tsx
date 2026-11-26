import AnswerCropIcon from '../icons/answer-crop'

export default function QuestionCrop({
  question,
  answer,
}: {
  question: number
  answer?: import('../../types').Answer
}) {
  return <AnswerCropIcon question={question} answer={answer} />
}
