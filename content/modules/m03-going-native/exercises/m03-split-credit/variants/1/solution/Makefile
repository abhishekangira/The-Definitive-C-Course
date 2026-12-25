# Make-3.81-safe (the version macOS ships).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

cash: main.o coins.o
	$(CC) $(CFLAGS) -o cash main.o coins.o -lm

main.o: main.c coins.h learnc.h
	$(CC) $(CFLAGS) -c main.c

coins.o: coins.c coins.h
	$(CC) $(CFLAGS) -c coins.c

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f cash *.o

.PHONY: test hint clean
