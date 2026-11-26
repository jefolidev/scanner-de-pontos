import type {
  Alignment,
  BlankTemplate,
  Registration,
  RegistrationPreview,
  Session,
  Sheet,
  TemplateReference,
} from '../../types'
import { isTauri } from '@tauri-apps/api/core'

const API = `http://127.0.0.1:${isTauri() ? 8002 : 8000}/api`

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, init)
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.detail ?? `Falha local (${response.status}).`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export function getTemplates() {
  return request<BlankTemplate[]>('/templates')
}

export function getTemplateReference(id: string) {
  return request<TemplateReference>(`/templates/${id}/reference`)
}

export function saveTemplateGeometry(id: string, points: Record<string, { x: number; y: number }>) {
  return request<BlankTemplate>(`/templates/${id}/geometry`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ points }),
  })
}

export function createTemplate(input: {
  name: string
  registrationDigits: 5 | 7
  reference: File
}) {
  const body = new FormData()
  body.append('name', input.name)
  body.append('registration_digits', String(input.registrationDigits))
  body.append('reference', input.reference)
  return request<BlankTemplate>('/templates', { method: 'POST', body })
}

export function saveTemplateCalibration(
  id: string,
  blockCount: number,
  offsets: { x: number; y: number }[],
  scales: number[],
) {
  return request<BlankTemplate>(`/templates/${id}/calibration`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ block_count: blockCount, offsets, scales }),
  })
}

export function createDemo(input: {
  question_count: number
  blocks: number
  read_qr: boolean
  registration_digits: number
}) {
  return request<Session>('/sessions/demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function createReader(input: {
  scan: File
  templateId: string
  questionCount: number
  blocks: number
  readQr: boolean
  thresholdImprobable: number
  calibrationOnly: boolean
}) {
  const body = new FormData()
  body.append('scan_pdf', input.scan)
  body.append('template_id', input.templateId)
  body.append('question_count', String(input.questionCount))
  body.append('blocks', String(input.blocks))
  body.append('read_qr', String(input.readQr))
  body.append('threshold_improbable', String(input.thresholdImprobable))
  body.append('calibration_only', String(input.calibrationOnly))
  return request<Session>('/sessions', { method: 'POST', body })
}

export function getAlignment(
  id: string,
  page: number,
  block: number,
  offset?: { x: number; y: number },
  scale?: number,
) {
  const params = new URLSearchParams()
  if (offset) {
    params.set('x', String(offset.x))
    params.set('y', String(offset.y))
  }
  if (scale !== undefined) params.set('scale', String(scale))
  const query = params.size ? `?${params.toString()}` : ''
  return request<Alignment>(`/sessions/${id}/alignment/${page}/${block}${query}`)
}

export function saveAlignment(
  id: string,
  page: number,
  block: number,
  x: number,
  y: number,
  scale: number,
) {
  return request(`/sessions/${id}/alignment/${page}/${block}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ x, y, scale }),
  })
}

export function completeAlignment(id: string) {
  return request<{ complete: boolean; calibration_saved?: boolean }>(
    `/sessions/${id}/alignment/complete`,
    {
      method: 'POST',
    },
  )
}

export function getSheet(id: string, sheetId: string) {
  return request<Sheet>(`/sessions/${id}/sheets/${sheetId}`)
}

export function getRegistrationPreview(
  id: string,
  sheetId: string,
  x: number,
  y: number,
  includeImage = true,
) {
  const params = new URLSearchParams({
    x: String(x),
    y: String(y),
    include_image: String(includeImage),
  })
  return request<RegistrationPreview>(
    `/sessions/${id}/sheets/${sheetId}/registration-preview?${params.toString()}`,
  )
}

export function setRegistrationOffset(id: string, sheetId: string, x: number, y: number) {
  return request<{
    registration: Registration | null
    registration_offset: { x: number; y: number }
  }>(`/sessions/${id}/sheets/${sheetId}/registration-offset`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ x, y }),
  })
}

export function setRegistration(id: string, sheetId: string, selected: string) {
  return request<Registration>(`/sessions/${id}/sheets/${sheetId}/registration`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selected }),
  })
}

export function setAnswer(id: string, sheetId: string, question: number, selected: string | null) {
  return request(`/sessions/${id}/sheets/${sheetId}/answers/${question}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selected }),
  })
}

export function setAnswers(id: string, sheetId: string, questions: number[], selected: string) {
  return request<{ answers: Sheet['answers'] }>(`/sessions/${id}/sheets/${sheetId}/answers/batch`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions, selected }),
  })
}

export function setSheetState(id: string, sheetId: string, state: string) {
  return request<{ sheet: Sheet; summary: Session['summary'] }>(
    `/sessions/${id}/sheets/${sheetId}/state`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    },
  )
}

export async function getPreview(
  id: string,
  sheetId: string,
  question?: number,
  choice?: string | null,
) {
  const params = new URLSearchParams()
  if (question) params.set('question', String(question))
  if (choice) params.set('choice', choice)
  const query = params.size ? `?${params.toString()}` : ''
  return request<{ image: string | null }>(`/sessions/${id}/sheets/${sheetId}/preview${query}`)
}

export function getSession(id: string) {
  return request<Session>(`/sessions/${id}`)
}

export function deleteSession(id: string) {
  return request<void>(`/sessions/${id}`, { method: 'DELETE' })
}

export function getExportUrl(id: string, format: 'json' | 'txt' = 'json') {
  return `${API}/sessions/${id}/export${format === 'txt' ? '.txt' : ''}`
}
