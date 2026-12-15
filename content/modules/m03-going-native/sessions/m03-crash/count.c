#include <stdio.h>

long count_down(long n) {
    if (n == 0) {
        return 0;
    }
    return 1 + count_down(n - 1);
}

int main(void) {
    printf("%ld\n", count_down(-1));
    return 0;
}
