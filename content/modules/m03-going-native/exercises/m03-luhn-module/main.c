#include <stdio.h>
#include "luhn.h"

int main(void) {
    long long number;
    while (scanf("%lld", &number) == 1) {
        printf("%s\n", luhn_valid(number) ? "valid" : "invalid");
    }
    printf("checked %d\n", luhn_checks);
    return 0;
}
