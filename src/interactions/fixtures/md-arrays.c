#include <stdio.h>

static void show(int first) {
    int a[2] = {first, 99};
    printf("%d %d\n", a[0], a[1]);
}

int main(void) {
    int a[3] = {10, 20, 30};
    char word[5] = "H07";
    int g[2][3] = {{1, 2, 3}, {4, 5, 6}};
    int n = 3;
    int big[40] = {0};
    show(a[1]);
    int late[2] = {7, 8};
    printf("%s %d %d %d %d\n", word, g[1][2], n, big[39], late[0]);
    return 0;
}
