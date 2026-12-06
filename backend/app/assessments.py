"""Study-plan weeks and auto-graded tests.

A technology can declare a `course:` (weeks of daily chapters plus tests) and `tests:` files in
its tech.yaml. Tests are tap-to-answer so they work on a phone:

* ``single`` — one option is correct (predict-the-output questions are this type with ``code``)
* ``multi``  — choose every correct option; graded all-or-nothing
* ``order``  — arrange code lines (Parsons problem); optional ``distractors`` must be left out

Grading happens on the server so the attempt log is authoritative. Every attempt is stored in
the ``test_attempts`` table and appended to ``data/test-results.jsonl``.
"""
from __future__ import annotations

import json
import logging
import random
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

from .config import settings

log = logging.getLogger("learn.tests")

QUESTION_TYPES = ("single", "multi", "order")


class AssessmentError(ValueError):
    pass


@dataclass
class TestQuestion:
    id: str
    type: str
    prompt: str
    code: str = ""
    options: list[str] = field(default_factory=list)
    answer: Any = None
    lines: list[str] = field(default_factory=list)
    distractors: list[str] = field(default_factory=list)
    explain: str = ""
    topic: str = ""
    day: int | None = None


@dataclass
class TestDef:
    id: str
    tech: str
    week: str
    title: str
    summary: str
    minutes: int
    pass_percent: int
    covers: list[str]
    questions: list[TestQuestion]


@dataclass
class CourseWeek:
    id: str
    number: int
    title: str
    summary: str
    days: list[str]
    tests: list[str]
    pass_percent: int
    unlock_after: str | None
    topics: list[str]


# ------------------------------------------------------------------ loading
def parse_course(raw: Any, chapter_ids: set[str]) -> tuple[list[CourseWeek], list[str]]:
    """Parse the optional `course:` block. Bad references are reported, not fatal."""
    errors: list[str] = []
    if not raw:
        return [], errors
    weeks_raw = raw.get("weeks", []) if isinstance(raw, dict) else raw
    weeks: list[CourseWeek] = []
    seen: set[str] = set()
    for i, w in enumerate(weeks_raw or []):
        wid = str(w.get("id") or f"week-{i + 1}")
        if wid in seen:
            errors.append(f"course: duplicate week id {wid}")
            continue
        seen.add(wid)
        days = [str(d) for d in w.get("days", [])]
        missing = [d for d in days if d not in chapter_ids]
        if missing:
            errors.append(f"course {wid}: unknown chapter ids {missing}")
            days = [d for d in days if d in chapter_ids]
        weeks.append(
            CourseWeek(
                id=wid,
                number=int(w.get("number", i + 1)),
                title=str(w.get("title", f"Week {i + 1}")),
                summary=str(w.get("summary", "")),
                days=days,
                tests=[str(t) for t in w.get("tests", [])],
                pass_percent=int(w.get("pass_percent", 80)),
                unlock_after=w.get("unlock_after"),
                topics=[str(t) for t in w.get("topics", [])],
            )
        )
    return weeks, errors


def _question(raw: dict[str, Any], test_id: str) -> TestQuestion:
    qid = str(raw.get("id", ""))
    if not qid:
        raise AssessmentError(f"{test_id}: question without id")
    qtype = raw.get("type", "single")
    if qtype not in QUESTION_TYPES:
        raise AssessmentError(f"{test_id}/{qid}: unknown type {qtype!r}")
    prompt = str(raw.get("prompt", "")).strip()
    if not prompt:
        raise AssessmentError(f"{test_id}/{qid}: prompt missing")
    q = TestQuestion(
        id=qid,
        type=qtype,
        prompt=prompt,
        code=str(raw.get("code", "") or "").rstrip("\n"),
        options=[str(o) for o in raw.get("options", [])],
        answer=raw.get("answer"),
        lines=[str(line).rstrip("\n") for line in raw.get("lines", [])],
        distractors=[str(line).rstrip("\n") for line in raw.get("distractors", [])],
        explain=str(raw.get("explain", "")).strip(),
        topic=str(raw.get("topic", "")),
        day=raw.get("day"),
    )
    if qtype == "single":
        if len(q.options) < 2:
            raise AssessmentError(f"{test_id}/{qid}: needs at least two options")
        if not isinstance(q.answer, int) or not 0 <= q.answer < len(q.options):
            raise AssessmentError(f"{test_id}/{qid}: answer must be an option index")
    elif qtype == "multi":
        if len(q.options) < 2:
            raise AssessmentError(f"{test_id}/{qid}: needs at least two options")
        if (
            not isinstance(q.answer, list)
            or not q.answer
            or not all(isinstance(a, int) and 0 <= a < len(q.options) for a in q.answer)
            or len(set(q.answer)) != len(q.answer)
        ):
            raise AssessmentError(f"{test_id}/{qid}: answer must be a list of distinct option indexes")
    else:  # order
        if len(q.lines) < 2:
            raise AssessmentError(f"{test_id}/{qid}: order questions need at least two lines")
    if len(set(q.options)) != len(q.options):
        raise AssessmentError(f"{test_id}/{qid}: duplicate option text")
    return q


def load_tests(paths: list[Path], tech_slug: str) -> tuple[dict[str, TestDef], list[str]]:
    """Load every test file. A broken test is skipped and reported; the rest still load."""
    tests: dict[str, TestDef] = {}
    errors: list[str] = []
    for path in paths:
        if not path.exists():
            errors.append(f"tests file missing: {path.name}")
            continue
        try:
            raw_tests = yaml.safe_load(path.read_text(encoding="utf-8")) or []
        except yaml.YAMLError as exc:
            errors.append(f"{path.name}: invalid YAML ({exc})")
            continue
        for raw in raw_tests:
            tid = str(raw.get("id", ""))
            try:
                if not tid:
                    raise AssessmentError(f"{path.name}: test without id")
                if tid in tests:
                    raise AssessmentError(f"duplicate test id {tid}")
                questions = [_question(q, tid) for q in raw.get("questions", [])]
                if not questions:
                    raise AssessmentError(f"{tid}: no questions")
                ids = [q.id for q in questions]
                if len(set(ids)) != len(ids):
                    raise AssessmentError(f"{tid}: duplicate question ids")
                tests[tid] = TestDef(
                    id=tid,
                    tech=tech_slug,
                    week=str(raw.get("week", "")),
                    title=str(raw.get("title", tid)),
                    summary=str(raw.get("summary", "")),
                    minutes=int(raw.get("minutes", 20)),
                    pass_percent=int(raw.get("pass_percent", 80)),
                    covers=[str(c) for c in raw.get("covers", [])],
                    questions=questions,
                )
            except (AssessmentError, AttributeError, TypeError, ValueError) as exc:
                errors.append(f"{path.name}: {exc}")
    return tests, errors


# ------------------------------------------------------------------ views
def public_test(test: TestDef, seed: int | None = None) -> dict[str, Any]:
    """The test as the learner sees it: no answers, no explanations, order pieces shuffled."""
    rng = random.Random(seed)
    questions = []
    for q in test.questions:
        item: dict[str, Any] = {"id": q.id, "type": q.type, "prompt": q.prompt, "code": q.code, "topic": q.topic}
        if q.type in ("single", "multi"):
            item["options"] = q.options
            if q.type == "multi":
                item["pick"] = len(q.answer)
        else:
            pieces = [{"id": i, "text": t} for i, t in enumerate(q.lines + q.distractors)]
            rng.shuffle(pieces)
            # never hand out the solved order
            if [p["id"] for p in pieces][: len(q.lines)] == list(range(len(q.lines))) and len(pieces) > 1:
                pieces.append(pieces.pop(0))
            item["pieces"] = pieces
            item["needed"] = len(q.lines)
        questions.append(item)
    return {
        "id": test.id,
        "tech": test.tech,
        "week": test.week,
        "title": test.title,
        "summary": test.summary,
        "minutes": test.minutes,
        "passPercent": test.pass_percent,
        "covers": test.covers,
        "questions": questions,
    }


def _describe(q: TestQuestion, value: Any) -> str:
    """Human-readable form of an answer, for logs and review screens."""
    if value is None:
        return "(no answer)"
    try:
        if q.type == "single":
            return q.options[int(value)]
        if q.type == "multi":
            return " | ".join(q.options[int(v)] for v in value) or "(none)"
        pool = q.lines + q.distractors
        return "\n".join(pool[int(v)] for v in value) or "(none)"
    except (IndexError, TypeError, ValueError):
        return f"(invalid: {value!r})"


def _correct_value(q: TestQuestion) -> Any:
    if q.type == "order":
        return list(range(len(q.lines)))
    return q.answer


def is_correct(q: TestQuestion, given: Any) -> bool:
    if given is None:
        return False
    try:
        if q.type == "single":
            return int(given) == q.answer
        if q.type == "multi":
            picked = [int(v) for v in given]
            return len(picked) == len(set(picked)) and set(picked) == set(q.answer)
        pool = q.lines + q.distractors
        chosen = [pool[int(v)] for v in given]
        # compare text, so two identical lines are interchangeable
        return chosen == q.lines
    except (IndexError, TypeError, ValueError):
        return False


def grade(test: TestDef, answers: dict[str, Any]) -> dict[str, Any]:
    results = []
    for q in test.questions:
        given = answers.get(q.id)
        ok = is_correct(q, given)
        results.append(
            {
                "id": q.id,
                "type": q.type,
                "topic": q.topic,
                "day": q.day,
                "prompt": q.prompt,
                "code": q.code,
                "options": q.options,
                "lines": q.lines,
                "distractors": q.distractors,
                "given": given,
                "givenText": _describe(q, given),
                "answer": _correct_value(q),
                "answerText": _describe(q, _correct_value(q)),
                "correct": ok,
                "explain": q.explain,
            }
        )
    score = sum(1 for r in results if r["correct"])
    total = len(results)
    percent = round(100 * score / total) if total else 0
    return {
        "score": score,
        "total": total,
        "percent": percent,
        "passed": percent >= test.pass_percent,
        "results": results,
    }


# ------------------------------------------------------------------ logging
def results_log_path() -> Path:
    return settings.db_path.parent / "test-results.jsonl"


def append_log(entry: dict[str, Any]) -> None:
    """Append one attempt to data/test-results.jsonl. Never lets a logging failure lose the attempt."""
    path = results_log_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except OSError as exc:  # the DB row is the source of truth; the file is a convenience
        log.warning("could not append %s: %s", path, exc)


def log_entry(attempt_id: int, test: TestDef, graded: dict[str, Any], duration_s: int | None, started_at: str | None) -> dict[str, Any]:
    wrong = [
        {
            "q": r["id"],
            "topic": r["topic"],
            "day": r["day"],
            "prompt": r["prompt"],
            "given": r["givenText"],
            "correct": r["answerText"],
        }
        for r in graded["results"]
        if not r["correct"]
    ]
    return {
        "attempt": attempt_id,
        "submitted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "started_at": started_at,
        "tech": test.tech,
        "week": test.week,
        "test": test.id,
        "title": test.title,
        "score": graded["score"],
        "total": graded["total"],
        "percent": graded["percent"],
        "pass_percent": test.pass_percent,
        "passed": graded["passed"],
        "duration_s": duration_s,
        "wrong": wrong,
        "answers": {r["id"]: r["given"] for r in graded["results"]},
    }
