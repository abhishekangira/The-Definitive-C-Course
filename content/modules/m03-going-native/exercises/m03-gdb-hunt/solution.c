#include <stdio.h>

// Luhn's check: from the right, double every second digit; a doubled digit over 9 counts as its two digits added up.
int luhn_sum(long long number, int position) {
    if (number == 0) {
        return 0;
    }
    int digit = (int)(number % 10);
    if (position % 2 == 1) {
        digit *= 2;
        if (digit > 9) {
            digit -= 9;
        }
    }
    return digit + luhn_sum(number / 10, position + 1);
}

int main(void) {
    long long number = 0;
    if (scanf("%lld", &number) != 1 || number <= 0) {
        printf("Number: expected a positive card number\n");
        return 1;
    }
    if (luhn_sum(number, 0) % 10 == 0) {
        printf("VALID\n");
    } else {
        printf("INVALID\n");
    }
    return 0;
}
