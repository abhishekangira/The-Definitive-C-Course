#include <stdio.h>

int steps_down(int floor) {
    if (floor == 0) {
        return 0;
    }
    return 1 + steps_down(floor - 2);
}

int main(void) {
    printf("%d\n", steps_down(7));
    return 0;
}
