# Reference Makefile for Build greet in four stages (GNU Make 3.81-safe).
CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

stages:
	$(CC) -E greet.c -o greet.i
	$(CC) $(CFLAGS) -S greet.i -o greet.s
	$(CC) -c greet.s -o greet.o
	$(CC) greet.o -o greet

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f greet.i greet.s greet.o greet

.PHONY: stages test hint clean
