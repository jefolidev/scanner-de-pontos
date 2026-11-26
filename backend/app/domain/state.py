"""Pure review-state rules shared by the local API and its tests."""

from __future__ import annotations

from collections import Counter
from typing import Any


SHEET_STATES = {"pending", "checked", "later", "removed"}


def apply_manual_answer(answer: dict[str, Any], selected: str | None) -> dict[str, Any]:
    if selected is not None and selected not in {"A", "B", "C", "D", "E", "W", "Z"}:
        raise ValueError("A resposta deve ser A, B, C, D, E, W, Z ou nula.")
    result = dict(answer)
    result["manual"] = selected
    result["selected"] = selected if selected in {"A", "B", "C", "D", "E"} else None
    if selected is None:
        result["selected"] = result.get("automatic")
    result["manually_edited"] = selected is not None
    if selected == "W":
        result["status"] = "double"
    elif selected == "Z":
        result["status"] = "empty"
    elif selected is not None:
        result["status"] = "manual"
    else:
        result["status"] = result.get("automatic_status", "uncertain")
    return result


def set_sheet_state(sheet: dict[str, Any], state: str) -> dict[str, Any]:
    if state not in SHEET_STATES:
        raise ValueError(f"Estado de folha inválido: {state}")
    result = dict(sheet)
    result["state"] = state
    return result


def summarize_sheets(sheets: list[dict[str, Any]]) -> dict[str, Any]:
    active = [sheet for sheet in sheets if sheet["state"] != "removed"]
    counts = Counter(sheet["state"] for sheet in sheets)
    reasons = Counter(
        reason
        for sheet in active
        for reason in sheet.get("review_reasons", [])
        if sheet["state"] != "checked"
    )
    return {
        "loaded": len(sheets),
        "checked": counts["checked"],
        "pending": counts["pending"],
        "later": counts["later"],
        "removed": counts["removed"],
        "active": len(active),
        "review_reasons": [{"reason": key, "count": value} for key, value in reasons.most_common()],
    }
