# Day 7 — Iterators, Generators and Week 1 Revision

**Today's goal:** explain the iterator protocol, write generators that stream data with flat
memory, and close the week by re-checking every trap from your diagnostic.

**Time plan (≈ 60 min):** iterators (15) · generators and pipelines (25) · revision drill (20).

## 1. Iterable versus iterator

- An **iterable** can hand out an iterator: `iter(x)` works (lists, strings, dicts, files…).
- An **iterator** produces values one at a time with `next()` and raises `StopIteration` when it
  is finished. Iterators are **single-use**.

```python
nums = [10, 20]
it = iter(nums)
print(next(it), next(it))
try:
    next(it)
except StopIteration:
    print("StopIteration: exhausted")
print(next(it, "default"))   # no exception
```

```output
10 20
StopIteration: exhausted
default
```

A `for` loop is just this protocol:

```python
nums = [1, 2, 3]
it = iter(nums)
while True:
    try:
        n = next(it)
    except StopIteration:
        break
    print(n, end=" ")
print()
```

```output
1 2 3 
```

### The exhaustion trap

A list can be looped many times. An iterator — `map`, `filter`, `zip`, a generator, an open
file — only once:

```python
squares = (n * n for n in range(4))
print(sum(squares))
print(sum(squares))     # nothing left!

pairs = zip("ab", [1, 2])
print(list(pairs), list(pairs))
```

```output
14
0
[('a', 1), ('b', 2)] []
```

If you need the values twice, store them in a list, or rebuild the iterator.

## 2. Generator functions: `yield` pauses, `next` resumes

A function containing `yield` returns a **generator** when called; none of its body runs until
you ask for a value. Each `yield` hands one value out and **freezes** the function, local
variables and all, until the next request.

```python
def countdown(n):
    print("  started")
    while n > 0:
        yield n
        n -= 1
    print("  finished")

gen = countdown(3)
print("created, nothing ran yet")
print(next(gen))
print(next(gen))
print(list(gen))   # drain the rest
```

```output
created, nothing ran yet
  started
3
2
  finished
[1]
```

Watch the order: `list(gen)` resumed the generator, collected the `1` it yielded, then kept
pulling, so the function ran to its end (printing `finished`) before `list` could return
`[1]`.

### Lazy means interleaved

```python
def produce():
    for i in range(3):
        print(f"produce {i}")
        yield i

for value in produce():
    print(f"  consume {value}")
```

```output
produce 0
  consume 0
produce 1
  consume 1
produce 2
  consume 2
```

Nothing is computed ahead. That is how a generator can walk a 50 GB file with a few kilobytes
of memory.

## 3. Generator expressions and memory

Swap the square brackets of a list comprehension for parentheses and you get a generator:

```python
import sys
as_list = [n * n for n in range(1_000_000)]
as_gen = (n * n for n in range(1_000_000))
print(sys.getsizeof(as_list) > 8_000_000)
print(sys.getsizeof(as_gen) < 500)
print(sum(as_gen))
print(sum(n * n for n in range(4)))  # no extra ()
```

```output
True
True
333332833333500000
14
```

The list holds a million values at once (~8 MB just for the pointers); the generator holds only
its current state. When a generator expression is the only argument to a call, its parentheses
can be dropped.

## 4. Pipelines — the data engineering pattern

Chain small generators. Each stage pulls one record at a time from the previous one, so the
whole pipeline streams:

```python
raw = """id,amount,status
1,120.50,paid
2,oops,paid
3,80.00,refunded
4,42.25,paid"""

def read_lines(text):
    for line in text.splitlines()[1:]:  # skip header
        yield line

def parse(lines):
    for line in lines:
        oid, amount, status = line.split(",")
        try:
            yield int(oid), float(amount), status
        except ValueError:
            print("  skipping bad row:", line)

def only_paid(rows):
    return (r for r in rows if r[2] == "paid")

total = sum(amount for _, amount, _ in
            only_paid(parse(read_lines(raw))))
print(total)
```

```output
  skipping bad row: 2,oops,paid
162.75
```

With a real file you would loop `for line in open(path)` in `read_lines` — a file object is
itself a lazy line iterator.

### Batching with `itertools`

Loading rows into a database or an API works best in batches. Python 3.12 added
`itertools.batched`; `islice` works everywhere:

```python
from itertools import batched, islice

ids = range(1, 8)
for batch in batched(ids, 3):
    print(batch)

it = iter(range(1, 8))
while chunk := list(islice(it, 3)):
    print(chunk)
```

```output
(1, 2, 3)
(4, 5, 6)
(7,)
[1, 2, 3]
[4, 5, 6]
[7]
```

`:=` (the "walrus") assigns and tests in one expression: the loop stops when `islice` returns
an empty list.

## 5. More tools you should recognise

`yield from` delegates to another iterable:

```python
def flatten(nested):
    for item in nested:
        if isinstance(item, list):
            yield from flatten(item)
        else:
            yield item

print(list(flatten([1, [2, [3, 4]], 5])))
```

```output
[1, 2, 3, 4, 5]
```

`itertools.groupby` groups **consecutive** equal keys — sort by the same key first:

```python
from itertools import groupby

events = [("b", 1), ("a", 2), ("b", 3)]
print([(k, len(list(g))) for k, g in
       groupby(events, key=lambda e: e[0])])
events.sort(key=lambda e: e[0])
print([(k, len(list(g))) for k, g in
       groupby(events, key=lambda e: e[0])])
```

```output
[('b', 1), ('a', 1), ('b', 1)]
[('a', 1), ('b', 2)]
```

A generator's `return` value travels inside `StopIteration`, and `send()` pushes a value **into**
a paused generator (it becomes the result of the `yield` expression):

```python
def running_average():
    total = count = 0
    avg = None
    while True:
        value = yield avg
        total += value
        count += 1
        avg = total / count

avg = running_average()
next(avg)              # prime: run to first yield
print(avg.send(10), avg.send(20), avg.send(60))
```

```output
10.0 15.0 30.0
```

### Your own iterator class

```python
class Countdown:
    def __init__(self, start):
        self.current = start
    def __iter__(self):
        return self
    def __next__(self):
        if self.current <= 0:
            raise StopIteration
        self.current -= 1
        return self.current + 1

print(list(Countdown(3)))
```

```output
[3, 2, 1]
```

The generator version of the same thing is four lines — that is why generators exist.

## Interview angle

- "Iterable vs iterator?" → `__iter__` only vs `__iter__` + `__next__`; iterators are
  single-use.
- "Why use generators?" → laziness: constant memory, can start producing before all input is
  read, can be infinite. Give the large-file / pipeline example.
- "List comprehension vs generator expression?" → all values in memory now vs one at a time on
  demand; a generator can be consumed only once.
- "`return` vs `yield`?" → `return` ends the function and hands back one value; `yield` hands
  back a value and **pauses**, keeping local state for the next `next()`.
- "Why does my second loop print nothing?" → the iterator was already exhausted.

## Week 1 revision drill (≈ 20 min)

These are the exact spots the diagnostic flagged. Predict each line, tap **Expected output**,
then **Run**.

```python
# 1. floor division rounds toward -infinity
print(-3 // 2, -7 % 3)
# 2. identity vs equality
a = [1]; b = [1]
print(a == b, a is b)
# 3. code-point order: uppercase first
print(sorted(["b", "A", "c"]))
# 4. & is intersection, | is union
print({1, 2, 3} & {2, 3, 4}, {1, 2} | {2, 3})
# 5. ** is power, ^ is XOR
print([i ** 2 for i in range(10) if i % 2 == 0])
print(3 ^ 2)
```

```output
-2 2
True False
['A', 'b', 'c']
{2, 3} {1, 2, 3}
[0, 4, 16, 36, 64]
1
```

```python
# 6. sorting by the second element
data = [(1, "b"), (2, "a")]
print(sorted(data, key=lambda t: t[1]))
# 7. assignment makes a name local everywhere
x = 10
def f():
    try:
        print(x)
    except UnboundLocalError:
        print("UnboundLocalError")
    x = 5
f()
# 8. *args packs a tuple, **kwargs a dict
def g(*args, **kwargs):
    return type(args).__name__, type(kwargs).__name__
print(g(1, k=2))
```

```output
[(2, 'a'), (1, 'b')]
UnboundLocalError
('tuple', 'dict')
```

```python
# 9. else only without an exception; finally always
def h(v):
    out = []
    try:
        1 / v
    except ZeroDivisionError:
        out.append("except")
    else:
        out.append("else")
    finally:
        out.append("finally")
    return out
print(h(1), h(0))
# 10. mutable default is shared
def k(x, l=[]):
    l.append(x)
    return l
print(k(1), k(2))
```

```output
['else', 'finally'] ['except', 'finally']
[1, 2] [1, 2]
```

If any line surprised you, reopen that day before taking the tests.

## Check yourself

**1.** What does `next(iter([]), "empty")` return?

````answer
`'empty'` — the default is returned instead of raising `StopIteration`.
````

**2.** `g = (x for x in range(3)); list(g); list(g)` — what is the second `list(g)`?

````answer
`[]` — the generator was exhausted by the first call.
````

**3.** What is the difference between `return` and `yield`?

````answer
`return` ends the function and gives back a single value. `yield` gives back a value and pauses
the function, keeping its local state, so the next `next()` continues right after the `yield`.
A function containing `yield` returns a generator when called.
````

**4.** Why must data be sorted before `itertools.groupby`?

````answer
`groupby` only groups **consecutive** items with the same key; unsorted data produces several
groups for the same key.
````

**5.** You must sum a column in a 30 GB CSV on a 4 GB machine. What is the shape of the code?

````answer
Iterate the file object line by line (it is lazy), parse each line in a generator, and feed a
generator expression to `sum` — memory stays flat because only one line is held at a time.
````
