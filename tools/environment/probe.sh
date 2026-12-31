#!/usr/bin/env bash
# Can this machine run an Ubuntu 24.04 toolchain from a plain folder, without Docker?
# Changes nothing outside one temporary folder, which it deletes. Takes one or two minutes.
export LC_ALL=C
line() { printf '%-28s %s\n' "$1:" "$2"; }
try() { # try <label> <command...>: ok, or the last line of the error
  local label=$1 out; shift
  if out=$(timeout 300 "$@" 2>&1); then line "$label" "ok ${out:+($(tail -1 <<<"$out" | cut -c1-120))}"
  else line "$label" "FAILED exit $? ($(tail -2 <<<"$out" | tr '\n' ' ' | cut -c1-300))"; return 1; fi
}
free_mb() { df -Pm "$1" | awk 'NR==2 {print $4}'; }

echo '=== tdcc probe v1 ==='
line os "$(. /etc/os-release; echo "$PRETTY_NAME") / $(uname -r) / $(uname -m)"
line user "$(id)"
line 'passwordless sudo' "$(sudo -n true >/dev/null 2>&1 && echo yes || echo no)"
line 'no_new_privs, seccomp' "$(awk '/^NoNewPrivs|^Seccomp:/ {printf "%s ", $2}' /proc/self/status)"
line 'uid_map' "$(tr -s ' \n' ' ' </proc/self/uid_map)"
line 'subuid' "$(tr '\n' ' ' </etc/subuid 2>&1)"
line 'user namespace limits' "$(for f in user/max_user_namespaces kernel/unprivileged_userns_clone kernel/apparmor_restrict_unprivileged_userns; do [ -e /proc/sys/$f ] && printf '%s=%s ' "${f#*/}" "$(cat /proc/sys/$f)"; done)"
line bwrap "$(command -v bwrap || echo missing) $(bwrap --version 2>&1 | tail -1)"
line tools "$(for t in curl tar xz zstd python3 newuidmap docker; do command -v $t >/dev/null && printf '%s ' $t || printf 'no-%s ' $t; done)"
line docker "$(timeout 20 docker info --format '{{.Driver}} {{.DockerRootDir}} images={{.Images}}' 2>&1 | tail -1 | cut -c1-200)"
line disk "$(df -Pm . | awk 'NR==2 {print $2 " MB total, " $4 " MB free"}')"

echo '--- namespaces'
try 'unshare user namespace' unshare -Ur id -u
try 'bwrap, own /proc' bwrap --ro-bind / / --dev /dev --unshare-user --unshare-pid --proc /proc true
try 'bwrap, host /proc' bwrap --ro-bind / / --dev /dev --unshare-user true

echo '--- Ubuntu 24.04 in a folder'
work=$(mktemp -d "${TMPDIR:-/tmp}/tdcc-probe.XXXXXX") || { echo 'cannot create a temporary folder'; exit 1; }
trap 'chmod -R u+rwX "$work" 2>/dev/null; rm -rf "$work"; line "free after clean-up" "$(free_mb .) MB"; echo "=== end ==="' EXIT
if (( $(free_mb "$work") < 1200 )); then echo "skipped: under 1200 MB free in $work"; exit; fi
url=https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release
case $(uname -m) in x86_64) arch=amd64 sum=e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86;;
  aarch64) arch=arm64 sum=a91d5a93010193712d346d761372b7c9db6dfcf093893161c64ca107f05914f2;; *) echo 'unknown CPU'; exit;; esac
try download curl -fsSL --max-time 120 -o "$work/base.tgz" "$url/ubuntu-base-24.04.5-base-$arch.tar.gz" || exit
echo "$sum  $work/base.tgz" | sha256sum -c --status || { echo 'checksum mismatch'; exit; }
r=$work/root; mkdir "$r"
try unpack tar -xzf "$work/base.tgz" -C "$r" --no-same-owner --exclude='dev/*' || exit
cp /etc/resolv.conf "$r/etc/resolv.conf" 2>/dev/null
box=(bwrap --unshare-user --die-with-parent --bind "$r" / --dev /dev --tmpfs /tmp --setenv PATH /usr/sbin:/usr/bin:/sbin:/bin --setenv HOME /tmp)
if "${box[@]}" --unshare-pid --proc /proc true 2>/dev/null; then box+=(--unshare-pid --proc /proc); line '/proc inside' own
else box+=(--ro-bind /proc /proc); line '/proc inside' 'shared with the host'; fi
root=("${box[@]}" --uid 0 --gid 0 --setenv DEBIAN_FRONTEND noninteractive)
try 'run Ubuntu' "${box[@]}" sh -c '. /etc/os-release; echo $PRETTY_NAME' || exit
try 'apt update' "${root[@]}" apt-get -o APT::Sandbox::User=root -o APT::Update::Error-Mode=any update || exit
try 'apt install' "${root[@]}" apt-get -o APT::Sandbox::User=root install -y -qq --no-install-recommends gcc libc6-dev gdb valgrind || exit
line 'folder size' "$(du -sm "$r" | cut -f1) MB"
cat > "$work/t.c" <<'C'
#include <stdlib.h>
int main(void) { volatile char *p = malloc(64); p[0] = 1; p = 0; return 0; }
C
run=("${box[@]}" --bind "$work" /work --chdir /work)
try 'gcc' "${run[@]}" gcc -g t.c -o t
try 'AddressSanitizer' "${run[@]}" sh -c 'gcc -g -fsanitize=address t.c -o a && ./a 2>&1 | grep -E "SUMMARY|Sanitizer"'
try 'valgrind' "${run[@]}" sh -c 'valgrind --leak-check=full ./t 2>&1 | grep "definitely lost: 64"'
"${run[@]}" gdb -q -nx -batch -ex 'break main' -ex run ./t >"$work/gdb.log" 2>&1
line 'gdb breakpoint' "$(grep -q 'Breakpoint 1, main' "$work/gdb.log" && echo ok || echo "FAILED ($(tail -2 "$work/gdb.log" | tr '\n' ' ' | cut -c1-300))")"
line 'gdb address randomisation' "$(grep -q 'Error disabling address space' "$work/gdb.log" && echo blocked || echo 'no complaint')"
