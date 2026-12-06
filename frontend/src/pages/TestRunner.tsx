/**
 * Take a test one question at a time — every answer is a tap, nothing to type — then review the
 * graded result. Answers are kept in localStorage so a reload or a killed mobile tab resumes.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import clsx from "clsx";
import {
  api,
  type AnswerValue,
  type AttemptResult,
  type CourseWeek,
  type QuestionResult,
  type TestQuestionView,
  type TestView,
} from "../api";
import { Badge, Button, Empty, Markdown, Spinner } from "../components/ui";
import { Highlighted, RunnableCode, copyText } from "../components/CodeRunner";
import { formatWhen } from "../components/StudyPlan";

type Saved = { answers: Record<string, AnswerValue>; startedAt: string; index: number };

const storeKey = (testId: string) => `learn.test.${testId}`;

function load(testId: string): Saved | null {
  try {
    const raw = localStorage.getItem(storeKey(testId));
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function save(testId: string, value: Saved | null) {
  try {
    if (value) localStorage.setItem(storeKey(testId), JSON.stringify(value));
    else localStorage.removeItem(storeKey(testId));
  } catch {
    /* storage unavailable */
  }
}

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const looksLikeCode = (q: { code: string }, text: string) => !!q.code || /[[\]{}()'"=_]|^-?\d/.test(text);

function isAnswered(q: TestQuestionView, value: AnswerValue | undefined): boolean {
  if (value === undefined) return false;
  if (q.type === "single") return typeof value === "number";
  return Array.isArray(value) && value.length > 0;
}

export default function TestRunner() {
  const { slug = "", testId = "" } = useParams();
  const [test, setTest] = useState<TestView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [index, setIndex] = useState(0);
  const [startedAt, setStartedAt] = useState(() => new Date().toISOString());
  const [now, setNow] = useState(() => Date.now());
  const [overview, setOverview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);

  const start = useCallback(async () => {
    setTest(null);
    setResult(null);
    setError(null);
    try {
      const t = await api.test(testId);
      const saved = load(testId);
      setAnswers(saved?.answers ?? {});
      setIndex(Math.min(saved?.index ?? 0, t.questions.length - 1));
      setStartedAt(saved?.startedAt ?? new Date().toISOString());
      setTest(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed to load the test");
    }
  }, [testId]);

  useEffect(() => {
    start();
  }, [start]);

  useEffect(() => {
    if (!test || result) return;
    save(testId, { answers, startedAt, index });
  }, [answers, index, startedAt, test, result, testId]);

  useEffect(() => {
    if (result) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [result]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [index, result]);

  if (error) return <Empty title="Test not available" hint={error} action={<Link to={`/tech/${slug}?tab=plan`}>Back to the study plan</Link>} />;
  if (result) {
    return (
      <ResultView
        slug={slug}
        result={result}
        onRetake={() => {
          save(testId, null);
          start();
        }}
      />
    );
  }
  if (!test) return <Spinner />;

  const questions = test.questions;
  const q = questions[index];
  const answeredCount = questions.filter((x) => isAnswered(x, answers[x.id])).length;
  const unanswered = questions.length - answeredCount;
  const elapsed = Math.max(0, (now - new Date(startedAt).getTime()) / 1000);
  const setAnswer = (value: AnswerValue | undefined) =>
    setAnswers((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[q.id];
      else next[q.id] = value;
      return next;
    });

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await api.submitTest(test.id, {
        answers,
        started_at: startedAt,
        duration_s: Math.round(elapsed),
      });
      save(testId, null);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "submit failed — your answers are still saved on this device");
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl pb-28 md:pb-6">
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <Link to={`/tech/${slug}?tab=plan`} className="hover:text-ink">
          ← Study plan
        </Link>
        <span className="ml-auto tabular-nums">⏱ {mmss(elapsed)}</span>
      </div>
      <h1 className="mt-2 text-[19px] font-semibold leading-snug tracking-tight">{test.title}</h1>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
        </div>
        <span className="text-[12px] tabular-nums text-muted">
          {answeredCount}/{questions.length} answered
        </span>
      </div>

      <div key={q.id} className="fadeup mt-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            Question {index + 1} of {questions.length}
          </Badge>
          {q.topic && <Badge>{q.topic}</Badge>}
        </div>
        <Markdown className="mt-3 text-[16px]">{q.prompt}</Markdown>
        {q.code && <QuestionCode code={q.code} />}

        <div className="mt-4">
          {q.type === "order" ? (
            <OrderQuestion q={q} value={(answers[q.id] as number[] | undefined) ?? []} onChange={setAnswer} />
          ) : (
            <ChoiceQuestion q={q} value={answers[q.id]} onChange={setAnswer} />
          )}
        </div>
      </div>

      {(overview || confirming) && (
        <div className="fadeup mt-6 rounded-xl border border-line bg-surface p-4">
          <p className="text-[13px] font-semibold">Jump to a question</p>
          <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-8">
            {questions.map((x, i) => (
              <button
                key={x.id}
                onClick={() => {
                  setIndex(i);
                  setOverview(false);
                  setConfirming(false);
                }}
                className={clsx(
                  "h-11 rounded-lg border text-[14px] font-medium",
                  i === index && "ring-2 ring-accent",
                  isAnswered(x, answers[x.id]) ? "border-accent bg-accentsoft text-accent" : "border-line text-muted",
                )}
              >
                {i + 1}
              </button>
            ))}
          </div>
          {confirming ? (
            <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[14px]">
              {unanswered > 0 ? `${unanswered} question${unanswered > 1 ? "s are" : " is"} unanswered and will be marked wrong.` : "All questions answered."} Submit now?
              <div className="mt-3 flex gap-2">
                <Button onClick={submit} disabled={submitting} className="flex-1">
                  {submitting ? "Grading…" : "Submit"}
                </Button>
                <Button variant="outline" onClick={() => setConfirming(false)} className="flex-1">
                  Keep going
                </Button>
              </div>
            </div>
          ) : (
            <Button className="mt-4 w-full" onClick={() => setConfirming(true)}>
              Submit test
            </Button>
          )}
          <button
            className="mt-3 w-full text-center text-[12px] text-muted underline"
            onClick={() => {
              save(testId, null);
              setAnswers({});
              setIndex(0);
              setStartedAt(new Date().toISOString());
              setOverview(false);
            }}
          >
            Clear all answers and restart
          </button>
        </div>
      )}

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/95 px-3 pt-3 backdrop-blur md:static md:mt-8 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          <Button variant="outline" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className="min-h-11 flex-1">
            ← Prev
          </Button>
          <Button variant="ghost" onClick={() => setOverview((v) => !v)} className="min-h-11 px-3">
            {index + 1}/{questions.length} ▦
          </Button>
          {index < questions.length - 1 ? (
            <Button onClick={() => setIndex((i) => i + 1)} className="min-h-11 flex-1">
              Next →
            </Button>
          ) : (
            <Button
              onClick={() => {
                setOverview(true);
                setConfirming(true);
              }}
              className="min-h-11 flex-1"
            >
              Finish
            </Button>
          )}
        </div>
      </div>
      {submitting && <p className="mt-4 text-center text-sm text-muted">Grading…</p>}
    </div>
  );
}

function QuestionCode({ code }: { code: string }) {
  const [wrap, setWrap] = useState(false);
  return (
    <div className="runner mt-3">
      <div className="runner-bar">
        <span className="runner-lang">python</span>
        <button className="runner-btn ml-auto" onClick={() => setWrap((v) => !v)}>
          {wrap ? "No wrap" : "Wrap"}
        </button>
      </div>
      <Highlighted code={code} wrap={wrap} />
    </div>
  );
}

function ChoiceQuestion({
  q,
  value,
  onChange,
}: {
  q: TestQuestionView;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue | undefined) => void;
}) {
  const options = q.options ?? [];
  const multi = q.type === "multi";
  const picked = multi ? ((value as number[] | undefined) ?? []) : typeof value === "number" ? [value] : [];
  const toggle = (i: number) => {
    if (!multi) return onChange(picked[0] === i ? undefined : i);
    const next = picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i].sort((a, b) => a - b);
    onChange(next.length ? next : undefined);
  };
  return (
    <div className="space-y-2.5">
      {multi && <p className="text-[13px] text-muted">Choose {q.pick ?? "all"} that apply · {picked.length} selected</p>}
      {options.map((opt, i) => {
        const on = picked.includes(i);
        return (
          <button key={i} onClick={() => toggle(i)} className={clsx("choice", on && "choice-on")} aria-pressed={on}>
            <span
              className={clsx(
                "mt-0.5 grid h-5 w-5 shrink-0 place-items-center border text-[11px]",
                multi ? "rounded-md" : "rounded-full",
                on ? "border-accent bg-accent text-canvas" : "border-line text-transparent",
              )}
            >
              ✓
            </span>
            <span className={clsx("min-w-0 flex-1 text-[15px] leading-snug", looksLikeCode(q, opt) && "choice-mono")}>{opt}</span>
          </button>
        );
      })}
    </div>
  );
}

function OrderQuestion({
  q,
  value,
  onChange,
}: {
  q: TestQuestionView;
  value: number[];
  onChange: (v: AnswerValue | undefined) => void;
}) {
  const pieces = q.pieces ?? [];
  const byId = useMemo(() => new Map(pieces.map((p) => [p.id, p.text])), [pieces]);
  const pool = pieces.filter((p) => !value.includes(p.id));
  const set = (next: number[]) => onChange(next.length ? next : undefined);
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-semibold">
            Your program <span className="font-normal text-muted">· {value.length}/{q.needed} lines · tap a line to remove it</span>
          </p>
        </div>
        <div className="mt-2 min-h-[56px] space-y-1.5 rounded-xl border border-dashed border-line p-2">
          {value.length === 0 && <p className="px-1 py-3 text-center text-[13px] text-muted">Tap lines below in the order they should run</p>}
          {value.map((id, n) => (
            <button key={id} className="piece piece-placed" onClick={() => set(value.filter((x) => x !== id))}>
              <span className="mr-2 select-none text-[11px] text-muted">{n + 1}</span>
              {byId.get(id)}
            </button>
          ))}
        </div>
        {value.length > 0 && (
          <div className="mt-2 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => set(value.slice(0, -1))}>
              Undo last
            </Button>
            <Button variant="ghost" size="sm" onClick={() => set([])}>
              Clear
            </Button>
          </div>
        )}
      </div>
      <div>
        <p className="text-[13px] font-semibold">
          Available lines <span className="font-normal text-muted">· indentation is part of the line</span>
        </p>
        <div className="mt-2 space-y-1.5">
          {pool.map((p) => (
            <button key={p.id} className="piece" onClick={() => set([...value, p.id])}>
              {p.text}
            </button>
          ))}
          {pool.length === 0 && <p className="text-[13px] text-muted">All lines used.</p>}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ results

export function ResultView({ slug, result, onRetake }: { slug: string; result: AttemptResult; onRetake?: () => void }) {
  const [filter, setFilter] = useState<"all" | "wrong">(result.passed ? "all" : "wrong");
  const [week, setWeek] = useState<CourseWeek | null>(null);
  const [copied, setCopied] = useState(false);
  const wrong = result.results.filter((r) => !r.correct);
  const shown = filter === "wrong" ? wrong : result.results;

  useEffect(() => {
    api
      .course(slug)
      .then((c) => setWeek(c.weeks.find((w) => w.tests.some((t) => t.id === result.testId)) ?? null))
      .catch(() => setWeek(null));
  }, [slug, result.testId]);

  const summary = [
    `${result.title}: ${result.score}/${result.total} (${result.percent}%) — ${result.passed ? "PASS" : "FAIL"} (pass mark ${result.passPercent}%)`,
    ...wrong.map((r) => `✗ ${r.id} [${r.topic}] answered: ${r.givenText.replace(/\n/g, " / ")} — correct: ${r.answerText.replace(/\n/g, " / ")}`),
  ].join("\n");

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-10">
      <Link to={`/tech/${slug}?tab=plan`} className="text-[12px] text-muted hover:text-ink">
        ← Study plan
      </Link>
      <div className={clsx("rounded-2xl border p-5", result.passed ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10")}>
        <p className="text-[13px] font-medium text-muted">{result.title}</p>
        <div className="mt-2 flex items-end gap-3">
          <span className={clsx("text-5xl font-semibold tracking-tight", result.passed ? "text-emerald-500" : "text-amber-500")}>{result.percent}%</span>
          <span className="pb-1.5 text-[15px] text-muted">
            {result.score}/{result.total} correct
          </span>
        </div>
        <p className="mt-2 text-[14.5px]">
          {result.passed ? "Passed" : `Not yet — the pass mark is ${result.passPercent}%`}
          {result.durationS ? ` · ${mmss(result.durationS)}` : ""}
          {result.submittedAt ? ` · ${formatWhen(result.submittedAt)}` : ""}
        </p>
        {week && (
          <p className="mt-1 text-[13px] text-muted">
            Week {week.number}: {week.testsPassed}/{week.tests.length} tests passed
            {week.complete ? " — next week unlocked 🎉" : ""}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {onRetake ? (
            <Button onClick={onRetake}>Retake</Button>
          ) : (
            <Link to={`/tech/${slug}/test/${result.testId}`}>
              <Button>Retake</Button>
            </Link>
          )}
          <Link to={`/tech/${slug}?tab=plan`}>
            <Button variant="outline">Study plan</Button>
          </Link>
          <Button
            variant="ghost"
            onClick={async () => {
              setCopied(await copyText(summary));
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? "Copied ✓" : "Copy result"}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <p className="text-[13px] font-semibold">Review</p>
        <div className="ml-auto flex rounded-lg border border-line p-0.5 text-[13px]">
          {(["wrong", "all"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={clsx("rounded-md px-3 py-1.5", filter === f ? "bg-elevated font-medium text-ink" : "text-muted")}
            >
              {f === "wrong" ? `Wrong (${wrong.length})` : `All (${result.results.length})`}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 && <Empty title="Nothing wrong — every answer was correct." />}
      {shown.map((r) => (
        <ReviewCard key={r.id} r={r} n={result.results.indexOf(r) + 1} />
      ))}
    </div>
  );
}

function ReviewCard({ r, n }: { r: QuestionResult; n: number }) {
  const given = Array.isArray(r.given) ? r.given : typeof r.given === "number" ? [r.given] : [];
  const answer = Array.isArray(r.answer) ? r.answer : [r.answer];
  return (
    <div className={clsx("rounded-xl border bg-surface p-4", r.correct ? "border-line" : "border-amber-500/40")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={clsx("text-[15px] font-semibold", r.correct ? "text-emerald-500" : "text-amber-500")}>{r.correct ? "✓" : "✗"} Q{n}</span>
        {r.topic && <Badge>{r.topic}</Badge>}
        {r.day ? <span className="text-[11.5px] text-muted">Day {r.day}</span> : null}
      </div>
      <Markdown className="mt-2 text-[15px]">{r.prompt}</Markdown>
      {r.code && (
        <div className="mt-3">
          <RunnableCode code={r.code} />
        </div>
      )}
      {r.type === "order" ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Your lines</p>
            <pre className="mt-1 overflow-x-auto rounded-lg border border-line bg-elevated p-2 text-[12.5px]">{r.givenText}</pre>
          </div>
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Correct</p>
            <pre className="mt-1 overflow-x-auto rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-2 text-[12.5px]">{r.answerText}</pre>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-1.5">
          {r.options.map((opt, i) => {
            const isAnswer = answer.includes(i);
            const isGiven = given.includes(i);
            return (
              <div
                key={i}
                className={clsx(
                  "flex items-start gap-2 rounded-lg border px-3 py-2 text-[14px]",
                  isAnswer ? "border-emerald-500/50 bg-emerald-500/10" : isGiven ? "border-amber-500/50 bg-amber-500/10" : "border-line",
                )}
              >
                <span className="w-4 shrink-0 text-center">{isAnswer ? "✓" : isGiven ? "✗" : ""}</span>
                <span className={clsx("min-w-0 flex-1", looksLikeCode(r, opt) && "choice-mono")}>{opt}</span>
                {isGiven && <span className="shrink-0 text-[11px] text-muted">your pick</span>}
              </div>
            );
          })}
          {given.length === 0 && <p className="text-[13px] text-amber-500">Not answered.</p>}
        </div>
      )}
      {r.explain && (
        <div className="mt-3 rounded-lg bg-elevated/70 p-3">
          <Markdown runnable className="text-[14.5px]">{r.explain}</Markdown>
        </div>
      )}
    </div>
  );
}

export function AttemptReview() {
  const { slug = "", attemptId = "" } = useParams();
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api
      .attempt(attemptId)
      .then((d) =>
        setResult({
          attemptId: d.id,
          testId: d.test,
          title: d.title,
          passPercent: d.passPercent ?? 80,
          submittedAt: d.submittedAt,
          durationS: d.durationS,
          score: d.score,
          total: d.total,
          percent: d.percent,
          passed: d.passed,
          results: d.results,
        }),
      )
      .catch((e) => setError(e instanceof Error ? e.message : "not found"));
  }, [attemptId]);
  if (error) return <Empty title="Attempt not found" hint={error} />;
  if (!result) return <Spinner />;
  return <ResultView slug={slug} result={result} />;
}
