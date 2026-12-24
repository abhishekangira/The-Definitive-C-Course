#include "coins.h"

// Returns the fewest coins (25, 10, 5 and 1 cents) that make up cents.
int count_coins(int cents) {
    static const int values[] = {25, 10, 5, 1};
    int coins = 0;
    for (int i = 0; i < 4; i++) {
        coins += cents / values[i];
        cents %= values[i];
    }
    return coins;
}
