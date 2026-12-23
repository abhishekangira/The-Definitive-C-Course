#include "luhn.h"

static int doubled_value(int digit) {
    int twice = digit * 2;
    return twice > 9 ? twice - 9 : twice;
}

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
    for (int pair = 0; pair < (length + 1) / 2; pair++) {
        plain += (int)(rest % 10);
        rest /= 10;
        doubled += doubled_value((int)(rest % 10));
        rest /= 10;
    }
    return (plain + doubled) % 10 == 0;
}
