from app.infrastructure.reader_adapter import calibrated_layout


def test_calibrated_layout_derives_question_and_grid_vectors():
    base = {
        "reference": {"width_px": 946, "height_px": 3425},
        "questions": {
            "count": 90,
            "columns": [
                {"origin_a_center_px": {"x": 0, "y": 0}, "row_vector_px": {"x": 0, "y": 0}},
                {"origin_a_center_px": {"x": 0, "y": 0}, "row_vector_px": {"x": 0, "y": 0}},
            ],
            "alternative_vector_px": {"x": 0, "y": 0},
        },
        "inscription": {
            "rows": 7,
            "origin_digit0_center_px": {"x": 0, "y": 0},
            "digit_vector_px": {"x": 0, "y": 0},
            "row_vector_px": {"x": 0, "y": 0},
        },
        "proof_mark": {
            "origin_center_px": {"x": 0, "y": 0},
            "value_vector_px": {"x": 0, "y": 0},
        },
    }
    points = {
        "q01_a": {"x": 100, "y": 100},
        "q01_e": {"x": 500, "y": 100},
        "q45_a": {"x": 100, "y": 2300},
        "q46_a": {"x": 600, "y": 100},
        "q90_e": {"x": 1000, "y": 2300},
        "inscricao_pos1_digito0": {"x": 10, "y": 20},
        "inscricao_pos1_digito9": {"x": 100, "y": 20},
        "inscricao_pos7_digito0": {"x": 10, "y": 80},
        "prova_1": {"x": 200, "y": 40},
        "prova_4": {"x": 260, "y": 40},
    }

    result = calibrated_layout(base, points, 7)

    assert result["questions"]["alternative_vector_px"] == {"x": 100, "y": 0}
    assert result["questions"]["columns"][0]["row_vector_px"] == {"x": 0, "y": 50}
    assert result["questions"]["columns"][1]["row_vector_px"] == {"x": 0, "y": 50}
    assert result["inscription"]["digit_vector_px"] == {"x": 10, "y": 0}
    assert result["inscription"]["row_vector_px"] == {"x": 0, "y": 10}
    assert result["proof_mark"]["value_vector_px"] == {"x": 20, "y": 0}
    assert base["questions"]["columns"][0]["origin_a_center_px"] == {"x": 0, "y": 0}
