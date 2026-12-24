# ::= and != in a comment are fine
CC ?= cc
CFLAGS := -g
CFLAGS += -Wall
private.o: private.c
	test 1 != 2 && echo "$$(file x) &: ::="
.PHONY: clean
