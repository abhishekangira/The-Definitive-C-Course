#include <stdio.h>
#include "ean.h"

int main(void) {
    long long code;
    while (scanf("%lld", &code) == 1) {
        printf("%s\n", ean_valid(code) ? "ok" : "bad");
    }
    printf("rejected %d\n", ean_rejects);
    return 0;
}
