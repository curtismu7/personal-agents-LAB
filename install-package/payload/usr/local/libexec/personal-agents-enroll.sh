#!/bin/sh
# The MDM supplies two data values in a root-owned file; this script never sources it.
set -eu
# Defaults are production absolute paths. Explicit overrides exist for unprivileged temp-dir tests.
LIBEXEC=${MDM_LIBEXEC:-/usr/local/libexec}
CONFIG=${MDM_CONFIG:-/Library/Application Support/PersonalAgentsLab/enrollment.conf}
STATE_DIR=${MDM_STATE_DIR:-/Library/Application Support/PersonalAgentsLab/state}
CLIENT="$LIBEXEC/personal-agents-enroll.mjs"
NODE_BIN=${MDM_NODE_BIN:-}
if [ -z "$NODE_BIN" ]; then
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
    if [ -x "$candidate" ]; then NODE_BIN=$candidate; break; fi
  done
fi
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  printf '%s\n' '{"status":"failed","code":"node_runtime_missing"}' >&2
  exit 1
fi
# The administrator prepares the log directory and root-owned configuration.
if [ ! -f "$CLIENT" ]; then
  printf '%s\n' '{"status":"failed","code":"enrollment_client_missing"}' >&2
  exit 1
fi
if ! "$NODE_BIN" --input-type=module -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>26||(a===26&&b>=0)?0:1)' >/dev/null 2>&1; then
  printf '%s\n' '{"status":"failed","code":"node_runtime_too_old"}' >&2
  exit 1
fi
exec "$NODE_BIN" "$CLIENT" --config "$CONFIG" --state-dir "$STATE_DIR"
