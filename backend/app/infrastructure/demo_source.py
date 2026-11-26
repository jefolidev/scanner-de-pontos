"""Deterministic, entirely fictional pages for UI and integration checks."""

from __future__ import annotations

import hashlib


NAMES = ["Aluna demonstração 01", "Aluno demonstração 02", "Aluna demonstração 03", "Aluno demonstração 04"]


def make_demo_sheets(question_count: int = 90) -> list[dict]:
    sheets = []
    for index, name in enumerate(NAMES):
        answers = []
        for question in range(1, 91):
            digest = hashlib.sha256(f"scitus-demo-{index}-{question}".encode()).digest()
            automatic = "ABCDE"[digest[0] % 5]
            score_base = float(68 + digest[1] % 64)
            scores = {letter: round(score_base - alternative * (4 + digest[2] % 9), 1) for alternative, letter in enumerate("ABCDE")}
            status = "confirmed"
            if question in ({8, 31} if index == 0 else set()):
                automatic, status = None, "empty"
            elif question in ({14} if index == 1 else set()):
                automatic, status = None, "double"
            elif question in ({42, 73} if index == 2 else set()):
                status = "uncertain"
            elif question in ({18} if index == 3 else set()):
                status = "improbable"
            answers.append({
                "question": question, "automatic": automatic, "manual": None,
                "selected": automatic, "manually_edited": False, "status": status,
                "automatic_status": status, "scores": scores, "candidate": automatic,
            })
        for answer in answers:
            if answer["question"] > question_count:
                answer.update({"automatic": None, "selected": None, "status": "not_applicable", "automatic_status": "not_applicable", "scores": None})
        reasons = []
        for status, label in (("empty", "Questão vazia"), ("double", "Marcação dupla"), ("uncertain", "Leitura incerta"), ("improbable", "Marcação improvável")):
            if any(answer["status"] == status for answer in answers):
                reasons.append(label)
        sheets.append({
            "id": f"demo-page-{index + 1}", "page_number": index + 1,
            "display_name": name, "student": None, "state": "pending",
            "answers": answers, "review_reasons": reasons, "qr_status": "disabled", "source": "demo",
        })
    return sheets
