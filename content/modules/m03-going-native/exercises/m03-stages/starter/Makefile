# Makefile for Build hello in four stages (GNU Make 3.81-safe).
# Run the four stages by hand, then run `make test`.
CC ?= cc

stages:
	@:

test:
	node check.mjs --cc "$(CC)"

hint:
	node check.mjs --cc "$(CC)" --hint

clean:
	rm -f hello.i hello.s hello.o hello

.PHONY: stages test hint clean
