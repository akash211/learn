"""Study plan (weeks of daily chapters) and auto-graded tests with an attempt log."""
from __future__ import annotations

import json
import re
import secrets
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..assessments import CourseWeek, append_log, grade, log, log_entry, public_test, results_log_path
from ..content import Tech, store
from ..db import engine, get_db
from ..models import TestAttempt

router = APIRouter(prefix="/api", tags=["assessments"])


# ------------------------------------------------------------------ helpers
def _tech(slug: str) -> Tech:
    tech = store.techs.get(slug)
    if not tech:
        raise HTTPException(404, f"unknown technology: {slug}")
    return tech


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:  # SQLite hands back naive datetimes
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat(timespec="seconds")


def _test_stats(test_ids: list[str]) -> dict[str, dict[str, Any]]:
    if not test_ids:
        return {}
    stats: dict[str, dict[str, Any]] = {t: {"attempts": 0, "best": None, "last": None} for t in test_ids}
    marks = ", ".join(f":t{i}" for i in range(len(test_ids)))
    params = {f"t{i}": t for i, t in enumerate(test_ids)}
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                f"SELECT id, test_id, percent, passed, score, total, submitted_at FROM test_attempts "
                f"WHERE test_id IN ({marks}) ORDER BY submitted_at ASC, id ASC"
            ),
            params,
        ).all()
    for row in rows:
        s = stats[row[1]]
        s["attempts"] += 1
        s["best"] = row[2] if s["best"] is None else max(s["best"], row[2])
        s["last"] = {
            "id": row[0],
            "percent": row[2],
            "passed": bool(row[3]),
            "score": row[4],
            "total": row[5],
            "submittedAt": str(row[6]),
        }
    return stats


def _week_view(tech: Tech, week: CourseWeek, done: set[str], stats: dict[str, dict[str, Any]], passed_weeks: set[str]) -> dict[str, Any]:
    days = []
    for n, chapter_id in enumerate(week.days, start=1):
        chapter = tech.chapter(chapter_id)
        if chapter is None:
            continue
        days.append(
            {
                "day": n,
                "id": chapter.id,
                "title": chapter.title,
                "minutes": chapter.minutes,
                "completed": chapter.id in done,
            }
        )
    tests = []
    for test_id in week.tests:
        test = tech.tests[test_id]
        s = stats.get(test_id, {"attempts": 0, "best": None, "last": None})
        tests.append(
            {
                "id": test.id,
                "title": test.title,
                "summary": test.summary,
                "covers": test.covers,
                "questions": len(test.questions),
                "minutes": test.minutes,
                "passPercent": test.pass_percent,
                "attempts": s["attempts"],
                "best": s["best"],
                "last": s["last"],
                "passed": s["best"] is not None and s["best"] >= test.pass_percent,
            }
        )
    tests_passed = sum(1 for t in tests if t["passed"])
    unlocked = week.unlock_after is None or week.unlock_after in passed_weeks
    return {
        "id": week.id,
        "number": week.number,
        "title": week.title,
        "summary": week.summary,
        "topics": week.topics,
        "passPercent": week.pass_percent,
        "unlockAfter": week.unlock_after,
        "unlocked": unlocked,
        "days": days,
        "daysCompleted": sum(1 for d in days if d["completed"]),
        "tests": tests,
        "testsPassed": tests_passed,
        "complete": bool(tests) and tests_passed == len(tests),
    }


def course_view(tech: Tech) -> dict[str, Any]:
    with engine.connect() as conn:
        done = {
            row[0]
            for row in conn.execute(
                text("SELECT chapter_id FROM chapter_progress WHERE tech_slug = :s AND completed = 1"), {"s": tech.slug}
            )
        }
    all_tests = [t for w in tech.course for t in w.tests]
    stats = _test_stats(all_tests)
    passed_weeks: set[str] = set()
    weeks = []
    for week in tech.course:  # in order, so a week can unlock the next one
        view = _week_view(tech, week, done, stats, passed_weeks)
        if view["complete"]:
            passed_weeks.add(week.id)
        weeks.append(view)
    return {"tech": {"slug": tech.slug, "title": tech.title}, "weeks": weeks}


def week_context(tech: Tech, chapter_id: str) -> dict[str, Any] | None:
    """Where a chapter sits in the study plan, for the chapter page."""
    week = tech.week_of(chapter_id)
    if week is None:
        return None
    idx = week.days.index(chapter_id)
    nxt = week.days[idx + 1] if idx + 1 < len(week.days) else None
    prv = week.days[idx - 1] if idx > 0 else None
    return {
        "id": week.id,
        "number": week.number,
        "title": week.title,
        "day": idx + 1,
        "daysTotal": len(week.days),
        "prev": {"id": prv, "title": tech.chapter(prv).title} if prv and tech.chapter(prv) else None,
        "next": {"id": nxt, "title": tech.chapter(nxt).title} if nxt and tech.chapter(nxt) else None,
        "tests": [{"id": t, "title": tech.tests[t].title} for t in week.tests],
    }


def _attempt_summary(row: TestAttempt) -> dict[str, Any]:
    return {
        "id": row.id,
        "test": row.test_id,
        "tech": row.tech_slug,
        "week": row.week_id,
        "title": row.title,
        "score": row.score,
        "total": row.total,
        "percent": row.percent,
        "passed": row.passed,
        "durationS": row.duration_s,
        "startedAt": _iso(row.started_at),
        "submittedAt": _iso(row.submitted_at),
    }


# ------------------------------------------------------------------ routes
@router.get("/tech/{slug}/course")
def get_course(slug: str) -> dict[str, Any]:
    return course_view(_tech(slug))


@router.get("/tests/attempts")
def list_attempts(
    tech: str | None = None,
    test: str | None = None,
    week: str | None = None,
    limit: int = 100,
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(TestAttempt).order_by(TestAttempt.submitted_at.desc(), TestAttempt.id.desc())
    if tech:
        stmt = stmt.where(TestAttempt.tech_slug == tech)
    if test:
        stmt = stmt.where(TestAttempt.test_id == test)
    if week:
        stmt = stmt.where(TestAttempt.week_id == week)
    rows = db.scalars(stmt.limit(max(1, min(limit, 500)))).all()
    out = []
    for row in rows:
        item = _attempt_summary(row)
        item["wrong"] = [
            {"q": r["id"], "topic": r.get("topic", ""), "given": r.get("givenText"), "correct": r.get("answerText")}
            for r in json.loads(row.results_json or "[]")
            if not r.get("correct")
        ]
        out.append(item)
    return out


@router.get("/tests/attempts/{attempt_id}")
def get_attempt(attempt_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(TestAttempt, attempt_id)
    if row is None:
        raise HTTPException(404, "attempt not found")
    item = _attempt_summary(row)
    item["results"] = json.loads(row.results_json or "[]")
    test = store.tests.get(row.test_id)
    item["passPercent"] = test.pass_percent if test else None
    return item


@router.get("/tests/report", response_class=PlainTextResponse)
def report(tech: str = "python", week: str | None = None) -> str:
    """Plain-text progress report, made to be pasted into a chat with a tutor."""
    t = _tech(tech)
    view = course_view(t)
    lines = [f"Learn — {t.title} study plan report ({datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC)"]
    with engine.connect() as conn:
        for w in view["weeks"]:
            if week and w["id"] != week:
                continue
            if not w["days"] and not w["tests"]:
                continue
            lines.append("")
            lines.append(f"Week {w['number']}: {w['title']} — days read {w['daysCompleted']}/{len(w['days'])}, tests passed {w['testsPassed']}/{len(w['tests'])}")
            for d in w["days"]:
                title = re.sub(r"^Week \d+ · Day \d+ — ", "", d["title"])
                lines.append(f"  [{'x' if d['completed'] else ' '}] Day {d['day']}: {title}")
            for test in w["tests"]:
                best = "not taken" if test["best"] is None else f"best {test['best']}%"
                lines.append(f"  {test['title']}: {best}, attempts {test['attempts']}, pass mark {test['passPercent']}%")
                last = conn.execute(
                    text("SELECT submitted_at, percent, score, total, results_json FROM test_attempts WHERE test_id = :t ORDER BY submitted_at DESC, id DESC LIMIT 1"),
                    {"t": test["id"]},
                ).first()
                if last:
                    wrong = [r for r in json.loads(last[4] or "[]") if not r.get("correct")]
                    lines.append(f"    last: {last[1]}% ({last[2]}/{last[3]}) at {last[0]}")
                    for r in wrong:
                        given = (r.get("givenText") or "").replace("\n", " / ")
                        right = (r.get("answerText") or "").replace("\n", " / ")
                        lines.append(f"    ✗ {r['id']} [{r.get('topic', '')}] answered: {given} — correct: {right}")
    return "\n".join(lines) + "\n"


@router.get("/tests/{test_id}")
def get_test(test_id: str) -> dict[str, Any]:
    test = store.tests.get(test_id)
    if test is None:
        raise HTTPException(404, f"unknown test: {test_id}")
    return public_test(test, seed=secrets.randbits(32))


class AttemptIn(BaseModel):
    answers: dict[str, Any] = Field(default_factory=dict)
    started_at: datetime | None = None
    duration_s: int | None = Field(default=None, ge=0, le=60 * 60 * 24)


@router.post("/tests/{test_id}/attempts")
def submit_attempt(test_id: str, body: AttemptIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    test = store.tests.get(test_id)
    if test is None:
        raise HTTPException(404, f"unknown test: {test_id}")
    known = {q.id for q in test.questions}
    answers = {k: v for k, v in body.answers.items() if k in known}
    graded = grade(test, answers)
    row = TestAttempt(
        test_id=test.id,
        tech_slug=test.tech,
        week_id=test.week,
        title=test.title,
        score=graded["score"],
        total=graded["total"],
        percent=graded["percent"],
        passed=graded["passed"],
        duration_s=body.duration_s,
        answers_json=json.dumps(answers),
        results_json=json.dumps(graded["results"], ensure_ascii=False),
        started_at=body.started_at,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    entry = log_entry(row.id, test, graded, body.duration_s, _iso(body.started_at))
    append_log(entry)
    log.info(
        "test attempt %s: %s %d/%d (%d%%) %s",
        row.id,
        test.id,
        graded["score"],
        graded["total"],
        graded["percent"],
        "PASS" if graded["passed"] else "FAIL",
    )
    return {
        "attemptId": row.id,
        "testId": test.id,
        "title": test.title,
        "passPercent": test.pass_percent,
        "submittedAt": _iso(row.submitted_at),
        "durationS": body.duration_s,
        "logFile": results_log_path().name,
        **graded,
    }
