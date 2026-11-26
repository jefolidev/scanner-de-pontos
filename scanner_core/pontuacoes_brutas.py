"""Locally align the page in bands and print exploratory A-E bubble scores.

This pilot does not apply classification thresholds and does not save results.
The highest-scoring alternative is a candidate only, not a validated answer.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from alinhamento_blocos import (
    adjust_band,
    band_bounds,
    band_description,
    compose_bands,
    make_bands,
)
from calibrar_clique import load_reference
from diagnostico_scan import fit_for_display, fit_scan_to_reference, read_scan


def align_page_interactively(
    reference: np.ndarray,
    scan: np.ndarray,
    layout: dict,
    block_count: int,
    global_dx: int,
    global_dy: int,
) -> tuple[np.ndarray, list[tuple[int, int]]] | None:
    fitted, scale, padding = fit_scan_to_reference(reference, scan)
    base = cv2.warpAffine(
        fitted,
        np.float32([[1, 0, global_dx], [0, 1, global_dy]]),
        (reference.shape[1], reference.shape[0]),
        borderValue=(255, 255, 255),
    )
    print(
        f"Pré-alinhamento: escala={scale:.6f}, margem={padding}, "
        f"deslocamento global=({global_dx},{global_dy}) px"
    )

    bands = make_bands(layout["questions"]["rows_per_column"], block_count)
    column = layout["questions"]["columns"][0]
    origin_y = column["origin_a_center_px"]["y"]
    row_pitch = column["row_vector_px"]["y"]
    core_bounds: list[tuple[int, int]] = []
    local_offsets: list[tuple[int, int]] = []

    for band_number, (first_row, last_row) in enumerate(bands, start=1):
        core_top, core_bottom, view_top, view_bottom = band_bounds(
            origin_y, row_pitch, first_row, last_row, reference.shape[0]
        )
        core_bounds.append((core_top, core_bottom))
        offset = adjust_band(
            reference[view_top:view_bottom],
            base[view_top:view_bottom],
            band_number,
            block_count,
            band_description(first_row, last_row),
        )
        if offset is None:
            return None
        local_offsets.append(offset)

    aligned = compose_bands(base, bands, core_bounds, local_offsets)
    return aligned, local_offsets


def confirm_composite(reference: np.ndarray, aligned: np.ndarray) -> bool:
    overlay = cv2.addWeighted(reference, 0.5, aligned, 0.5, 0)
    window = "Resultado final — Enter confirma, Esc/Q cancela"
    cv2.imshow(window, fit_for_display(overlay))
    print("Confira a página recomposta. Enter/Space calcula pontuações; Esc/Q cancela.")
    try:
        while True:
            key = cv2.waitKeyEx(50)
            code = key & 0xFF if key >= 0 else -1
            if code in (13, 10, 32):
                return True
            if code in (27, ord("q"), ord("Q")):
                return False
            try:
                if cv2.getWindowProperty(window, cv2.WND_PROP_VISIBLE) < 1:
                    return False
            except cv2.error:
                return False
    finally:
        cv2.destroyAllWindows()


def score_questions(
    reference: np.ndarray, aligned_scan: np.ndarray, layout: dict
) -> list[tuple[int, list[float], str]]:
    reference_gray = cv2.cvtColor(reference, cv2.COLOR_BGR2GRAY).astype(np.float32)
    scan_gray = cv2.cvtColor(aligned_scan, cv2.COLOR_BGR2GRAY).astype(np.float32)
    darkening = reference_gray - scan_gray
    background_shift = float(np.median(darkening))

    question_layout = layout["questions"]
    box_w = int(question_layout["bubble_box_px"]["width"])
    box_h = int(question_layout["bubble_box_px"]["height"])
    inset_x = max(3, round(box_w * 0.14))
    inset_y = max(3, round(box_h * 0.18))
    alt = question_layout["alternative_vector_px"]
    alternatives = question_layout["alternatives"]
    results: list[tuple[int, list[float], str]] = []

    for column in question_layout["columns"]:
        row_vector = column["row_vector_px"]
        origin = column["origin_a_center_px"]
        for question in range(column["first_question"], column["last_question"] + 1):
            row = question - column["first_question"]
            scores: list[float] = []
            for alternative_index, _alternative in enumerate(alternatives):
                x = round(origin["x"] + row * row_vector["x"] + alternative_index * alt["x"])
                y = round(origin["y"] + row * row_vector["y"] + alternative_index * alt["y"])
                left = max(0, x - box_w // 2 + inset_x)
                right = min(reference.shape[1], x + box_w // 2 - inset_x)
                top = max(0, y - box_h // 2 + inset_y)
                bottom = min(reference.shape[0], y + box_h // 2 - inset_y)
                patch = darkening[top:bottom, left:right] - background_shift
                scores.append(float(np.maximum(patch, 0).mean()))
            candidate = alternatives[int(np.argmax(scores))]
            results.append((question, scores, candidate))
    return results


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Abre janelas para alinhar cada faixa, mostra a página recomposta "
            "e imprime pontuações brutas A-E sem salvar dados."
        )
    )
    parser.add_argument("referencia", type=Path, help="Imagem/PDF em branco")
    parser.add_argument("scan", type=Path, help="PDF/imagem preenchida")
    parser.add_argument(
        "--layout", type=Path, default=Path(__file__).with_name("layout.json")
    )
    parser.add_argument("--dpi", type=int, default=300, help="DPI para PDFs")
    parser.add_argument("--dx", type=int, default=0, help="Ajuste global horizontal em px")
    parser.add_argument("--dy", type=int, default=0, help="Ajuste global vertical em px")
    parser.add_argument("--blocos", type=int, choices=(3, 4), default=3)
    args = parser.parse_args()

    try:
        with args.layout.open("r", encoding="utf-8") as file:
            layout = json.load(file)
        reference = load_reference(args.referencia, args.dpi)
        for label, scan in read_scan(args.scan, args.dpi):
            alignment = align_page_interactively(
                reference, scan, layout, args.blocos, args.dx, args.dy
            )
            if alignment is None:
                print("Alinhamento cancelado; nenhuma pontuação foi calculada.")
                return 0
            aligned, offsets = alignment
            if not confirm_composite(reference, aligned):
                print("Prévia rejeitada/cancelada; nenhuma pontuação foi calculada.")
                return 0

            print(f"Faixas usadas: {offsets}")
            print("Pontuações brutas de escurecimento (maior alternativa é candidata):")
            for question, values, candidate in score_questions(reference, aligned, layout):
                rendered = " ".join(
                    f"{letter}={score:.1f}"
                    for letter, score in zip(layout["questions"]["alternatives"], values)
                )
                print(f"Q{question:02d}: {rendered} | candidata={candidate}")
            print(
                "Candidatas exploratórias apenas: ainda não há limiar para "
                "vazia, marcada, dupla ou ambígua. Nada foi salvo."
            )
        return 0
    except (OSError, RuntimeError, ValueError, KeyError, cv2.error, json.JSONDecodeError) as error:
        print(f"Erro: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
