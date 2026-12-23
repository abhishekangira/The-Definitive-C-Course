#include <stdio.h>
#include "learnc.h"

static int doubled_value(int digit) {
    int twice = digit * 2;
    return twice > 9 ? twice - 9 : twice;
}

// Returns 1 when the digits of number pass the Luhn checksum, otherwise 0.
int luhn_valid(long long number) {
    int length = 0;
    for (long long n = number; n > 0; n /= 10) {
        length++;
    }

    int plain = 0;  // digits 0, 2, 4, ... counted from the right
    int doubled;    // digits 1, 3, 5, ...
    if (number >= 10) {
        doubled = 0;
    }
    long long rest = number;
    for (int pair = 0; pair < length / 2; pair++) {
        plain += (int)(rest % 10);
        rest /= 10;
        doubled += doubled_value((int)(rest % 10));
        rest /= 10;
    }
    return (plain + doubled) % 10 == 0;
}

static int count_digits(long long number) {
    int digits = 0;
    for (long long rest = number; rest > 0 && digits < 15; rest /= 10) {
        digits++;
    }
    return digits;
}

// One number that says both how a card starts and how long it is.
static int card_key(int prefix, int digits) {
    return prefix * 100000000 + digits;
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
    int key = card_key(first, count_digits(number));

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
