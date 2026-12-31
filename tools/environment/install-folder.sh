#!/usr/bin/env bash
# install-folder.sh <new folder> <playwright version> [ca bundle]: the Dockerfile's toolchain in a plain folder, for
# machines without root (README.md, "The folder backend"). Needs curl, tar and bubblewrap; run by cli.mjs, which
# renames the folder into place only when this exits 0. Keep its steps in line with the Dockerfile.
set -euo pipefail
dir=${1:?} playwright=${2:?} ca=${3:-}
here=$(cd "$(dirname "$0")" && pwd)
version=24.04.5
case $(uname -m) in
  x86_64) arch=amd64 node_arch=x64 sum=e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86;;
  aarch64) arch=arm64 node_arch=arm64 sum=a91d5a93010193712d346d761372b7c9db6dfcf093893161c64ca107f05914f2;;
  *) echo "No Ubuntu base recorded for $(uname -m)." >&2; exit 1;;
esac
node=$(grep -om1 'v22\.[0-9.]*[0-9]' "$here/Dockerfile")
mkdir -p "$dir/tdcc-build"
if [[ -n $ca ]]; then export CURL_CA_BUNDLE=$ca; fi
curl -fsSL -o "$dir/tdcc-build/base.tar.gz" \
  "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-$version-base-$arch.tar.gz"
sha256sum -c - <<< "$sum  $dir/tdcc-build/base.tar.gz"
tar -xzf "$dir/tdcc-build/base.tar.gz" -C "$dir" --no-same-owner --exclude='dev/*' # device nodes need real root; bwrap supplies /dev
cp /etc/resolv.conf "$dir/etc/resolv.conf"
# One user id exists inside, so apt can't switch to _apt and chown to another id fails (EINVAL): fakeroot pretends.
echo 'APT::Sandbox::User "root";' > "$dir/etc/apt/apt.conf.d/80-tdcc"
cp "$here/install-native.sh" "$dir/tdcc-build/"
box=(bwrap --unshare-user --unshare-pid --die-with-parent --uid 0 --gid 0 --bind "$dir" / --proc /proc --dev /dev --tmpfs /tmp
  --setenv PATH /usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin --setenv HOME /tdcc-build --setenv TMPDIR /tmp
  --setenv LC_ALL C --setenv DEBIAN_FRONTEND noninteractive --setenv FAKEROOTDONTTRYCHOWN 1
  --setenv PLAYWRIGHT_BROWSERS_PATH /ms-playwright --setenv npm_config_cache /tdcc-build/npm)
if [[ -n $ca ]]; then
  cp "$ca" "$dir/tdcc-build/ca.pem"
  echo 'Acquire::https::CaInfo "/tdcc-build/ca.pem";' >> "$dir/etc/apt/apt.conf.d/80-tdcc"
  for name in CURL_CA_BUNDLE SSL_CERT_FILE NODE_EXTRA_CA_CERTS; do box+=(--setenv "$name" /tdcc-build/ca.pem); done
else
  for name in CURL_CA_BUNDLE SSL_CERT_FILE NODE_EXTRA_CA_CERTS; do box+=(--unsetenv "$name"); done
fi
cat > "$dir/tdcc-build/inside.sh" <<'INSIDE'
set -euo pipefail
node=$1 file=node-$1-linux-$2.tar.xz playwright=$3
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl fakeroot
fakeroot bash /tdcc-build/install-native.sh
apt-get clean
cd /tdcc-build
curl -fsSLO "https://nodejs.org/dist/$node/SHASUMS256.txt"
curl -fsSLO "https://nodejs.org/dist/$node/$file"
awk -v file="$file" '$2 == file {print}' SHASUMS256.txt | sha256sum -c -
tar -xJf "$file" -C /usr/local --strip-components=1 --no-same-owner
fakeroot npx -y -p "@playwright/test@$playwright" playwright install --with-deps chromium
apt-get clean
rm -f /etc/apt/apt.conf.d/80-tdcc
INSIDE
"${box[@]}" /bin/bash /tdcc-build/inside.sh "$node" "$node_arch" "$playwright" </dev/null
rm -rf "${dir:?}/tdcc-build" "${dir:?}/var/lib/apt/lists"
