"""Local storage for blank answer-sheet templates only."""

from __future__ import annotations

import json
import os
import uuid
from pathlib import Path
from typing import Any


def template_directory() -> Path:
    configured = os.environ.get("SCITUS_TEMPLATE_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return Path(__file__).resolve().parents[2] / "saved-blank-templates"


def _template_path(template_id: str) -> Path:
    if not template_id or any(char not in "0123456789abcdef-" for char in template_id.lower()):
        raise ValueError("Identificador de modelo inválido.")
    return template_directory() / template_id


def list_templates() -> list[dict[str, Any]]:
    directory = template_directory()
    if not directory.exists():
        return []
    result = []
    for item in directory.iterdir():
        metadata_file = item / "model.json"
        if item.is_dir() and metadata_file.is_file():
            result.append(json.loads(metadata_file.read_text(encoding="utf-8")))
    return sorted(result, key=lambda model: model["name"].casefold())


def create_template(name: str, digits: int, filename: str, image_bytes: bytes, calibrated: bool) -> dict[str, Any]:
    if digits not in (5, 7):
        raise ValueError("A matrícula deve ter 5 ou 7 dígitos.")
    if not name.strip():
        raise ValueError("Informe um nome para o modelo.")
    if not image_bytes:
        raise ValueError("O arquivo de referência está vazio.")
    suffix = Path(filename).suffix.lower()
    if suffix not in {".png", ".jpg", ".jpeg", ".pdf"}:
        raise ValueError("Use uma referência PNG, JPG ou PDF.")
    template_id = uuid.uuid4().hex
    directory = _template_path(template_id)
    directory.mkdir(parents=True, exist_ok=False)
    reference_name = "reference" + suffix
    (directory / reference_name).write_bytes(image_bytes)
    model = {
        "id": template_id,
        "name": name.strip(),
        "registration_digits": digits,
        "reference_file": reference_name,
        "calibrated": bool(calibrated),
        "geometry_calibrated": False,
        "geometry": None,
        "calibration": {
            "block_count": 3,
            "offsets": [{"x": 0, "y": 0} for _ in range(3)],
            "scales": [1.0, 1.0, 1.0],
        } if calibrated else None,
    }
    (directory / "model.json").write_text(json.dumps(model, ensure_ascii=False, indent=2), encoding="utf-8")
    return model


def get_template(template_id: str) -> tuple[dict[str, Any], bytes]:
    directory = _template_path(template_id)
    model = json.loads((directory / "model.json").read_text(encoding="utf-8"))
    image = (directory / model["reference_file"]).read_bytes()
    return model, image


def save_calibration(template_id: str, block_count: int, offsets: list[dict[str, int]], scales: list[float]) -> dict[str, Any]:
    directory = _template_path(template_id)
    metadata_file = directory / "model.json"
    model = json.loads(metadata_file.read_text(encoding="utf-8"))
    model["calibrated"] = True
    model["calibration"] = {
        "block_count": block_count,
        "offsets": offsets,
        "scales": scales,
    }
    metadata_file.write_text(json.dumps(model, ensure_ascii=False, indent=2), encoding="utf-8")
    return model


def save_geometry(template_id: str, digits: int, points: dict[str, dict[str, float]]) -> dict[str, Any]:
    directory = _template_path(template_id)
    metadata_file = directory / "model.json"
    model = json.loads(metadata_file.read_text(encoding="utf-8"))
    if model["registration_digits"] != digits:
        raise ValueError("A calibração não corresponde à quantidade de dígitos do modelo.")
    required = {
        "q01_a", "q01_e", "q45_a", "q46_a", "q90_e",
        "inscricao_pos1_digito0", "inscricao_pos1_digito9",
        f"inscricao_pos{digits}_digito0", "prova_1", "prova_4",
    }
    if set(points) != required:
        raise ValueError("Marque os dez pontos solicitados antes de salvar a calibração.")
    model["geometry"] = {"registration_digits": digits, "points": points}
    model["geometry_calibrated"] = True
    metadata_file.write_text(json.dumps(model, ensure_ascii=False, indent=2), encoding="utf-8")
    return model
