#!/usr/bin/env bash
# Installs the plugins into a running Tdarr container (both plugin folders).
# Usage: install.sh [CONTAINER] [--deps]
#   CONTAINER  container name, default tdarr
#   --deps     also apt-install mkvtoolnix and exiftool inside the container (lost when the container is recreated)
set -euo pipefail

C=tdarr
DEPS=0
for a in "$@"; do
  case "$a" in
    --deps) DEPS=1 ;;
    -*) echo "unknown option: $a" >&2; exit 2 ;;
    *) C=$a ;;
  esac
done

REPO=Smiiiles/tdarr-plugins
PLUGINS="Clean_Media_Renames Combined_HEVC_Opus_Transcode Custom_File_Size_Check Custom_Hardlink_Filter Custom_Image_Removal Custom_Language_Filter Custom_Modified_Date_Filter Custom_Opus_Adaptive_Surround Custom_Set_Video_Title HEVC_Bitrate_Filter"
DIRS="/app/server/Tdarr/Plugins/Local /app/Tdarr_Node/assets/app/plugins/Local"

D=docker
docker info >/dev/null 2>&1 || D="sudo docker"
$D inspect "$C" >/dev/null 2>&1 || { echo "container not found: $C" >&2; exit 1; }

HERE=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || pwd)
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
for p in $PLUGINS; do
  f="Tdarr_Plugin_$p.js"
  if [ -f "$HERE/$f" ]; then cp "$HERE/$f" "$T/"
  else curl -fsSL -o "$T/$f" "https://github.com/$REPO/releases/latest/download/$f"
  fi
done

for d in $DIRS; do
  $D exec "$C" mkdir -p "$d"
  for f in "$T"/*.js; do $D cp "$f" "$C:$d/"; done
  echo ">> copied $(ls "$T" | wc -l) plugins to $C:$d"
done

if [ "$DEPS" = 1 ]; then
  $D exec "$C" sh -c 'apt-get update && apt-get install -y mkvtoolnix libimage-exiftool-perl'
fi
for t in ffmpeg ffprobe mkvpropedit exiftool; do
  $D exec "$C" sh -c "command -v $t" >/dev/null || echo ">> warning: $t not found in $C (run with --deps, or provide it another way)"
done
echo ">> done. No restart needed. Add the plugins to your library's transcode stack."
