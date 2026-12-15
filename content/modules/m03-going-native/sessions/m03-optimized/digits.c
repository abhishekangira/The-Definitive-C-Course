#include <stdio.h>

int digit_sum(int n) {
    int start = n;
    int sum = 0;
    while (n > 0) {
        sum += n % 10;
        n /= 10;
    }
    printf("digits of %d add up to %d\n", start, sum);
    return sum;
}

int main(void) {
    int n = 0;
    if (scanf("%d", &n) != 1) {
        return 1;
    }
    digit_sum(n);
    return 0;
}
