#include <stdio.h>

int main(void) {
    int seen[10];
    for (int i = 0; i <= 10; i++) {
        seen[i] = 0;
    }
    long long number = 0;
    if (scanf("%lld", &number) != 1 || number < 0) {
        printf("expected a number, zero or more\n");
        return 1;
    }
    do {
        seen[number % 10]++;
        number /= 10;
    } while (number > 0);
    int different = 0;
    for (int d = 0; d < 10; d++) {
        if (seen[d] > 0) {
            different++;
        }
    }
    printf("different digits: %d\n", different);
    return 0;
}
