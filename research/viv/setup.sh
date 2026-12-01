#!/usr/bin/env bash
# Linux/WSL research setup. Installs third-party tooling only; does not alter the P2 source.
set -euo pipefail
lab=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$lab/../.." && pwd)
export npm_config_cache=${npm_config_cache:-"${TMPDIR:-/tmp}/shoujo-viv-npm-cache"}
pin=469cc46e6370f8021ca0e5f9b1cc67c05b61bc76
upstream=${VIV_UPSTREAM:-"${TMPDIR:-/tmp}/shoujo-viv-$pin"}
if [ ! -d "$upstream/.git" ]; then
  git clone --no-checkout https://github.com/siftystudio/viv.git "$upstream"
  git -C "$upstream" checkout --detach "$pin"
fi
upstream=$(cd "$upstream" && pwd)
test "$(git -C "$upstream" rev-parse HEAD)" = "$pin" || { echo "Wrong Viv revision" >&2; exit 1; }
(cd "$repo"; npm ci)
(cd "$upstream"; npm ci --workspace runtimes/js; npm run build --workspace runtimes/js)
mkdir -p "$lab/node_modules/@siftystudio"
if [ ! -e "$lab/node_modules/@siftystudio/viv-runtime" ]; then
  ln -s "$upstream/runtimes/js" "$lab/node_modules/@siftystudio/viv-runtime"
fi
linked=$(cd "$lab/node_modules/@siftystudio/viv-runtime" && pwd -P)
test "$linked" = "$upstream/runtimes/js" || { echo "Dependency points to another Viv clone" >&2; exit 1; }
(cd "$lab"; node run.ts; node build.mjs)
