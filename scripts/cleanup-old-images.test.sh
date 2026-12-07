#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

script=$(dirname -- "${BASH_SOURCE[0]}")/cleanup-old-images.sh
[[ $script = /* ]] || script=$PWD/$script
[[ -r $script ]] || fail "Cannot read $script."
if grep -Fq 'back''end' "$script"; then
  fail 'The cleanup script must not name the production repository.'
fi

missing_argument() {
  local empty output status=0
  empty=$(mktemp -d)
  output=$(env -i PATH=/usr/bin:/bin HOME="$empty" /bin/bash "$script" 2>&1) || status=$?
  rm -rf -- "$empty"
  if (( status == 0 )) || ! grep -Fq 'Usage: cleanup-old-images.sh <repository>' <<<"$output"; then
    printf '%s\n' "$output" >&2
    fail 'Expected a usage error without a repository.'
  fi
}

printf 'RUN missing_argument\n'
missing_argument

: "${VERCEL_TOKEN:?Set VERCEL_TOKEN before you run this test.}"
docker info >/dev/null || fail 'Start Docker before you run this test.'

export NO_UPDATE_NOTIFIER=1
vcr=(pnpm dlx --allow-build=esbuild vercel@64.0.1 vcr)
scope=bryan-mendozas-projects
project=actalog
target=(--scope "$scope" --project "$project")
jq16_image=actalog-cleanup-test-jq16
repositories=()
scratch=$(mktemp -d)

cleanup() {
  local status=$? repository refs ref page names cursor
  local next=()
  trap '' INT TERM
  for repository in ${repositories[@]+"${repositories[@]}"}; do
    "${vcr[@]}" rm "$repository" "${target[@]}" --yes || status=1
    if refs=$(docker image ls --format '{{.Repository}}:{{.Tag}}' \
      --filter "reference=vcr.vercel.com/$scope/$project/$repository:*"); then
      while IFS= read -r ref; do
        [[ -z $ref ]] || docker image rm "$ref" || status=1
      done <<<"$refs"
    else
      status=1
    fi
  done

  while :; do
    if ! page=$("${vcr[@]}" ls "${target[@]}" --format json --limit 100 ${next[@]+"${next[@]}"}) ||
      ! names=$(jq -r '.repositories[].name' <<<"$page") ||
      ! cursor=$(jq -r '.nextCursor // empty' <<<"$page"); then
      printf 'Cannot verify repository cleanup.\n' >&2
      status=1
      break
    fi
    for repository in ${repositories[@]+"${repositories[@]}"}; do
      if grep -Fxq "$repository" <<<"$names"; then
        printf 'Leftover repository: %s\n' "$repository" >&2
        status=1
      fi
    done
    [[ -n $cursor ]] || break
    next=(--next "$cursor")
  done
  rm -rf -- "$scratch" || status=1
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

repository_name() {
  printf 'cleanup-test-%s-%s%s\n' "$(date +%s)" "$RANDOM" "$RANDOM"
}

prepare_docker() {
  local original_config=${DOCKER_CONFIG:-$HOME/.docker} context buildx
  [[ ! -d $scratch/docker ]] || return 0
  context=$(docker context show)
  buildx=$(docker info --format '{{range .ClientInfo.Plugins}}{{if eq .Name "buildx"}}{{.Path}}{{end}}{{end}}')
  [[ -x $buildx ]] || fail 'Install Docker Buildx before you run a retention test.'
  mkdir -p "$scratch/docker/cli-plugins" "$scratch/context"
  ln -s "$buildx" "$scratch/docker/cli-plugins/docker-buildx"
  if [[ -d $original_config/contexts ]]; then
    [[ $original_config = /* ]] || original_config=$PWD/$original_config
    ln -s "$original_config/contexts" "$scratch/docker/contexts"
  fi
  # Prevent Docker from selecting the host credential store.
  jq -n --arg context "$context" '{currentContext:$context,auths:{"invalid.example":{}}}' \
    >"$scratch/docker/config.json"
  DOCKER_CONFIG=$scratch/docker "${vcr[@]}" login docker "${target[@]}"
  printf 'FROM scratch\nCOPY tag /tag\n' >"$scratch/context/Dockerfile"
}

create_repository() {
  local repository=$1 interrupted=0
  # Record ownership before the trap handles a signal.
  trap 'interrupted=130' INT
  trap 'interrupted=143' TERM
  (trap '' INT TERM; "${vcr[@]}" create "$repository" "${target[@]}") ||
    fail "Could not create $repository."
  repositories+=("$repository")
  printf 'Created test repository: %s\n' "$repository"
  trap 'exit 130' INT
  trap 'exit 143' TERM
  (( interrupted == 0 )) || exit "$interrupted"
}

image_tags() {
  "${vcr[@]}" image ls "$1" "${target[@]}" --format json --limit 100 |
    jq -c '[.images[].tags] | sort'
}

seed_repository() {
  local repository=$1 tag tags
  prepare_docker
  create_repository "$repository"
  for tag in t1 t2 t3 t4 t5 t6 t7; do
    printf '%s\n' "$tag" >"$scratch/context/tag"
    DOCKER_CONFIG=$scratch/docker "${vcr[@]}" build docker "$scratch/context" \
      "$repository:$tag" "${target[@]}" --push -- --provenance=false >"$scratch/build.log" 2>&1 ||
      { cat "$scratch/build.log" >&2; fail "Could not push $repository:$tag."; }
  done
  tags=$(image_tags "$repository")
  printf 'Tags before cleanup: %s\n' "$tags"
  [[ $tags == '[["t1"],["t2"],["t3"],["t4"],["t5"],["t6"],["t7"]]' ]] ||
    fail 'Expected seven images with one tag each.'
}

assert_retention() {
  local repository=$1 status=$2 output=$3 tags removed
  printf 'Cleanup exit: %s\n%s\n' "$status" "$output"
  tags=$(image_tags "$repository")
  printf 'Tags after cleanup: %s\n' "$tags"
  (( status == 0 )) || fail 'Expected cleanup to exit 0.'
  grep -Fxq 'Keeping 5 images:' <<<"$output" || fail 'Expected a list of five images to keep.'
  grep -Fxq 'Cleaning up 2 images:' <<<"$output" || fail 'Expected a list of two images to delete.'
  removed=${output#*$'\nCleaning up 2 images:\n'}
  grep -Eq '^  [^ ]+ \(tags: t1\)$' <<<"$removed" || fail 'Expected t1 in the cleanup list.'
  grep -Eq '^  [^ ]+ \(tags: t2\)$' <<<"$removed" || fail 'Expected t2 in the cleanup list.'
  [[ $tags == '[["t3"],["t4"],["t5"],["t6"],["t7"]]' ]] || fail 'Expected only t3 through t7.'
}

listing_failure() {
  local repository output status=0
  repository=$(repository_name)
  output=$(bash "$script" "$repository" 2>&1) || status=$?
  printf 'Cleanup exit: %s\n%s\n' "$status" "$output"
  (( status != 0 )) || fail 'Expected cleanup to fail for a missing repository.'
  if grep -q '^Keeping' <<<"$output"; then
    fail 'Cleanup printed a keep list after the listing failed.'
  fi
}

retention_host() {
  local repository output status=0
  repository=$(repository_name)
  seed_repository "$repository"
  output=$(bash "$script" "$repository" 2>&1) || status=$?
  assert_retention "$repository" "$status" "$output"
}

retention_jq16() {
  local repository output version status=0
  docker build -t "$jq16_image" - >"$scratch/jq16-build.log" 2>&1 <<'DOCKERFILE' ||
FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
RUN apt-get update && apt-get install -y --no-install-recommends jq ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@12.26.0
DOCKERFILE
    { cat "$scratch/jq16-build.log" >&2; fail 'Could not build the jq 1.6 image.'; }
  version=$(docker run --rm "$jq16_image" jq --version)
  printf 'Container jq version: %s\n' "$version"
  [[ $version == jq-1.6 ]] || fail 'Expected jq-1.6 in the container.'
  repository=$(repository_name)
  seed_repository "$repository"
  output=$(docker run --rm -e VERCEL_TOKEN -v "$script:/cleanup-old-images.sh:ro" \
    "$jq16_image" bash /cleanup-old-images.sh "$repository" 2>&1) || status=$?
  assert_retention "$repository" "$status" "$output"
}

if (( $# == 0 )); then
  set -- listing_failure retention_host retention_jq16
fi
for test_case; do
  printf '\nRUN %s\n' "$test_case"
  case $test_case in
    listing_failure | retention_host | retention_jq16) "$test_case" ;;
    *) fail "Unknown test case: $test_case." ;;
  esac
  printf 'PASS %s\n' "$test_case"
done
