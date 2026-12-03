#!/usr/bin/env bash
# Installs the plugins into a running Tdarr container (server and node folders).
# Usage: install.sh [CONTAINER] [--classic | --flow] [--deps]
#   CONTAINER  container name, default tdarr
#   --classic  only the classic plugins
#   --flow     only the flow plugins
#   --deps     also apt-install mkvtoolnix inside the container (lost when the container is recreated)
set -euo pipefail

C=tdarr
DEPS=0
CLASSIC=1
FLOW=1
for a in "$@"; do
  case "$a" in
    --deps) DEPS=1 ;;
    --classic) FLOW=0 ;;
    --flow) CLASSIC=0 ;;
    -*) echo "unknown option: $a" >&2; exit 2 ;;
    *) C=$a ;;
  esac
done
[ "$CLASSIC$FLOW" = 00 ] && { echo "use --classic or --flow, not both" >&2; exit 2; }

REPO=Smiiiles/tdarr-plugins
URL="https://github.com/$REPO/releases/latest/download"
PLUGINS="Clean_Media_Renames Combined_HEVC_Opus_Transcode Custom_File_Size_Check Custom_Hardlink_Filter Custom_Image_Removal Custom_Language_Filter Custom_Modified_Date_Filter Custom_Opus_Adaptive_Surround Custom_Set_Video_Title HEVC_Bitrate_Filter"
CLASSIC_DIRS="/app/server/Tdarr/Plugins/Local /app/Tdarr_Node/assets/app/plugins/Local"
FLOW_DIRS="/app/server/Tdarr/Plugins/FlowPlugins/LocalFlowPlugins /app/Tdarr_Node/assets/app/plugins/FlowPlugins/LocalFlowPlugins"

D=docker
docker info >/dev/null 2>&1 || D="sudo docker"
$D inspect "$C" >/dev/null 2>&1 || { echo "container not found: $C" >&2; exit 1; }

HERE=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT

if [ "$CLASSIC" = 1 ]; then
  mkdir "$T/classic"
  for p in $PLUGINS; do
    f="Tdarr_Plugin_$p.js"
    if [ -f "$HERE/classic/$f" ]; then cp "$HERE/classic/$f" "$T/classic/"
    else curl -fsSL -o "$T/classic/$f" "$URL/$f"
    fi
  done
  for d in $CLASSIC_DIRS; do
    $D exec "$C" mkdir -p "$d"
    for f in "$T"/classic/*.js; do $D cp "$f" "$C:$d/"; done
    echo ">> copied $(ls "$T/classic" | wc -l) classic plugins to $C:$d"
  done
fi

if [ "$FLOW" = 1 ]; then
  if [ -d "$HERE/flow" ]; then cp -r "$HERE/flow" "$T/flow"
  else mkdir "$T/flow" && curl -fsSL "$URL/flow-plugins.tar.gz" | tar -xz -C "$T/flow"
  fi
  for d in $FLOW_DIRS; do
    $D exec "$C" mkdir -p "$d"
    $D cp "$T/flow/." "$C:$d/"
    echo ">> copied $(ls "$T"/flow/*/*/*/index.js | wc -l) flow plugins to $C:$d"
  done
  NODE_FLAT=/app/Tdarr_Node/assets/app/plugins/FlowPlugins/LocalFlowPlugins
  mkdir "$T/flat"
  for f in "$T"/flow/*/*/*/index.js; do
    v=$(basename "$(dirname "$f")")
    id=$(basename "$(dirname "$(dirname "$f")")")
    mkdir -p "$T/flat/$id/$v"
    sed "s#require(\([\"']\)\.\./#require(\1#" "$f" > "$T/flat/$id/$v/index.js"
  done
  $D cp "$T/flat/." "$C:$NODE_FLAT/"
  echo ">> copied node layout (<plugin>/<version>) to $C:$NODE_FLAT"
fi

if [ "$DEPS" = 1 ]; then
  $D exec "$C" sh -c 'apt-get update && apt-get install -y mkvtoolnix'
fi
for t in ffmpeg ffprobe mkvpropedit; do
  $D exec "$C" sh -c "command -v $t" >/dev/null || echo ">> warning: $t not found in $C (run with --deps, or provide it another way)"
done
echo ">> done. No restart needed. Classic plugins go in a library's transcode stack, flow plugins are under Local in the flow editor."
