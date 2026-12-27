#include <stdio.h>

void print_money(int cents);

void print_report(int cents) {
    printf("total: ");
    print_money(cents);
}
