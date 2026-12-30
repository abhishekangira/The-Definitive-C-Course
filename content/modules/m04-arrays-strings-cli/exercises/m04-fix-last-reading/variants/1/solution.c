#include <stdio.h>
#include "learnc.h"

int main(void) {
    int steps[5] = {0};
    int n = sizeof steps / sizeof steps[0];
    for (int i = 0; i < n; i++) {
        steps[i] = get_int("Steps: ");
    }
    for (int i = 0; i < n - 1; i++) {
        printf("day %d to %d: %d\n", i + 1, i + 2, steps[i + 1] - steps[i]);
    }
    return 0;
}
