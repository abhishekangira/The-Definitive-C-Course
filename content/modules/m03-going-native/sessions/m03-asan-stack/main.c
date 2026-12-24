#include <stdio.h>

int main(void) {
    int squares[4] = {0};
    for (int i = 0; i <= 4; i++) {
        squares[i] = i * i;
    }
    printf("last = %d\n", squares[3]);
    return 0;
}
