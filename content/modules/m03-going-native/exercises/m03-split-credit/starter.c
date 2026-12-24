#include <stdio.h>
#include "learnc.h"

// Returns 1 when the digits of number pass the Luhn checksum, otherwise 0.
static int luhn_valid(long long number) {
    int sum = 0;
    for (int position = 0; number > 0; position++, number /= 10) {
        int digit = (int)(number % 10);
        if (position % 2 == 1) {
            digit *= 2;
            if (digit > 9) {
                digit -= 9;
            }
        }
        sum += digit;
    }
    return sum % 10 == 0;
}

static const char *network(long long number) {
    int digits = 0;
    for (long long rest = number; rest > 0; rest /= 10) {
        digits++;
    }
    long long prefix = number;
    while (prefix >= 100) {
        prefix /= 10;
    }
    if (digits == 15 && (prefix == 34 || prefix == 37)) {
        return "AMEX";
    }
    if (digits == 16 && prefix >= 51 && prefix <= 55) {
        return "MASTERCARD";
    }
    if ((digits == 13 || digits == 16) && prefix / 10 == 4) {
        return "VISA";
    }
    return "INVALID";
}

int main(void) {
    long long number;
    do {
        number = get_ll("Number: ");
    } while (number <= 0);

    printf("%s\n", luhn_valid(number) ? network(number) : "INVALID");
    return 0;
}
