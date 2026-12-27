#include <stdio.h>

static void read_limit(int *limit, int requested) {
    if (requested > 0) {
        *limit = requested;
    }
}

int main(void) {
    int limit;
    read_limit(&limit, 0);
    if (limit > 100) {
        puts("large order");
    }
    return 0;
}
