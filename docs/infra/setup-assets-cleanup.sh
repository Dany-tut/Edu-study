#!/usr/bin/env bash
# Ежедневная очистка старых чанков сборок на зеркале iskra-study.ru (VPS).
#
# Зеркало заливает dist/ без удаления, чтобы вкладки на прошлой версии не
# ломались. Поэтому /var/www/iskra-study/assets растёт: к 09.12.2026 — 3,4 ГБ,
# из них 52 717 файлов старше недели. rsync без -t при каждой заливке ставит
# файлам текущей сборки свежий mtime, а файлы прошлых сборок не трогает.
#
# Возраст считаем от последней заливки (mtime index.html), а не от «сейчас»:
# если неделю не выкладывали, текущая сборка не удалится. Вкладка старше недели
# при запросе пропавшего чанка перезагрузится на новую версию.
#
# Запуск с Mac:  bash docs/infra/setup-assets-cleanup.sh
# Откат:         ssh iskra-vps 'systemctl disable --now iskra-assets-cleanup.timer'
set -euo pipefail
HOST=${HOST:-iskra-vps}

ssh "$HOST" bash -s <<'REMOTE'
set -euo pipefail
cat > /usr/local/sbin/iskra-assets-cleanup <<'SCRIPT'
#!/usr/bin/env bash
set -euo pipefail
ROOT=/var/www/iskra-study
KEEP_DAYS=7
deployed=$(stat -c %Y "$ROOT/index.html")
cutoff=$(( deployed - KEEP_DAYS * 86400 ))
# Защита: не трогаем ничего, если заливка выглядит неполной.
for f in "$ROOT/release.json" "$ROOT/version.json"; do
  [ "$(stat -c %Y "$f")" -ge $(( deployed - 3600 )) ] || { echo "skip: $f older than index.html"; exit 0; }
done
before=$(du -sb "$ROOT/assets" | cut -f1)
n=$(find "$ROOT/assets" -type f ! -newermt "@$cutoff" -print -delete | wc -l)
after=$(du -sb "$ROOT/assets" | cut -f1)
echo "deleted $n files, freed $(( (before - after) / 1048576 )) MiB (cutoff $(date -d @$cutoff +%F))"
SCRIPT
chmod 755 /usr/local/sbin/iskra-assets-cleanup

cat > /etc/systemd/system/iskra-assets-cleanup.service <<'UNIT'
[Unit]
Description=Iskra mirror: delete build chunks older than last deploy - 7 days

[Service]
Type=oneshot
Nice=10
IOSchedulingClass=idle
ExecStart=/usr/local/sbin/iskra-assets-cleanup
UNIT

cat > /etc/systemd/system/iskra-assets-cleanup.timer <<'UNIT'
[Unit]
Description=Daily cleanup of old Iskra build chunks

[Timer]
OnCalendar=*-*-* 04:20:00
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now iskra-assets-cleanup.timer
systemctl start iskra-assets-cleanup.service
journalctl -u iskra-assets-cleanup.service -n 3 --no-pager -o cat
df -h / | tail -1
systemctl list-timers iskra-assets-cleanup.timer --no-pager | head -2
REMOTE
