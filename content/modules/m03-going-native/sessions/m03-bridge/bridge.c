#include <stdio.h>

int square(int x) {
    int y = x * x;
    return y;
}

int main(void) {
    int a = 3;
    int b = square(a);
    printf("%d\n", b);
    return 0;
}
