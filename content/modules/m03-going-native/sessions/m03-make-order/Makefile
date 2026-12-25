CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0
LDLIBS =

prog: main.o area.o
	$(CC) -o prog main.o area.o $(LDLIBS)

main.o: main.c area.h
	$(CC) $(CFLAGS) -c main.c

area.o: area.c area.h
	$(CC) $(CFLAGS) -c area.c

.PHONY: clean
clean:
	rm -f prog main.o area.o
