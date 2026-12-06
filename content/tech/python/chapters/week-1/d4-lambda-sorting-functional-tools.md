# Day 4 — lambda, Sorting with `key`, and the Functional Toolkit

**Today's goal:** sort anything by anything (including several keys at once), and reach for
`zip`, `enumerate`, `any`, `all` and unpacking without hesitating.

**Time plan (≈ 60 min):** lambda and sorting (25) · zip/enumerate/any/all/unpacking (20) ·
try it and check yourself (15).

## 1. `lambda` is a one-expression function

```python
double = lambda x: x * 2      # works, but…
def double2(x):               # …PEP 8 prefers def
    return x * 2
print(double(5), double2(5))
print((lambda a, b=10: a + b)(1))
```

```output
10 10
11
```

A lambda is just a function with no name and a single expression (no statements, no
`return`). Its real home is as a **throwaway argument**, mostly a `key=` function. If you are
assigning it to a name, write `def` instead — you get a real name in tracebacks.

## 2. `sorted(..., key=...)`

`key` is called **once per element**; items are ordered by what it returns.

```python
data = [(1, "b"), (2, "a"), (3, "c")]
print(sorted(data, key=lambda t: t[1]))

words = ["kiwi", "fig", "banana"]
print(sorted(words, key=len))
print(sorted(words, key=len, reverse=True))
```

```output
[(2, 'a'), (1, 'b'), (3, 'c')]
['fig', 'kiwi', 'banana']
['banana', 'kiwi', 'fig']
```

### Sort a dict by its values

```python
sales = {"north": 40, "south": 95, "east": 61}
by_value = sorted(sales.items(),
                  key=lambda kv: kv[1],
                  reverse=True)
print(by_value)
print(dict(by_value))
print(max(sales, key=sales.get))   # best region
```

```output
[('south', 95), ('east', 61), ('north', 40)]
{'south': 95, 'east': 61, 'north': 40}
south
```

`max(d, key=d.get)` iterates the **keys** and compares them by their values — the shortest way
to find "the key with the biggest value".

### Several keys at once: return a tuple

Tuples compare element by element, so a tuple key sorts by the first field, then breaks ties
with the second. Negate a number to flip just that field.

```python
emps = [
    {"name": "Riya", "dept": "data", "pay": 90},
    {"name": "Sam", "dept": "app", "pay": 70},
    {"name": "Akash", "dept": "data", "pay": 95},
    {"name": "Lee", "dept": "app", "pay": 85},
]
rows = sorted(emps,
              key=lambda e: (e["dept"], -e["pay"]))
for e in rows:
    print(e["dept"], e["pay"], e["name"])
```

```output
app 85 Lee
app 70 Sam
data 95 Akash
data 90 Riya
```

When a field can't be negated (a string you want descending), use the fact that **sorting is
stable**: sort by the secondary key first, then by the primary key.

```python
people = [("data", "Riya"), ("app", "Sam"),
          ("data", "Akash"), ("app", "Lee")]
people.sort(key=lambda p: p[1], reverse=True)
people.sort(key=lambda p: p[0])   # stable
print(people)
```

```output
[('app', 'Sam'), ('app', 'Lee'), ('data', 'Riya'), ('data', 'Akash')]
```

### `operator.itemgetter` — a faster, named `lambda`

```python
from operator import itemgetter
pairs = [("b", 2), ("a", 2), ("c", 1)]
print(sorted(pairs, key=itemgetter(1, 0)))
```

```output
[('c', 1), ('a', 2), ('b', 2)]
```

## 3. `min` and `max` take `key` and `default`

```python
words = ["pear", "fig", "banana"]
print(min(words, key=len), max(words, key=len))
print(max([], default=None))
try:
    max([])
except ValueError as e:
    print("ValueError:", e)
```

```output
fig banana
None
ValueError: max() iterable argument is empty
```

## 4. `map` and `filter` are lazy

They return iterators, not lists. In modern Python a comprehension usually reads better.

```python
nums = [1, 2, 3, 4]
m = map(lambda n: n * 10, nums)
print(type(m).__name__)        # an iterator
print(list(m))
print(list(m))                 # already used up!
print(list(filter(lambda n: n % 2, nums)))
print([n * 10 for n in nums if n % 2])
```

```output
map
[10, 20, 30, 40]
[]
[1, 3]
[10, 30]
```

An iterator can be consumed **once** — the second `list(m)` is empty. Day 7 explains why.

## 5. `zip` and `enumerate`

```python
names = ["a", "b", "c"]
scores = [90, 80]
print(list(zip(names, scores)))   # stops at shortest
print(dict(zip(names, scores)))
for i, name in enumerate(names, start=1):
    print(i, name)
```

```output
[('a', 90), ('b', 80)]
{'a': 90, 'b': 80}
1 a
2 b
3 c
```

`zip` silently drops the leftovers. In Python 3.10+, `zip(a, b, strict=True)` raises instead —
safer when lengths must match (columns and values in a CSV row, for example).

```python
try:
    list(zip([1, 2, 3], ["x"], strict=True))
except ValueError as e:
    print("ValueError:", e)

matrix = [[1, 2, 3], [4, 5, 6]]
print(list(zip(*matrix)))   # transpose
```

```output
ValueError: zip() argument 2 is shorter than argument 1
[(1, 4), (2, 5), (3, 6)]
```

## 6. `any` and `all`

Both short-circuit, and both have answers for an **empty** input that interviewers love:

```python
nums = [3, 8, 11]
print(any(n > 10 for n in nums))
print(all(n > 2 for n in nums))
print(any([]), all([]))
```

```output
True
True
False True
```

`all([])` is `True` ("no counter-example exists"). That bites in validation code: an empty batch
of rows passes `all(valid(r) for r in rows)`.

## 7. Unpacking everywhere

```python
a, b = 1, 2
a, b = b, a                 # swap, no temp
print(a, b)

head, *middle, tail = [1, 2, 3, 4, 5]
print(head, middle, tail)

def area(w, h):
    return w * h
size = (3, 4)
opts = {"w": 5, "h": 6}
print(area(*size), area(**opts))

base = {"env": "dev", "debug": False}
over = {"debug": True}
print({**base, **over})     # right side wins
```

```output
2 1
1 [2, 3, 4] 5
12 30
{'env': 'dev', 'debug': True}
```

## 8. The lambda-in-a-loop trap (preview of Day 5)

A lambda looks up variables **when it is called**, not when it is created:

```python
funcs = [lambda: i for i in range(3)]
print([f() for f in funcs])

fixed = [lambda i=i: i for i in range(3)]
print([f() for f in fixed])
```

```output
[2, 2, 2]
[0, 1, 2]
```

All three lambdas share one `i`, which ends at `2`. A default argument is evaluated at creation
time, so `i=i` freezes each value.

## Interview angle

- "Sort a list of dicts by two fields, one descending" → tuple key with a negated number, or two
  stable sorts.
- "Return the key with the highest value" → `max(d, key=d.get)`.
- "What does `zip` do with unequal lengths?" → stops at the shortest; `strict=True` to fail.
- "What is `all([])`?" → `True`. Know why.
- "Why does every lambda in my list return the same number?" → late binding; use `i=i`.

## Try it yourself (≈ 10 min)

**1.** Predict the order, then run.

```python
rows = [("b", 3), ("a", 3), ("c", 1)]
print(sorted(rows, key=lambda r: r[1]))
print(sorted(rows, key=lambda r: (-r[1], r[0])))
```

````answer
```text
[('c', 1), ('b', 3), ('a', 3)]
[('a', 3), ('b', 3), ('c', 1)]
```
The first sort keeps `b` before `a` because they tie on `3` and the sort is stable.
````

**2.** Find the top 2 products by revenue. Run it, then tap **Edit** and change `[:2]` to
`[:1]`.

```python
qty = {"tea": 10, "coffee": 4, "milk": 25}
price = {"tea": 30, "coffee": 120, "milk": 12}
revenue = {p: qty[p] * price[p] for p in qty}
top = sorted(revenue, key=revenue.get,
             reverse=True)[:2]
print(revenue)
print(top)
```

````answer
`{'tea': 300, 'coffee': 480, 'milk': 300}` and `['coffee', 'tea']` — `tea` and `milk` tie at
300 and `tea` came first, so stability keeps it ahead.
````

**3.** Predict, then run.

```python
cols = ["id", "name"]
vals = [7, "Akash", "extra"]
print(dict(zip(cols, vals)))
print(any(v == "" for v in vals), all(vals))
```

````answer
`{'id': 7, 'name': 'Akash'}` then `False True` — the extra value is silently dropped, which is
exactly why `strict=True` exists.
````

## Check yourself

**1.** Sort `[(1, 'b'), (2, 'a')]` by the second element.

````answer
```python
print(sorted([(1, 'b'), (2, 'a')], key=lambda t: t[1]))
```
`[(2, 'a'), (1, 'b')]`.
````

**2.** What does `list(zip("abc", [1, 2]))` return?

````answer
`[('a', 1), ('b', 2)]`.
````

**3.** `a, *b = "hi"` — what are `a` and `b`?

````answer
`a == 'h'` and `b == ['i']` — a starred target always collects into a **list**.
````

**4.** What is `any([])`? What is `all([])`?

````answer
`False` and `True`.
````

**5.** Why can't you iterate the same `map` object twice?

````answer
`map` returns an iterator. Iterators are single-use: once exhausted they keep raising
`StopIteration`, so the second loop sees nothing.
````
