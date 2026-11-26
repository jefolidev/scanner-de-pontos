"""Collect the ten calibration points from a blank answer-sheet reference.

The tool only prints clicked pixel coordinates; it does not save the image,
coordinates, or student data. PDF references use the first page rendered at
300 dpi by default.

Usage:
    py calibrar_clique.py referencia.pdf
    py calibrar_clique.py referencia.png --dpi 300
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import pymupdf


POINT_NAMES = [
    "q01_a",
    "q01_e",
    "q45_a",
    "q46_a",
    "q90_e",
    "inscricao_pos1_digito0",
    "inscricao_pos1_digito9",
    "inscricao_pos7_digito0",
    "prova_1",
    "prova_4",
]
WINDOW = "Calibracao — referência em branco"
WINDOW_WIDTH = 1100
WINDOW_HEIGHT = 900


def load_reference(path: Path, dpi: int) -> np.ndarray:
    if not path.is_file():
        raise FileNotFoundError(f"Referência não encontrada: {path}")
    if path.suffix.lower() == ".pdf":
        with pymupdf.open(path) as document:
            if len(document) == 0:
                raise ValueError(f"O PDF não tem páginas: {path}")
            scale = dpi / 72.0
            pixmap = document[0].get_pixmap(
                matrix=pymupdf.Matrix(scale, scale),
                colorspace=pymupdf.csRGB,
                alpha=False,
            )
            rgb = np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(
                pixmap.height, pixmap.width, 3
            )
            return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    if path.suffix.lower() not in {".bmp", ".jpeg", ".jpg", ".png", ".tif", ".tiff"}:
        raise ValueError(f"Formato não suportado: {path.suffix}")
    data = np.fromfile(str(path), dtype=np.uint8)
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError(f"Não foi possível abrir a imagem: {path}")
    return image


class ClickCollector:
    def __init__(self, image: np.ndarray) -> None:
        self.image = image
        self.height, self.width = image.shape[:2]
        self.fit_scale = min(
            WINDOW_WIDTH / self.width, WINDOW_HEIGHT / self.height
        )
        self.scale = self.fit_scale
        self.center_x = self.width / 2
        self.center_y = self.height / 2
        self.points: list[tuple[int, int]] = []

    def clamp_view(self) -> None:
        half_width = WINDOW_WIDTH / (2 * self.scale)
        half_height = WINDOW_HEIGHT / (2 * self.scale)
        if half_width * 2 >= self.width:
            self.center_x = self.width / 2
        else:
            self.center_x = min(max(self.center_x, half_width), self.width - half_width)
        if half_height * 2 >= self.height:
            self.center_y = self.height / 2
        else:
            self.center_y = min(max(self.center_y, half_height), self.height - half_height)

    def to_image_point(self, x: int, y: int) -> tuple[int, int] | None:
        image_x = round(self.center_x + (x - WINDOW_WIDTH / 2) / self.scale)
        image_y = round(self.center_y + (y - WINDOW_HEIGHT / 2) / self.scale)
        if 0 <= image_x < self.width and 0 <= image_y < self.height:
            return image_x, image_y
        return None

    def render(self) -> np.ndarray:
        offset_x = WINDOW_WIDTH / 2 - self.center_x * self.scale
        offset_y = WINDOW_HEIGHT / 2 - self.center_y * self.scale
        matrix = np.float32(
            [[self.scale, 0, offset_x], [0, self.scale, offset_y]]
        )
        view = cv2.warpAffine(
            self.image,
            matrix,
            (WINDOW_WIDTH, WINDOW_HEIGHT),
            flags=cv2.INTER_AREA,
            borderValue=(255, 255, 255),
        )
        for index, (point_x, point_y) in enumerate(self.points):
            screen_x = round((point_x - self.center_x) * self.scale + WINDOW_WIDTH / 2)
            screen_y = round((point_y - self.center_y) * self.scale + WINDOW_HEIGHT / 2)
            cv2.circle(view, (screen_x, screen_y), 7, (0, 0, 255), 2)
            cv2.putText(
                view,
                str(index + 1),
                (screen_x + 8, screen_y - 8),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.6,
                (0, 0, 255),
                2,
                cv2.LINE_AA,
            )
        if len(self.points) < len(POINT_NAMES):
            prompt = f"Clique: {len(self.points) + 1}/10 — {POINT_NAMES[len(self.points)]}"
        else:
            prompt = "10 pontos coletados — pressione Enter para imprimir coordenadas"
        cv2.rectangle(view, (0, 0), (WINDOW_WIDTH, 54), (255, 255, 255), -1)
        cv2.putText(
            view,
            prompt,
            (12, 24),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.62,
            (0, 0, 0),
            2,
            cv2.LINE_AA,
        )
        cv2.putText(
            view,
            "Roda ou +/-: zoom | WASD: mover | Backspace: desfazer | Q: sair",
            (12, 47),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (0, 0, 0),
            1,
            cv2.LINE_AA,
        )
        return view

    def on_mouse(self, event: int, x: int, y: int, flags: int, _data: object) -> None:
        if event == cv2.EVENT_LBUTTONDOWN and len(self.points) < len(POINT_NAMES):
            point = self.to_image_point(x, y)
            if point is not None:
                self.points.append(point)
                name = POINT_NAMES[len(self.points) - 1]
                print(f"{name}: x={point[0]}, y={point[1]}")
        elif event == cv2.EVENT_MOUSEWHEEL:
            old_scale = self.scale
            # OpenCV 5.x on Windows may omit cv2.getMouseWheelDelta.
            direction = (flags >> 16) & 0xFFFF
            if direction >= 0x8000:
                direction -= 0x10000
            if direction == 0:
                return
            factor = 1.25 if direction > 0 else 0.8
            new_scale = min(max(old_scale * factor, self.fit_scale), 8.0)
            anchor_x = self.center_x + (x - WINDOW_WIDTH / 2) / old_scale
            anchor_y = self.center_y + (y - WINDOW_HEIGHT / 2) / old_scale
            self.scale = new_scale
            self.center_x = anchor_x - (x - WINDOW_WIDTH / 2) / new_scale
            self.center_y = anchor_y - (y - WINDOW_HEIGHT / 2) / new_scale
            self.clamp_view()

    def collect(self) -> int:
        cv2.namedWindow(WINDOW, cv2.WINDOW_NORMAL)
        cv2.resizeWindow(WINDOW, WINDOW_WIDTH, WINDOW_HEIGHT)
        cv2.setMouseCallback(WINDOW, self.on_mouse)
        print("Clique no centro de cada bolha indicada, na ordem exibida.")
        print("Use a roda ou +/- para zoom; WASD move; Backspace desfaz o último clique.")
        try:
            while True:
                cv2.imshow(WINDOW, self.render())
                key = cv2.waitKeyEx(30)
                key_code = key & 0xFF if key >= 0 else -1
                if key_code in (ord("q"), ord("Q"), 27):
                    print("Calibração cancelada; coordenadas parciais:")
                    self.print_points()
                    return 1
                if key_code in (8, 127) and self.points:
                    removed = self.points.pop()
                    print(f"Ponto removido: {removed}")
                if key_code in (ord("+"), ord("=")):
                    self.scale = min(self.scale * 1.25, 8.0)
                elif key_code in (ord("-"), ord("_")):
                    self.scale = max(self.scale / 1.25, self.fit_scale)
                elif key_code in (ord("w"), ord("W")):
                    self.center_y -= 100 / self.scale
                elif key_code in (ord("s"), ord("S")):
                    self.center_y += 100 / self.scale
                elif key_code in (ord("a"), ord("A")):
                    self.center_x -= 100 / self.scale
                elif key_code in (ord("d"), ord("D")):
                    self.center_x += 100 / self.scale
                self.clamp_view()
                if key_code in (13, 10) and len(self.points) == len(POINT_NAMES):
                    self.print_points()
                    return 0
        finally:
            cv2.destroyAllWindows()

    def print_points(self) -> None:
        coordinates = {
            name: {"x": point[0], "y": point[1]}
            for name, point in zip(POINT_NAMES, self.points)
        }
        print(json.dumps(coordinates, ensure_ascii=False, indent=2))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Coleta localmente os 10 pontos da referência em branco."
    )
    parser.add_argument("referencia", type=Path, help="Imagem ou PDF da folha em branco")
    parser.add_argument(
        "--dpi", type=int, default=300, help="DPI para renderizar PDF (padrão: 300)"
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.dpi < 1:
        print("--dpi precisa ser maior que zero.", file=sys.stderr)
        return 2
    try:
        image = load_reference(args.referencia, args.dpi)
        print(f"Referência: {image.shape[1]}x{image.shape[0]} pixels")
        return ClickCollector(image).collect()
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Erro: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
