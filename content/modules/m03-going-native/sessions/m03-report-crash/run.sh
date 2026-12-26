$CC $CFLAGS -o prog main.c || exit 1
case "$CC" in
    gcc*) exec gdb -q -nx -batch -iex 'set debuginfod enabled off' -iex 'set startup-with-shell off' -iex 'unset environment' -ex run -ex 'bt 3' ./prog ;;
    *) exec $LLDB -b -x -o 'settings set target.inherit-env false' -o 'process launch' -k 'thread backtrace -c 3' ./prog ;;
esac
