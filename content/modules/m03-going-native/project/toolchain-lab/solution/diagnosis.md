# Diagnosis

One section for each bug report in README.md. Keep the headings and fill in every line.
`file` and `function` are where the mistake is, `tool` is what led you there
(one of: ubsan, valgrind, analyzer, gdb, lldb, watch, debugger).

## Report 1

file: main.c
function: card_key
tool: ubsan
symptom: UBSan stops with signed integer overflow.
fix: Use long long for the key.

## Report 2

file: luhn.c
function: luhn_valid
tool: analyzer
symptom: A value is used before it is set.
fix: Set doubled to 0 where it is declared.

## Report 3

file: main.c
function: count_digits
tool: gdb
symptom: The digit count of a 16-digit number is 15.
fix: Remove the limit on the loop.

## Report 4

file: luhn.c
function: luhn_valid
tool: watch
symptom: The leading digit of an odd-length number is never added.
fix: Round the number of pairs up.
