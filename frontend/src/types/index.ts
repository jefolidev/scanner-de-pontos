export type AnswerStatus =
  | 'confirmed'
  | 'empty'
  | 'double'
  | 'improbable'
  | 'uncertain'
  | 'manual'
  | 'not_applicable'
export type SheetState = 'pending' | 'checked' | 'later' | 'removed'

export interface Answer {
  question: number
  automatic: string | null
  manual: string | null
  selected: string | null
  manually_edited: boolean
  status: AnswerStatus
  automatic_status?: AnswerStatus
  scores?: Record<string, number> | null
  candidate?: string
}

export interface BlankTemplate {
  id: string
  name: string
  registration_digits: 5 | 7
  reference_file: string
  calibrated: boolean
  geometry_calibrated?: boolean
  geometry?: {
    registration_digits: 5 | 7
    points: Record<string, { x: number; y: number }>
  } | null
  calibration: {
    block_count: number
    offsets: { x: number; y: number }[]
    scales: number[]
  } | null
}

export interface TemplateReference {
  image: string
  width: number
  height: number
}

export interface SheetSummary {
  id: string
  page_number: number
  display_name: string
  student: { name?: string; inscription?: string } | null
  state: SheetState
  review_reasons: string[]
  qr_status: 'disabled' | 'pending' | 'unmatched' | 'matched'
  source: 'demo' | 'reader'
}

export interface Sheet extends SheetSummary {
  answers: Answer[]
  registration?: Registration | null
  registration_offset?: { x: number; y: number }
  summary: Summary
}

export type RegistrationStatus =
  | 'confirmed'
  | 'empty'
  | 'double'
  | 'improbable'
  | 'uncertain'
  | 'manual'

export interface RegistrationRow {
  position: number
  automatic: string | null
  selected: string
  status: RegistrationStatus
  scores: Record<string, number>
}

export interface Registration {
  automatic: string
  selected: string
  manual: string | null
  manually_edited: boolean
  status: 'read' | 'needs_review' | 'manual'
  rows: RegistrationRow[]
}

export interface RegistrationPreview {
  image?: string | null
  reference_image?: string | null
  scan_image?: string | null
  crop_bounds?: { left: number; top: number; width: number; height: number }
  reference_dimensions?: { width: number; height: number }
  registration: Registration | null
  registration_offset: { x: number; y: number }
}

export interface Summary {
  loaded: number
  checked: number
  pending: number
  later: number
  removed: number
  active: number
  review_reasons: { reason: string; count: number }[]
}

export interface Session {
  id: string
  mode: 'demo' | 'reader'
  question_count: number
  columns: 2
  blocks: number
  read_qr: boolean
  qr_notice?: string | null
  template_id?: string | null
  template_name: string
  registration_digits: 5 | 7
  threshold_improbable: number
  threshold_confident: number
  layout_calibrated: boolean
  summary: Summary
  sheets: SheetSummary[]
  alignment_complete: boolean
}

export interface Alignment {
  block_index: number
  block_count: number
  first_question: number
  last_question: number
  paired_first_question: number
  paired_last_question: number
  offset: { x: number; y: number }
  scale: number
  image: string | null
  demo?: boolean
}
