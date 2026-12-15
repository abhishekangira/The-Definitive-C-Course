#include <stdio.h>

// Luhn's check: from the right, double every second digit; a doubled digit over 9 counts as its two digits added up.
int luhn_sum(long long number) {
    int sum = 0;
    int position = 0;
    while (number > 0) {
        int digit = (int)(number % 10);
        if (position % 2 == 1) {
            digit *= 2;
            if (digit > 9) {
                digit -= 10;
            }
        }
        sum += digit;
        number /= 10;
        position++;
    }
    return sum;
}

int main(void) {
    long long number = 0;
    if (scanf("%lld", &number) != 1 || number <= 0) {
        printf("Number: expected a positive card number\n");
        return 1;
    }
    int sum = luhn_sum(number);
    printf("sum %d: %s\n", sum, sum % 10 == 0 ? "VALID" : "INVALID");
    return 0;
}
