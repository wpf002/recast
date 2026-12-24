#!/bin/sh
# Railway mounts volumes owned by root. Fix ownership, then drop privileges.
set -eu
mkdir -p "$DATA_DIR"
chown recast:recast "$DATA_DIR"
exec setpriv --reuid=recast --regid=recast --init-groups "$@"
