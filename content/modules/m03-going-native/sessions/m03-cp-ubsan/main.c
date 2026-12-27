#include <stdio.h>

int main(void) {
    int change = 0;
    if (scanf("%d", &change) != 1) {
        return 1;
    }
    int size = change < 0 ? -change : change;
    printf("size of change: %d\n", size);
    return 0;
}
