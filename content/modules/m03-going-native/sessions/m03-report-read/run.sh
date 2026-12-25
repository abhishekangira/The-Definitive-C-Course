$CC $CFLAGS -fsanitize=address -fno-omit-frame-pointer -o prog main.c && exec ./prog
