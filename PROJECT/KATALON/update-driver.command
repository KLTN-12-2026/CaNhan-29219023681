#!/bin/zsh
set -eu
cd "${0:A:h}"
chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
version="$("$chrome" --version | awk '{print $NF}')"
build="${version%.*}"
platform=mac-arm64
[[ "$(uname -m)" == arm64 ]] || platform=mac-x64
mkdir -p .runtime
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl -fsSL https://googlechromelabs.github.io/chrome-for-testing/latest-patch-versions-per-build-with-downloads.json -o "$tmp/builds.json"
url="$(python3 - "$tmp/builds.json" "$build" "$platform" <<'PY'
import sys,json
build=json.load(open(sys.argv[1]))['builds'][sys.argv[2]]
print(next(x['url'] for x in build['downloads']['chromedriver'] if x['platform']==sys.argv[3]))
PY
)"
curl -fsSL "$url" -o "$tmp/driver.zip"
unzip -q "$tmp/driver.zip" -d "$tmp"
install -m 755 "$tmp/chromedriver-$platform/chromedriver" .runtime/chromedriver
.runtime/chromedriver --version
