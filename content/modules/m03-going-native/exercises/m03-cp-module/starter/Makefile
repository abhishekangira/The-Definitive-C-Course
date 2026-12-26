# Make-3.81-safe (the version macOS ships).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

# Your rules go here: weather from main.o and convert.o, and one rule for each object file.
# Recipe lines start with a TAB. The first rule in the file is what a bare `make` builds.

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f weather *.o

.PHONY: test hint clean
