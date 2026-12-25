#include "luhn.h"

// Returns 1 when the digits of number pass the Luhn checksum, otherwise 0.
int luhn_valid(long long number) {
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
