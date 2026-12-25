$CC $CFLAGS -o prog main.c && exec valgrind --track-origins=yes --error-exitcode=1 ./prog
