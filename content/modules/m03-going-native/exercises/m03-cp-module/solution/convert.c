#include "convert.h"

int fahrenheit_tenths(int celsius) {
    return celsius * 18 + 320;
}

int is_freezing(int celsius) {
    return celsius <= 0;
}
