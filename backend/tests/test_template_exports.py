from app.infrastructure import template_store


def test_blank_template_is_saved_and_calibration_reused(tmp_path, monkeypatch):
    monkeypatch.setenv("SCITUS_TEMPLATE_DIR", str(tmp_path))
    model = template_store.create_template("Gabarito teste", 7, "blank.png", b"blank-only-image", True)

    stored_model, stored_reference = template_store.get_template(model["id"])
    assert stored_reference == b"blank-only-image"
    assert stored_model["name"] == "Gabarito teste"
    assert stored_model["registration_digits"] == 7
    assert stored_model["calibrated"] is True

    updated = template_store.save_calibration(
        model["id"],
        3,
        [{"x": 2, "y": -4}, {"x": 1, "y": 3}, {"x": 0, "y": 5}],
        [1.0, 1.01, 0.99],
    )
    assert updated["calibration"]["offsets"][0] == {"x": 2, "y": -4}
    assert template_store.list_templates()[0]["id"] == model["id"]


def test_blank_template_geometry_points_are_persisted(tmp_path, monkeypatch):
    monkeypatch.setenv("SCITUS_TEMPLATE_DIR", str(tmp_path))
    model = template_store.create_template("Folha 7 dígitos", 7, "blank.png", b"blank", False)
    points = {
        "q01_a": {"x": 156, "y": 779},
        "q01_e": {"x": 454, "y": 776},
        "q45_a": {"x": 152, "y": 3361},
        "q46_a": {"x": 602, "y": 780},
        "q90_e": {"x": 895, "y": 3360},
        "inscricao_pos1_digito0": {"x": 233, "y": 286},
        "inscricao_pos1_digito9": {"x": 899, "y": 291},
        "inscricao_pos7_digito0": {"x": 229, "y": 577},
        "prova_1": {"x": 307, "y": 627},
        "prova_4": {"x": 529, "y": 631},
    }

    updated = template_store.save_geometry(model["id"], 7, points)

    assert updated["geometry_calibrated"] is True
    assert updated["geometry"]["points"] == points
    assert template_store.list_templates()[0]["geometry"]["points"] == points


def test_txt_export_uses_active_questions_and_zero_matricula():
    from fastapi.testclient import TestClient

    from app.main import app

    test_client = TestClient(app)
    response = test_client.post(
        "/api/sessions/demo",
        json={"question_count": 2, "blocks": 3, "registration_digits": 5},
    )
    assert response.status_code == 200
    session = response.json()
    sheet_id = session["sheets"][0]["id"]
    annulled = test_client.patch(
        f"/api/sessions/{session['id']}/sheets/{sheet_id}/answers/1",
        json={"selected": "W"},
    )
    blank = test_client.patch(
        f"/api/sessions/{session['id']}/sheets/{sheet_id}/answers/2",
        json={"selected": "Z"},
    )
    assert annulled.json()["status"] == "double"
    assert blank.json()["status"] == "empty"
    text = test_client.get(f"/api/sessions/{session['id']}/export.txt")
    assert text.status_code == 200
    lines = text.text.splitlines()
    assert len(lines) == len(session["sheets"])
    assert all(len(line) == 7 for line in lines)
    assert all(line.startswith(f"{str(index).zfill(5)}") for index, line in enumerate(lines, start=1))
    assert lines[0] == "00001WZ"

    payload = test_client.get(f"/api/sessions/{session['id']}/export").json()
    assert payload["batch"]["registration_digits"] == 5
    assert all(len(sheet["answers"]) == 2 for sheet in payload["sheets"])
    assert all(answer["state"] != "not_applicable" for sheet in payload["sheets"] for answer in sheet["answers"])
    assert payload["sheets"][0]["answers"][0]["manual"] == "W"
    assert payload["sheets"][0]["answers"][1]["manual"] == "Z"


def test_batch_answer_action_marks_selected_questions_together():
    from fastapi.testclient import TestClient

    from app.main import app

    test_client = TestClient(app)
    session = test_client.post(
        "/api/sessions/demo",
        json={"question_count": 3, "blocks": 3, "registration_digits": 7},
    ).json()
    sheet_id = session["sheets"][0]["id"]

    annulled = test_client.patch(
        f"/api/sessions/{session['id']}/sheets/{sheet_id}/answers/batch",
        json={"questions": [1, 2], "selected": "W"},
    )
    assert annulled.status_code == 200
    assert [answer["status"] for answer in annulled.json()["answers"]] == ["double", "double"]

    blank = test_client.patch(
        f"/api/sessions/{session['id']}/sheets/{sheet_id}/answers/batch",
        json={"questions": [2, 3], "selected": "Z"},
    )
    assert blank.status_code == 200
    assert [answer["manual"] for answer in blank.json()["answers"]] == ["Z", "Z"]

    text = test_client.get(f"/api/sessions/{session['id']}/export.txt").text.splitlines()[0]
    assert text.endswith("WZZ")
