#ifndef LUHN_H
#define LUHN_H

// How many numbers luhn_valid has checked. luhn.c defines it.
extern int luhn_checks;

// Returns 1 when the digits of number pass the Luhn checksum, otherwise 0.
int luhn_valid(long long number);

#endif
