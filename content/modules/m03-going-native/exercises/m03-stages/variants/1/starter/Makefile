# Makefile for Build greet in four stages (GNU Make 3.81-safe).
# Run the four stages by hand, then run `make test`.
CC ?= cc

stages:
	@:

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f greet.i greet.s greet.o greet

.PHONY: stages test hint clean
