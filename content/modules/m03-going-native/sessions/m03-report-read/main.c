#include <stdio.h>

int main(void) {
    int marks[3] = {70, 80, 90};
    int sum = 0;
    for (int i = 0; i <= 3; i++) {
        sum += marks[i];
    }
    printf("%d\n", sum);
    return 0;
}
