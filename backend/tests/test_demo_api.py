from fastapi.testclient import TestClient

from app.main import app, SESSIONS


def test_local_health_endpoint_reports_ready():
    response = TestClient(app).get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_demo_session_can_correct_review_and_export():
    client = TestClient(app)
    response = client.post("/api/sessions/demo", json={"question_count": 90, "columns": 2, "blocks": 3})
    assert response.status_code == 200
    session = response.json()
    session_id = session["id"]
    assert session["mode"] == "demo"
    assert session["summary"]["loaded"] == 4

    sheet_id = session["sheets"][0]["id"]
    detail = client.get(f"/api/sessions/{session_id}/sheets/{sheet_id}").json()
    assert detail["registration"]["selected"] == "0000001"
    matricula = client.patch(
        f"/api/sessions/{session_id}/sheets/{sheet_id}/registration",
        json={"selected": "0012345"},
    )
    assert matricula.status_code == 200
    assert matricula.json()["manually_edited"] is True
    answer = detail["answers"][0]
    changed = client.patch(
        f"/api/sessions/{session_id}/sheets/{sheet_id}/answers/1",
        json={"selected": "E" if answer["automatic"] != "E" else "D"},
    )
    assert changed.status_code == 200
    assert changed.json()["manually_edited"] is True

    client.patch(f"/api/sessions/{session_id}/sheets/{sheet_id}/state", json={"state": "checked"})
    exported = client.get(f"/api/sessions/{session_id}/export")
    assert exported.status_code == 200
    first = exported.json()["sheets"][0]["answers"][0]
    assert first["manually_edited"] is True
    assert first["automatic"] != first["selected"]
    exported_matricula = exported.json()["sheets"][0]
    assert exported_matricula["matricula_lida"] == "0012345"
    assert exported_matricula["matricula_manual"] == "0012345"
    exported_text = client.get(f"/api/sessions/{session_id}/export.txt")
    assert exported_text.status_code == 200
    assert exported_text.text.splitlines()[0].startswith("0012345")

    assert client.delete(f"/api/sessions/{session_id}").status_code == 204
    assert client.get(f"/api/sessions/{session_id}").status_code == 404
