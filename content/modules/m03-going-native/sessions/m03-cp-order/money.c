#include <stdio.h>

void print_money(int cents) {
    printf("%d.%02d\n", cents / 100, cents % 100);
}
