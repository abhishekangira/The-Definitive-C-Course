#include <stdio.h>

static int tenth(long long n) {
    int result = n / 10;
    return result;
}

int main(void) {
    int total = 0;
    for (int i = 0; i < 3; i++) {
        int total = tenth(100LL * i);
        printf("%d\n", total);
    }
    printf("total = %d\n", total);
    return 0;
}
