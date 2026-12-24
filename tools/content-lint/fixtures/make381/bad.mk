.RECIPEPREFIX = >
A ::= 1
B != echo 2
undefine A
private C = 3
.ONESHELL:
x y &: z
D = $(file < in.txt)
all:
	echo $(file < in.txt)
all: X ::= 1
all: Y != echo 2
