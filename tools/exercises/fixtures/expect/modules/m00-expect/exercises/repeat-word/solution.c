#include <stdio.h>
#include <stdlib.h>

int clamp_times(int n) {
    if (n < 0) return 0;
    return n > 5 ? 5 : n;
}

int main(int argc, char *argv[]) {
    if (argc != 3) {
        fprintf(stderr, "Usage: repeat N WORD\n");
        return 2;
    }
    for (int i = 0; i < clamp_times(atoi(argv[1])); i++) puts(argv[2]);
    return 0;
}
