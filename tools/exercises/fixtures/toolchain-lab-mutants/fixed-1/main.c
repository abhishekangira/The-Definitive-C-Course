#include <stdio.h>
#include "learnc.h"
#include "luhn.h"

static int count_digits(long long number) {
    int digits = 0;
    for (long long rest = number; rest > 0 && digits < 15; rest /= 10) {
        digits++;
    }
    return digits;
}

// One number that says both how a card starts and how long it is.
static long long card_key(int prefix, int digits) {
    return prefix * 100000000LL + digits;
}

int main(void) {
    long long number;
    do {
        number = get_ll("Number: ");
    } while (number <= 0);

    long long prefix = number;
    while (prefix >= 100) {
        prefix /= 10;
    }
    int first = (int)prefix;
    long long key = card_key(first, count_digits(number));

    if (!luhn_valid(number)) {
        printf("INVALID\n");
    } else if (key == card_key(34, 15) || key == card_key(37, 15)) {
        printf("AMEX\n");
    } else if (first >= 51 && first <= 55 && key == card_key(first, 16)) {
        printf("MASTERCARD\n");
    } else if (first / 10 == 4 && (key == card_key(first, 13) || key == card_key(first, 16))) {
        printf("VISA\n");
    } else {
        printf("INVALID\n");
    }
    return 0;
}
