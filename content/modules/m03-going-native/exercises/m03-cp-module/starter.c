#include <stdio.h>
#include "convert.h"

int main(void) {
    int celsius = 0;
    int freezing = 0;
    while (scanf("%d", &celsius) == 1) {
        int tenths = fahrenheit_tenths(celsius);
        int size = tenths < 0 ? -tenths : tenths;
        printf("%d C = %s%d.%d F\n", celsius, tenths < 0 ? "-" : "", size / 10, size % 10);
        freezing += is_freezing(celsius);
    }
    printf("freezing: %d\n", freezing);
    return 0;
}
