import cv2
import numpy as np

from app.infrastructure.reader_adapter import analyze_registration


def test_registration_reads_digits_and_flags_empty_and_double_rows():
    reference = np.full((100, 200, 3), 255, dtype=np.uint8)
    scan = reference.copy()
    layout = {
        "inscription": {
            "rows": 3,
            "origin_digit0_center_px": {"x": 20, "y": 20},
            "digit_vector_px": {"x": 18, "y": 0},
            "row_vector_px": {"x": 0, "y": 24},
        },
        "questions": {"bubble_box_px": {"width": 16, "height": 16}},
    }
    cv2.circle(scan, (20, 20), 5, (0, 0, 0), -1)
    cv2.circle(scan, (38, 44), 5, (0, 0, 0), -1)
    cv2.circle(scan, (74, 44), 5, (0, 0, 0), -1)

    result = analyze_registration(reference, scan, layout, threshold=80)

    assert result["automatic"] == "0??"
    assert result["rows"][0]["status"] == "confirmed"
    assert result["rows"][1]["status"] == "double"
    assert result["rows"][2]["status"] == "empty"
    assert result["status"] == "needs_review"


def test_registration_threshold_65_accepts_weak_mark_as_uncertain():
    reference = np.full((100, 200, 3), 255, dtype=np.uint8)
    scan = reference.copy()
    layout = {
        "inscription": {
            "rows": 1,
            "origin_digit0_center_px": {"x": 20, "y": 20},
            "digit_vector_px": {"x": 18, "y": 0},
            "row_vector_px": {"x": 0, "y": 24},
        },
        "questions": {"bubble_box_px": {"width": 16, "height": 16}},
    }
    cv2.rectangle(scan, (14, 15), (25, 24), (185, 185, 185), -1)

    at_65 = analyze_registration(reference, scan, layout, threshold=65)
    at_80 = analyze_registration(reference, scan, layout, threshold=80)

    assert at_65["rows"][0]["scores"]["0"] == 70
    assert at_65["rows"][0]["status"] == "uncertain"
    assert at_80["rows"][0]["status"] == "improbable"
