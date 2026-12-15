# Reference Makefile for Build hello in four stages (GNU Make 3.81-safe).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

stages:
	$(CC) -E hello.c -o hello.i
	$(CC) $(CFLAGS) -S hello.i -o hello.s
	$(CC) -c hello.s -o hello.o
	$(CC) hello.o -o hello

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f hello.i hello.s hello.o hello

.PHONY: stages test hint clean
