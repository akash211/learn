# Learn

Personal technical learning and interview-preparation platform. Single user, homelab hosted
behind a login page. Content is plain files under `content/`, state is SQLite, AI is a swappable
OpenAI-compatible client.

## What works today

| Area | State |
|---|---|
| Dashboard, navigation, dark/light theme, ⌘K search | working |
| Eight technology modules (Python, SQL, Microsoft Fabric, PySpark, Airflow, PostgreSQL, Docker, System Design) — 10 chapters, 22 foundation + 10 recent questions, 6 scenarios and 16 quick-revision concepts each; 80 chapters / 256 questions in total | working |
| Chapter progress, bookmarks, notes, difficult-question flags | working |
| Full-text search over chapters, questions, scenarios and concepts (SQLite FTS5) | working |
| Quick revision sessions, single or combined technology | working |
| Spaced repetition (SM-2 style) queue with grading | working |
| Mock interviews: config → one question at a time → hints → evaluation → report → history | working |
| AI tutor with chapter context, streamed answers, "improve my answer" | working (needs a model endpoint) |
| Playgrounds: Python and Bash in isolated containers, SQL on DuckDB | working |
| Python study plan: daily lessons with runnable code (Run / Edit / Copy on every block, phone-friendly), three auto-graded tap-to-answer tests per week, attempt log in `data/test-results.jsonl` | working |
| Technology relationship map | working |
| Content authoring without code changes | working — add a folder under `content/tech/` |

## Where it lives

- **Work on it here**, in a clone of this repository on your PC, and push to `main`.
- **The server only runs a copy of `main`** in `/opt/learn`. Nobody edits files there. To bring a new
  version to the server, run the homelab playbook with `--tags learn`: it fetches `main`, installs the
  requirements, builds the frontend, restarts the service and checks `/api/health`. The systemd unit is
  a template in the homelab repository.
- `data/` (progress, notes, logs) and `.env` are not in git. The server has its own, and only that one
  is backed up.

## Run it on your PC

```powershell
uv venv --python 3.12
uv pip install -r backend/requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend        # again after every change in frontend/
.venv\Scripts\python -m uvicorn backend.app.main:app --port 8099
```

Then open `http://127.0.0.1:8099`. Two things are optional: a `.env` (copy of `.env.example`) for the AI
parts, and Docker for the Python and Bash playgrounds.

Tests (those in `test_sandbox.py` need Docker):

```powershell
.venv\Scripts\python -m pytest backend/tests -q
```

## Configuration (`.env`)

| Key | Purpose |
|---|---|
| `AI_BASE_URL` | OpenAI-compatible endpoint, e.g. OpenRouter `https://openrouter.ai/api/v1`, OpenCode Go `https://opencode.ai/zen/go/v1`, or local Ollama `http://127.0.0.1:11434/v1` |
| `AI_API_KEY` | Bearer token (any non-empty string for Ollama) |
| `AI_MODEL_CHAT` | Tutor / discussion model |
| `AI_MODEL_INTERVIEW` | Question generation |
| `AI_MODEL_EVAL` | Answer evaluation and reports |
| `AI_MODEL_CONTENT` | Reserved for bulk content work |
| `AI_REASONING_EFFORT` | Optional, sent as `reasoning_effort`; empty = not sent. `none` keeps a reasoning model from using up the token limit before it answers |
| `HOST`, `PORT` | Bind address (default `0.0.0.0:8099`) |

Switching provider is an `.env` edit plus a service restart — no code change.

OpenCode Go (tested on 2027-01-02): the address above, `deepseek-v4.1-flash` for all four models and
`AI_REASONING_EFFORT=none`. OpenCode refuses requests without the header `x-opencode-session`, so `ai.py`
sends it to `opencode.ai` only: one stable ID per tutor chat or mock interview, a new one for a single request.

## Content authoring

`content/SCHEMA.md` is the contract. A technology is a folder:

```
content/tech/<slug>/
├─ tech.yaml          # metadata, intro, chapter index, relations
├─ chapters/NN-*.md   # crash course
├─ questions/basic.yaml
├─ questions/recent.yaml
├─ scenarios.yaml
└─ quickrev.yaml
```

After editing, either restart the service or `POST /api/content/reload` (Settings → Reload
content). The loader validates every folder, refuses broken ones, and reports the exact path.

## Architecture

See `docs/ARCHITECTURE.md`. Short version:

- **Backend** FastAPI + SQLAlchemy 2 + SQLite (WAL). `backend/app/`
- **Frontend** React 19 + Vite + Tailwind v4, built to `frontend/dist` and served by FastAPI.
- **AI** provider-agnostic `ai.py`; prompts get the current technology + chapter excerpt, not
  the whole library.
- **Sandbox** one container per execution: `--network none`, 256 MB, 0.5 CPU, read-only root,
  tmpfs `/tmp`, 10 s timeout. Nothing user-submitted runs in the app process.
- **Search** FTS5 index rebuilt from content at startup.

## Known limits

- Single user by design: no authentication. Never expose it without a login page in front.
- The mock-interview quality follows the configured model. A 3B local model asks narrower
  questions than a frontier model; swap `AI_MODEL_INTERVIEW` when a stronger provider is
  available.
- Content covers eight of the 52 technologies in the taxonomy; the rest are authored in batches. Referenced-but-unwritten slugs appear as an authoring backlog in Settings.
