/** Weekly study plan: daily lessons, the week's tests with best scores, attempt history. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { api, type AttemptSummary, type Course, type CourseWeek } from "../api";
import { Badge, Button, Card, Empty, Spinner } from "./ui";
import { copyText } from "./CodeRunner";

const dayTitle = (title: string) => title.replace(/^Week \d+ · Day \d+ — /, "");

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.includes("T") || iso.endsWith("Z") ? iso : iso.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function StudyPlan({ slug }: { slug: string }) {
  const [course, setCourse] = useState<Course | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .course(slug)
      .then(setCourse)
      .catch((e) => setError(e instanceof Error ? e.message : "failed to load"));
  }, [slug]);

  if (error) return <Empty title="Study plan unavailable" hint={error} />;
  if (!course) return <Spinner />;
  if (!course.weeks.length) return <Empty title="No study plan for this technology yet" />;

  return (
    <div className="space-y-5">
      {course.weeks.map((w) =>
        !w.unlocked ? (
          <LockedWeek key={w.id} week={w} />
        ) : w.days.length === 0 && w.tests.length === 0 ? (
          <LockedWeek key={w.id} week={w} unlockedNote />
        ) : (
          <WeekCard key={w.id} slug={slug} week={w} />
        ),
      )}
    </div>
  );
}

function WeekCard({ slug, week }: { slug: string; week: CourseWeek }) {
  const [history, setHistory] = useState<AttemptSummary[] | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const nextDay = week.days.find((d) => !d.completed);
  const started = week.days.some((d) => d.completed);

  useEffect(() => {
    if (week.tests.length === 0) return;
    api.attempts({ tech: slug, week: week.id }).then(setHistory).catch(() => setHistory([]));
    api.testReport(slug, week.id).then(setReport).catch(() => setReport(null));
  }, [slug, week.id, week.tests.length]);

  const copyReport = async () => {
    const text = report ?? (await api.testReport(slug, week.id).catch(() => ""));
    setCopied(text && (await copyText(text)) ? "ok" : "fail");
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">Week {week.number}</Badge>
          {week.complete && <Badge tone="good">passed</Badge>}
        </div>
        <h3 className="mt-2 text-lg font-semibold tracking-tight">{week.title}</h3>
        {week.summary && <p className="mt-1 text-[13.5px] text-muted">{week.summary}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2 text-center">
          <Stat label="lessons done" value={`${week.daysCompleted}/${week.days.length}`} />
          <Stat label={`tests ≥ ${week.passPercent}%`} value={`${week.testsPassed}/${week.tests.length}`} />
        </div>
        {nextDay && (
          <Link to={`/tech/${slug}/chapter/${nextDay.id}`} className="mt-3 block">
            <Button className="w-full">
              {started ? "Continue" : "Start"}: Day {nextDay.day} →
            </Button>
          </Link>
        )}
      </div>

      <div className="p-4">
        <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Daily lessons · about an hour each</p>
        <div className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line">
          {week.days.map((d) => (
            <DayRow key={d.id} slug={slug} day={d} />
          ))}
        </div>
      </div>

      {week.tests.length > 0 && (
        <div className="border-t border-line p-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">
              Week {week.number} tests · pass all at {week.passPercent}%
            </p>
          </div>
          <div className="mt-2 space-y-2">
            {week.tests.map((t) => (
              <div key={t.id} className="rounded-xl border border-line p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-medium leading-snug">{t.title}</p>
                    <p className="mt-0.5 text-[12.5px] text-muted">
                      {t.questions} questions · ~{t.minutes} min · {t.covers.join(", ")}
                    </p>
                  </div>
                  {t.best !== null && (
                    <span
                      className={clsx(
                        "shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold",
                        t.passed ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500",
                      )}
                    >
                      {t.best}%
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link to={`/tech/${slug}/test/${t.id}`} className="flex-1 sm:flex-none">
                    <Button variant={t.attempts ? "outline" : "primary"} className="w-full">
                      {t.attempts ? "Retake" : "Start test"}
                    </Button>
                  </Link>
                  {t.last && (
                    <Link to={`/tech/${slug}/attempt/${t.last.id}`} className="flex-1 sm:flex-none">
                      <Button variant="ghost" className="w-full">
                        Review last ({t.last.percent}%)
                      </Button>
                    </Link>
                  )}
                  <span className="w-full text-[12px] text-muted sm:ml-auto sm:w-auto">
                    {t.attempts ? `${t.attempts} attempt${t.attempts > 1 ? "s" : ""} · best ${t.best}%` : "not taken yet"}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={copyReport}>
              {copied === "ok" ? "Copied ✓" : copied === "fail" ? "Copy failed" : "Copy progress report"}
            </Button>
            {!!history?.length && (
              <Button variant="ghost" size="sm" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? "Hide" : "Show"} all attempts ({history.length})
              </Button>
            )}
          </div>
          <p className="mt-2 text-[12px] text-muted">
            Every submission is graded on the server and logged. Paste the report into your tutor chat to plan the next week.
          </p>

          {showHistory && history && (
            <div className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line">
              {history.map((a) => (
                <Link key={a.id} to={`/tech/${slug}/attempt/${a.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-elevated">
                  <span className={clsx("w-11 text-[13px] font-semibold", a.passed ? "text-emerald-500" : "text-amber-500")}>
                    {a.percent}%
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{a.title.split(" — ")[0]}</span>
                  <span className="text-[11.5px] text-muted">{formatWhen(a.submittedAt)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function DayRow({ slug, day }: { slug: string; day: CourseWeek["days"][number] }) {
  const [done, setDone] = useState(day.completed);
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <button
        onClick={async () => {
          const next = !done;
          setDone(next);
          await api.setChapter(slug, day.id, next);
        }}
        className={clsx(
          "grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[12px]",
          done ? "border-accent bg-accent text-canvas" : "border-line text-transparent hover:border-accent",
        )}
        title={done ? "Mark not done" : "Mark done"}
        aria-label={done ? `Day ${day.day} done` : `Mark day ${day.day} done`}
      >
        ✓
      </button>
      <Link to={`/tech/${slug}/chapter/${day.id}`} className="min-w-0 flex-1 py-1">
        <p className="text-[11.5px] font-medium uppercase tracking-wide text-muted">Day {day.day}</p>
        <p className={clsx("text-[14.5px] leading-snug", done && "text-muted")}>{dayTitle(day.title)}</p>
      </Link>
      <span className="shrink-0 text-[11px] text-muted">{day.minutes} min</span>
    </div>
  );
}

function LockedWeek({ week, unlockedNote }: { week: CourseWeek; unlockedNote?: boolean }) {
  return (
    <Card className={clsx("p-4", !unlockedNote && "opacity-80")}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge>Week {week.number}</Badge>
        {unlockedNote ? <Badge tone="good">unlocked</Badge> : <Badge tone="warn">locked</Badge>}
      </div>
      <h3 className="mt-2 text-lg font-semibold tracking-tight">{week.title}</h3>
      <p className="mt-1 text-[13.5px] text-muted">
        {unlockedNote ? "Unlocked — the lessons for this week haven't been added yet. Ask your tutor to write them." : week.summary}
      </p>
      {week.topics.length > 0 && (
        <ul className="mt-3 space-y-1 text-[13.5px] text-muted">
          {week.topics.map((t) => (
            <li key={t}>• {t}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-elevated/60 px-2 py-2">
      <p className="text-lg font-semibold leading-none">{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}
