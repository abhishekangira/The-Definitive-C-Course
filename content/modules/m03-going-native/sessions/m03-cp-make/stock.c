#include "stock.h"

int boxes_needed(int items, int per_box) {
    return (items + per_box - 1) / per_box;
}
