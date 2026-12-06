import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type Chapter as ChapterData } from "../api";
import { Badge, Button, Markdown, Empty } from "../components/ui";
import { AIDrawer, ImproveAnswer } from "../components/AIDrawer";
import clsx from "clsx";

export default function Chapter() {
  const { slug = "", id = "" } = useParams();
  const [data, setData] = useState<ChapterData | null>(null);
  const [done, setDone] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    (async () => {
      try {
        const d = await api.chapter(slug, id);
        setData(d);
        setDone(d.chapter.completed);
        api.visit(slug, id).catch(() => undefined);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(JSON.stringify(e)));
      }
    })();
  }, [slug, id]);

  if (error) return <Empty title="Chapter not found" hint={error} />;
  if (!data) return <p className="text-sm text-muted">Loading…</p>;

  const toggle = async () => {
    const next = !done;
    setDone(next);
    await api.setChapter(slug, id, next);
  };

  const week = data.week ?? null;
  // Python study pages get runnable code blocks and tap-to-reveal outputs/answers
  const runnable = slug === "python";
  const prevLink = week ? week.prev : data.prev;
  const nextLink = week ? week.next : data.next;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_250px]">
      <article className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] text-muted">
          <Link to={`/tech/${slug}${week ? "?tab=plan" : ""}`} className="hover:text-ink">
            {data.tech.title}
          </Link>
          <span>/</span>
          {week ? (
            <Link to={`/tech/${slug}?tab=plan`} className="rounded-md border border-accent/40 bg-accentsoft px-1.5 py-0.5 font-medium text-accent">
              Week {week.number} · Day {week.day} of {week.daysTotal}
            </Link>
          ) : (
            <span>{data.chapter.minutes} min read</span>
          )}
          {data.chapter.level === "advanced" && <Badge>advanced</Badge>}
          {done && <Badge tone="good">done</Badge>}
        </div>

        <Markdown runnable={runnable}>{data.chapter.body}</Markdown>

        {week && (
          <div className="mt-8 rounded-xl border border-line bg-surface p-4">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">
              Week {week.number} · {week.title}
            </p>
            {!done && (
              <Button className="mt-3 w-full sm:w-auto" onClick={toggle}>
                Mark Day {week.day} complete ✓
              </Button>
            )}
            {week.next ? (
              <Link to={`/tech/${slug}/chapter/${week.next.id}`} className="mt-3 block">
                <Button variant={done ? "primary" : "outline"} className="w-full sm:w-auto">
                  Next: Day {week.day + 1} →
                </Button>
              </Link>
            ) : (
              <div className="mt-3 space-y-2">
                <p className="text-[14px]">That was the last lesson of the week. Pass all three tests at 80% to unlock Week {week.number + 1}:</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {week.tests.map((t) => (
                    <Link key={t.id} to={`/tech/${slug}/test/${t.id}`}>
                      <Button variant="outline" className="w-full">
                        {t.title.split(" — ")[0]} →
                      </Button>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 rounded-xl border border-line bg-surface p-4">
          <ImproveAnswer tech={slug} question={`Chapter: ${data.chapter.title}`} />
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant={done ? "outline" : "primary"} onClick={toggle}>
            {done ? "Completed ✓" : "Mark as complete"}
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              await api.addBookmark({ kind: "chapter", tech: slug, ref: id, label: data.chapter.title });
              setBookmarked(true);
            }}
            disabled={bookmarked}
          >
            {bookmarked ? "Bookmarked" : "Bookmark chapter"}
          </Button>
          <div className="ml-auto flex gap-2">
            {prevLink && (
              <Link to={`/tech/${slug}/chapter/${prevLink.id}`}>
                <Button variant="outline" size="sm">
                  ← Previous
                </Button>
              </Link>
            )}
            {nextLink && (
              <Link to={`/tech/${slug}/chapter/${nextLink.id}`}>
                <Button size="sm">Next →</Button>
              </Link>
            )}
          </div>
        </div>
      </article>

      <aside className="hidden lg:block">
        <div className="sticky top-16 space-y-3">
          <Button variant="outline" className="w-full" onClick={() => setAiOpen(true)}>
            Ask AI about this chapter
          </Button>
          <div className="rounded-xl border border-line bg-surface p-3">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Navigation</p>
            <div className="mt-2 space-y-1 text-[13px]">
              {prevLink && (
                <Link to={`/tech/${slug}/chapter/${prevLink.id}`} className="block text-muted hover:text-ink">
                  ↑ {prevLink.title}
                </Link>
              )}
              {nextLink && (
                <Link to={`/tech/${slug}/chapter/${nextLink.id}`} className="block text-muted hover:text-ink">
                  ↓ {nextLink.title}
                </Link>
              )}
              {week && (
                <Link to={`/tech/${slug}?tab=plan`} className="block pt-1 text-accent hover:underline">
                  Week {week.number} study plan
                </Link>
              )}
            </div>
          </div>
        </div>
      </aside>

      <button
        onClick={() => setAiOpen(true)}
        className={clsx(
          "fixed bottom-5 z-30 rounded-full bg-accent px-4 py-2.5 text-sm font-medium text-canvas shadow-lg lg:hidden",
          // code-block buttons sit on the right; keep the floating button out of their way
          runnable ? "left-4" : "right-5",
        )}
      >
        Ask AI
      </button>

      <AIDrawer open={aiOpen} onClose={() => setAiOpen(false)} tech={slug} chapter={id} />
    </div>
  );
}
