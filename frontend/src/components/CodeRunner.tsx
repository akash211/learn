/**
 * Phone-friendly runnable Python block: Run / Edit / Copy / Reset / Wrap, output inline.
 *
 * Code runs on the server sandbox (POST /api/playground/python): a throwaway Docker container,
 * no network, 10 s limit. Edits are kept per block in localStorage until Reset.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import hljs from "highlight.js/lib/core";
import python from "highlight.js/lib/languages/python";
import clsx from "clsx";
import { api } from "../api";

hljs.registerLanguage("python", python);

type RunResult = { ok: boolean; stdout: string; stderr: string; durationMs: number; exitCode?: number };

function hashCode(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStore(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode) — edits just aren't remembered */
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older mobile browsers / non-secure contexts
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function Highlighted({ code, wrap }: { code: string; wrap?: boolean }) {
  const html = useMemo(() => hljs.highlight(code, { language: "python", ignoreIllegals: true }).value, [code]);
  return (
    <pre className={clsx("runner-pre", wrap && "runner-wrap")}>
      <code className="hljs language-python" dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}

const SYMBOLS = ["(", ")", "[", "]", "{", "}", ":", "=", "'", '"', ".", ",", "_", "+", "-", "*", "/", "<", ">", "%", "#"];

export function RunnableCode({ code: original, runnable = true }: { code: string; runnable?: boolean }) {
  const storeKey = `learn.code.${hashCode(original)}`;
  const [code, setCode] = useState(() => readStore(storeKey) ?? original);
  const [editing, setEditing] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);
  const edited = code !== original;

  useEffect(() => {
    writeStore(storeKey, edited ? code : null);
  }, [code, edited, storeKey]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);

  // put the caret back after a toolbar edit, keeping the on-screen keyboard open
  useLayoutEffect(() => {
    if (caret.current !== null && area.current) {
      area.current.focus();
      area.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  });

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setResult(await api.runPython(code));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "run failed");
    } finally {
      setRunning(false);
    }
  };

  const copy = async () => setCopied(await copyText(code));

  /** Apply an edit relative to the current selection. */
  const edit = (fn: (value: string, start: number, end: number) => [string, number]) => {
    const el = area.current;
    const start = el?.selectionStart ?? code.length;
    const end = el?.selectionEnd ?? start;
    const [next, pos] = fn(code, start, end);
    caret.current = pos;
    setCode(next);
  };

  const insert = (text: string) => edit((v, s, e) => [v.slice(0, s) + text + v.slice(e), s + text.length]);

  const lineBounds = (v: string, pos: number): [number, number] => {
    const lineStart = v.lastIndexOf("\n", pos - 1) + 1;
    let lineEnd = v.indexOf("\n", pos);
    if (lineEnd === -1) lineEnd = v.length;
    return [lineStart, lineEnd];
  };

  const indent = () => edit((v, s) => {
    const [ls] = lineBounds(v, s);
    return [v.slice(0, ls) + "    " + v.slice(ls), s + 4];
  });

  const dedent = () => edit((v, s) => {
    const [ls] = lineBounds(v, s);
    const spaces = v.slice(ls).match(/^ {1,4}/)?.[0].length ?? 0;
    return [v.slice(0, ls) + v.slice(ls + spaces), Math.max(ls, s - spaces)];
  });

  const toggleComment = () => edit((v, s) => {
    const [ls, le] = lineBounds(v, s);
    const line = v.slice(ls, le);
    const m = line.match(/^(\s*)# ?/);
    if (m) {
      const next = m[1] + line.slice(m[0].length);
      return [v.slice(0, ls) + next + v.slice(le), Math.max(ls, s - (line.length - next.length))];
    }
    const lead = line.match(/^\s*/)?.[0] ?? "";
    return [v.slice(0, ls) + lead + "# " + line.slice(lead.length) + v.slice(le), s + 2];
  });

  const deleteLine = () => edit((v, s) => {
    const [ls, le] = lineBounds(v, s);
    const cut = le < v.length ? le + 1 : le;
    const from = ls > 0 && cut === v.length ? ls - 1 : ls;
    return [v.slice(0, from) + v.slice(cut), Math.min(from, v.length)];
  });

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) dedent();
      else insert("    ");
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      run();
    }
  };

  // toolbar taps must not steal focus from the textarea (that would close the keyboard)
  const keep = (fn: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => e.preventDefault(),
    onClick: fn,
  });

  const lines = code.split("\n").length;
  const out = result ? [result.stdout, result.stderr].filter(Boolean) : [];

  return (
    <div className="runner not-prose">
      <div className="runner-bar">
        <span className="runner-lang">python{edited && <span className="text-amber-400"> · edited</span>}</span>
        <div className="ml-auto flex flex-wrap justify-end gap-1.5">
          {runnable && (
            <button className="runner-btn runner-run" onClick={run} disabled={running}>
              {running ? "Running…" : "▶ Run"}
            </button>
          )}
          <button className="runner-btn" onClick={() => setEditing((v) => !v)}>
            {editing ? "Done" : "Edit"}
          </button>
          <button className="runner-btn" onClick={copy}>
            {copied ? "Copied ✓" : "Copy"}
          </button>
          {edited && (
            <button
              className="runner-btn"
              onClick={() => {
                setCode(original);
                setResult(null);
              }}
            >
              Reset
            </button>
          )}
          {!editing && (
            <button className="runner-btn" onClick={() => setWrap((v) => !v)} title="Wrap long lines">
              {wrap ? "No wrap" : "Wrap"}
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <div>
          <textarea
            ref={area}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={onKeyDown}
            rows={Math.max(3, lines + 1)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            className="runner-editor"
            aria-label="Edit code"
          />
          <div className="runner-keys">
            <button className="runner-key" {...keep(indent)}>⇥ indent</button>
            <button className="runner-key" {...keep(dedent)}>⇤ dedent</button>
            <button className="runner-key" {...keep(toggleComment)}># line</button>
            <button className="runner-key" {...keep(deleteLine)}>✕ line</button>
            <button className="runner-key" {...keep(() => insert("\n"))}>↵</button>
            {SYMBOLS.map((sym) => (
              <button key={sym} className="runner-key runner-sym" {...keep(() => insert(sym))}>
                {sym}
              </button>
            ))}
            <button className="runner-key" {...keep(() => edit((v, s, e) => [v.slice(0, s) + "print()" + v.slice(e), s + 6]))}>
              print()
            </button>
          </div>
        </div>
      ) : (
        <Highlighted code={code} wrap={wrap} />
      )}

      {(running || result || error) && (
        <div className="runner-out">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#93a0b1]">
            <span>
              {running
                ? "running in sandbox…"
                : error
                  ? "could not run"
                  : result?.ok
                    ? `✓ finished · ${result.durationMs} ms`
                    : `✗ exit ${result?.exitCode ?? 1} · ${result?.durationMs ?? 0} ms`}
            </span>
            {!running && (
              <button className="underline" onClick={() => { setResult(null); setError(null); }}>
                clear
              </button>
            )}
          </div>
          {error && <pre className="runner-stderr">{error}</pre>}
          {result && out.length === 0 && <pre className="runner-stdout opacity-60">(no output)</pre>}
          {result?.stdout && <pre className="runner-stdout">{result.stdout}</pre>}
          {result?.stderr && <pre className="runner-stderr">{result.stderr}</pre>}
        </div>
      )}
    </div>
  );
}

/** Tap-to-reveal panel, used for expected output and answers. */
export function Reveal({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={clsx("reveal not-prose", open && "reveal-open")}>
      <button className="reveal-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className={clsx("inline-block transition", open && "rotate-90")}>▸</span>
        <span>{open ? label.replace("Show", "Hide") : label}</span>
      </button>
      {open && <div className={clsx("reveal-body fadeup", mono && "reveal-mono")}>{children}</div>}
    </div>
  );
}
