#include "ean.h"

int ean_rejects = 0;

int ean_valid(long long code) {
    int sum = 0;
    for (int position = 0; code > 0; position++, code /= 10) {
        int digit = (int)(code % 10);
        sum += position % 2 == 1 ? 3 * digit : digit;
    }
    if (sum % 10 != 0) {
        ean_rejects++;
        return 0;
    }
    return 1;
}
