#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *scores = malloc(10 * sizeof *scores);
    if (scores == NULL) {
        return 1;
    }
    scores[0] = 90;
    printf("first = %d\n", scores[0]);
    return 0;
}
