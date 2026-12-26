$CC $CFLAGS -fsanitize=undefined -fno-sanitize-recover=all -o prog main.c && exec ./prog
