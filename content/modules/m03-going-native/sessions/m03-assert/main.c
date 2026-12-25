#include <assert.h>
#include <stdio.h>

static int price(int quantity) {
    assert(quantity >= 0);
    return quantity * 5;
}

int main(void) {
    int quantity = 0;
    if (scanf("%d", &quantity) != 1) {
        return 1;
    }
    printf("price = %d\n", price(quantity));
    return 0;
}
