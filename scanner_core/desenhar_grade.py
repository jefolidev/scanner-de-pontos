"""Draw the calibrated answer-bubble grid over a blank reference locally."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from calibrar_clique import load_reference


def draw_grid(reference: np.ndarray, layout: dict) -> np.ndarray:
    expected = layout["reference"]
    if reference.shape[1] != expected["width_px"] or reference.shape[0] != expected["height_px"]:
        raise ValueError(
            "A referência não tem as dimensões usadas na calibração: "
            f"esperado {expected['width_px']}x{expected['height_px']}, "
            f"recebido {reference.shape[1]}x{reference.shape[0]}. "
            "Não redimensione a referência; recalibre se o arquivo mudou."
        )

    result = reference.copy()
    question_layout = layout["questions"]
    box_w = int(question_layout["bubble_box_px"]["width"])
    box_h = int(question_layout["bubble_box_px"]["height"])
    alt = question_layout["alternative_vector_px"]
    alternatives = question_layout["alternatives"]
    anchors = {1: "Q01 A", 45: "Q45 A", 46: "Q46 A", 90: "Q90 E"}

    for column in question_layout["columns"]:
        row_vector = column["row_vector_px"]
        origin = column["origin_a_center_px"]
        for question in range(column["first_question"], column["last_question"] + 1):
            row = question - column["first_question"]
            for alternative_index, alternative in enumerate(alternatives):
                x = origin["x"] + row * row_vector["x"] + alternative_index * alt["x"]
                y = origin["y"] + row * row_vector["y"] + alternative_index * alt["y"]
                left = round(x - box_w / 2)
                top = round(y - box_h / 2)
                right = round(x + box_w / 2)
                bottom = round(y + box_h / 2)
                color = (255, 0, 255) if question in anchors and alternative == anchors[question][-1] else (0, 160, 0)
                cv2.rectangle(result, (left, top), (right, bottom), color, 2)
                if question in anchors and alternative == anchors[question][-1]:
                    cv2.drawMarker(
                        result,
                        (round(x), round(y)),
                        (255, 0, 255),
                        cv2.MARKER_CROSS,
                        20,
                        2,
                    )
                    cv2.putText(
                        result,
                        anchors[question],
                        (left, max(18, top - 7)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.55,
                        (255, 0, 255),
                        2,
                        cv2.LINE_AA,
                    )
    return result


def fit_for_display(image: np.ndarray, max_width: int = 1300, max_height: int = 950):
    height, width = image.shape[:2]
    scale = min(max_width / width, max_height / height, 1.0)
    if scale >= 1:
        return image
    return cv2.resize(
        image,
        (round(width * scale), round(height * scale)),
        interpolation=cv2.INTER_AREA,
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Desenha os retângulos das respostas na referência em branco."
    )
    parser.add_argument("referencia", type=Path, help="Imagem ou PDF original em branco")
    parser.add_argument(
        "--layout",
        type=Path,
        default=Path(__file__).with_name("layout.json"),
        help="Arquivo JSON de geometria (padrão: layout.json ao lado do script)",
    )
    parser.add_argument(
        "--saida",
        type=Path,
        default=Path(__file__).with_name("grade_debug.png"),
        help="PNG local de conferência (padrão: grade_debug.png ao lado do script)",
    )
    parser.add_argument("--dpi", type=int, default=300, help="DPI para PDF (padrão: 300)")
    args = parser.parse_args()

    try:
        with args.layout.open("r", encoding="utf-8") as file:
            layout = json.load(file)
        reference = load_reference(args.referencia, args.dpi)
        result = draw_grid(reference, layout)
        if not cv2.imwrite(str(args.saida), result):
            raise OSError(f"Não foi possível salvar a prévia: {args.saida}")
        print(f"Prévia em resolução original salva em: {args.saida.resolve()}")
        print("Verifique Q01 A, Q45 A, Q46 A e Q90 E sobre as bolhas impressas.")
        cv2.imshow("Grade de conferência — folha em branco", fit_for_display(result))
        cv2.waitKey(0)
        cv2.destroyAllWindows()
        return 0
    except (OSError, RuntimeError, ValueError, json.JSONDecodeError) as error:
        print(f"Erro: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
