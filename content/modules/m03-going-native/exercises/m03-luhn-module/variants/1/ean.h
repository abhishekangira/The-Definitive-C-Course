#ifndef EAN_H
#define EAN_H

// How many numbers ean_valid has rejected. ean.c defines it.
extern int ean_rejects;

// Returns 1 when code passes the EAN-13 check, otherwise 0.
int ean_valid(long long code);

#endif
