# Day 6 — Exceptions, Context Managers and `__main__`

**Today's goal:** state exactly when `except`, `else` and `finally` run, raise and chain
exceptions properly, write your own context manager, and explain the `__main__` guard.

**Time plan (≈ 60 min):** try/except/else/finally (20) · raising and custom exceptions (15) ·
context managers and `__main__` (15) · check yourself (10).

## 1. The four blocks and exactly when they run

| Block | Runs when |
|---|---|
| `try` | always, first |
| `except` | only if the `try` block raised a matching exception |
| `else` | only if the `try` block raised **nothing** |
| `finally` | **always** — after everything else, even after `return` |

```python
def divide(a, b):
    try:
        print("  try")
        result = a / b
    except ZeroDivisionError:
        print("  except")
        return "error"
    else:
        print("  else")
        return result
    finally:
        print("  finally")

print(divide(10, 2))
print(divide(1, 0))
```

```output
  try
  else
  finally
5.0
  try
  except
  finally
error
```

Notice that `finally` runs **before** the caller receives the return value. Why bother with
`else`? Code in `else` is not protected by the `except` — so a bug there is not accidentally
swallowed as if it were the error you expected.

### Trap: `return` inside `finally` wins

```python
def f():
    try:
        return "from try"
    finally:
        return "from finally"

def g():
    try:
        1 / 0
    finally:
        return "swallowed!"

print(f())
print(g())   # the ZeroDivisionError is lost
```

```output
from finally
swallowed!
```

Never `return`, `break` or `continue` inside `finally` (newer Python versions warn about it).

## 2. Catching the right thing

`except` clauses are tried **top to bottom**; the first match wins, so put specific exceptions
first. A parent class catches all its children: `LookupError` covers `KeyError` and
`IndexError`.

```python
def lookup(data, key):
    try:
        return data[key]
    except KeyError:
        return "no such key"
    except LookupError:
        return "bad index"
    except (TypeError, ValueError) as e:
        return f"{type(e).__name__}: {e}"

print(lookup({"a": 1}, "b"))
print(lookup([1, 2], 5))
print(lookup([1, 2], "x"))
print(issubclass(KeyError, LookupError))
```

```output
no such key
bad index
TypeError: list indices must be integers or slices, not str
True
```

### Never use a bare `except:`

A bare `except:` (or `except BaseException:`) also catches `KeyboardInterrupt` and
`SystemExit`, so Ctrl+C and `sys.exit()` stop working. Catch `Exception` at most.

```python
print(issubclass(KeyboardInterrupt, Exception))
print(issubclass(SystemExit, Exception))
print(issubclass(ValueError, Exception))
```

```output
False
False
True
```

### EAFP versus LBYL

Python style prefers **EAFP** — "easier to ask forgiveness than permission": just try it and
handle the exception. **LBYL** ("look before you leap") checks first, and can be wrong by the
time you act (a file deleted between `exists()` and `open()`).

```python
config = {"port": "8080"}
# LBYL
port = int(config["port"]) if "port" in config else 80
# EAFP
try:
    timeout = int(config["timeout"])
except KeyError:
    timeout = 30
print(port, timeout)
```

```output
8080 30
```

## 3. Raising, re-raising and chaining

```python
def parse_age(text):
    age = int(text)          # may raise ValueError
    if age < 0:
        raise ValueError(f"age must be >= 0, got {age}")
    return age

for raw in ["42", "-3", "abc"]:
    try:
        print(parse_age(raw))
    except ValueError as e:
        print("bad input:", e)
```

```output
42
bad input: age must be >= 0, got -3
bad input: invalid literal for int() with base 10: 'abc'
```

Inside an `except`, a bare `raise` re-raises the **same** exception with its original
traceback — use it after logging:

```python
def risky():
    try:
        {}["missing"]
    except KeyError:
        print("logging the failure…")
        raise

try:
    risky()
except KeyError as e:
    print("caller still sees:", repr(e))
```

```output
logging the failure…
caller still sees: KeyError('missing')
```

### `raise … from …` keeps the cause

Translate low-level errors into your own, but keep the original as `__cause__`:

```python
class ConfigError(Exception):
    pass

def load_port(cfg):
    try:
        return int(cfg["port"])
    except KeyError as e:
        raise ConfigError("port is missing") from e

try:
    load_port({})
except ConfigError as e:
    print(type(e).__name__, "-", e)
    print("cause:", repr(e.__cause__))
```

```output
ConfigError - port is missing
cause: KeyError('port')
```

Without `from`, Python still records the first error in `__context__` and prints "During
handling of the above exception, another exception occurred". `raise X from None` hides it
when the original is noise.

## 4. Custom exceptions for a pipeline

Make a small hierarchy so callers can catch broadly or narrowly, and carry data on the
exception:

```python
class PipelineError(Exception):
    """Base for everything this job raises."""

class ValidationError(PipelineError):
    def __init__(self, row, reason):
        super().__init__(f"row {row}: {reason}")
        self.row = row
        self.reason = reason

def validate(rows):
    for i, r in enumerate(rows, start=1):
        if r.get("amount", 0) < 0:
            raise ValidationError(i, "negative amount")

try:
    validate([{"amount": 5}, {"amount": -1}])
except PipelineError as e:
    print(e, "| row:", e.row)
```

```output
row 2: negative amount | row: 2
```

## 5. Context managers and `with`

`with` guarantees clean-up: the file is closed, the lock released, the connection returned —
even when the block raises.

```python
path = "/tmp/demo.txt"
with open(path, "w") as f:
    f.write("line 1\nline 2\n")
print("closed?", f.closed)

with open(path) as f:
    for line in f:
        print(line.rstrip())
```

```output
closed? True
line 1
line 2
```

### Writing one: `__enter__` and `__exit__`

```python
class Step:
    def __init__(self, name):
        self.name = name
    def __enter__(self):
        print("start", self.name)
        return self          # bound by `as`
    def __exit__(self, exc_type, exc, tb):
        status = exc_type.__name__ if exc_type else "ok"
        print("end", self.name, "->", status)
        return False         # don't swallow errors

with Step("load"):
    print("  loading")

try:
    with Step("parse"):
        int("x")
except ValueError:
    print("caller handled ValueError")
```

```output
start load
  loading
end load -> ok
start parse
end parse -> ValueError
caller handled ValueError
```

If `__exit__` returns `True`, the exception is **suppressed**. The standard library already has
that as `contextlib.suppress`:

```python
from contextlib import suppress

with suppress(FileNotFoundError):
    open("/tmp/does-not-exist.txt")
print("carried on")
```

```output
carried on
```

### The generator shortcut

`contextlib.contextmanager` turns a generator into a context manager: code before `yield` is
`__enter__`, code after is `__exit__`. (The `@` line applies a decorator — Week 2 covers how
that works.)

```python
from contextlib import contextmanager

@contextmanager
def section(name):
    print(f"<{name}>")
    try:
        yield name
    finally:
        print(f"</{name}>")   # runs even on error

with section("report") as s:
    print("  inside", s)
```

```output
<report>
  inside report
</report>
```

Without the `try/finally`, an exception in the body would skip the closing line.

## 6. `if __name__ == "__main__":`

Every module has a `__name__`. When a file is **run directly** it is `"__main__"`; when it is
**imported** it is the module's own name. The guard lets one file be both a script and an
importable library.

```python
print("this file runs as:", __name__)

import pathlib, sys
pathlib.Path("/tmp/greet.py").write_text(
    'print("greet sees __name__ =", __name__)\n'
    'def main():\n'
    '    print("main() ran")\n'
    'if __name__ == "__main__":\n'
    '    main()\n'
)
sys.path.insert(0, "/tmp")
import greet        # top level runs, main() doesn't
greet.main()        # importer chooses to call it
```

```output
this file runs as: __main__
greet sees __name__ = greet
main() ran
```

It matters in practice: tests import your module without starting the job, and
`multiprocessing` on Windows/macOS re-imports the main file in every worker — without the
guard, each worker would start the job again.

## Interview angle

- "When does `else` run? When does `finally` run?" → `else` only when `try` raised nothing;
  `finally` always, even after `return`.
- "Why not a bare `except`?" → swallows `KeyboardInterrupt`/`SystemExit` and hides bugs.
- "`raise` vs `raise e` vs `raise X from e`?" → re-raise as-is; re-raise from this line; wrap
  with the cause kept.
- "Write a context manager" → class with `__enter__`/`__exit__`, or `@contextmanager` with
  `try/finally` around `yield`.
- "What does `if __name__ == '__main__'` do?" → runs the block only when executed directly, not
  when imported.

## Try it yourself (≈ 10 min)

**1.** Predict the exact order of lines, then run.

```python
def check(n):
    try:
        if n < 0:
            raise ValueError("negative")
        print("ok", n)
    except ValueError as e:
        print("caught", e)
    else:
        print("no error")
    finally:
        print("done", n)

check(1)
check(-1)
```

````answer
```text
ok 1
no error
done 1
caught negative
done -1
```
````

**2.** Predict, then run. What does the caller receive?

```python
def first_item(items):
    try:
        return items[0]
    except IndexError:
        return None
    finally:
        print("checked", len(items), "items")

print(first_item([7, 8]))
print(first_item([]))
```

````answer
```text
checked 2 items
7
checked 0 items
None
```
`finally` prints before each value is handed back to `print`.
````

**3.** Make the timer report even when the body fails. Run it as is first — the `end` line is
missing. Then tap **Edit** and wrap `yield` in `try:` / `finally:` with the print in `finally`.

```python
from contextlib import contextmanager

@contextmanager
def timed(label):
    print("begin", label)
    yield
    print("end", label)

try:
    with timed("load"):
        raise RuntimeError("disk full")
except RuntimeError as e:
    print("error:", e)
```

````answer
```python
from contextlib import contextmanager

@contextmanager
def timed(label):
    print("begin", label)
    try:
        yield
    finally:
        print("end", label)

try:
    with timed("load"):
        raise RuntimeError("disk full")
except RuntimeError as e:
    print("error:", e)
```
Now it prints `begin load`, `end load`, `error: disk full`.
````

## Check yourself

**1.** In `try/except/else/finally`, when does each block run?

````answer
`try` first; `except` only if it raised a matching exception; `else` only if it raised nothing;
`finally` always, last.
````

**2.** What does `__exit__` returning `True` do?

````answer
It suppresses the exception raised inside the `with` block.
````

**3.** What is stored in `__cause__` after `raise B() from a`?

````answer
The original exception object `a`.
````

**4.** Does `except Exception:` catch `KeyboardInterrupt`?

````answer
No. `KeyboardInterrupt` and `SystemExit` derive from `BaseException`, not `Exception`.
````

**5.** What is `__name__` inside a module that was imported as `utils`?

````answer
`'utils'`. It is `'__main__'` only for the file Python was asked to run.
````
