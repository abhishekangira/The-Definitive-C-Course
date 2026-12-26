# Make-3.81-safe (the version macOS ships).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

weather: main.o convert.o
	$(CC) $(CFLAGS) -o weather main.o convert.o

main.o: main.c convert.h
	$(CC) $(CFLAGS) -c main.c

convert.o: convert.c convert.h
	$(CC) $(CFLAGS) -c convert.c

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f weather *.o

.PHONY: test hint clean
