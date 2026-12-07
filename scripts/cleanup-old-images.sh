#!/usr/bin/env bash
# Keep the five newest images in the specified Vercel registry repository.
set -euo pipefail

repository=${1:?Usage: cleanup-old-images.sh <repository>}
export NO_UPDATE_NOTIFIER=1
vcr=(pnpm dlx --allow-build=esbuild vercel@64.0.1 vcr)
target=(--scope bryan-mendozas-projects --project actalog)

# Reject NUL bytes before xargs splits the image IDs.
images=$("${vcr[@]}" image ls "$repository" "${target[@]}" --format json --limit 100 |
  jq -e '.images | sort_by(.createdAt) | reverse |
    if any(.[].id; index("\u0000")) then error("an image ID contains a NUL byte") else . end')

jq -r '
  def show($label): "\($label) \(length) images:",
    (.[] | "  \(.id) (tags: \(.tags | join(", ")))");
  (.[:5] | show("Keeping")), "", (.[5:] | show("Cleaning up"))
' <<<"$images"

# Normalize child failures so exit 255 cannot stop xargs early.
jq --raw-output0 '.[5:][].id' <<<"$images" |
  xargs -0 -P 0 -I {} bash -c '"$@" || exit 1' _ "${vcr[@]}" image rm "$repository" {} "${target[@]}" --yes
