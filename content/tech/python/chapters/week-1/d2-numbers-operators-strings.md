# Day 2 — Numbers, Operators and Strings

**Today's goal:** never get caught by `//` with negatives, `^` versus `**`, float rounding, or
how strings sort.

**Time plan (≈ 60 min):** numbers and operators (20) · strings and formatting (20) · try it (10) ·
check yourself (10).

## 1. Three kinds of division

| Operator | Meaning | `7, 2` | `-7, 2` |
|---|---|---|---|
| `/` | true division, **always** a float | `3.5` | `-3.5` |
| `//` | floor division, rounds **down** (towards −∞) | `3` | `-4` |
| `%` | remainder, takes the **sign of the divisor** | `1` | `1` |

```python
print(7 / 2, 7 // 2, 7 % 2)
print(-7 / 2, -7 // 2, -7 % 2)
print(7 // -2, 7 % -2)
print(6 / 3)          # still a float
print(divmod(-7, 2))  # (quotient, remainder)
```

```output
3.5 3 1
-3.5 -4 1
-4 -1
2.0
(-4, 1)
```

`//` and `%` always satisfy `a == (a // b) * b + a % b`. Because `-7 // 2` is `-4`, the
remainder has to be `1`.

### Floor versus truncate versus round

```python
import math
print(int(-3.7))          # truncates toward 0
print(math.floor(-3.7))   # rounds down
print(math.ceil(-3.2))    # rounds up
print(round(2.5), round(3.5))  # banker's rounding
print(round(2.675, 2))    # float surprise
```

```output
-3
-4
-3
2 4
2.67
```

`round()` rounds halves to the **even** neighbour ("banker's rounding"), so `2.5 → 2` and
`3.5 → 4`. `2.675` is stored as `2.67499999…`, so it rounds down.

## 2. Power, XOR and precedence

`**` is power. `^` is **bitwise XOR** — a classic slip when writing "squared" from memory.

```python
print(3 ** 2)      # power
print(3 ^ 2)       # XOR: 0b11 ^ 0b10 = 0b01
print(2 ** 3 ** 2) # right-associative: 2 ** 9
print(-2 ** 2)     # ** binds tighter than unary -
print((-2) ** 2)
print(pow(2, 10, 1000))  # (2**10) % 1000, fast
```

```output
9
1
512
-4
4
24
```

## 3. Integers never overflow; `bool` is an `int`

```python
print(2 ** 100)
print(True + True, isinstance(True, int))
flags = [True, False, True, True]
print(sum(flags))   # count the Trues
```

```output
1267650600228229401496703205376
2 True
3
```

## 4. Floats are binary approximations

```python
print(0.1 + 0.2)
print(0.1 + 0.2 == 0.3)

import math
print(math.isclose(0.1 + 0.2, 0.3))
```

```output
0.30000000000000004
False
True
```

For money, use `Decimal` built **from strings**, or store integer paise/cents.

```python
from decimal import Decimal, ROUND_HALF_UP

print(Decimal("0.1") + Decimal("0.2"))
print(Decimal(0.1))   # from a float: inherits the error
price = Decimal("2.675")
print(price.quantize(Decimal("0.01"),
                     rounding=ROUND_HALF_UP))
```

```output
0.3
0.1000000000000000055511151231257827021181583404541015625
2.68
```

NaN is not equal to anything, including itself:

```python
import math
nan = float("nan")
print(nan == nan, math.isnan(nan))
```

```output
False True
```

## 5. Comparison chaining

`a < b < c` means `a < b and b < c`, with `b` evaluated once.

```python
x = 5
print(1 < x < 10)
print(1 < x > 3)     # legal: 1 < x and x > 3
print(1 == 1.0)      # int and float compare by value
```

```output
True
True
True
```

## 6. Strings are immutable sequences

Indexing out of range raises; **slicing never does** — it just returns fewer characters.

```python
s = "hello"
print(s[1:4], s[::-1], s[-2:], s[:100])
try:
    s[0] = "H"
except TypeError as e:
    print("TypeError:", e)
try:
    s[10]
except IndexError as e:
    print("IndexError:", e)
```

```output
ell olleh lo hello
TypeError: 'str' object does not support item assignment
IndexError: string index out of range
```

### Methods you should be able to use without looking

```python
line = "  id, name ,city  "
print(line.strip())
print(line.strip().split(","))
print([p.strip() for p in line.split(",")])
print("a  b".split(), "a  b".split(" "))
print("-".join(["2026", "12", "06"]))
print("data.csv".endswith((".csv", ".tsv")))
print("banana".find("x"), "banana".count("a"))
print("Hello".replace("l", "L", 1))
```

```output
id, name ,city
['id', ' name ', 'city']
['id', 'name', 'city']
['a', 'b'] ['a', '', 'b']
2026-12-06
True
-1 3
HeLlo
```

`split()` with no argument splits on **runs** of whitespace and drops empty strings;
`split(" ")` splits on every single space. `find` returns `-1`; `index` raises `ValueError`.

`join` only accepts strings:

```python
ids = [1, 2, 3]
try:
    ",".join(ids)
except TypeError as e:
    print("TypeError:", e)
print(",".join(map(str, ids)))
```

```output
TypeError: sequence item 0: expected str instance, int found
1,2,3
```

Building a string in a loop with `+=` creates a new string each time; collect parts in a list
and `join` once.

## 7. f-strings: the formats interviews expect

```python
pi = 3.14159
n = 1234567
rate = 0.256
name = "Akash"
print(f"{pi:.2f}")      # 2 decimals
print(f"{n:,}")         # thousands separator
print(f"{rate:.1%}")    # percentage
print(f"[{name:>8}]")   # right-align, width 8
print(f"[{name:<8}]")   # left-align
print(f"{42:05d}")      # zero-pad
print(f"{name!r}")      # repr()
print(f"{n=}")          # self-documenting
```

```output
3.14
1,234,567
25.6%
[   Akash]
[Akash   ]
00042
'Akash'
n=1234567
```

## 8. Unicode and how strings sort

Strings compare **character by character by code point** (`ord`). All uppercase ASCII letters
(65–90) come before all lowercase ones (97–122).

```python
print(ord("A"), ord("Z"), ord("a"), chr(98))
print(sorted(["b", "A", "c", "B"]))
print("Zebra" < "apple")
print(sorted(["b", "A", "c", "B"],
             key=str.lower))
```

```output
65 90 97 b
['A', 'B', 'b', 'c']
True
['A', 'b', 'B', 'c']
```

With `key=str.lower`, `"b"` and `"B"` both become `"b"` — a tie — so they keep their **original
order** (Python's sort is stable). To make ties deterministic, add a tie-breaker:

```python
words = ["b", "A", "c", "B"]
print(sorted(words, key=lambda w: (w.lower(), w)))
print(sorted(words, key=str.casefold))
```

```output
['A', 'B', 'b', 'c']
['A', 'b', 'B', 'c']
```

`casefold()` is a stronger `lower()` for non-English text (`"ß".casefold() == "ss"`).

### The data-engineering trap: numbers stored as text

```python
ids = ["10", "9", "100", "2"]
print(sorted(ids))           # text order
print(sorted(ids, key=int))  # numeric order
print("10" < "9")
```

```output
['10', '100', '2', '9']
['2', '9', '10', '100']
True
```

Files named `part-1, part-10, part-2` sort the same wrong way. Sort by a numeric key.

## Interview angle

- "What is `-7 // 2`?" → `-4`, because `//` floors. Follow-up: `-7 % 2` → `1`.
- "Why is `0.1 + 0.2 != 0.3`?" → binary floating point; use `math.isclose` or `Decimal`.
- "How would you store currency?" → `Decimal` from strings or integer minor units; never `float`.
- "Sort these names case-insensitively" → `sorted(names, key=str.casefold)`.
- Spot the bug: `squares = [i ^ 2 for i in nums]` — `^` is XOR, so the answer is `i ** 2`.

## Try it yourself (≈ 10 min)

**1.** Predict each value, then run.

```python
print(-9 // 4, -9 % 4)
print(9 // -4, 9 % -4)
print(divmod(17, 5))
```

````answer
```text
-3 3
-3 -3
(3, 2)
```
`-9 / 4 = -2.25` floors to `-3`; the remainder must make `-3 * 4 + r == -9`, so `r = 3`.
````

**2.** Split this bill of ₹100 three ways in paise so the parts add back up exactly. Run it as is.

```python
total_paise = 100_00
parts = 3
base, extra = divmod(total_paise, parts)
shares = [base + (1 if i < extra else 0)
          for i in range(parts)]
print(shares, sum(shares) == total_paise)
print([f"₹{s / 100:.2f}" for s in shares])
```

````answer
`[3334, 3333, 3333] True` and `['₹33.34', '₹33.33', '₹33.33']`. `divmod` gives the even share
and how many paise are left over to hand out — no rounding error possible.
````

**3.** Predict the order, then run.

```python
files = ["part-10.csv", "Part-2.csv", "part-1.csv"]
print(sorted(files))
num = lambda f: int(f.split("-")[1].split(".")[0])
print(sorted(files, key=num))
```

````answer
```text
['Part-2.csv', 'part-1.csv', 'part-10.csv']
['part-1.csv', 'Part-2.csv', 'part-10.csv']
```
Uppercase `P` (80) sorts before lowercase `p` (112); the numeric key fixes both problems.
````

## Check yourself

**1.** What do `3/2`, `3//2` and `-3//2` return?

````answer
`1.5`, `1` and `-2`.
````

**2.** What does `print(2 ** 3 ** 2, -2 ** 2)` print?

````answer
`512 -4` — `**` is right-associative and binds tighter than unary minus.
````

**3.** What does `sorted(["b", "A", "c"])` return, and why?

````answer
`['A', 'b', 'c']` — strings compare by code point and `"A"` (65) is lower than `"b"` (98).
````

**4.** What does `f"{0.5:.0%}"` produce?

````answer
`'50%'`.
````

**5.** `round(0.5)`, `round(1.5)`, `round(2.5)` → ?

````answer
`0`, `2`, `2` — halves round to the even neighbour.
````
