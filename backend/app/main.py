from __future__ import annotations

import json
import os
import secrets
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from app.domain.state import apply_manual_answer, set_sheet_state, summarize_sheets
from app.infrastructure.demo_source import make_demo_sheets
from app.infrastructure.reader_adapter import alignment_preview, align_and_score, analyze_registration, calibrated_layout, page_preview, reference_preview, registration_preview, render_pdf_pages, render_reference
from app.infrastructure.template_store import create_template, get_template, list_templates, save_calibration, save_geometry

PROJECT_ROOT = Path(__file__).resolve().parents[2]
READER_ROOT = Path(os.environ.get("SCITUS_READER_ROOT", PROJECT_ROOT / "scanner_core")).resolve()
LAYOUT_PATH = READER_ROOT / "layout.json"
with LAYOUT_PATH.open("r", encoding="utf-8") as handle:
    CALIBRATED_LAYOUT = json.load(handle)

app = FastAPI(title="Scitus · revisão local de gabaritos", version="0.2.0", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://tauri.localhost",
        "tauri://localhost",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)

SESSIONS: dict[str, dict[str, Any]] = {}
REGISTRATION_MARK_THRESHOLD = 65


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


class DemoRequest(BaseModel):
    question_count: int = Field(default=90, ge=1, le=90)
    blocks: int = Field(default=3, ge=3, le=4)
    read_qr: bool = False
    registration_digits: Literal[5, 7] = 7


class CalibrationRequest(BaseModel):
    x: int = Field(ge=-500, le=500)
    y: int = Field(ge=-500, le=500)
    scale: float = Field(default=1.0, ge=0.8, le=1.2)


class CorrectionRequest(BaseModel):
    selected: str | None = None


class BatchCorrectionRequest(BaseModel):
    questions: list[int] = Field(min_length=1, max_length=90)
    selected: Literal["A", "B", "C", "D", "E", "W", "Z"]


class RegistrationRequest(BaseModel):
    selected: str = Field(pattern=r"^\d{5,7}$")


class RegistrationOffsetRequest(BaseModel):
    x: int = Field(ge=-600, le=600)
    y: int = Field(ge=-600, le=600)


class StateRequest(BaseModel):
    state: str


class TemplateCalibrationRequest(BaseModel):
    block_count: int = Field(ge=3, le=4)
    offsets: list[dict[str, int]]
    scales: list[float]


class GeometryPoint(BaseModel):
    x: float = Field(ge=0)
    y: float = Field(ge=0)


class TemplateGeometryRequest(BaseModel):
    points: dict[str, GeometryPoint]


def _session(session_id: str) -> dict[str, Any]:
    value = SESSIONS.get(session_id)
    if value is None:
        raise HTTPException(status_code=404, detail="Sessão não encontrada ou já encerrada.")
    return value


def _public(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": session["id"],
        "mode": session["mode"],
        "question_count": session["question_count"],
        "columns": 2,
        "blocks": session["blocks"],
        "read_qr": session["read_qr"],
        "qr_notice": session.get("qr_notice"),
        "template_id": session.get("template_id"),
        "template_name": session.get("template_name"),
        "registration_digits": session["registration_digits"],
        "layout_calibrated": session["layout_calibrated"],
        "threshold_improbable": session["threshold_improbable"],
        "threshold_confident": 100,
        "summary": summarize_sheets(session["sheets"]),
        "sheets": [{key: sheet[key] for key in ("id", "page_number", "display_name", "student", "state", "review_reasons", "qr_status", "source")} for sheet in session["sheets"]],
        "alignment_complete": session["alignment_complete"],
    }


def _template_model(name: str, digits: int, filename: str, image_bytes: bytes) -> dict[str, Any]:
    render_reference(image_bytes, filename)
    # Known 7-digit question geometry does not mean this specific reference/scan pair
    # already has reusable X/Y and scale adjustments.
    return create_template(name, digits, filename, image_bytes, False)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "local", "reader": "ready"}


@app.get("/api/templates")
def get_templates() -> list[dict[str, Any]]:
    return list_templates()


@app.get("/api/templates/{template_id}/reference")
def get_template_reference(template_id: str) -> dict[str, Any]:
    try:
        model, image_bytes = get_template(template_id)
        return reference_preview(image_bytes, model["reference_file"])
    except (OSError, ValueError, KeyError) as error:
        raise HTTPException(status_code=404, detail="Referência do modelo não encontrada.") from error


@app.post("/api/templates")
async def post_template(
    name: str = Form(...),
    registration_digits: int = Form(...),
    reference: UploadFile = File(...),
) -> dict[str, Any]:
    try:
        image_bytes = await reference.read()
        return _template_model(name, registration_digits, reference.filename or "reference.png", image_bytes)
    except (OSError, ValueError, KeyError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.put("/api/templates/{template_id}/calibration")
def put_template_calibration(template_id: str, request: TemplateCalibrationRequest) -> dict[str, Any]:
    if len(request.offsets) != request.block_count or len(request.scales) != request.block_count:
        raise HTTPException(status_code=422, detail="A calibração precisa ter um ajuste por bloco.")
    try:
        return save_calibration(template_id, request.block_count, request.offsets, request.scales)
    except (OSError, ValueError, KeyError) as error:
        raise HTTPException(status_code=404, detail="Modelo salvo não encontrado.") from error


@app.put("/api/templates/{template_id}/geometry")
def put_template_geometry(template_id: str, request: TemplateGeometryRequest) -> dict[str, Any]:
    try:
        model, image_bytes = get_template(template_id)
        image = render_reference(image_bytes, model["reference_file"])
        if (image.shape[1], image.shape[0]) != (946, 3425):
            raise ValueError("A referência precisa ter 946 × 3425 px a 300 dpi para usar a geometria atual.")
        points = {key: value.model_dump() for key, value in request.points.items()}
        for point in points.values():
            if point["x"] >= image.shape[1] or point["y"] >= image.shape[0]:
                raise ValueError("Um ponto marcado está fora da referência.")
        return save_geometry(template_id, model["registration_digits"], points)
    except (OSError, ValueError, KeyError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.post("/api/sessions/demo")
def create_demo(request: DemoRequest) -> dict[str, Any]:
    session_id = secrets.token_urlsafe(12)
    sheets = make_demo_sheets(request.question_count)
    for index, sheet in enumerate(sheets, start=1):
        registration = str(index).zfill(request.registration_digits)
        sheet["registration"] = {
            "automatic": registration,
            "selected": registration,
            "manual": None,
            "manually_edited": False,
            "status": "read",
            "rows": [],
        }
    if request.read_qr:
        for sheet in sheets:
            sheet["qr_status"] = "unmatched"
            sheet["review_reasons"].append("QR não reconhecido")
    for sheet in sheets:
        for answer in sheet["answers"]:
            if answer["question"] > request.question_count:
                answer.update({"automatic": None, "selected": None, "status": "not_applicable", "automatic_status": "not_applicable", "scores": None})
    session = {
        "id": session_id, "mode": "demo", "question_count": request.question_count,
        "blocks": request.blocks, "read_qr": request.read_qr,
        "registration_digits": request.registration_digits, "template_id": None, "template_name": "Demonstração",
        "layout_calibrated": request.registration_digits == 7, "threshold_improbable": 80,
        "sheets": sheets, "alignment_complete": False,
        "registration_offsets": [{"x": 0, "y": 0} for _ in sheets],
        "offsets": [[{"x": 0, "y": 0} for _ in range(request.blocks)] for _ in sheets],
        "scales": [[1.0 for _ in range(request.blocks)] for _ in sheets],
        "qr_notice": "Modo de demonstração: nenhum QR real é lido; dados fictícios são usados." if request.read_qr else None,
    }
    if request.registration_digits == 5:
        session["qr_notice"] = "O modelo de 5 dígitos não tem calibração conhecida; a leitura pode falhar."
    SESSIONS[session_id] = session
    return _public(session)


@app.post("/api/sessions")
async def create_real_session(
    scan_pdf: UploadFile = File(...),
    template_id: str = Form(...),
    question_count: int = Form(90),
    blocks: int = Form(3),
    read_qr: bool = Form(False),
    threshold_improbable: float = Form(80),
    calibration_only: bool = Form(False),
) -> dict[str, Any]:
    if not 1 <= question_count <= 90:
        raise HTTPException(status_code=422, detail="Informe de 1 a 90 questões.")
    if blocks not in (3, 4):
        raise HTTPException(status_code=422, detail="Escolha 3 ou 4 blocos.")
    if not 0 <= threshold_improbable < 100:
        raise HTTPException(status_code=422, detail="O limiar improvável deve ser menor que 100.")
    try:
        template, reference_bytes = get_template(template_id)
        scans = render_pdf_pages(await scan_pdf.read())
        reference_image = render_reference(reference_bytes, template["reference_file"])
    except Exception as error:
        raise HTTPException(status_code=422, detail="Não foi possível abrir o PDF ou o modelo salvo.") from error
    layout = json.loads(json.dumps(CALIBRATED_LAYOUT))
    layout["reference"] = {**layout["reference"], "width_px": reference_image.shape[1], "height_px": reference_image.shape[0]}
    if (reference_image.shape[1], reference_image.shape[0]) != (946, 3425):
        raise HTTPException(status_code=422, detail="A referência precisa ter 946 × 3425 px a 300 dpi para usar a geometria atual.")
    if template.get("geometry_calibrated") and template.get("geometry"):
        layout = calibrated_layout(layout, template["geometry"]["points"], template["registration_digits"])
    calibration = template.get("calibration") or {}
    default_blocks = calibration.get("block_count", blocks)
    default_offsets = calibration.get("offsets", [{"x": 0, "y": 0} for _ in range(default_blocks)])
    default_scales = calibration.get("scales", [1.0 for _ in range(default_blocks)])
    if default_blocks != blocks:
        default_offsets = [{"x": 0, "y": 0} for _ in range(blocks)]
        default_scales = [1.0 for _ in range(blocks)]
    initial_offsets = [{"x": int(item["x"]), "y": int(item["y"])} for item in default_offsets]
    initial_scales = [float(value) for value in default_scales]
    session_id = secrets.token_urlsafe(12)
    sheets = [{
        "id": f"page-{index + 1}", "page_number": index + 1,
        "display_name": f"Página {index + 1:02d}", "student": None,
        "state": "pending", "answers": [], "review_reasons": [],
        "qr_status": "pending" if read_qr else "disabled", "source": "reader",
    } for index in range(len(scans))]
    session = {
        "id": session_id, "mode": "reader", "question_count": question_count,
        "blocks": blocks, "read_qr": read_qr, "template_id": template_id,
        "template_name": template["name"], "registration_digits": template["registration_digits"],
        "layout_calibrated": bool(template.get("geometry_calibrated")), "threshold_improbable": threshold_improbable,
        "sheets": sheets, "scans": scans, "reference": reference_image, "layout": layout,
        "offsets": [[dict(item) for item in initial_offsets] for _ in scans],
        "scales": [list(initial_scales) for _ in scans],
        "registration_offsets": [{"x": 0, "y": 0} for _ in scans],
        "alignment_complete": False, "calibration_only": calibration_only,
        "qr_notice": "O leitor de QR ainda não está conectado; as folhas não recebem identidade." if read_qr else None,
    }
    if template["registration_digits"] == 5 or not template["calibrated"]:
        session["qr_notice"] = "Este modelo ainda não está calibrado; a leitura pode falhar."
    SESSIONS[session_id] = session
    return _public(session)


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str) -> dict[str, Any]:
    return _public(_session(session_id))


@app.delete("/api/sessions/{session_id}", status_code=204)
def delete_session(session_id: str) -> Response:
    _session(session_id)
    del SESSIONS[session_id]
    return Response(status_code=204)


@app.get("/api/sessions/{session_id}/sheets/{sheet_id}")
def get_sheet(session_id: str, sheet_id: str) -> dict[str, Any]:
    session = _session(session_id)
    sheet = next((item for item in session["sheets"] if item["id"] == sheet_id), None)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    index = session["sheets"].index(sheet)
    registration_offsets = session.get("registration_offsets", [])
    registration_offset = registration_offsets[index] if index < len(registration_offsets) else {"x": 0, "y": 0}
    return {**sheet, "registration_offset": registration_offset, "summary": summarize_sheets(session["sheets"])}


@app.get("/api/sessions/{session_id}/alignment/{page_index}/{block_index}")
def get_alignment(
    session_id: str,
    page_index: int,
    block_index: int,
    x: int | None = None,
    y: int | None = None,
    scale: float | None = None,
) -> dict[str, Any]:
    session = _session(session_id)
    if not 0 <= page_index < len(session["sheets"]) or not 0 <= block_index < session["blocks"]:
        raise HTTPException(status_code=404, detail="Página ou bloco não encontrado.")
    if session["mode"] == "demo":
        from alinhamento_blocos import make_bands
        first, last = make_bands(45, session["blocks"])[block_index]
        return {"block_index": block_index, "block_count": session["blocks"], "first_question": first + 1, "last_question": last + 1, "paired_first_question": first + 46, "paired_last_question": last + 46, "offset": {"x": x or 0, "y": y or 0}, "scale": scale or 1.0, "image": None, "demo": True}
    offsets = [dict(item) for item in session["offsets"][page_index]]
    scales = list(session["scales"][page_index])
    if x is not None:
        offsets[block_index]["x"] = x
    if y is not None:
        offsets[block_index]["y"] = y
    if scale is not None:
        scales[block_index] = scale
    return alignment_preview(session["reference"], session["scans"][page_index], session["layout"], session["blocks"], block_index, offsets, scales)


@app.put("/api/sessions/{session_id}/alignment/{page_index}/{block_index}")
def save_alignment(session_id: str, page_index: int, block_index: int, request: CalibrationRequest) -> dict[str, Any]:
    session = _session(session_id)
    if not 0 <= page_index < len(session["sheets"]) or not 0 <= block_index < session["blocks"]:
        raise HTTPException(status_code=404, detail="Página ou bloco não encontrado.")
    session["offsets"][page_index][block_index] = {"x": request.x, "y": request.y}
    session["scales"][page_index][block_index] = request.scale
    return {"saved": True, "session_only": True, "offset": {"x": request.x, "y": request.y}, "scale": request.scale}


@app.post("/api/sessions/{session_id}/alignment/complete")
def complete_alignment(session_id: str) -> dict[str, Any]:
    session = _session(session_id)
    if session["mode"] == "reader" and session.get("calibration_only"):
        template_id = session.get("template_id")
        if template_id and session["offsets"]:
            try:
                save_calibration(template_id, session["blocks"], session["offsets"][0], session["scales"][0])
            except (OSError, ValueError, KeyError) as error:
                raise HTTPException(status_code=500, detail="Não foi possível salvar a calibração do modelo.") from error
        del SESSIONS[session_id]
        return {"complete": True, "calibration_saved": bool(template_id)}
    if session["mode"] == "reader":
        for index, (sheet, scan) in enumerate(zip(session["sheets"], session["scans"])):
            answers = align_and_score(session["reference"], scan, session["layout"], session["blocks"], session["offsets"][index], session["scales"][index])
            for answer in answers:
                if answer["question"] > session["question_count"]:
                    answer.update({"automatic": None, "selected": None, "status": "not_applicable", "automatic_status": "not_applicable", "scores": None})
                    continue
                values = sorted(answer["scores"].values(), reverse=True)
                if len(values) > 1 and values[1] >= session["threshold_improbable"]:
                    status = "double"
                    answer["selected"] = None
                elif values[0] <= 0.1:
                    status = "empty"
                    answer["selected"] = None
                elif values[0] < session["threshold_improbable"]:
                    status = "improbable"
                elif values[0] <= 100:
                    status = "uncertain"
                else:
                    status = "confirmed"
                answer["status"] = status
                answer["automatic_status"] = status
            sheet["answers"] = answers
            registration_offset = session["registration_offsets"][index]
            registration_result = registration_preview(
                session["reference"], scan, session["layout"], session["blocks"],
                session["offsets"][index], session["scales"][index], registration_offset,
                REGISTRATION_MARK_THRESHOLD, include_image=False,
            )
            sheet["registration"] = registration_result["registration"]
            sheet["registration_offset"] = registration_offset
            reason_labels = {"empty": "Questão vazia", "double": "Marcação dupla", "improbable": "Marcação improvável", "uncertain": "Leitura incerta"}
            reasons = {answer["status"] for answer in answers if answer["status"] in reason_labels}
            sheet["review_reasons"] = [reason_labels[status] for status in sorted(reasons)]
            if sheet["registration"]["status"] == "needs_review":
                sheet["review_reasons"].append("Matrícula precisa de conferência")
        template_id = session.get("template_id")
        if template_id and session["offsets"]:
            try:
                first_offsets = session["offsets"][0]
                save_calibration(template_id, session["blocks"], first_offsets, session["scales"][0])
            except (OSError, ValueError, KeyError):
                pass
    session["alignment_complete"] = True
    return {"complete": True, "summary": summarize_sheets(session["sheets"])}


@app.get("/api/sessions/{session_id}/sheets/{sheet_id}/preview")
def get_preview(
    session_id: str,
    sheet_id: str,
    question: int | None = None,
    choice: str | None = None,
) -> dict[str, str | None]:
    session = _session(session_id)
    index = next((i for i, sheet in enumerate(session["sheets"]) if sheet["id"] == sheet_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    if session["mode"] == "demo":
        return {"image": None}
    if question is not None and not 1 <= question <= session["question_count"]:
        raise HTTPException(status_code=422, detail="Questão fora do intervalo desta folha.")
    return {"image": page_preview(
        session["reference"], session["scans"][index], session["layout"],
        session["offsets"][index], session["scales"][index], question, choice,
    )}


@app.get("/api/sessions/{session_id}/sheets/{sheet_id}/registration-preview")
def get_registration_preview(
    session_id: str,
    sheet_id: str,
    x: int | None = None,
    y: int | None = None,
    include_image: bool = True,
) -> dict[str, Any]:
    session = _session(session_id)
    index = next((i for i, sheet in enumerate(session["sheets"]) if sheet["id"] == sheet_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    offset = dict(session["registration_offsets"][index])
    if x is not None:
        offset["x"] = x
    if y is not None:
        offset["y"] = y
    if session["mode"] == "demo":
        return {"image": None, "registration": session["sheets"][index].get("registration"), "registration_offset": offset}
    if any(not -600 <= value <= 600 for value in offset.values()):
        raise HTTPException(status_code=422, detail="O ajuste X/Y deve estar entre −600 e 600 px.")
    return registration_preview(
        session["reference"], session["scans"][index], session["layout"], session["blocks"],
        session["offsets"][index], session["scales"][index], offset,
        REGISTRATION_MARK_THRESHOLD, include_image=include_image,
    )


@app.put("/api/sessions/{session_id}/sheets/{sheet_id}/registration-offset")
def update_registration_offset(
    session_id: str,
    sheet_id: str,
    request: RegistrationOffsetRequest,
) -> dict[str, Any]:
    session = _session(session_id)
    index = next((i for i, sheet in enumerate(session["sheets"]) if sheet["id"] == sheet_id), None)
    if index is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    offset = {"x": request.x, "y": request.y}
    if session["mode"] == "demo":
        session["registration_offsets"][index] = offset
        return {"registration": session["sheets"][index].get("registration"), "registration_offset": offset}
    result = registration_preview(
        session["reference"], session["scans"][index], session["layout"], session["blocks"],
        session["offsets"][index], session["scales"][index], offset,
        REGISTRATION_MARK_THRESHOLD, include_image=False,
    )
    session["registration_offsets"][index] = offset
    session["sheets"][index]["registration_offset"] = offset
    sheet = session["sheets"][index]
    registration = result["registration"]
    previous = sheet.get("registration") or {}
    if previous.get("manually_edited") and previous.get("manual"):
        registration.update({
            "selected": previous["manual"], "manual": previous["manual"],
            "manually_edited": True, "status": "manual",
        })
        for row_index, digit in enumerate(previous["manual"]):
            if row_index < len(registration.get("rows", [])):
                registration["rows"][row_index].update({"selected": digit, "status": "manual"})
    sheet["registration"] = registration
    review_label = "Matrícula precisa de conferência"
    if registration["status"] == "needs_review":
        if review_label not in sheet["review_reasons"]:
            sheet["review_reasons"].append(review_label)
    else:
        sheet["review_reasons"] = [reason for reason in sheet["review_reasons"] if reason != review_label]
    result["registration"] = registration
    return result


@app.patch("/api/sessions/{session_id}/sheets/{sheet_id}/registration")
def update_registration(
    session_id: str,
    sheet_id: str,
    request: RegistrationRequest,
) -> dict[str, Any]:
    session = _session(session_id)
    sheet = next((item for item in session["sheets"] if item["id"] == sheet_id), None)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    if len(request.selected) != session["registration_digits"]:
        raise HTTPException(status_code=422, detail=f"Informe exatamente {session['registration_digits']} dígitos.")
    registration = sheet.get("registration") or {
        "automatic": "?" * session["registration_digits"],
        "rows": [],
    }
    registration.update({"selected": request.selected, "manual": request.selected, "manually_edited": True, "status": "manual"})
    for index, digit in enumerate(request.selected):
        if index < len(registration.get("rows", [])):
            registration["rows"][index].update({"selected": digit, "status": "manual"})
    sheet["registration"] = registration
    sheet["review_reasons"] = [reason for reason in sheet.get("review_reasons", []) if reason != "Matrícula precisa de conferência"]
    return registration


@app.patch("/api/sessions/{session_id}/sheets/{sheet_id}/answers/{question:int}")
def update_answer(session_id: str, sheet_id: str, question: int, request: CorrectionRequest) -> dict[str, Any]:
    session = _session(session_id)
    sheet = next((item for item in session["sheets"] if item["id"] == sheet_id), None)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    if not 1 <= question <= session["question_count"]:
        raise HTTPException(status_code=422, detail="Questão fora do intervalo desta folha.")
    answer = next((item for item in sheet["answers"] if item["question"] == question), None)
    if answer is None or answer.get("status") == "not_applicable":
        raise HTTPException(status_code=409, detail="Esta questão não se aplica a este modelo.")
    try:
        updated = apply_manual_answer(answer, request.selected)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    answer.update(updated)
    return answer


@app.patch("/api/sessions/{session_id}/sheets/{sheet_id}/answers/batch")
def update_answers_batch(
    session_id: str,
    sheet_id: str,
    request: BatchCorrectionRequest,
) -> dict[str, Any]:
    session = _session(session_id)
    sheet = next((item for item in session["sheets"] if item["id"] == sheet_id), None)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    questions = list(dict.fromkeys(request.questions))
    if any(not 1 <= question <= session["question_count"] for question in questions):
        raise HTTPException(status_code=422, detail="Uma questão selecionada está fora do intervalo ativo.")
    answer_by_question = {item["question"]: item for item in sheet["answers"]}
    answers = [answer_by_question.get(question) for question in questions]
    if any(answer is None or answer.get("status") == "not_applicable" for answer in answers):
        raise HTTPException(status_code=409, detail="Uma questão selecionada não se aplica a este modelo.")
    try:
        updated_answers = [apply_manual_answer(answer, request.selected) for answer in answers]
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    for answer, updated in zip(answers, updated_answers):
        answer.update(updated)
    return {"answers": updated_answers}


@app.patch("/api/sessions/{session_id}/sheets/{sheet_id}/state")
def update_sheet_state(session_id: str, sheet_id: str, request: StateRequest) -> dict[str, Any]:
    session = _session(session_id)
    sheet = next((item for item in session["sheets"] if item["id"] == sheet_id), None)
    if sheet is None:
        raise HTTPException(status_code=404, detail="Folha não encontrada.")
    try:
        sheet.update(set_sheet_state(sheet, request.state))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {"sheet": sheet, "summary": summarize_sheets(session["sheets"])}


def _matricula(sheet: dict[str, Any], digits: int) -> str:
    detected = str((sheet.get("registration") or {}).get("selected") or "")
    if len(detected) == digits and detected.isdigit():
        return detected
    raw = (sheet.get("student") or {}).get("inscription") or ""
    return str(raw).zfill(digits) if raw else "0" * digits


def _export_payload(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "format": "scitus-gabarito-revisao-v2",
        "batch": {
            "session_id": session["id"], "mode": session["mode"],
            "question_count": session["question_count"], "columns": 2,
            "registration_digits": session["registration_digits"],
            "template_id": session.get("template_id"), "template_name": session.get("template_name"),
        },
        "sheets": [{
            "page_number": sheet["page_number"], "matricula": _matricula(sheet, session["registration_digits"]),
            "matricula_lida": (sheet.get("registration") or {}).get("selected"),
            "matricula_automatica": (sheet.get("registration") or {}).get("automatic"),
            "matricula_manual": (sheet.get("registration") or {}).get("manual"),
            "matricula_alterada_manual": (sheet.get("registration") or {}).get("manually_edited", False),
            "matricula_status": (sheet.get("registration") or {}).get("status", "not_read"),
            "matricula_posicoes": (sheet.get("registration") or {}).get("rows", []),
            "status": sheet["state"], "qr_status": sheet["qr_status"],
            "answers": [{
                "question": answer["question"], "automatic": answer.get("automatic"),
                "selected": answer.get("selected"), "manual": answer.get("manual"),
                "state": answer.get("status"), "manually_edited": answer.get("manually_edited", False),
                "scores": answer.get("scores"),
            } for answer in sheet["answers"] if answer.get("status") != "not_applicable"],
        } for sheet in session["sheets"]],
    }


@app.get("/api/sessions/{session_id}/export")
def export_session(session_id: str) -> JSONResponse:
    session = _session(session_id)
    return JSONResponse(_export_payload(session), headers={"Content-Disposition": "attachment; filename=revisao-gabaritos.json"})


@app.get("/api/sessions/{session_id}/export.txt")
def export_text(session_id: str) -> Response:
    session = _session(session_id)
    digits = session["registration_digits"]
    lines = []
    for sheet in session["sheets"]:
        matricula = _matricula(sheet, digits)
        answers = []
        for answer in sheet["answers"]:
            if answer.get("status") == "not_applicable":
                continue
            if answer.get("status") == "double":
                value = "W"
            elif answer.get("status") == "empty":
                value = "Z"
            else:
                value = answer.get("selected") or answer.get("automatic") or "Z"
            answers.append(value)
        lines.append(matricula + "".join(answers))
    return Response("\n".join(lines) + ("\n" if lines else ""), media_type="text/plain; charset=utf-8", headers={"Content-Disposition": "attachment; filename=revisao-gabaritos.txt"})
