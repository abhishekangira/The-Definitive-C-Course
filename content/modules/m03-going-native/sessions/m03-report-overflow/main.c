#include <stdio.h>

int main(void) {
    int days = 0;
    if (scanf("%d", &days) != 1) {
        return 1;
    }
    int seconds = days * 86400;
    printf("%d\n", seconds);
    return 0;
}
