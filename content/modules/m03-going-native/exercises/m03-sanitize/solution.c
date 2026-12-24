#include <stdio.h>

int main(void) {
    int score = 0, count = 0;
    long long total = 0;
    while (scanf("%d", &score) == 1) {
        total += score;
        count++;
    }
    if (count == 0) {
        printf("no scores\n");
        return 0;
    }
    int average = (int)(total / count);
    printf("count: %d\n", count);
    printf("average: %d\n", average);
    return 0;
}
