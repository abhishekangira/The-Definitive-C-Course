CC ?= cc
CFLAGS = -std=c17 -Wall -Wextra -pedantic -g -O0

stock: main.o stock.o
	$(CC) $(CFLAGS) -o stock main.o stock.o

main.o: main.c stock.h
	$(CC) $(CFLAGS) -c main.c

stock.o: stock.c stock.h
	$(CC) $(CFLAGS) -c stock.c

clean:
	rm -f stock *.o

.PHONY: clean
