# Day 1 — Names, Objects and Mutability

**Today's goal:** explain exactly what `=` does in Python, and predict when a change made through
one name shows up through another.

**Time plan (≈ 60 min):** read and run the examples (35) · try it yourself (15) · check yourself (10).

> How to use this page on a phone: every Python block has **Run**. Guess the output first, tap
> **Expected output** to check your guess, then tap **Run** to see real Python agree.

## 1. A variable is a label, not a box

Assignment never copies anything. `b = a` makes `b` a second label on the **same object**.

```python
a = [1, 2, 3]
b = a          # same list, two names
b.append(4)
print(a)
print(a is b)
print(id(a) == id(b))
```

```output
[1, 2, 3, 4]
True
True
```

`id(x)` is the identity of the object (in CPython, its memory address). Two names with the same
`id` are the same object, so a change through one is visible through the other.

## 2. `==` versus `is`

- `==` asks **"equal values?"** — it calls `__eq__`.
- `is` asks **"the same object?"** — it compares identity.

```python
x = [1, 2]
y = [1, 2]
print(x == y)   # same contents
print(x is y)   # two different lists
z = x
print(z is x)
```

```output
True
False
True
```

### Use `is` only for singletons

A **singleton** is a value with exactly one instance in the whole program: `None`, `True`,
`False`. That is why the idiom is `if value is None:` — an identity check is fast and cannot be
fooled by a class that overrides `__eq__`.

```python
class Weird:
    def __eq__(self, other):
        return True   # equal to everything!

w = Weird()
print(w == None)   # fooled
print(w is None)   # correct
```

```output
True
False
```

### The small-integer trap

CPython caches the integers −5 to 256, so they are always the same object. Bigger numbers built
at run time are not. Never use `is` to compare numbers or strings — it is an implementation
detail that changes between versions and contexts.

```python
a = int("256")
b = int("256")
print(a is b)    # cached small int

c = int("257")
d = int("257")
print(c is d)    # two separate objects
print(c == d)    # what you actually meant
```

```output
True
False
True
```

## 3. Mutable versus immutable

| Immutable (can't change in place) | Mutable (can change in place) |
|---|---|
| `int`, `float`, `bool`, `str` | `list` |
| `tuple`, `frozenset`, `bytes` | `dict` |
| `None` | `set`, `bytearray`, most of your own classes |

"Changing" an immutable value actually builds a **new object** and rebinds the name:

```python
n = 10
before = id(n)
n += 1
print(id(n) == before)   # new int object

t = (1, 2)
before = id(t)
t += (3,)
print(t, id(t) == before)  # new tuple
```

```output
False
(1, 2, 3) False
```

Mutating a list keeps the same object:

```python
nums = [1, 2]
before = id(nums)
nums += [3]          # list += extends in place
print(nums, id(nums) == before)
```

```output
[1, 2, 3] True
```

## 4. `+=` is not always the same as `x = x + ...`

For lists, `+=` calls `list.__iadd__`, which **extends the existing list**. `b = b + [3]` builds a
**new list** and rebinds `b`. The difference only shows when another name shares the object:

```python
a = [1, 2]
b = a
b += [3]       # mutates the shared list
print("after +=:", a)

a = [1, 2]
b = a
b = b + [3]    # new list, a untouched
print("after = +:", a)
print("b is", b)
```

```output
after +=: [1, 2, 3]
after = +: [1, 2]
b is [1, 2, 3]
```

## 5. Immutability is shallow

A tuple can't be re-pointed, but if it holds a list, that list can still change:

```python
t = (1, [2, 3])
t[1].append(4)
print(t)
```

```output
(1, [2, 3, 4])
```

The famous puzzle: `t[1] += [5]` **raises** and **still mutates** the list. The list's
`__iadd__` runs first (mutation succeeds), then Python tries to store the result back into
`t[1]`, which a tuple forbids.

```python
t = (1, [2, 3])
try:
    t[1] += [5]
except TypeError as e:
    print("TypeError:", e)
print(t)
```

```output
TypeError: 'tuple' object does not support item assignment
(1, [2, 3, 5])
```

## 6. Shallow copy versus deep copy

`a.copy()`, `a[:]`, `list(a)` and `copy.copy(a)` all make a **shallow** copy: a new outer list
whose items are the **same objects**. `copy.deepcopy` copies all the way down.

```python
import copy

a = [[1, 2], [3]]
shallow = a.copy()
deep = copy.deepcopy(a)

shallow[0].append(9)   # inner list is shared
print("a      :", a)
print("shallow:", shallow)
print("deep   :", deep)
print(shallow is a, shallow[0] is a[0])
```

```output
a      : [[1, 2, 9], [3]]
shallow: [[1, 2, 9], [3]]
deep   : [[1, 2], [3]]
False True
```

### The grid bug

`[[0] * 3] * 3` repeats a reference to **one** row three times.

```python
grid = [[0] * 3] * 3
grid[0][0] = 1
print(grid)   # every row changed!

fixed = [[0] * 3 for _ in range(3)]
fixed[0][0] = 1
print(fixed)  # one new row per loop
```

```output
[[1, 0, 0], [1, 0, 0], [1, 0, 0]]
[[1, 0, 0], [0, 0, 0], [0, 0, 0]]
```

## 7. How arguments are passed

Python passes **object references by assignment**. Calling `f(x)` binds the parameter name to the
same object — exactly like `param = x`. Two rules cover every case:

- **Mutating** the object (`append`, `d[k] = v`, `list +=`) is visible to the caller.
- **Rebinding** the parameter (`param = something_else`) only changes the local name.

```python
def mutate(items):
    items.append(1)     # same object

def rebind(items):
    items = [99]        # local name only

data = [0]
mutate(data)
print(data)
rebind(data)
print(data)
```

```output
[0, 1]
[0, 1]
```

The interview trap: `+=` inside a function behaves differently for lists and ints.

```python
def bump_list(x):
    x += [1]     # list: in place

def bump_int(n):
    n += 1       # int: new object, local

nums = [0]
count = 0
bump_list(nums)
bump_int(count)
print(nums, count)
```

```output
[0, 1] 0
```

## 8. Hashability — what can be a dict key

A **hashable** object has a hash that never changes during its lifetime, and equal objects have
equal hashes. Dict keys and set members must be hashable — that is how lookups are O(1) on
average.

- Hashable: `int`, `float`, `str`, `bytes`, `frozenset`, `None`, and a `tuple` **only if every
  item is hashable**.
- Not hashable: `list`, `dict`, `set`.

```python
print(hash((1, 2)) == hash((1, 2)))
for key in [(1, 2), frozenset({1}),
            [1], (1, [2]), {1}]:
    try:
        d = {key: "ok"}
        print("hashable  :", key)
    except TypeError as e:
        print("unhashable:", key, "->", e)
```

```output
True
hashable  : (1, 2)
hashable  : frozenset({1})
unhashable: [1] -> unhashable type: 'list'
unhashable: (1, [2]) -> unhashable type: 'list'
unhashable: {1} -> unhashable type: 'set'
```

### Puzzle: `1`, `1.0` and `True` are the same key

`1 == 1.0 == True` and they hash the same, so a dict treats them as one key. The **first key
object is kept**, the **last value wins**.

```python
d = {1: "int", 1.0: "float", True: "bool"}
print(d)
print(len({1, 1.0, True}))
```

```output
{1: 'bool'}
1
```

## Interview angle

- "What is the difference between `is` and `==`?" — identity vs equality; `is` only for `None`
  and other singletons. Mention the small-int cache as the reason `is` *sometimes* works.
- "Shallow vs deep copy?" — draw the shared inner list. Mention `[[0]*3]*3`.
- "Is Python pass-by-value or by-reference?" — neither: **pass by assignment** (object
  references). Mutation is visible, rebinding is not.
- "Why can't a list be a dict key?" — its hash would change when it mutates, so the dict could
  never find it again.

## Try it yourself (≈ 15 min)

Predict first, then run. Tap **Edit** only where the task says so.

**1.** Predict all three prints.

```python
a = [1, 2]
b = a
a = a + [3]
b.append(4)
print(a)
print(b)
print(a is b)
```

````answer
```text
[1, 2, 3]
[1, 2, 4]
False
```
`a = a + [3]` built a new list for `a`, so `b` was left alone on the original `[1, 2]`, which
then got `4` appended.
````

**2.** This function should not touch the caller's list. Tap **Edit**, make it return a new list
instead of mutating (change the `append` line to `return items + [value]`), and run.

```python
def add_item(items, value):
    items.append(value)
    return items

original = [1, 2]
new = add_item(original, 3)
print(original, new)
```

````answer
```python
def add_item(items, value):
    return items + [value]

original = [1, 2]
new = add_item(original, 3)
print(original, new)
```
Prints `[1, 2] [1, 2, 3]`. Building a new object leaves the caller's data alone — the safe
default for functions in data pipelines.
````

**3.** Predict, then run. Which rows change?

```python
import copy
rows = [{"id": 1}, {"id": 2}]
a = rows[:]
b = copy.deepcopy(rows)
rows[0]["id"] = 100
print(a[0]["id"], b[0]["id"])
```

````answer
`100 1` — the slice copied the list but shares the dicts; `deepcopy` copied the dicts too.
````

## Check yourself

**1.** `x = (1, [2]); x[1].append(3); print(x)` — what prints?

````answer
`(1, [2, 3])` — the tuple still points at the same list; the list itself changed.
````

**2.** Which can be dict keys: `(1, 2)`, `(1, [2])`, `frozenset({1})`, `{1}`?

````answer
`(1, 2)` and `frozenset({1})`. A tuple is hashable only if all its items are; a set is mutable.
````

**3.** Does `copy.copy([[1], [2]])` copy the inner lists?

````answer
No. It is a shallow copy: a new outer list holding the **same** inner list objects.
````

**4.** Why is `if value is None:` preferred over `if value == None:`?

````answer
`None` is a singleton, so an identity check is exact and fast, and it can't be fooled by a class
whose `__eq__` returns something unexpected.
````

**5.** `a = 1000; b = 1000` typed on two lines in the REPL: is `a is b` guaranteed?

````answer
No. Only −5…256 are guaranteed to be cached in CPython. Whether two `1000`s are the same object
depends on how the code was compiled. Compare numbers with `==`.
````
