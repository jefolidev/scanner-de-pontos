from app.domain.state import apply_manual_answer, set_sheet_state, summarize_sheets


def test_manual_answer_is_reversible_and_keeps_automatic_value():
    original = {"question": 2, "automatic": "C", "selected": "C", "manual": None, "manually_edited": False}
    corrected = apply_manual_answer(original, "A")
    assert corrected["automatic"] == "C"
    assert corrected["selected"] == "A"
    assert corrected["manually_edited"] is True
    reverted = apply_manual_answer(corrected, None)
    assert reverted["selected"] == "C"
    assert reverted["manually_edited"] is False


def test_manual_w_and_z_become_double_and_empty_and_can_be_reverted():
    original = {
        "question": 4,
        "automatic": "B",
        "selected": "B",
        "manual": None,
        "automatic_status": "confirmed",
    }

    annulled = apply_manual_answer(original, "W")
    assert annulled["manual"] == "W"
    assert annulled["selected"] is None
    assert annulled["status"] == "double"
    assert annulled["manually_edited"] is True

    blank = apply_manual_answer(original, "Z")
    assert blank["manual"] == "Z"
    assert blank["status"] == "empty"
    assert blank["manually_edited"] is True
    assert apply_manual_answer(annulled, None)["selected"] == "B"


def test_summary_counts_removed_and_review_reasons():
    sheets = [
        {"state": "checked", "review_reasons": ["Questão vazia"]},
        {"state": "pending", "review_reasons": ["Questão vazia", "Leitura ambígua"]},
        {"state": "later", "review_reasons": ["QR não reconhecido"]},
        {"state": "removed", "review_reasons": ["Leitura ambígua"]},
    ]
    result = summarize_sheets(sheets)
    assert result["loaded"] == 4
    assert result["checked"] == result["pending"] == result["later"] == result["removed"] == 1
    assert result["active"] == 3
    assert result["review_reasons"] == [
        {"reason": "Questão vazia", "count": 1},
        {"reason": "Leitura ambígua", "count": 1},
        {"reason": "QR não reconhecido", "count": 1},
    ]


def test_sheet_state_rejects_unknown_value():
    try:
        set_sheet_state({"state": "pending"}, "done")
    except ValueError as error:
        assert "inválido" in str(error)
    else:
        raise AssertionError("Estado inválido deveria ser rejeitado")
