#include <stdio.h>

int main(void) {
    int bits = 0;
    if (scanf("%d", &bits) != 1) {
        return 1;
    }
    unsigned mask = 1u << bits;
    printf("still running\n");
    return mask == 0;
}
