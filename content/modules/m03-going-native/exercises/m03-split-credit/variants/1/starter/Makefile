# Make-3.81-safe (the version macOS ships).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

# Your rules go here: cash from main.o and coins.o, and one rule for each object file.
# Recipe lines start with a TAB. The first rule in the file is what a bare `make` builds.

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f cash *.o

.PHONY: test hint clean
