"""Local preview for checking scan alignment against a blank answer sheet.

This first diagnostic does not read bubbles, classify answers, read QR codes,
or write student data/results. It renders each source page and opens an
overlay with the supplied reference so a person can inspect registration.

Dependencies: opencv-python, numpy, pymupdf

Example:
    python diagnostico_scan.py referencia.png lote.pdf
    python diagnostico_scan.py referencia.png pagina1.jpg pagina2.png
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Iterable

import cv2
import numpy as np
import pymupdf as fitz


SUPPORTED_IMAGES = {".bmp", ".jpeg", ".jpg", ".png", ".tif", ".tiff"}


def read_image(path: Path) -> np.ndarray:
    """Read an image path, including paths with non-ASCII characters."""
    data = np.fromfile(str(path), dtype=np.uint8)
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"Não foi possível abrir a imagem: {path}")
    return image


def render_pdf(path: Path, dpi: int) -> Iterable[tuple[str, np.ndarray]]:
    """Yield PDF pages rendered at the requested scan resolution."""
    scale = dpi / 72.0
    with fitz.open(path) as document:
        for page_number, page in enumerate(document, start=1):
            pixmap = page.get_pixmap(
                matrix=fitz.Matrix(scale, scale),
                colorspace=fitz.csRGB,
                alpha=False,
            )
            rgb = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(
                pixmap.height, pixmap.width, 3
            )
            yield f"{path.name} — página {page_number}", cv2.cvtColor(
                rgb, cv2.COLOR_RGB2BGR
            )


def read_scan(path: Path, dpi: int) -> Iterable[tuple[str, np.ndarray]]:
    if not path.is_file():
        raise FileNotFoundError(f"Arquivo não encontrado: {path}")
    if path.suffix.lower() == ".pdf":
        yield from render_pdf(path, dpi)
    elif path.suffix.lower() in SUPPORTED_IMAGES:
        yield path.name, read_image(path)
    else:
        raise ValueError(f"Formato não suportado: {path.suffix} ({path})")


def read_reference(path: Path, dpi: int) -> np.ndarray:
    """Read an image reference or render the first page of a reference PDF."""
    if not path.is_file():
        raise FileNotFoundError(f"Referência não encontrada: {path}")
    if path.suffix.lower() == ".pdf":
        first_page = next(iter(render_pdf(path, dpi)), None)
        if first_page is None:
            raise ValueError(f"O PDF de referência não tem páginas: {path}")
        return first_page[1]
    if path.suffix.lower() in SUPPORTED_IMAGES:
        return read_image(path)
    raise ValueError(f"Formato de referência não suportado: {path.suffix} ({path})")


def align_scan(
    reference: np.ndarray, scan: np.ndarray
) -> dict[str, float | int]:
    """Estimate scan-to-reference homography with ORB and return diagnostics.

    Bubble grids are repetitive, so ORB matches and RANSAC are only a preview
    aid here. The inlier statistics and overlay must be reviewed visually;
    this function does not declare a page valid or infer answer coordinates.
    """
    reference_gray = cv2.cvtColor(reference, cv2.COLOR_BGR2GRAY)
    scan_gray = cv2.cvtColor(scan, cv2.COLOR_BGR2GRAY)

    detector = cv2.ORB_create(nfeatures=8000)
    reference_points, reference_descriptors = detector.detectAndCompute(
        reference_gray, None
    )
    scan_points, scan_descriptors = detector.detectAndCompute(scan_gray, None)

    if reference_descriptors is None or scan_descriptors is None:
        raise ValueError("ORB não encontrou descritores suficientes nas imagens.")

    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    pairs = matcher.knnMatch(reference_descriptors, scan_descriptors, k=2)
    matches = [
        first
        for pair in pairs
        if len(pair) == 2
        for first, second in [pair]
        if first.distance < 0.75 * second.distance
    ]

    if len(matches) < 4:
        raise ValueError(
            f"Poucas correspondências ORB para calcular homografia ({len(matches)})."
        )

    ref_xy = np.float32(
        [reference_points[match.queryIdx].pt for match in matches]
    ).reshape(-1, 1, 2)
    scan_xy = np.float32(
        [scan_points[match.trainIdx].pt for match in matches]
    ).reshape(-1, 1, 2)
    ref_to_scan, inlier_mask = cv2.findHomography(
        ref_xy, scan_xy, cv2.RANSAC, 4.0
    )
    if ref_to_scan is None or inlier_mask is None:
        raise ValueError("RANSAC não encontrou uma homografia utilizável.")

    mask = inlier_mask.ravel().astype(bool)
    if not mask.any():
        raise ValueError("RANSAC retornou zero correspondências consistentes.")

    projected_scan_xy = cv2.perspectiveTransform(ref_xy, ref_to_scan)
    errors = np.linalg.norm(
        projected_scan_xy.reshape(-1, 2) - scan_xy.reshape(-1, 2), axis=1
    )
    inlier_errors = errors[mask]
    metrics: dict[str, float | int] = {
        "matches": len(matches),
        "inliers": int(mask.sum()),
        "inlier_ratio": float(mask.mean()),
        "median_reprojection_error_px": float(np.median(inlier_errors)),
    }

    return metrics


def fit_for_display(image: np.ndarray, max_width: int = 1500, max_height: int = 950):
    height, width = image.shape[:2]
    factor = min(max_width / width, max_height / height, 1.0)
    if factor == 1.0:
        return image
    return cv2.resize(
        image,
        (round(width * factor), round(height * factor)),
        interpolation=cv2.INTER_AREA,
    )


def fit_scan_to_reference(
    reference: np.ndarray, scan: np.ndarray
) -> tuple[np.ndarray, float, tuple[int, int]]:
    """Scale a scan uniformly to fit the reference canvas for visual preview."""
    target_height, target_width = reference.shape[:2]
    scan_height, scan_width = scan.shape[:2]
    scale = min(target_width / scan_width, target_height / scan_height)
    fitted_width = max(1, round(scan_width * scale))
    fitted_height = max(1, round(scan_height * scale))
    interpolation = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
    fitted = cv2.resize(
        scan, (fitted_width, fitted_height), interpolation=interpolation
    )

    x = (target_width - fitted_width) // 2
    y = (target_height - fitted_height) // 2
    canvas = np.full_like(reference, 255)
    canvas[y : y + fitted_height, x : x + fitted_width] = fitted
    return canvas, scale, (x, y)


def inspect_page(reference: np.ndarray, label: str, scan: np.ndarray) -> None:
    try:
        metrics = align_scan(reference, scan)
        print(
            f"{label}: correspondências ORB={metrics['matches']}, "
            f"inliers={metrics['inliers']}, "
            f"fração_inliers={metrics['inlier_ratio']:.3f}, "
            f"erro_mediano_px={metrics['median_reprojection_error_px']:.2f}"
        )
        if metrics["inliers"] < 20 or metrics["inlier_ratio"] < 0.05:
            print(
                "AVISO: ORB não sustenta um alinhamento confiável; "
                "a sobreposição começa sem ajuste automático."
            )
    except (ValueError, np.linalg.LinAlgError) as error:
        print(f"{label}: ORB não conseguiu alinhar ({error}).")

    fitted_scan, scale, initial_offset = fit_scan_to_reference(reference, scan)
    if reference.shape[:2] != scan.shape[:2]:
        print(
            f"Prévia: scan {scan.shape[1]}x{scan.shape[0]}, referência "
            f"{reference.shape[1]}x{reference.shape[0]}; aplicado ajuste "
            f"proporcional de escala {scale:.5f}, sem deformar a proporção."
        )
        print(
            "Esse ajuste é só para visualização. Não use essa prévia para "
            "fixar coordenadas de leitura."
        )

    print(
        "Ajuste manual: w/a/s/d move o scan 1 px; W/A/S/D move 10 px. "
        "Enter ou espaço avança; Esc ou q encerra."
    )

    reference_window = "Referência em branco"
    overlay_window = f"Sobreposição ajustável — {label}"
    cv2.imshow(reference_window, fit_for_display(reference))
    dx = 0
    dy = 0
    while True:
        matrix = np.float32([[1, 0, dx], [0, 1, dy]])
        shifted_scan = cv2.warpAffine(
            fitted_scan,
            matrix,
            (reference.shape[1], reference.shape[0]),
            borderValue=(255, 255, 255),
        )
        overlay = cv2.addWeighted(reference, 0.5, shifted_scan, 0.5, 0)
        cv2.putText(
            overlay,
            f"Deslocamento do scan: x={dx}px, y={dy}px",
            (20, 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (0, 0, 0),
            2,
            cv2.LINE_AA,
        )
        cv2.imshow(overlay_window, fit_for_display(overlay))

        key = cv2.waitKeyEx(50)
        key_code = key & 0xFF if key >= 0 else -1
        step = 10 if key_code in (ord("W"), ord("A"), ord("S"), ord("D")) else 1
        if key_code in (ord("w"), ord("W")):
            dy -= step
        elif key_code in (ord("s"), ord("S")):
            dy += step
        elif key_code in (ord("a"), ord("A")):
            dx -= step
        elif key_code in (ord("d"), ord("D")):
            dx += step
        elif key_code in (13, 10, 32):
            print(
                f"Ajuste visual escolhido: x={dx}px, y={dy}px; "
                f"escala={scale:.5f}, margem inicial={initial_offset}px "
                "(não foi salvo)."
            )
            break
        elif key_code in (27, ord("q"), ord("Q")):
            raise StopIteration

        try:
            still_open = (
                cv2.getWindowProperty(reference_window, cv2.WND_PROP_VISIBLE) >= 1
                and cv2.getWindowProperty(overlay_window, cv2.WND_PROP_VISIBLE) >= 1
            )
        except cv2.error:
            still_open = False
        if not still_open:
            break

    cv2.destroyAllWindows()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Pré-visualiza o alinhamento ORB entre uma folha escaneada "
            "e a referência em branco. Não lê respostas nem salva resultados."
        )
    )
    parser.add_argument(
        "referencia",
        type=Path,
        help="Imagem ou PDF de referência em branco (PDF: usa a primeira página)",
    )
    parser.add_argument(
        "scans", nargs="*", type=Path, help="PDFs ou imagens escaneadas para conferir"
    )
    parser.add_argument(
        "--desenhar_grade",
        action="store_true",
        help="Desenha as 450 caixas de resposta na referência e salva grade_debug.png",
    )
    parser.add_argument(
        "--dpi",
        type=int,
        default=300,
        help="Resolução para renderizar PDFs (padrão: 300 dpi)",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.dpi < 1:
        print("--dpi precisa ser maior que zero.", file=sys.stderr)
        return 2
    if not args.referencia.is_file():
        print(f"Referência não encontrada: {args.referencia}", file=sys.stderr)
        return 2
    if not args.desenhar_grade and not args.scans:
        print("Informe um scan ou use --desenhar_grade.", file=sys.stderr)
        return 2

    try:
        reference = read_reference(args.referencia, args.dpi)
        if args.desenhar_grade:
            from desenhar_grade import draw_grid

            layout_path = Path(__file__).with_name("layout.json")
            with layout_path.open("r", encoding="utf-8") as file:
                layout = json.load(file)
            grade = draw_grid(reference, layout)
            output_path = Path(__file__).with_name("grade_debug.png")
            if not cv2.imwrite(str(output_path), grade):
                raise OSError(f"Não foi possível salvar a prévia: {output_path}")
            print(f"Prévia em resolução original salva em: {output_path.resolve()}")
            print("Confira os retângulos nas questões 01, 45, 46 e 90.")
            cv2.imshow("Grade de conferência — folha em branco", fit_for_display(grade))
            cv2.waitKey(0)
            cv2.destroyAllWindows()
            return 0
        for scan_path in args.scans:
            for label, scan in read_scan(scan_path, args.dpi):
                try:
                    inspect_page(reference, label, scan)
                except StopIteration:
                    cv2.destroyAllWindows()
                    return 0
                except (ValueError, np.linalg.LinAlgError) as error:
                    print(f"{label}: alinhamento não calculado: {error}")
        cv2.destroyAllWindows()
        return 0
    except (OSError, RuntimeError, ValueError) as error:
        cv2.destroyAllWindows()
        print(f"Erro: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
