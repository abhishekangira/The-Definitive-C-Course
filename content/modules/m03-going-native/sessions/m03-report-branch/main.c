#include <stdio.h>

static void child_fee(int age, int *fee) {
    if (age < 13) {
        *fee = 5;
    }
}

int main(void) {
    int age = 0, fee;
    if (scanf("%d", &age) != 1) {
        return 1;
    }
    child_fee(age, &fee);
    int total = fee;
    printf("%d\n", total);
    return 0;
}
