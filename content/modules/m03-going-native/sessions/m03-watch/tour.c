#include <stdio.h>

int digit_sum(int n) {
    int sum = 0;
    while (n > 0) {
        sum += n % 10;
        n /= 10;
    }
    return sum;
}

int main(void) {
    int n = 0, total = 0;
    for (int i = 1; scanf("%d", &n) == 1; i++) {
        int s = digit_sum(n);
        total += s;
        printf("%d: %d\n", i, s);
    }
    printf("total = %d\n", total);
    return 0;
}
