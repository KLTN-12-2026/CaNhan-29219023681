#!/bin/bash
set -eu
deps="${NOVA_REPORT_RUNTIME:-$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node}"
if [[ ! -x "$deps/bin/node" ]]; then
  echo "Thiếu bộ công cụ xuất Excel. Đặt NOVA_REPORT_RUNTIME đến thư mục node của Codex." >&2
  exit 1
fi
export NODE_PATH="$deps/node_modules"
exec "$deps/bin/node" "$(dirname "$0")/report.mjs" "$1"
