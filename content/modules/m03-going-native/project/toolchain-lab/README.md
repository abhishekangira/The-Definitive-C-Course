# Toolchain Lab

`credit.c` checks a card number with the Luhn checksum and prints `VISA`, `AMEX`, `MASTERCARD` or `INVALID`.
It has four bugs. First you split it into a small multi-file program, then you find and fix them.

| network | digits | starts with |
|---|---|---|
| American Express | 15 | 34 or 37 |
| Mastercard | 16 | 51 to 55 |
| Visa | 13 or 16 | 4 |

Anything else, and any number that fails the checksum, is `INVALID`.

## Step 1: split it

Use exactly these names, then delete `credit.c`:

| file | holds |
|---|---|
| `luhn.h` | the declaration of `luhn_valid`, inside an include guard |
| `luhn.c` | `doubled_value` and `luhn_valid` |
| `main.c` | `count_digits`, `card_key` and `main` |
| `Makefile` | builds `main.o` and `luhn.o` separately, then links them into `credit` |

`make` must rebuild an object file when `luhn.h` changes. Add your rules above `test:` in the `Makefile`.

## Step 2: four bug reports

These are all that the testers wrote. None says why, or where.

1. "Cards are recognised, but `make test` says the memory check fails on them."
2. "For a very short number such as `1` the answer looks right, but a tool says the program uses a value nobody set."
3. "Real 16-digit cards come out as `INVALID`."
4. "Real 13-digit and 15-digit cards come out as `INVALID`."

Useful commands: `make`, `make test`, `make hint`, `gdb ./credit` or `lldb ./credit`, and a build with
`-g -fsanitize=address,undefined`.

## Step 3: diagnosis.md

Fill in `diagnosis.md`, one section per report. `make test` checks that each section names the right file and
function and a tool from the list. It cannot judge your sentences for `symptom` and `fix`, so they are on your
honour: write what you saw and what you changed.

`make test` prints a code at the end; paste it into the course page. When every check passes it is a completion
token. Needs Node.js 18 or newer.
