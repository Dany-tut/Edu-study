#!/usr/bin/env bash
# Установка/обновление службы iskra-course-card на VPS iskra-study.ru:
# карточка ссылки на курс (og-теги и картинка 1200×630) для мессенджеров.
# Запуск с Mac:  SUPABASE_ANON_KEY=… bash docs/infra/setup-course-card.sh
# Идемпотентно. Секретов нет: ключ anon публичный (course_link_info доступна гостю).
# Служба слушает только 127.0.0.1:8788; nginx проксирует на неё /c/ и /og/c/.
set -euo pipefail
HOST=${HOST:-root@177.177.220.129}
KEY=${KEY:-$HOME/.ssh/id_onix_livekit}
DIR=$(cd "$(dirname "$0")" && pwd)/course-card
ANON=${SUPABASE_ANON_KEY:?нужен SUPABASE_ANON_KEY (публичный anon/publishable-ключ проекта)}

# Файлы службы: card.mjs, server.mjs, шрифт, package.json, фрагмент nginx.
tar -C "$DIR" -czf /tmp/iskra-course-card.tgz card.mjs server.mjs Inter-Bold.otf Inter-LICENSE.txt package.json nginx.conf
scp -i "$KEY" -q /tmp/iskra-course-card.tgz "$HOST:/tmp/iskra-course-card.tgz"
ssh -i "$KEY" "$HOST" ANON="$ANON" bash -s <<'REMOTE'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
command -v node >/dev/null || { apt-get update -qq && apt-get install -y -qq nodejs >/dev/null; }
command -v npm  >/dev/null || { apt-get update -qq && apt-get install -y -qq npm >/dev/null; }

install -d -m 755 /opt/iskra-course-card
tar -xzf /tmp/iskra-course-card.tgz -C /opt/iskra-course-card
chmod 644 /opt/iskra-course-card/*
# Единственная зависимость — @resvg/resvg-js (нативный, готовый бинарник под linux-x64).
( cd /opt/iskra-course-card && npm install --omit=dev --no-audit --no-fund --silent )

umask 077
printf "SUPABASE_ANON_KEY=%s\nPORT=8788\nHOST=127.0.0.1\n" "$ANON" > /etc/iskra-course-card.env
chmod 600 /etc/iskra-course-card.env
umask 022

cat > /etc/systemd/system/iskra-course-card.service <<'UNIT'
[Unit]
Description=Iskra: карточка ссылки на курс для мессенджеров
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=/etc/iskra-course-card.env
WorkingDirectory=/opt/iskra-course-card
ExecStart=/usr/bin/node /opt/iskra-course-card/server.mjs
Restart=always
RestartSec=3
DynamicUser=yes
MemoryMax=300M
Nice=10
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
UNIT

# nginx: фрагмент + include в server-блоке iskra-study.ru (443) перед SPA-fallback.
install -m 644 /opt/iskra-course-card/nginx.conf /etc/nginx/snippets/iskra-course-card.conf
F=$(readlink -f /etc/nginx/sites-enabled/iskra-study.ru)
CHANGED=0
if ! grep -q "snippets/iskra-course-card.conf" "$F"; then
  grep -q "# SPA-fallback" "$F" || { echo "В $F нет строки '# SPA-fallback' — добавьте include вручную перед location /"; exit 1; }
  cp "$F" "$F.bak-course-card"
  sed -i "s|^    # SPA-fallback|    include /etc/nginx/snippets/iskra-course-card.conf;\n\n    # SPA-fallback|" "$F"
  CHANGED=1
fi
# Конфиг не принят — вернуть прежний server-блок и выйти с ошибкой (nginx не трогаем).
if ! nginx -t -q 2>/tmp/iskra-course-card-nginx.err; then
  cat /tmp/iskra-course-card-nginx.err
  if [ "$CHANGED" = 1 ]; then cp "$F.bak-course-card" "$F"; echo "nginx -t не прошёл: server-блок возвращён из $F.bak-course-card"; fi
  nginx -t -q || echo "ВНИМАНИЕ: nginx -t всё ещё падает — проверьте конфиг вручную"
  exit 1
fi
systemctl daemon-reload
systemctl enable -q iskra-course-card
systemctl restart iskra-course-card
systemctl reload nginx
sleep 2
systemctl is-active iskra-course-card
curl -s http://127.0.0.1:8788/health; echo
REMOTE
