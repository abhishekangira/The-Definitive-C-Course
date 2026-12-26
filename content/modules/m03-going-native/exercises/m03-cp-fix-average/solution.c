#include <stdio.h>

int main(void) {
    long long total = 0;
    int count = 0;
    int reading = 0;
    while (scanf("%d", &reading) == 1) {
        total += reading;
        count++;
    }
    if (count == 0) {
        printf("no readings\n");
        return 1;
    }
    printf("count = %d\n", count);
    printf("total = %lld\n", total);
    printf("average = %lld\n", total / count);
    return 0;
}
