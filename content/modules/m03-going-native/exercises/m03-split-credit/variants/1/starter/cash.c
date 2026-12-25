#include <stdio.h>
#include "learnc.h"

// Returns the fewest coins (25, 10, 5 and 1 cents) that make up cents.
static int count_coins(int cents) {
    static const int values[] = {25, 10, 5, 1};
    int coins = 0;
    for (int i = 0; i < 4; i++) {
        coins += cents / values[i];
        cents %= values[i];
    }
    return coins;
}

int main(void) {
    int cents;
    do {
        cents = get_int("Cents: ");
    } while (cents < 0);

    printf("%d\n", count_coins(cents));
    return 0;
}
