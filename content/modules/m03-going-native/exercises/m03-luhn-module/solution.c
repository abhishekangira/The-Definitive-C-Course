#include "luhn.h"

int luhn_checks = 0;

// A doubled digit above 9 counts as the sum of its two digits, which is the value minus 9.
static int doubled_value(int digit) {
    int twice = digit * 2;
    return twice > 9 ? twice - 9 : twice;
}

int luhn_valid(long long number) {
    luhn_checks++;
    int sum = 0;
    for (int position = 0; number > 0; position++, number /= 10) {
        int digit = (int)(number % 10);
        sum += position % 2 == 1 ? doubled_value(digit) : digit;
    }
    return sum % 10 == 0;
}
