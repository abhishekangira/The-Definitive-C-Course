#include <stdio.h>
#include "learnc.h"

int main(void) {
    int readings[6] = {0};
    int n = sizeof readings / sizeof readings[0];
    for (int i = 0; i < n; i++) {
        readings[i] = get_int("Reading: ");
    }
    int sum = 0;
    for (int i = 0; i <= n; i++) {
        printf("reading %d: %d\n", i + 1, readings[i]);
        sum += readings[i];
    }
    printf("sum: %d\n", sum);
    return 0;
}
