"""Manually align paired question bands, then preview the recomposed page.

The adjustment lives only in memory. No scan, answers, or offsets are saved.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from calibrar_clique import load_reference
from diagnostico_scan import fit_for_display, fit_scan_to_reference, read_scan


def make_bands(rows_per_column: int, count: int) -> list[tuple[int, int]]:
    groups = np.array_split(np.arange(rows_per_column), count)
    return [(int(group[0]), int(group[-1])) for group in groups]


def band_description(first_row: int, last_row: int) -> str:
    return (
        f"Q{first_row + 1:02d}–{last_row + 1:02d} na esquerda + "
        f"Q{first_row + 46:02d}–{last_row + 46:02d} na direita"
    )


def band_bounds(
    origin_y: float, row_pitch: float, first_row: int, last_row: int, image_height: int
) -> tuple[int, int, int, int]:
    half_pitch = row_pitch / 2
    core_top = max(0, round(origin_y + (first_row - 0.5) * row_pitch))
    core_bottom = min(image_height, round(origin_y + (last_row + 0.5) * row_pitch))
    context = round(row_pitch * 1.5)
    view_top = max(0, core_top - context)
    view_bottom = min(image_height, core_bottom + context)
    return core_top, core_bottom, view_top, view_bottom


def render_overlay(
    reference_crop: np.ndarray,
    scan_crop: np.ndarray,
    dx: int,
    dy: int,
    title: str,
) -> np.ndarray:
    height, width = reference_crop.shape[:2]
    shifted = cv2.warpAffine(
        scan_crop,
        np.float32([[1, 0, dx], [0, 1, dy]]),
        (width, height),
        borderValue=(255, 255, 255),
    )
    overlay = cv2.addWeighted(reference_crop, 0.5, shifted, 0.5, 0)
    cv2.rectangle(overlay, (0, 0), (width, 76), (255, 255, 255), -1)
    cv2.putText(
        overlay,
        title,
        (12, 27),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.65,
        (0, 0, 0),
        2,
        cv2.LINE_AA,
    )
    cv2.putText(
        overlay,
        f"Deslocamento local: x={dx}px, y={dy}px",
        (12, 54),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.6,
        (0, 0, 0),
        2,
        cv2.LINE_AA,
    )
    return overlay


def adjust_band(
    reference_crop: np.ndarray,
    scan_crop: np.ndarray,
    band_number: int,
    band_count: int,
    description: str,
) -> tuple[int, int] | None:
    dx = 0
    dy = 0
    window = f"Faixa {band_number}/{band_count}"
    print(f"Ajuste da faixa {band_number}/{band_count}: {description}")
    print(
        "W/A/S/D move 1 px; Shift+W/A/S/D move 10 px. "
        "Backspace zera esta faixa. Enter confirma. Esc/Q cancela."
    )

    try:
        while True:
            overlay = render_overlay(
                reference_crop,
                scan_crop,
                dx,
                dy,
                f"{band_number}/{band_count}: {description}",
            )
            cv2.imshow(window, fit_for_display(overlay, max_width=1300, max_height=950))
            key = cv2.waitKeyEx(50)
            code = key & 0xFF if key >= 0 else -1
            step = 10 if code in (ord("W"), ord("A"), ord("S"), ord("D")) else 1
            if code in (ord("w"), ord("W")):
                dy -= step
            elif code in (ord("s"), ord("S")):
                dy += step
            elif code in (ord("a"), ord("A")):
                dx -= step
            elif code in (ord("d"), ord("D")):
                dx += step
            elif code in (8, 127):
                dx = 0
                dy = 0
            elif code in (13, 10, 32):
                return dx, dy
            elif code in (27, ord("q"), ord("Q")):
                return None

            try:
                if cv2.getWindowProperty(window, cv2.WND_PROP_VISIBLE) < 1:
                    return None
            except cv2.error:
                return None
    finally:
        cv2.destroyAllWindows()


def warp_by_offset(scan: np.ndarray, dx: int, dy: int) -> np.ndarray:
    return cv2.warpAffine(
        scan,
        np.float32([[1, 0, dx], [0, 1, dy]]),
        (scan.shape[1], scan.shape[0]),
        borderValue=(255, 255, 255),
    )


def compose_bands(
    scan: np.ndarray,
    bands: list[tuple[int, int]],
    core_bounds: list[tuple[int, int]],
    offsets: list[tuple[int, int]],
    feather_px: int = 24,
) -> np.ndarray:
    transformed = [warp_by_offset(scan, dx, dy) for dx, dy in offsets]
    result = transformed[0].copy()
    height = result.shape[0]
    for index, (top, bottom) in enumerate(core_bounds):
        result[top:bottom] = transformed[index][top:bottom]
    result[core_bounds[-1][1] :] = transformed[-1][core_bounds[-1][1] :]

    # Feather the seams so adjacent local shifts do not create a hard step.
    for index in range(len(core_bounds) - 1):
        boundary = core_bounds[index][1]
        start = max(0, boundary - feather_px)
        end = min(height, boundary + feather_px)
        for y in range(start, end):
            alpha = (y - start) / max(1, end - start)
            result[y] = cv2.addWeighted(
                transformed[index][y], 1 - alpha,
                transformed[index + 1][y], alpha, 0,
            )
    return result


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Abre uma janela por faixa pareada para ajuste manual e mostra "
            "a página recomposta. Não salva ajustes nem respostas."
        )
    )
    parser.add_argument("referencia", type=Path, help="Imagem/PDF em branco")
    parser.add_argument("scan", type=Path, help="PDF/imagem preenchida")
    parser.add_argument("--layout", type=Path, default=Path(__file__).with_name("layout.json"))
    parser.add_argument("--dpi", type=int, default=300, help="DPI para PDFs")
    parser.add_argument("--dx", type=int, default=0, help="Ajuste global horizontal em px")
    parser.add_argument("--dy", type=int, default=0, help="Ajuste global vertical em px")
    parser.add_argument("--blocos", type=int, choices=(3, 4), default=3)
    args = parser.parse_args()

    try:
        with args.layout.open("r", encoding="utf-8") as file:
            layout = json.load(file)
        reference = load_reference(args.referencia, args.dpi)
        bands = make_bands(layout["questions"]["rows_per_column"], args.blocos)
        question_column = layout["questions"]["columns"][0]
        origin_y = question_column["origin_a_center_px"]["y"]
        row_pitch = question_column["row_vector_px"]["y"]
        image_height = reference.shape[0]
        fitted_offsets: list[tuple[int, int]] = []
        core_bounds: list[tuple[int, int]] = []

        for first_row, last_row in bands:
            core_top, core_bottom, view_top, view_bottom = band_bounds(
                origin_y, row_pitch, first_row, last_row, image_height
            )
            core_bounds.append((core_top, core_bottom))
            fitted_offsets.append((view_top, view_bottom))

        for label, scan in read_scan(args.scan, args.dpi):
            fitted, scale, padding = fit_scan_to_reference(reference, scan)
            base = cv2.warpAffine(
                fitted,
                np.float32([[1, 0, args.dx], [0, 1, args.dy]]),
                (reference.shape[1], reference.shape[0]),
                borderValue=(255, 255, 255),
            )
            print(
                f"{label}: escala inicial={scale:.6f}, margem={padding}, "
                f"ajuste global=({args.dx},{args.dy}) px"
            )
            local_offsets: list[tuple[int, int]] = []
            cancelled = False
            for number, ((first_row, last_row), (view_top, view_bottom)) in enumerate(
                zip(bands, fitted_offsets), start=1
            ):
                description = band_description(first_row, last_row)
                offset = adjust_band(
                    reference[view_top:view_bottom],
                    base[view_top:view_bottom],
                    number,
                    len(bands),
                    description,
                )
                if offset is None:
                    cancelled = True
                    break
                local_offsets.append(offset)
                print(f"Faixa {number}: correção local selecionada={offset}px")

            if cancelled:
                print("Ajuste cancelado; resultado final não foi composto.")
                return 0

            final_scan = compose_bands(base, bands, core_bounds, local_offsets)
            final_overlay = cv2.addWeighted(reference, 0.5, final_scan, 0.5, 0)
            for index in range(1, len(bands)):
                boundary = core_bounds[index][0]
                cv2.line(
                    final_overlay,
                    (0, boundary),
                    (final_overlay.shape[1] - 1, boundary),
                    (255, 0, 255),
                    2,
                )
            print("Prévia final composta. Enter fecha; os offsets não são salvos.")
            cv2.imshow("Resultado final — faixas alinhadas", fit_for_display(final_overlay))
            cv2.waitKey(0)
            cv2.destroyAllWindows()
            print(f"Offsets locais desta sessão: {local_offsets}")
        return 0
    except (OSError, RuntimeError, ValueError, KeyError, cv2.error, json.JSONDecodeError) as error:
        print(f"Erro: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
