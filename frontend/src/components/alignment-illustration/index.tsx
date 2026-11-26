import AlignmentSheetIcon from '../icons/alignment-sheet'

export default function AlignmentIllustration({
  blockIndex,
  blocks,
  offset,
}: {
  blockIndex: number
  blocks: number
  offset: { x: number; y: number }
}) {
  return <AlignmentSheetIcon blockIndex={blockIndex} blocks={blocks} offset={offset} />
}
