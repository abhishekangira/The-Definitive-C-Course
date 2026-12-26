#include <stdio.h>

int discount(int price, int percent) {
    int off = price * percent / 100;
    return price - off;
}

int main(void) {
    int total = 250;
    int paid = discount(total, 20);
    printf("paid = %d\n", paid);
    return 0;
}
