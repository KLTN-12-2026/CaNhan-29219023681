#!/bin/bash
set -eu -o pipefail
cd "$(dirname "$0")"
studio="${KATALON_HOME:-/Applications/Katalon Studio Enterprise.app/Contents/Eclipse}"
web_ready() {
  curl -fsS --max-time 3 http://127.0.0.1:5218/api/health >/dev/null 2>&1 &&
    curl -fsS --max-time 3 http://127.0.0.1:5188 >/dev/null 2>&1
}
if ! web_ready; then
  mkdir -p .runtime
  echo 'Đang khởi động website và cơ sở dữ liệu kiểm thử cục bộ…'
  ./start-test.command >.runtime/thesis-start.log 2>&1 &
  server_pid=$!
  trap 'kill "$server_pid" 2>/dev/null || true' EXIT
  for ((attempt=0; attempt < 120; attempt++)); do
    web_ready && break
    kill -0 "$server_pid" 2>/dev/null || break
    sleep 1
  done
  if ! web_ready; then
    echo 'Không khởi động được môi trường kiểm thử. Chi tiết ở .runtime/thesis-start.log.' >&2
    exit 1
  fi
fi
if [[ ! -x .runtime/chromedriver ]]; then ./update-driver.command; fi
shopt -s nullglob
libs=("$studio"/plugins/org.codehaus.groovy_*/lib/groovy-[0-9]*-indy.jar "$studio"/plugins/{org.seleniumhq.selenium*,com.google.guava*,dev.failsafe*,org.apache.commons.exec*,org.jspecify*,com.google.gson*,io.opentelemetry*}.jar)
if [[ ! -x "$studio/jre/bin/java" || ${#libs[@]} -eq 0 ]]; then
  echo 'Cần Katalon Studio đã cài. KATALON_HOME có thể trỏ đến Contents/Eclipse.' >&2
  exit 1
fi
classpath=$(IFS=:; echo "${libs[*]}")
mkdir -p Reports-Thesis
report=$(mktemp -d "$PWD/Reports-Thesis/$(date '+%Y%m%d-%H%M%S')-XXXXXX")
echo "Thư mục bằng chứng: $report"
python3 ThesisRunner/read_catalog.py Fixtures/NovaPC-TestData.xlsx > "$report/catalog-input.json"
status=0
"$studio/jre/bin/java" -cp "$classpath" groovy.ui.GroovyMain ThesisRunner/Runner.groovy "$report" 2>&1 | tee "$report/console.log" || status=$?
if [[ -s "$report/results.json" ]]; then
  export_status=0
  ./Thesis/export-report.command "$report" || export_status=$?
  if [[ $status -eq 0 ]]; then status=$export_status; fi
fi
exit "$status"
