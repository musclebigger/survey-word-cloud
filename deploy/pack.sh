#!/usr/bin/env sh
# Build both images locally and save them to one tar for servers without registry access.
# Usage: sh deploy/pack.sh [platform]   e.g. sh deploy/pack.sh linux/arm64   (default linux/amd64)
set -eu
cd "$(dirname "$0")"
platform="${1:-linux/amd64}"
tag="${TAG:-latest}"
export SURVEY_HOST_PASSWORD="${SURVEY_HOST_PASSWORD:-build-only-placeholder}" SURVEY_DOMAIN="${SURVEY_DOMAIN:-build.invalid}"
DOCKER_DEFAULT_PLATFORM="$platform" docker compose build
docker save -o "word-rise-$tag.tar" "word-rise-api:$tag" "word-rise-web:$tag"
echo "Saved deploy/word-rise-$tag.tar ($platform)"
