#include <stdio.h>

int main(void) {
    int score = 0, count = 0;
    int total = 0;
    while (scanf("%d", &score) == 1) {
        total += score;
        count++;
    }
    int average = total / count;
    printf("count: %d\n", count);
    printf("average: %d\n", average);
    return 0;
}
