#!/usr/bin/env bash
set -euo pipefail

# Download Godot 4 and verify its SHA-512 checksum against official release sums.
# Usage: tools/get_godot.sh <version> [--templates]

VERSION="${1:-}"
WITH_TEMPLATES="${2:-}"

if [[ -z "$VERSION" ]]; then
  echo "usage: tools/get_godot.sh <4.4.1|4.7.2> [--templates]" >&2
  exit 2
fi

case "$VERSION" in
  4.4.1)
    GODOT_SHA512="ef4e76880a514257175544952c61191106fdef3095b909bafed9fcbeb230c3e5533920a0f3012882dd4bbde83028a67549825794e2d2c3cf76eba7918b71370e"
    TEMPLATES_SHA512="8f461c7d6e91a0fbabfc95b1e4ca70ff1732c6f2920956a16b086ec2a85b5f7e238baf4dbce60dcc5630fae3bcb9a1fa2ae2027b92cb495c02d082705715e441"
    ;;
  4.7.2)
    GODOT_SHA512="9aa00f7a605200940bce3027a567b782f49bd8e940dd06ae9e987bd65aee1b1467edd56ed84fcdcbdd44354bf613bdbb4e5d2913e925850368e150c59ed54c65"
    TEMPLATES_SHA512="ca4d71c4d7b81dfc15d1a98baa07534aa95b03fdda78a0075b06672e1648d2e5f40980c9adc28d23e1b92e732ee7bf3461997aa804af74ec2fcd7a93ccb84079"
    ;;
  *)
    echo "unsupported Godot version: $VERSION (expected 4.4.1 or 4.7.2)" >&2
    exit 2
    ;;
esac

verify_sha512() {
  local file="$1"
  local expected="$2"
  local actual
  actual="$(sha512sum "$file" | awk '{print $1}')"
  if [[ "$actual" != "$expected" ]]; then
    echo "checksum does not match for $file" >&2
    echo "  expected: $expected" >&2
    echo "  actual:   $actual" >&2
    rm -f "$file"
    exit 1
  fi
}

mkdir -p /tmp/godot
GODOT_ZIP="/tmp/godot.zip"
GODOT_URL="https://github.com/godotengine/godot/releases/download/${VERSION}-stable/Godot_v${VERSION}-stable_linux.x86_64.zip"

curl -sSL -o "$GODOT_ZIP" "$GODOT_URL"
verify_sha512 "$GODOT_ZIP" "$GODOT_SHA512"
unzip -oq "$GODOT_ZIP" -d /tmp/godot
chmod +x "/tmp/godot/Godot_v${VERSION}-stable_linux.x86_64"
rm -f "$GODOT_ZIP"

if [[ -n "${GITHUB_ENV:-}" ]]; then
  echo "GODOT=/tmp/godot/Godot_v${VERSION}-stable_linux.x86_64" >> "$GITHUB_ENV"
fi
echo "Ready: /tmp/godot/Godot_v${VERSION}-stable_linux.x86_64"

if [[ "$WITH_TEMPLATES" == "--templates" ]]; then
  TPL_TPZ="/tmp/templates.tpz"
  TPL_URL="https://github.com/godotengine/godot/releases/download/${VERSION}-stable/Godot_v${VERSION}-stable_export_templates.tpz"
  curl -sSL -o "$TPL_TPZ" "$TPL_URL"
  verify_sha512 "$TPL_TPZ" "$TEMPLATES_SHA512"
  mkdir -p ~/.local/share/godot/export_templates /tmp/tpl
  unzip -oq "$TPL_TPZ" -d /tmp/tpl
  rm -rf ~/.local/share/godot/export_templates/"${VERSION}.stable"
  mv /tmp/tpl/templates ~/.local/share/godot/export_templates/"${VERSION}.stable"
  rm -rf "$TPL_TPZ" /tmp/tpl
  echo "Templates ready: ~/.local/share/godot/export_templates/${VERSION}.stable"
fi
