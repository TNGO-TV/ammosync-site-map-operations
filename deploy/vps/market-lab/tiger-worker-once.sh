#!/bin/sh
set -eu
: "${TIGER_REPO:?absolute separate Tiger release required}"
: "${TIGER_DB:?absolute separate Tiger database required}"
: "${TIGER_EVIDENCE_ROOT:?absolute separate Tiger evidence root required}"
: "${TIGER_PROVIDER_MODULE:?real source-permitted browser provider required}"
case "$TIGER_REPO:$TIGER_DB:$TIGER_EVIDENCE_ROOT:$TIGER_PROVIDER_MODULE" in *'..'*) echo 'Parent path segments are not accepted' >&2; exit 1;; esac
case "$TIGER_PROVIDER_MODULE" in /*) ;; *) echo 'Provider must be an absolute path' >&2; exit 1;; esac
test -f "$TIGER_PROVIDER_MODULE"
cd "$TIGER_REPO"
exec /usr/local/bin/node bin/tiger.mjs worker-once
