#include "check.h"

int main(void) {
    CHECK_EQ_LL(clamp_times(-3), 0, "a negative count prints nothing");
    CHECK_EQ_LL(clamp_times(3), 3, "a small count is kept");
    CHECK_EQ_LL(clamp_times(9), 5, "a large count stops at 5");
    return 0;
}
