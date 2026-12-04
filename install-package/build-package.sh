#!/bin/sh
# Build only. This script never invokes installer, launchctl, or a managed device.
set -eu
SOURCE=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
OUTPUT=$SOURCE/build
VERSION=0.1.0
PAYLOAD_ONLY=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --output) [ "$#" -ge 2 ] && OUTPUT=$2 && shift 2 || exit 2 ;;
    --version) [ "$#" -ge 2 ] && VERSION=$2 && shift 2 || exit 2 ;;
    --payload-only) PAYLOAD_ONLY=1; shift ;;
    *) printf '%s\n' 'usage: build-package.sh [--output DIR] [--version X.Y.Z] [--payload-only]' >&2; exit 2 ;;
  esac
done
case "$VERSION" in
  ''|*[!0-9.]*|.*|*.|*..*|*.*.*.*) printf '%s\n' 'version_invalid' >&2; exit 2 ;;
  *.*.*) ;;
  *) printf '%s\n' 'version_invalid' >&2; exit 2 ;;
esac
case "$OUTPUT" in ''|/) printf '%s\n' 'output_refused' >&2; exit 2 ;; esac
if [ -e "$OUTPUT" ] || [ -L "$OUTPUT" ]; then printf '%s\n' 'output_already_exists' >&2; exit 1; fi
PAYLOAD=$OUTPUT/payload
mkdir -p "$PAYLOAD/usr/local/libexec" "$PAYLOAD/Library/LaunchDaemons"
cp "$SOURCE/payload/usr/local/libexec/personal-agents-enroll.sh" "$PAYLOAD/usr/local/libexec/"
cp "$SOURCE/enroll.mjs" "$PAYLOAD/usr/local/libexec/personal-agents-enroll.mjs"
cp "$SOURCE/payload/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist" "$PAYLOAD/Library/LaunchDaemons/"
chmod 755 "$PAYLOAD/usr/local/libexec/personal-agents-enroll.sh" "$PAYLOAD/usr/local/libexec/personal-agents-enroll.mjs"
chmod 644 "$PAYLOAD/Library/LaunchDaemons/com.pingidentity.personal-agents-enroll.plist"
printf '%s\n' "$VERSION" > "$OUTPUT/VERSION"
printf 'payload=%s\n' "$PAYLOAD"
if [ "$PAYLOAD_ONLY" -eq 1 ]; then exit 0; fi
PACKAGE=$OUTPUT/personal-agents-enrollment-$VERSION.pkg
pkgbuild --root "$PAYLOAD" --identifier com.pingidentity.personal-agents-enroll --version "$VERSION" --install-location / --ownership recommended "$PACKAGE" >/dev/null
printf 'package=%s\n' "$PACKAGE"
