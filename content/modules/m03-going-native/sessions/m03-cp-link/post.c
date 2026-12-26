static int shipping(int grams) {
    return grams <= 1000 ? 5 : 9;
}

int post_total(int price, int grams) {
    return price + shipping(grams);
}
