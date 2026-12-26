#include <stdio.h>

static void add_even(int *count, int n) {
    if (n % 2 == 0) {
        *count += 1;
    }
}

int main(void) {
    int evens;
    for (int n = 1; n <= 6; n++) {
        add_even(&evens, n);
    }
    if (evens == 123456789) {
        puts("many");
    }
    return 0;
}
