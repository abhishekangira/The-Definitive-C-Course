# Make-3.81-safe (the version macOS ships).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

credit: main.o luhn.o
	$(CC) $(CFLAGS) -o credit main.o luhn.o -lm

main.o: main.c luhn.h learnc.h
	$(CC) $(CFLAGS) -c main.c

luhn.o: luhn.c luhn.h
	$(CC) $(CFLAGS) -c luhn.c

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f credit *.o

.PHONY: test hint clean
