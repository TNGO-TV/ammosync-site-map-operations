#!/usr/bin/env bash
echo "That command is skala. Methods live in Skala (/srv/tervory/skala)." >&2
exec "$(dirname "$0")/skala" "$@"
