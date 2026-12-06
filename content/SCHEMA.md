# Content schema

Learning material is data, not code. Adding a technology means adding a folder — the backend
discovers it at startup and re-indexes search.

## Folder layout

```
content/
├─ categories.yaml
└─ tech/<slug>/
   ├─ tech.yaml
   ├─ chapters/01-topic.md …
   ├─ questions/basic.yaml
   ├─ questions/recent.yaml
   ├─ scenarios.yaml
   └─ quickrev.yaml
```

`<slug>` is lowercase, hyphenated (`python`, `sql`, `microsoft-fabric`).

## `tech.yaml`

```yaml
slug: python
title: Python
category: programming          # key from categories.yaml
summary: One sentence used on cards and search results.
level: core                    # core | advanced
relations:                     # drives the technology map
  - to: pyspark
    type: foundation           # foundation | uses | part-of | alternative | complements
    note: PySpark's Python API sits on top of these concepts.
intro:
  what: |
    Short paragraphs, Markdown allowed.
  why: |
    Why the technology exists.
  problems:
    - Problem it solves, one line each.
  where_used:
    - Where it shows up in practice.
  ecosystem: |
    How it fits with neighbours.
  alternatives:
    - name: R
      note: Preferred for classical statistics.
  related: [pyspark, pandas, sql]
chapters:
  - id: data-structures
    title: Data Structures
    file: chapters/01-data-structures.md
    minutes: 12
    level: core                # core | advanced
questions:
  basic: questions/basic.yaml
  recent: questions/recent.yaml
scenarios: scenarios.yaml
quickrev: quickrev.yaml
```

## Chapters (`chapters/*.md`)

Plain Markdown. Start with `# Chapter title`, then `##` sections. Rules:

- Teach, don't list. Every section earns its place.
- Use tables for comparisons, fenced code blocks with a language tag, and short
  "Common mistakes" / "Production notes" subsections.
- Number files so reading order is obvious (`01-…`, `02-…`).
- Keep a chapter to roughly 700–1400 words: dense but readable in 5–15 minutes.

## Questions (`questions/basic.yaml`, `questions/recent.yaml`)

```yaml
- id: py-basic-001              # <tech>-<basic|recent>-NNN, unique
  topic: data structures
  difficulty: beginner          # beginner | intermediate | advanced
  question: What is the difference between a list and a tuple?
  answer: |
    Markdown answer. Depth that shows understanding, not a dictionary definition.
  tags: [immutability, hashing]
```

`recent.yaml` entries add:

```yaml
  period: "2024–2026"
  type: representative          # representative | verified-report
```

Never invent company-specific interview reports. `representative` means "a question shaped
like what appears in current interviews", which is honest.

## Scenarios (`scenarios.yaml`)

```yaml
- id: py-scn-001
  title: Debug a memory-growing ingestion job
  technologies: [python, airflow]
  difficulty: advanced
  prompt: |
    Situation the interviewer would describe.
  approach: |
    What a strong answer covers, in order.
  red_flags:
    - Answer that starts with "restart the service".
```

## Quick revision (`quickrev.yaml`)

```yaml
concepts:                       # 12–20 highest-value ideas
  - title: GIL
    detail: One or two sentences.
traps:                          # 5–8 misconceptions
  - Claiming threads speed up CPU-bound work in CPython.
advanced:                       # 5–8 things worth remembering at senior level
  - Generators keep state in the frame; that is why they cannot be pickled.
comparisons:                    # 5–8 head-to-heads
  - a: list
    b: tuple
    difference: Mutable vs immutable; tuples are hashable and cheaper.
commands:                       # 5–10 commands/snippets worth memorising
  - label: Run tests quietly
    code: pytest -q
```

## Study plan and tests (optional, `tech.yaml`)

A technology can add a week-by-week plan whose days are ordinary chapters, plus auto-graded tests.
Python uses this for its interview-prep weeks.

```yaml
tests:
  - tests/week-1.yaml           # one or more test files
course:
  weeks:
    - id: week-1
      number: 1
      title: Foundations refresh
      summary: One line shown on the plan.
      pass_percent: 80          # every test of the week must reach this
      days: [w1-d1-names-objects, w1-d2-numbers-strings]   # chapter ids, in order
      tests: [py-w1-t1, py-w1-t2]
    - id: week-2
      number: 2
      title: Intermediate Python
      unlock_after: week-1      # locked until all week-1 tests are passed
      topics: [Decorators, Dataclasses]   # preview while it has no days yet
```

Test files (`tests/*.yaml`) are tap-to-answer so they work on a phone:

```yaml
- id: py-w1-t1                  # unique across the library
  week: week-1
  title: "Test 1 — Data model"
  covers: [Day 1, Day 2]
  minutes: 20
  pass_percent: 80
  questions:
    - id: q01
      type: single              # single | multi | order
      day: 1
      topic: aliasing           # shows up in the attempt log, so weak areas are visible
      check: output             # optional: the correct option must equal the code's stdout
      prompt: What does this print?
      code: |
        a = [1]; b = a; b += [2]; print(a)
      options: ["[1, 2]", "[1]"]
      answer: 0                 # option index; a list of indexes for `multi`
      explain: Markdown shown after grading.
    - id: q02
      type: order               # arrange `lines` in this order; `distractors` must be left out
      prompt: Tap the lines in order …
      lines: ["for x in range(3):", "    print(x)"]
      distractors: ["    return x"]
      explain: …
```

Grading happens on the server. Each attempt is stored in the `test_attempts` table and appended
to `data/test-results.jsonl`; `GET /api/tests/attempts` and `GET /api/tests/report?tech=python`
read them back. `backend/tests/test_assessments.py` runs every `check: output` question through
real Python, so a wrong answer key fails the test suite.

### Python study-page fences

On Python chapters, fenced blocks are interactive:

| Fence | Renders as |
|---|---|
| ` ```python ` | Run / Edit / Copy / Reset / Wrap, output shown inline (server sandbox) |
| ` ```output ` | Tap-to-reveal expected output — put it right after the code it belongs to |
| ` ````answer ` (four backticks) | Tap-to-reveal answer rendered as Markdown; may contain ` ```python ` |
| ` ```text ` | Plain block with Copy |

Keep each ` ```python ` block self-contained (imports included) and its lines short — it is run
on its own and read on a phone.

## Validation

`python -m backend.app.content` validates every technology folder: required keys, unique
question ids, chapter files exist, relations point at known slugs. Startup refuses to index an
invalid folder and reports the exact path.
