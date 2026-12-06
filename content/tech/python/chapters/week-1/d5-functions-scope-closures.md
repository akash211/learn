# Day 5 — Functions: Scope, Arguments and Closures

**Today's goal:** predict which variable a name refers to (LEGB), explain `UnboundLocalError`
and the mutable-default trap, and use `*args`/`**kwargs` in both directions.

**Time plan (≈ 60 min):** scope (20) · defaults and arguments (20) · closures (10) · check
yourself (10).

## 1. LEGB — where Python looks up a name

When code reads a name, Python searches four scopes in order and stops at the first hit:

1. **L**ocal — the current function
2. **E**nclosing — any outer function(s), innermost first
3. **G**lobal — the module
4. **B**uilt-in — `len`, `print`, `list`, …

```python
x = "global"

def outer():
    x = "enclosing"
    def inner():
        x = "local"
        print("inner sees:", x)
    inner()
    print("outer sees:", x)

outer()
print("module sees:", x)
print(len("abc"))   # found in built-ins
```

```output
inner sees: local
outer sees: enclosing
module sees: global
3
```

## 2. `UnboundLocalError` — the scope decision is made at compile time

If a function **assigns** to a name anywhere in its body, that name is **local for the whole
function** — even on lines before the assignment. Reading it before it is assigned fails:

```python
x = 10

def f():
    print(x)   # x is local here: assigned below
    x = 5

f()
```

```output
UnboundLocalError: cannot access local variable 'x' where it is not associated with a value
```

Python never "falls back" to the global `x`. Fixes, best first:

```python
x = 10

def f(value):          # 1. pass it in, return it
    return value + 5

def g():               # 2. declare intent
    global x
    x = x + 5

print(f(x))
g()
print(x)
```

```output
15
15
```

Prefer option 1. `global` makes functions depend on hidden module state, which is hard to test.

### `nonlocal` rebinds a name in the enclosing function

```python
def make_counter():
    count = 0
    def step():
        nonlocal count   # without this: UnboundLocalError
        count += 1
        return count
    return step

tick = make_counter()
print(tick(), tick(), tick())
```

```output
1 2 3
```

Reading an enclosing variable needs nothing. **Rebinding** it (`=`, `+=`) needs `nonlocal`.
Mutating it (`items.append(...)`) does not, because that is not a rebinding.

### Shadowing a built-in

```python
list = [1, 2, 3]          # hides the built-in!
try:
    list("abc")
except TypeError as e:
    print("TypeError:", e)
del list                  # un-shadow it
print(list("abc"))
```

```output
TypeError: 'list' object is not callable
['a', 'b', 'c']
```

Avoid naming variables `list`, `dict`, `id`, `type`, `input`, `sum`, `max`, `str`.

## 3. Default values are evaluated once — at `def` time

```python
def add(item, bucket=[]):     # BUG
    bucket.append(item)
    return bucket

print(add(1))
print(add(2))
print(add.__defaults__)       # the shared list
```

```output
[1]
[1, 2]
([1, 2],)
```

The default list is created **once**, stored on the function object, and shared by every call
that doesn't pass `bucket`. The fix is a `None` sentinel:

```python
def add(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket

print(add(1), add(2))
```

```output
[1] [2]
```

The same rule makes `def log(msg, when=datetime.now())` record the **import** time on every
call.

## 4. `*args` and `**kwargs`

**In a definition**, the stars **pack**: extra positional arguments into a tuple, extra keyword
arguments into a dict.

```python
def report(title, *args, **kwargs):
    print(title, args, kwargs)

report("a")
report("b", 1, 2, unit="ms", ok=True)
```

```output
a () {}
b (1, 2) {'unit': 'ms', 'ok': True}
```

**At a call site**, the stars **unpack** a sequence into positional arguments and a dict into
keyword arguments.

```python
def connect(host, port, timeout=5):
    return f"{host}:{port} t={timeout}"

addr = ("db", 5432)
opts = {"timeout": 30}
print(connect(*addr, **opts))
```

```output
db:5432 t=30
```

Together they let a wrapper forward anything it receives — the heart of decorators (Week 2):

```python
def logged(func):
    def wrapper(*args, **kwargs):
        print("calling", func.__name__, args, kwargs)
        return func(*args, **kwargs)
    return wrapper

def power(base, exp=2):
    return base ** exp

power = logged(power)
print(power(3, exp=3))
```

```output
calling power (3,) {'exp': 3}
27
```

### Keyword-only and positional-only parameters

Everything after a bare `*` must be passed **by name**; everything before `/` must be passed
**by position**.

```python
def save(data, /, *, overwrite=False):
    return f"save {data} overwrite={overwrite}"

print(save("x", overwrite=True))
for bad in ('save("x", True)',
            'save(data="x")'):
    try:
        eval(bad)
    except TypeError as e:
        print("TypeError:", e)
```

```output
save x overwrite=True
TypeError: save() takes 1 positional argument but 2 were given
TypeError: save() got some positional-only arguments passed as keyword arguments: 'data'
```

Keyword-only flags make call sites readable: `save(rows, overwrite=True)` instead of
`save(rows, True)`.

Parameter order in a signature is always:
`positional-only, /, normal, *args (or *), keyword-only, **kwargs`.

## 5. Closures

A **closure** is an inner function that remembers variables from the scope where it was
created, even after that scope has returned.

```python
def make_multiplier(n):
    def multiply(x):
        return x * n     # n comes from the enclosing call
    return multiply

double = make_multiplier(2)
triple = make_multiplier(3)
print(double(5), triple(5))
print(double.__closure__[0].cell_contents)
```

```output
10 15
2
```

Closures capture **variables, not values**. That is the Day 4 lambda trap again:

```python
def make_all():
    fns = []
    for i in range(3):
        def f():
            return i      # looked up at call time
        fns.append(f)
    return fns

print([f() for f in make_all()])
```

```output
[2, 2, 2]
```

Freeze the current value with a default argument (`def f(i=i):`) or with
`functools.partial`.

## 6. Functions are objects

```python
def shout(s):
    return s.upper() + "!"

def apply(fn, value):
    return fn(value)

tools = {"shout": shout, "strip": str.strip}
print(apply(shout, "hi"), tools["strip"]("  ok "))
print(shout.__name__, callable(shout))
```

```output
HI! ok
shout True
```

## Interview angle

- "What happens here?" with `print(x)` before `x = 5` in a function → `UnboundLocalError`; the
  name is local for the whole body. Show the `global` fix, then argue for passing a parameter.
- "Explain the mutable default argument" → evaluated once at `def`; fix with `None`.
- "What are `*args` and `**kwargs`?" → packing into a tuple/dict in a definition, unpacking at a
  call site; why decorators need both.
- "What is a closure? Give a real use." → factories, counters, callbacks, decorators.
- "`global` vs `nonlocal`?" → module scope vs nearest enclosing function scope.

## Try it yourself (≈ 10 min)

**1.** Predict, then run.

```python
total = 0
def add_all(nums):
    for n in nums:
        total += n
    return total

try:
    print(add_all([1, 2]))
except UnboundLocalError as e:
    print(type(e).__name__)
```

````answer
`UnboundLocalError` — `total += n` assigns to `total`, so it is local to `add_all`. Fix it by
starting `total = 0` **inside** the function.
````

**2.** Predict the three lines, then run.

```python
def f(a, b=2, *args, c=4, **kw):
    print(a, b, args, c, kw)

f(1)
f(1, 5, 6, 7, c=8, d=9)
f(*[1, 2, 3], **{"c": 0})
```

````answer
```text
1 2 () 4 {}
1 5 (6, 7) 8 {'d': 9}
1 2 (3,) 0 {}
```
````

**3.** This counter never counts. Tap **Edit**, add `nonlocal hits` as the first line inside
`record`, and run.

```python
def make_tracker():
    hits = 0
    def record():
        try:
            hits += 1
        except UnboundLocalError:
            return "broken"
        return hits
    return record

r = make_tracker()
print(r(), r())
```

````answer
```python
def make_tracker():
    hits = 0
    def record():
        nonlocal hits
        hits += 1
        return hits
    return record

r = make_tracker()
print(r(), r())
```
Prints `1 2`.
````

## Check yourself

**1.** What does this print, and why?

```python
def f(x, l=[]):
    l.append(x)
    return l
print(f(1), f(2))
```

````answer
`[1, 2] [1, 2]` — both calls return the **same** default list, and `print` shows it after both
appends.
````

**2.** In `def f(*args, **kwargs)`, what types are `args` and `kwargs`?

````answer
`args` is a `tuple`, `kwargs` is a `dict`.
````

**3.** Which keyword lets an inner function rebind a variable of its outer function?

````answer
`nonlocal`.
````

**4.** Name the four scopes of LEGB in lookup order.

````answer
Local, Enclosing, Global, Built-in.
````

**5.** What does `def g(a, *, b): ...` require of the caller?

````answer
`b` must be passed by keyword: `g(1, b=2)`. `g(1, 2)` raises `TypeError`.
````
