#!/usr/bin/env bash
set -euo pipefail

revision=$(git rev-parse --verify "${1:-HEAD}^{commit}")
output=$(realpath -m "${2:?Podaj prywatny katalog docelowy}")
umask 077
mkdir -p "$output"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
git archive "$revision" | tar -xf - -C "$scratch"
if [[ -n ${GP_PACKAGE_NODE_MODULES:-} ]]; then
  ln -s "$(realpath "$GP_PACKAGE_NODE_MODULES")" "$scratch/node_modules"
else
  (cd "$scratch" && npm ci)
fi
(cd "$scratch" && npm run build)
printf '%s\n' "$revision" > "$scratch/REVISION"
manifest=$(printf 'globalpulse-%s' "$revision")
tar --sort=name --mtime="@$(git show -s --format=%ct "$revision")" --owner=0 --group=0 --numeric-owner \
  -C "$scratch" -czf "$output/.$manifest.part" REVISION package.json package-lock.json server data/feeds.txt dist
mv -- "$output/.$manifest.part" "$output/$manifest.tgz"
(
  cd "$output"
  sha256sum "$manifest.tgz" > "$manifest.sha256"
  sha256sum -c "$manifest.sha256"
)
printf 'Commit %s\nArchive %s/%s.tgz\n' "$revision" "$output" "$manifest"
