#!/usr/bin/env bash
# Supabase echoes REST filters in Content-Location. 4k response-header buffers
# reject long valid reads with 502, then mark the upstream temporarily failed.
# Apply only the shared proxy snippet; preserve a verified copy and roll back
# if validation/reload fails. Existing streaming locations stay unbuffered.
set -euo pipefail
SNIPPET=/etc/nginx/snippets/supabase-proxy.conf
BACKUP="${SNIPPET}.before-headers-$(date +%Y%m%d-%H%M%S)"
cp -p "$SNIPPET" "$BACKUP"
[[ "$(sha256sum "$SNIPPET" | cut -d' ' -f1)" == "$(sha256sum "$BACKUP" | cut -d' ' -f1)" ]]
echo "Verified backup: $BACKUP"
rollback() {
  cp -p "$BACKUP" "$SNIPPET"
  nginx -t && systemctl reload nginx
}
trap rollback ERR
python3 - "$SNIPPET" <<'PY'
from pathlib import Path
import re, sys
p = Path(sys.argv[1])
s = p.read_text()
for name, value in [('proxy_buffer_size','32k'), ('proxy_buffers','8 32k'), ('proxy_busy_buffers_size','64k')]:
    directive = f'{name} {value};'
    pattern = rf'(?m)^\s*{name}\s+[^;]+;'
    s = re.sub(pattern, lambda _: directive, s) if re.search(pattern, s) else s.rstrip() + '\n' + directive + '\n'
p.write_text(s)
PY
nginx -t
systemctl reload nginx
trap - ERR
echo 'Supabase response-header buffers updated; graceful reload completed.'
