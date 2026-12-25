#include <stdio.h>

int main(void) {
    int balance = 2147483000;
    int deposit = 1000;
    balance += deposit;
    printf("balance = %d\n", balance);
    return 0;
}
