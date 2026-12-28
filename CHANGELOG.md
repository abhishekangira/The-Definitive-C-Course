# Changelog

Changes to the course that learners notice, newest first. The live site deploys every merge to `main`, so each entry is dated by the day it went live (UTC) rather than by a version number. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

## 2026-12-27

### Added
- **Module 3, "Going Native: Toolchain, Debugger, Sanitizers & Make", is open.** It unlocks once you finish Module 2. Its seven lessons take you from installing a compiler on your own machine (macOS, Linux, or Windows with WSL) to compiling by hand, the debugger, sanitizers, Valgrind and `leaks`, and Makefiles. Like Modules 1 and 2 it has a warm-up quiz and a checkpoint, and its Toolchain Lab project is built and tested on your machine ([#172](https://github.com/abhishekangira/The-Definitive-C-Course/pull/172)).

### Fixed
- **Code boxes and tables that scroll sideways on a narrow screen can now be reached with the keyboard:** Tab to one, then use the arrow keys. In a memory stepper, the left and right arrows scroll the program while it is wider than its box, instead of stepping. Long lines in "put the lines in order" exercises now wrap.

## 2026-10-24

### Added
- **Ctrl+Enter (Cmd+Enter on a Mac) in a prediction box** locks in your prediction and runs the code, or reveals the output ([#133](https://github.com/abhishekangira/The-Definitive-C-Course/pull/133)).

### Changed
- **Compiler-error questions now count toward perfect lessons** ([#133](https://github.com/abhishekangira/The-Definitive-C-Course/pull/133)). In an exercise that shows a compiler error, each question it asks ("Which line is the compiler pointing at?", what is wrong, and "Which stage failed?" where it asks one) is scored on your first Check, like predictions and quiz questions. Whether the line you picked is right now shows when you press Check, not as soon as you click it.
  - **What you may lose:** if you earned a perfect mark on a lesson with one of these exercises before this change, the lesson is no longer perfect, because your earlier answers were never saved. "Perfect lessons" on the course map counts one fewer for each such lesson. Your other progress is untouched.
  - **Lessons affected** (8):
    - Module 1: lesson 1 "Hello, compiled world", 2 "Types are layouts", 3 "Control flow", 4 "Functions and scope", 6 "Read the compiler like a linter".
    - Module 2: lesson 1 "Binary and hex", 3 "Unsigned and two's complement", 4 "Bitwise operators and masks".
  - **How to get the mark back:** open the lesson and answer its compiler-error exercises again, then press Check. If every answer is right on that first Check, the lesson is perfect again. The celebration does not play a second time for a lesson it already played for.
  - **Fair warning:** that Check is scored as your first answer even though you have seen the exercise before. A wrong answer then stays wrong. Only two things in Settings clear it, and both overwrite all of this browser's progress: "Reset all progress", or importing a file and choosing "Replace my progress" when that file has no answer saved for the question.
- **"Reset all progress" also clears the perfect-lesson celebrations**, so a lesson you make perfect again after a reset celebrates again ([#133](https://github.com/abhishekangira/The-Definitive-C-Course/pull/133)).
