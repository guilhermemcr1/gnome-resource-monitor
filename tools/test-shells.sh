#!/usr/bin/env bash
# Test the extension on real GNOME Shell versions, never touching your session.
#
#   tools/test-shells.sh            GNOME 48, 49 and 50 (Fedora containers) and the installed Shell
#   tools/test-shells.sh 48 50      only these versions
#   tools/test-shells.sh host       only the installed Shell
#
# Needs Docker or Podman for the containers (about 2 GB for each version, kept as images named
# gnome-rm-test). Captures and logs go to ~/.cache/gnome-resource-monitor-shells/<version>.
set -uo pipefail

REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
OUT=${RM_SHELLS_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/gnome-resource-monitor-shells}
ENGINE=$(command -v podman || command -v docker || true)
declare -A FEDORA=([48]=42 [49]=43 [50]=44)
VERSIONS=("$@")
((${#VERSIONS[@]})) || VERSIONS=(48 49 50 host)

mkdir -p "$OUT/pack"
gnome-extensions pack --force --extra-source=src --extra-source=icons --podir=po --out-dir="$OUT/pack" "$REPO" >/dev/null || exit 1
ZIP=$OUT/pack/gnome-resource-monitor@localhost.shell-extension.zip

failed=()
for version in "${VERSIONS[@]}"; do
    dir=$OUT/$version
    rm -rf "$dir" && mkdir -p "$dir"
    if [[ $version == host ]]; then
        echo "$(gnome-shell --version) (instalado)"
        bash "$REPO/tools/shell-matrix/inside.sh" "$ZIP" "$dir" || failed+=("$version")
        continue
    fi
    release=${FEDORA[$version]:-}
    if [[ -z $release || -z $ENGINE ]]; then
        echo "versão desconhecida ou sem Docker/Podman: $version" >&2
        exit 2
    fi
    image=gnome-rm-test:fedora$release
    "$ENGINE" build -q --build-arg FEDORA="$release" -t "$image" "$REPO/tools/shell-matrix" >"$dir/build.log" 2>&1 ||
        { tail -5 "$dir/build.log" >&2; exit 1; }
    chmod 777 "$dir"
    echo "$("$ENGINE" run --rm "$image" gnome-shell --version) (Fedora $release)"
    # the sleeps are there because one test lists the five busiest processes
    "$ENGINE" run --rm --security-opt label=disable -v "$REPO:/repo:ro" -w /repo "$image" \
        bash -c 'for _ in {1..6}; do sleep 300 & done; gjs -m tests/run.js' >"$dir/unit.log" 2>&1 || failed+=("$version (unitários)")
    echo "  testes unitários: $(tail -1 "$dir/unit.log")"
    "$ENGINE" run --rm --init --memory 3g --security-opt label=disable \
        -e LIBGL_ALWAYS_SOFTWARE=1 -v "$REPO/tools/shell-matrix:/test:ro" -v "$OUT/pack:/pack:ro" -v "$dir:/out" \
        "$image" bash /test/inside.sh "/pack/$(basename "$ZIP")" /out || failed+=("$version")
done

if ((${#failed[@]})); then
    echo "❌ Falhou em: ${failed[*]} (capturas e logs em $OUT)"
    exit 1
fi
echo "✅ Passou em: ${VERSIONS[*]} (capturas em $OUT)"
