# Day 3 — Collections and Comprehensions

**Today's goal:** pick the right container without thinking, use set operators correctly, and
write any comprehension — with filters, conditionals and nesting — on the first try.

**Time plan (≈ 60 min):** list/tuple/dict (20) · sets (10) · comprehensions (15) · try it and
check yourself (15).

## 1. Which container?

| Need | Use | Why |
|---|---|---|
| Ordered, will grow or change | `list` | O(1) append, O(1) index |
| Fixed record, or a dict key | `tuple` | immutable, hashable if items are |
| Look things up by key | `dict` | O(1) average lookup, keeps insertion order |
| Uniqueness, fast `in`, set maths | `set` | O(1) average membership |

`x in a_list` scans the whole list (O(n)); `x in a_set` or `x in a_dict` is a hash lookup.

## 2. Lists

```python
nums = [3, 1, 2]
nums.append([4, 5])   # adds ONE item: a list
print(nums)
nums = [3, 1, 2]
nums.extend([4, 5])   # adds each item
print(nums)
nums.insert(0, 9)     # O(n): shifts everything
print(nums)
last = nums.pop()     # O(1): from the end
first = nums.pop(0)   # O(n): from the front
print(last, first, nums)
```

```output
[3, 1, 2, [4, 5]]
[3, 1, 2, 4, 5]
[9, 3, 1, 2, 4, 5]
5 9 [3, 1, 2, 4]
```

A Day 1 callback worth predicting: `print` receives the **same list object** twice, and only
formats it after every argument has been evaluated.

```python
nums = [1, 2, 3]
print(nums, nums.pop(), nums)
```

```output
[1, 2] 3 [1, 2]
```

### `sort()` returns `None`

```python
data = [3, 1, 2]
result = data.sort()     # sorts in place
print(result, data)
print(sorted([3, 1, 2], reverse=True))
```

```output
None [1, 2, 3]
[3, 2, 1]
```

`data = data.sort()` is a classic bug: it throws the list away and keeps `None`. Use
`data.sort()` to sort in place or `sorted(data)` to get a new list from any iterable.

## 3. Tuples and unpacking

```python
point = (3, 4)
x, y = point          # unpacking
single = (5,)         # the comma makes the tuple
not_tuple = (5)
print(x, y, type(single).__name__, type(not_tuple).__name__)

first, *rest = [1, 2, 3, 4]
*init, last = "abcd"
print(first, rest, init, last)
```

```output
3 4 tuple int
1 [2, 3, 4] ['a', 'b', 'c'] d
```

## 4. Dictionaries

Since Python 3.7 a dict **keeps insertion order**.

```python
stock = {"apple": 3, "pear": 0}
print(stock.get("kiwi"))        # None
print(stock.get("kiwi", 0))     # default
try:
    stock["kiwi"]
except KeyError as e:
    print("KeyError:", e)

stock.update({"kiwi": 5, "apple": 4})
print(stock)
print(stock.pop("pear"), stock.pop("nope", "n/a"))
print(stock | {"fig": 1})       # merge (3.9+)
```

```output
None
0
KeyError: 'kiwi'
{'apple': 4, 'pear': 0, 'kiwi': 5}
0 n/a
{'apple': 4, 'kiwi': 5, 'fig': 1}
```

### `setdefault`: get-or-insert in one call

Grouping is the textbook use:

```python
rows = [("IN", "Akash"), ("US", "Sam"),
        ("IN", "Riya")]
by_country = {}
for country, name in rows:
    by_country.setdefault(country, []).append(name)
print(by_country)
```

```output
{'IN': ['Akash', 'Riya'], 'US': ['Sam']}
```

### Iterate with `.items()`

```python
scores = {"a": 90, "b": 72}
for name, score in scores.items():
    print(name, score)
print(list(scores.keys()), list(scores.values()))
```

```output
a 90
b 72
['a', 'b'] [90, 72]
```

Never add or remove keys while looping over a dict — Python raises `RuntimeError`. Loop over
`list(d)` instead.

```python
d = {"a": 1, "b": 0, "c": 2}
try:
    for k in d:
        if d[k] == 0:
            del d[k]
except RuntimeError as e:
    print("RuntimeError:", e)

d = {"a": 1, "b": 0, "c": 2}
for k in list(d):          # snapshot of keys
    if d[k] == 0:
        del d[k]
print(d)
```

```output
RuntimeError: dictionary changed size during iteration
{'a': 1, 'c': 2}
```

## 5. Sets and their four operators

```python
a = {1, 2, 3}
b = {2, 3, 4}
print(a & b)   # intersection: in both
print(a | b)   # union: in either
print(a - b)   # difference: in a, not b
print(a ^ b)   # symmetric difference: in exactly one
```

```output
{2, 3}
{1, 2, 3, 4}
{1}
{1, 4}
```

Memory hook: `&` = **and** (both), `|` = **or** (either). Methods do the same and accept any
iterable: `a.intersection([2, 9])`.

```python
empty = {}
print(type(empty).__name__, type(set()).__name__)
print({1, 2, 2, 3} & {2, 3, 4})
print(len({"a", "A", "a"}))
```

```output
dict set
{2, 3}
2
```

`{}` is an empty **dict**. Write `set()` for an empty set.

### Order-preserving de-duplication

`set()` loses order. `dict.fromkeys` keeps the first occurrence in order:

```python
events = ["b", "a", "b", "c", "a"]
print(list(dict.fromkeys(events)))
```

```output
['b', 'a', 'c']
```

## 6. Comprehensions

The shape is always **expression — loop — optional filter**:

```python
squares = [n ** 2 for n in range(6)]
evens_sq = [n ** 2 for n in range(10) if n % 2 == 0]
print(squares)
print(evens_sq)
```

```output
[0, 1, 4, 9, 16, 25]
[0, 4, 16, 36, 64]
```

### Filter (`if` at the end) versus choose (`if … else` at the start)

```python
nums = [1, 2, 3, 4]
only_even = [n for n in nums if n % 2 == 0]
labels = ["even" if n % 2 == 0 else "odd"
          for n in nums]
print(only_even)
print(labels)
```

```output
[2, 4]
['odd', 'even', 'odd', 'even']
```

A trailing `if` **drops** items. A conditional expression at the front **keeps every item** and
chooses its value. `[x for x in nums if x else 0]` is a syntax error.

### Dict and set comprehensions

```python
words = ["data", "is", "king", "ok"]
lengths = {w: len(w) for w in words if len(w) > 2}
initials = {w[0] for w in words}
inverted = {v: k for k, v in lengths.items()}
print(lengths)
print(sorted(initials))
print(inverted)
```

```output
{'data': 4, 'king': 4}
['d', 'i', 'k', 'o']
{4: 'king'}
```

Inverting a dict loses data when values repeat: `4` appeared twice, the last one wins.

### Nested loops read left to right, like nested `for` statements

```python
pairs = [(i, j) for i in range(2) for j in "ab"]
print(pairs)

matrix = [[1, 2, 3], [4, 5, 6]]
flat = [x for row in matrix for x in row]
transposed = [[row[c] for row in matrix]
              for c in range(3)]
print(flat)
print(transposed)
```

```output
[(0, 'a'), (0, 'b'), (1, 'a'), (1, 'b')]
[1, 2, 3, 4, 5, 6]
[[1, 4], [2, 5], [3, 6]]
```

`[x for row in matrix for x in row]` is the same order as:

```python
matrix = [[1, 2], [3]]
flat = []
for row in matrix:
    for x in row:
        flat.append(x)
print(flat)
```

```output
[1, 2, 3]
```

Readability rule: once a comprehension needs two loops **and** conditions, write normal loops.

## Interview angle

- "Remove duplicates but keep order" → `list(dict.fromkeys(items))`.
- "Find common elements of two lists" → `set(a) & set(b)` (mention it loses order and
  duplicates).
- "Count word frequencies" → `dict.get(w, 0) + 1`, or `collections.Counter` (Week 2).
- "Why is `x in list` slow and `x in set` fast?" → linear scan vs hash lookup.
- Spot the bug: `result = data.sort()` and `{}` used as an empty set.

## Try it yourself (≈ 10 min)

**1.** Predict, then run.

```python
a = {"x", "y", "z"}
b = {"y", "z", "w"}
print(sorted(a & b), sorted(a | b))
print(sorted(a - b), sorted(b - a), sorted(a ^ b))
```

````answer
```text
['y', 'z'] ['w', 'x', 'y', 'z']
['x'] ['w'] ['w', 'x']
```
````

**2.** Customers who bought in January but **not** in February. Run it.

```python
jan = ["c1", "c2", "c3", "c2"]
feb = ["c2", "c4"]
churned = sorted(set(jan) - set(feb))
print(churned)
```

````answer
`['c1', 'c3']` — set difference answers "in A but not in B" directly.
````

**3.** Group these orders by status into a dict of lists. Predict, then run.

```python
orders = [("o1", "paid"), ("o2", "new"),
          ("o3", "paid")]
by_status = {}
for oid, status in orders:
    by_status.setdefault(status, []).append(oid)
print(by_status)
```

````answer
`{'paid': ['o1', 'o3'], 'new': ['o2']}` — keys appear in first-seen order.
````

## Check yourself

**1.** What does `{1, 2, 2, 3} & {2, 3, 4}` give?

````answer
`{2, 3}` — `&` is intersection. (`|` would give `{1, 2, 3, 4}`.)
````

**2.** Write a one-line comprehension for the squares of the even numbers in `range(10)`.

````answer
```python
print([i ** 2 for i in range(10) if i % 2 == 0])
```
`[0, 4, 16, 36, 64]`. Remember: `**` is power, `^` is XOR, and the filter is `i % 2 == 0`.
````

**3.** What is `type({})`?

````answer
`dict`. An empty set is `set()`.
````

**4.** What is the difference between `d["k"]` and `d.get("k")` when the key is missing?

````answer
`d["k"]` raises `KeyError`; `d.get("k")` returns `None` (or the default you pass).
````

**5.** What does `[x if x > 0 else 0 for x in [-1, 2, -3]]` produce?

````answer
`[0, 2, 0]` — a conditional expression at the front keeps every element and picks its value.
````
