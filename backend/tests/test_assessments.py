"""Study plan + auto-graded tests.

Attempts are written to a throwaway SQLite database and log file, so running the suite on the
server never pollutes the real test history in data/.
"""
from __future__ import annotations

import json
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app import assessments
from backend.app.content import store
from backend.app.db import Base, get_db
from backend.app.main import app
from backend.app.routers import assessments as assessments_router


@pytest.fixture(scope="module")
def client(tmp_path_factory, monkeypatch_module):
    tmp = tmp_path_factory.mktemp("assess")
    engine = create_engine(f"sqlite:///{tmp / 'test.db'}", connect_args={"check_same_thread": False})
    from backend.app import models  # noqa: F401  (register tables)

    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    monkeypatch_module.setattr(assessments_router, "engine", engine)
    monkeypatch_module.setattr(assessments, "results_log_path", lambda: tmp / "results.jsonl")
    monkeypatch_module.setattr(assessments_router, "results_log_path", lambda: tmp / "results.jsonl")
    app.dependency_overrides[get_db] = _db
    with TestClient(app) as c:
        c.tmp = tmp
        yield c
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture(scope="module")
def monkeypatch_module():
    mp = pytest.MonkeyPatch()
    yield mp
    mp.undo()


def _perfect_answers(test_id: str) -> dict:
    test = store.tests[test_id]
    out = {}
    for q in test.questions:
        out[q.id] = list(range(len(q.lines))) if q.type == "order" else q.answer
    return out


def test_python_course_and_tests_load():
    store.load()
    assert store.errors == []
    tech = store.techs["python"]
    assert [w.id for w in tech.course][:2] == ["week-1", "week-2"]
    week1 = tech.course[0]
    assert len(week1.days) == 7
    assert week1.tests == ["py-w1-t1", "py-w1-t2", "py-w1-t3"]
    for tid in week1.tests:
        assert len(store.tests[tid].questions) == 15


def test_predict_output_answers_match_real_python():
    """Every `check: output` question: the correct option must be the code's exact stdout."""
    import yaml

    raw = yaml.safe_load((store.techs["python"].path / "tests" / "week-1.yaml").read_text(encoding="utf-8"))
    checked = 0
    for test in raw:
        for q in test["questions"]:
            if q.get("check") != "output":
                continue
            proc = subprocess.run(
                [sys.executable, "-I", "-c", q["code"]], capture_output=True, text=True, timeout=30
            )
            assert proc.stdout.rstrip("\n") == q["options"][q["answer"]], f"{test['id']}/{q['id']}"
            checked += 1
    assert checked >= 30


def test_public_test_hides_answers(client):
    data = client.get("/api/tests/py-w1-t1").json()
    assert data["title"].startswith("Test 1")
    assert len(data["questions"]) == 15
    blob = json.dumps(data)
    assert '"answer"' not in blob and '"explain"' not in blob
    order = next(q for q in data["questions"] if q["type"] == "order")
    ids = [p["id"] for p in order["pieces"]]
    assert sorted(ids) == list(range(len(ids)))
    assert ids[: order["needed"]] != list(range(order["needed"]))  # never pre-solved
    assert client.get("/api/tests/nope").status_code == 404


def test_grading_logging_and_unlock(client):
    course = client.get("/api/tech/python/course").json()
    week1, week2 = course["weeks"][0], course["weeks"][1]
    assert week1["unlocked"] and not week1["complete"]
    assert week2["unlocked"] is False

    # a blank attempt fails and is logged with every question wrong
    blank = client.post("/api/tests/py-w1-t1/attempts", json={"answers": {}, "duration_s": 5}).json()
    assert blank["score"] == 0 and blank["passed"] is False
    assert all(not r["correct"] for r in blank["results"])

    # perfect answers pass all three tests and unlock week 2
    for tid in ("py-w1-t1", "py-w1-t2", "py-w1-t3"):
        res = client.post(f"/api/tests/{tid}/attempts", json={"answers": _perfect_answers(tid), "duration_s": 600}).json()
        assert res["percent"] == 100 and res["passed"] is True, tid
        assert all(r["explain"] for r in res["results"])

    course = client.get("/api/tech/python/course").json()
    week1, week2 = course["weeks"][0], course["weeks"][1]
    assert week1["complete"] and week1["testsPassed"] == 3
    assert week2["unlocked"] is True
    t1 = next(t for t in week1["tests"] if t["id"] == "py-w1-t1")
    assert t1["attempts"] == 2 and t1["best"] == 100

    lines = (client.tmp / "results.jsonl").read_text(encoding="utf-8").strip().splitlines()
    assert len(lines) == 4
    first = json.loads(lines[0])
    assert first["test"] == "py-w1-t1" and first["percent"] == 0 and len(first["wrong"]) == 15

    attempts = client.get("/api/tests/attempts?tech=python").json()
    assert len(attempts) == 4 and attempts[0]["percent"] == 100
    detail = client.get(f"/api/tests/attempts/{attempts[-1]['id']}").json()
    assert len(detail["results"]) == 15

    report = client.get("/api/tests/report?tech=python").text
    assert "Week 1" in report and "py-w1-t1" not in report  # titles, not ids, in the summary
    assert "best 100%" in report


def test_partial_and_order_grading():
    test = store.tests["py-w1-t1"]
    answers = _perfect_answers("py-w1-t1")
    order_q = next(q for q in test.questions if q.type == "order")
    multi_q = next(q for q in test.questions if q.type == "multi")
    answers[order_q.id] = list(reversed(answers[order_q.id]))       # wrong order
    answers[multi_q.id] = multi_q.answer[:-1]                         # incomplete selection
    graded = assessments.grade(test, answers)
    assert graded["score"] == 13 and graded["percent"] == 87 and graded["passed"] is True
    # a distractor in place of a real line is wrong
    answers = _perfect_answers("py-w1-t1")
    answers[order_q.id] = answers[order_q.id][:-1] + [len(order_q.lines)]
    assert assessments.is_correct(order_q, answers[order_q.id]) is False


def test_chapter_carries_week_context(client):
    chapter = client.get("/api/tech/python/chapter/w1-d3-collections").json()
    assert chapter["week"]["day"] == 3 and chapter["week"]["daysTotal"] == 7
    assert chapter["week"]["next"]["id"] == "w1-d4-functional-tools"
    last = client.get("/api/tech/python/chapter/w1-d7-iterators-generators").json()
    assert last["week"]["next"] is None and len(last["week"]["tests"]) == 3
    other = client.get("/api/tech/python/chapter/data-structures").json()
    assert other["week"] is None
