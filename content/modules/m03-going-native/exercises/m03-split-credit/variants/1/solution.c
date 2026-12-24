#include <stdio.h>
#include "learnc.h"
#include "coins.h"

int main(void) {
    int cents;
    do {
        cents = get_int("Cents: ");
    } while (cents < 0);

    printf("%d\n", count_coins(cents));
    return 0;
}
