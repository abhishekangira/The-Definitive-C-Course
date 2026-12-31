#include <stdio.h>

int total(const int a[], int n) {
    int sum = 0;
    for (int i = 0; i <= n; i++) {
        sum += a[i];
    }
    return sum;
}

int main(void) {
    int steps[5] = {4000, 7500, 6200, 8100, 5400};
    printf("%d\n", total(steps, 5));
    return 0;
}
