"""Thin bridge to the existing local reader functions; no OMR logic is copied."""

from __future__ import annotations

import base64
import os
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pymupdf

PROJECT_ROOT = Path(__file__).resolve().parents[3]
READER_ROOT = Path(os.environ.get("SCITUS_READER_ROOT", PROJECT_ROOT / "scanner_core")).resolve()
if not READER_ROOT.is_dir():
    raise RuntimeError("A pasta scanner_core não foi encontrada. Configure SCITUS_READER_ROOT se ela estiver em outro local.")
if str(READER_ROOT) not in sys.path:
    sys.path.insert(0, str(READER_ROOT))

from alinhamento_blocos import band_bounds, compose_bands, make_bands  # noqa: E402
from diagnostico_scan import fit_scan_to_reference  # noqa: E402
from pontuacoes_brutas import score_questions  # noqa: E402


def render_pdf_pages(pdf_bytes: bytes, dpi: int = 300) -> list[np.ndarray]:
    scale = dpi / 72.0
    pages: list[np.ndarray] = []
    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as document:
        for page in document:
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
            rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
            pages.append(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
    if not pages:
        raise ValueError("O PDF não contém páginas.")
    return pages


def render_reference(file_bytes: bytes, filename: str, dpi: int = 300) -> np.ndarray:
    if filename.lower().endswith(".pdf"):
        return render_pdf_pages(file_bytes, dpi)[0]
    data = np.frombuffer(file_bytes, dtype=np.uint8)
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Não foi possível abrir a imagem de referência.")
    return image


def calibrated_layout(layout: dict[str, Any], points: dict[str, dict[str, float]], digits: int) -> dict[str, Any]:
    """Apply user-marked bubble centers to a copy of the base layout."""
    import copy

    result = copy.deepcopy(layout)
    get_point = lambda key: points[key]
    q01_a = get_point("q01_a")
    q01_e = get_point("q01_e")
    q45_a = get_point("q45_a")
    q46_a = get_point("q46_a")
    q90_e = get_point("q90_e")
    alternative_vector = {
        axis: (q01_e[axis] - q01_a[axis]) / 4
        for axis in ("x", "y")
    }
    q90_a = {
        axis: q90_e[axis] - 4 * alternative_vector[axis]
        for axis in ("x", "y")
    }
    first_column_vector = {
        axis: (q45_a[axis] - q01_a[axis]) / 44
        for axis in ("x", "y")
    }
    second_column_vector = {
        axis: (q90_a[axis] - q46_a[axis]) / 44
        for axis in ("x", "y")
    }
    questions = result["questions"]
    questions["columns"][0]["origin_a_center_px"] = dict(q01_a)
    questions["columns"][0]["row_vector_px"] = first_column_vector
    questions["columns"][1]["origin_a_center_px"] = dict(q46_a)
    questions["columns"][1]["row_vector_px"] = second_column_vector
    questions["alternative_vector_px"] = alternative_vector

    inscription_first = get_point("inscricao_pos1_digito0")
    inscription_last = get_point(f"inscricao_pos{digits}_digito0")
    inscription_last_digit = get_point("inscricao_pos1_digito9")
    result["inscription"]["rows"] = digits
    result["inscription"]["origin_digit0_center_px"] = dict(inscription_first)
    result["inscription"]["digit_vector_px"] = {
        axis: (inscription_last_digit[axis] - inscription_first[axis]) / 9
        for axis in ("x", "y")
    }
    result["inscription"]["row_vector_px"] = {
        axis: (inscription_last[axis] - inscription_first[axis]) / (digits - 1)
        for axis in ("x", "y")
    }

    proof_first = get_point("prova_1")
    proof_last = get_point("prova_4")
    result["proof_mark"]["origin_center_px"] = dict(proof_first)
    result["proof_mark"]["value_vector_px"] = {
        axis: (proof_last[axis] - proof_first[axis]) / 3
        for axis in ("x", "y")
    }
    result["calibration_points_px"] = {key: [value["x"], value["y"]] for key, value in points.items()}
    result["questions"]["count"] = 90
    result["reference"]["width_px"] = int(result["reference"]["width_px"])
    result["reference"]["height_px"] = int(result["reference"]["height_px"])
    return result


def reference_preview(file_bytes: bytes, filename: str) -> dict[str, Any]:
    image = render_reference(file_bytes, filename)
    return {"image": _png_data_url(image), "width": image.shape[1], "height": image.shape[0]}


def bands_for(layout: dict[str, Any], count: int) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    questions = layout["questions"]
    bands = make_bands(questions["rows_per_column"], count)
    first_column = questions["columns"][0]
    origin_y = first_column["origin_a_center_px"]["y"]
    row_pitch = first_column["row_vector_px"]["y"]
    core_bounds = [
        band_bounds(origin_y, row_pitch, first, last, layout["reference"]["height_px"] )[:2]
        for first, last in bands
    ]
    return bands, core_bounds


def _png_data_url(image: np.ndarray) -> str:
    ok, encoded = cv2.imencode(".png", image)
    if not ok:
        raise ValueError("Falha ao preparar a prévia local.")
    return "data:image/png;base64," + base64.b64encode(encoded).decode("ascii")


def _scaled_block(scan: np.ndarray, offset: dict[str, int], scale: float) -> np.ndarray:
    height, width = scan.shape[:2]
    center_x = (width - 1) / 2
    center_y = (height - 1) / 2
    matrix = np.float32([
        [scale, 0, center_x * (1 - scale) + offset["x"]],
        [0, scale, center_y * (1 - scale) + offset["y"]],
    ])
    return cv2.warpAffine(scan, matrix, (width, height), borderValue=(255, 255, 255))


def compose_scaled_bands(
    scan: np.ndarray,
    bands: list[tuple[int, int]],
    core_bounds: list[tuple[int, int]],
    offsets: list[dict[str, int]],
    scales: list[float],
    feather_px: int = 24,
) -> np.ndarray:
    transformed = [_scaled_block(scan, offset, scale) for offset, scale in zip(offsets, scales)]
    result = transformed[0].copy()
    height = result.shape[0]
    for index, (top, bottom) in enumerate(core_bounds):
        result[top:bottom] = transformed[index][top:bottom]
    result[core_bounds[-1][1]:] = transformed[-1][core_bounds[-1][1]:]
    for index in range(len(core_bounds) - 1):
        boundary = core_bounds[index][1]
        start = max(0, boundary - feather_px)
        end = min(height, boundary + feather_px)
        for y in range(start, end):
            alpha = (y - start) / max(1, end - start)
            result[y] = cv2.addWeighted(transformed[index][y], 1 - alpha, transformed[index + 1][y], alpha, 0)
    return result


def alignment_preview(
    reference: np.ndarray,
    scan: np.ndarray,
    layout: dict[str, Any],
    block_count: int,
    block_index: int,
    offsets: list[dict[str, int]],
    scales: list[float],
) -> dict[str, Any]:
    bands, core_bounds = bands_for(layout, block_count)
    first, last = bands[block_index]
    _, _, view_top, view_bottom = band_bounds(
        layout["questions"]["columns"][0]["origin_a_center_px"]["y"],
        layout["questions"]["columns"][0]["row_vector_px"]["y"],
        first, last, reference.shape[0],
    )
    fitted, base_scale, padding = fit_scan_to_reference(reference, scan)
    transformed = _scaled_block(fitted, offsets[block_index], scales[block_index])
    preview = cv2.addWeighted(reference[view_top:view_bottom], .5, transformed[view_top:view_bottom], .5, 0)
    for column in layout["questions"]["columns"]:
        start = max(first + 1, column["first_question"])
        end = min(last + (1 if column["first_question"] == 1 else 46), column["last_question"])
        if start > end:
            continue
        origin = column["origin_a_center_px"]
        row_vector = column["row_vector_px"]
        for question in range(start, end + 1):
            row = question - column["first_question"]
            for alternative in range(len(layout["questions"]["alternatives"])):
                x = int(round(origin["x"] + row * row_vector["x"] + alternative * layout["questions"]["alternative_vector_px"]["x"]))
                y = int(round(origin["y"] + row * row_vector["y"] + alternative * layout["questions"]["alternative_vector_px"]["y"]))
                if view_top <= y < view_bottom:
                    cv2.circle(preview, (x, y - view_top), 13, (34, 133, 147), 1, cv2.LINE_AA)
    cv2.rectangle(preview, (2, 2), (preview.shape[1] - 3, preview.shape[0] - 3), (190, 90, 30), 2)
    return {
        "image": _png_data_url(preview), "block_index": block_index, "block_count": block_count,
        "first_question": first + 1, "last_question": last + 1,
        "paired_first_question": first + 46, "paired_last_question": last + 46,
        "offset": offsets[block_index], "scale": scales[block_index], "base_scale": base_scale,
        "padding": {"x": padding[0], "y": padding[1]},
        "dimensions": {"width": reference.shape[1], "height": reference.shape[0]},
    }


def align_and_score(
    reference: np.ndarray,
    scan: np.ndarray,
    layout: dict[str, Any],
    block_count: int,
    offsets: list[dict[str, int]],
    scales: list[float],
) -> list[dict[str, Any]]:
    bands, core_bounds = bands_for(layout, block_count)
    fitted, _scale, _padding = fit_scan_to_reference(reference, scan)
    aligned = compose_scaled_bands(fitted, bands, core_bounds, offsets, scales)
    raw = score_questions(reference, aligned, layout)
    return [
        {
            "question": question,
            "scores": {letter: round(value, 3) for letter, value in zip(layout["questions"]["alternatives"], values)},
            "candidate": candidate, "automatic": candidate, "selected": candidate, "manual": None,
            "manually_edited": False, "status": "uncertain", "automatic_status": "uncertain",
        }
        for question, values, candidate in raw
    ]


def _registration_centers(layout: dict[str, Any]) -> list[list[tuple[int, int]]]:
    inscription = layout["inscription"]
    origin = inscription["origin_digit0_center_px"]
    digit_vector = inscription["digit_vector_px"]
    row_vector = inscription["row_vector_px"]
    return [
        [
            (
                int(round(origin["x"] + row * row_vector["x"] + digit * digit_vector["x"])),
                int(round(origin["y"] + row * row_vector["y"] + digit * digit_vector["y"])),
            )
            for digit in range(10)
        ]
        for row in range(inscription["rows"])
    ]


def _registration_box_size(layout: dict[str, Any]) -> tuple[int, int]:
    inscription = layout["inscription"]
    digit_pitch = abs(float(inscription["digit_vector_px"]["x"]))
    row_pitch = abs(float(inscription["row_vector_px"]["y"]))
    # Keep each score window inside its digit cell while using the reader's
    # existing bubble measurement as an upper bound.
    width = min(int(layout["questions"]["bubble_box_px"]["width"]), round(digit_pitch * 0.72))
    height = min(int(layout["questions"]["bubble_box_px"]["height"]), round(row_pitch * 0.72))
    return max(8, width), max(8, height)


def analyze_registration(
    reference: np.ndarray,
    aligned_scan: np.ndarray,
    layout: dict[str, Any],
    threshold: float,
) -> dict[str, Any]:
    reference_gray = cv2.cvtColor(reference, cv2.COLOR_BGR2GRAY).astype(np.float32)
    scan_gray = cv2.cvtColor(aligned_scan, cv2.COLOR_BGR2GRAY).astype(np.float32)
    darkening = reference_gray - scan_gray
    background_shift = float(np.median(darkening))
    centers = _registration_centers(layout)
    box_w, box_h = _registration_box_size(layout)
    inset_x = max(2, round(box_w * 0.14))
    inset_y = max(2, round(box_h * 0.18))
    rows = []
    rendered_digits = []
    for position, row_centers in enumerate(centers, start=1):
        scores: dict[str, float] = {}
        for digit, (center_x, center_y) in enumerate(row_centers):
            left = max(0, center_x - box_w // 2 + inset_x)
            right = min(reference.shape[1], center_x + box_w // 2 - inset_x)
            top = max(0, center_y - box_h // 2 + inset_y)
            bottom = min(reference.shape[0], center_y + box_h // 2 - inset_y)
            patch = darkening[top:bottom, left:right] - background_shift
            scores[str(digit)] = float(np.maximum(patch, 0).mean()) if patch.size else 0.0
        ordered = sorted(scores.items(), key=lambda item: item[1], reverse=True)
        best_digit, best_score = ordered[0]
        second_score = ordered[1][1]
        if best_score <= 0.1:
            status, selected = "empty", "?"
        elif second_score >= threshold:
            status, selected = "double", "?"
        elif best_score < threshold:
            status, selected = "improbable", "?"
        elif best_score <= 100:
            status, selected = "uncertain", best_digit
        else:
            status, selected = "confirmed", best_digit
        rendered_digits.append(selected)
        rows.append({
            "position": position,
            "automatic": best_digit if selected != "?" else None,
            "selected": selected,
            "status": status,
            "scores": {digit: round(value, 3) for digit, value in scores.items()},
        })
    automatic = "".join(rendered_digits)
    return {
        "automatic": automatic,
        "selected": automatic,
        "manual": None,
        "manually_edited": False,
        "status": "read" if all(row["status"] == "confirmed" for row in rows) else "needs_review",
        "rows": rows,
    }


def registration_preview(
    reference: np.ndarray,
    scan: np.ndarray,
    layout: dict[str, Any],
    block_count: int,
    offsets: list[dict[str, int]],
    scales: list[float],
    registration_offset: dict[str, int],
    threshold: float,
    include_image: bool = True,
) -> dict[str, Any]:
    bands, core_bounds = bands_for(layout, block_count)
    fitted, _base_scale, _padding = fit_scan_to_reference(reference, scan)
    aligned = compose_scaled_bands(fitted, bands, core_bounds, offsets, scales)
    matrix = np.float32([[1, 0, registration_offset["x"]], [0, 1, registration_offset["y"]]])
    shifted = cv2.warpAffine(
        aligned, matrix, (reference.shape[1], reference.shape[0]), borderValue=(255, 255, 255)
    )
    registration = analyze_registration(reference, shifted, layout, threshold)
    if not include_image:
        return {"registration": registration, "registration_offset": registration_offset}
    centers = _registration_centers(layout)
    box_w, box_h = _registration_box_size(layout)
    all_centers = [center for row in centers for center in row]
    left = max(0, min(center[0] for center in all_centers) - box_w)
    right = min(reference.shape[1], max(center[0] for center in all_centers) + box_w)
    top = max(0, min(center[1] for center in all_centers) - box_h)
    bottom = min(reference.shape[0], max(center[1] for center in all_centers) + box_h)
    reference_crop = reference[top:bottom, left:right].copy()
    scan_crop = shifted[top:bottom, left:right].copy()
    for position, row_centers in enumerate(centers, start=1):
        for digit, (center_x, center_y) in enumerate(row_centers):
            cv2.circle(reference_crop, (center_x - left, center_y - top), max(6, min(box_w, box_h) // 3), (34, 133, 147), 1, cv2.LINE_AA)
        cv2.putText(reference_crop, str(position), (2, row_centers[0][1] - top + 3), cv2.FONT_HERSHEY_SIMPLEX, 0.28, (40, 90, 110), 1, cv2.LINE_AA)
    crop = cv2.addWeighted(reference_crop, 0.5, scan_crop, 0.5, 0)
    return {
        "registration": registration,
        "registration_offset": registration_offset,
        "image": _png_data_url(crop),
        "reference_image": _png_data_url(reference_crop),
        "scan_image": _png_data_url(scan_crop),
        "crop_bounds": {"left": left, "top": top, "width": right - left, "height": bottom - top},
        "reference_dimensions": {"width": reference.shape[1], "height": reference.shape[0]},
    }


def page_preview(
    reference: np.ndarray,
    scan: np.ndarray,
    layout: dict[str, Any],
    offsets: list[dict[str, int]],
    scales: list[float],
    question: int | None = None,
    choice: str | None = None,
) -> str:
    bands, core_bounds = bands_for(layout, len(offsets))
    fitted, _scale, _padding = fit_scan_to_reference(reference, scan)
    aligned = compose_scaled_bands(fitted, bands, core_bounds, offsets, scales)
    composite = cv2.addWeighted(reference, .5, aligned, .5, 0)
    dimmed = cv2.convertScaleAbs(composite, alpha=.42, beta=0)
    if question is not None:
        column = next(item for item in layout["questions"]["columns"] if item["first_question"] <= question <= item["last_question"])
        row = question - column["first_question"]
        origin = column["origin_a_center_px"]
        vector = column["row_vector_px"]
        alt_vector = layout["questions"]["alternative_vector_px"]
        center_y = int(round(origin["y"] + row * vector["y"]))
        if choice in layout["questions"]["alternatives"]:
            alternative_index = layout["questions"]["alternatives"].index(choice)
            center_x = int(round(origin["x"] + row * vector["x"] + alternative_index * alt_vector["x"]))
            side = max(78, int(layout["questions"]["bubble_box_px"]["width"] * 2.4))
            left, top = center_x - side // 2, center_y - side // 2
            right, bottom = left + side, top + side
        else:
            left = int(round(origin["x"] + row * vector["x"] - 22))
            top = center_y - 25
            right = int(round(left + 4 * alt_vector["x"] + 44))
            bottom = center_y + 25
        x1, y1 = max(0, left), max(0, top)
        x2, y2 = min(reference.shape[1], right), min(reference.shape[0], bottom)
        dimmed[y1:y2, x1:x2] = composite[y1:y2, x1:x2]
        cv2.rectangle(dimmed, (x1, y1), (x2 - 1, y2 - 1), (22, 151, 169), 10, cv2.LINE_AA)
    return _png_data_url(dimmed)
