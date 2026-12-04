#!/bin/zsh
set -eu
cd "${0:A:h}"
root="${PWD:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PGHOST=/tmp PGDATABASE=nova_pc_katalon PGUSER="$(id -un)"
mkdir -p .runtime/photos
for port in 5188 5218; do
  if lsof -tiTCP:$port -sTCP:LISTEN >/dev/null; then
    echo "Cổng $port đang được sử dụng. Kiểm tra cửa sổ môi trường test đang chạy."
    exit 1
  fi
done
if [[ "$(psql -d postgres -Atqc "select count(*) from pg_database where datname='nova_pc_katalon'")" == 0 ]]; then
  createdb "$PGDATABASE"
fi
psql -X -v ON_ERROR_STOP=1 -f "$root/DATABASE/schema.sql" >.runtime/schema.log 2>&1
dotnet build "$root/BACKEND/NovaPc.Api.csproj" --nologo
export ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://127.0.0.1:5218
export ConnectionStrings__DefaultConnection="Host=/tmp;Database=$PGDATABASE;Username=$PGUSER"
export Jwt__Secret="$(openssl rand -hex 32)" ProductPhotos__Directory="$PWD/.runtime/photos"
export Cors__AllowedOrigins__0=http://127.0.0.1:5188
export Ghn__Token='' Ghn__ShopId=0 Smtp__Host='' Gemini__ApiKey='' GEMINI_API_KEY='' LocalChat__Endpoint=''
export VietQr__BankBin=970423 VietQr__AccountNo=0000000000 VietQr__AccountName='KATALON TEST'
export VITE_API_BASE_URL=/api NOVA_API_PROXY_TARGET=http://127.0.0.1:5218
logdir="$PWD/.runtime"
(cd "$root/BACKEND" && exec dotnet bin/Debug/net10.0/NovaPc.Api.dll --urls "$ASPNETCORE_URLS") >"$logdir/api.log" 2>&1 &
api=$!
ui=''
trap 'kill $api ${ui:+"$ui"} 2>/dev/null || true' EXIT
for i in {1..60}; do
  curl -fsS http://127.0.0.1:5218/api/health >/dev/null 2>&1 && break
  kill -0 $api || exit 1
  sleep 1
done
curl -fsS http://127.0.0.1:5218/api/health >/dev/null
(cd "$root/FRONTEND" && exec ./node_modules/.bin/vite --host 127.0.0.1 --port 5188 --strictPort) >"$logdir/web.log" 2>&1 &
ui=$!
echo "Web kiểm thử: http://127.0.0.1:5188 — giữ cửa sổ này mở, Ctrl+C để dừng."
wait $ui
