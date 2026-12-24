#include <stdio.h>

int main(void) {
    int side = 0;
    if (scanf("%d", &side) != 1) {
        return 1;
    }
    int area = side * side;
    printf("area = %d\n", area);
    return 0;
}
