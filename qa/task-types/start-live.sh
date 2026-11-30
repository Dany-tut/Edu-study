#!/usr/bin/env bash
set -euo pipefail
version=2.120.0
asset="supabase_${version}_linux_amd64.deb"
release="https://github.com/supabase/cli/releases/download/v${version}"
(cd /tmp && curl -fsSLO "$release/$asset" && curl -fsSLO "$release/checksums.txt" &&
  grep -F "$asset" checksums.txt | sha256sum -c - && sudo dpkg -i "$asset")
work=/tmp/iskra-task-types
python3 scripts/security/prepareLocalSupabase.py --workdir "$work"
cp -R supabase/functions/diagnostic-tasks "$work/supabase/functions/"
mkdir -p "$work/supabase/functions/_shared"
cp supabase/functions/_shared/taskGrader.generated.mjs "$work/supabase/functions/_shared/"
printf '\n[functions.diagnostic-tasks]\nverify_jwt = false\n' >> "$work/supabase/config.toml"
python3 - "$work" <<'PY'
import pathlib, re, sys
for p in (pathlib.Path(sys.argv[1]) / 'supabase/migrations').glob('*.sql'):
    sql = p.read_text()
    p.write_text(re.sub(r"https://[a-z0-9.-]+\.(?:supabase\.co|iskra-study\.ru)(?=/|\b)", "https://example.invalid", sql))
PY
docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 iskra-task-types >/dev/null
if ! supabase start --workdir "$work" --network-id iskra-task-types --exclude studio,postgres-meta,logflare,vector,supavisor,imgproxy,realtime > "$work/start.log" 2>&1; then
  grep -Ei 'error|failed|unhealthy|applying migration|no space' "$work/start.log" | tail -15
  exit 1
fi
umask 077
supabase status --workdir "$work" --output json > "$work/status.json"
