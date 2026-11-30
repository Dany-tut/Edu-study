#!/usr/bin/env bash
set -euo pipefail
version=2.120.0
asset="supabase_${version}_linux_amd64.deb"
release="https://github.com/supabase/cli/releases/download/v${version}"
(cd /tmp && curl -fsSLO "$release/$asset" && curl -fsSLO "$release/checksums.txt" &&
  grep -F "$asset" checksums.txt | sha256sum -c - && sudo dpkg -i "$asset")
work=/tmp/iskra-task-types
python3 scripts/security/prepareLocalSupabase.py --workdir "$work"
# The baseline helper adds other functions that this acceptance does not call.
for name in reset-student-password reset-teacher-password provision-student-account; do
  rm -r "$work/supabase/functions/$name"
done
cp -R supabase/functions/diagnostic-tasks "$work/supabase/functions/"
mkdir -p "$work/supabase/functions/_shared"
cp supabase/functions/_shared/taskGrader.generated.mjs "$work/supabase/functions/_shared/"
printf '\n[functions.diagnostic-tasks]\nverify_jwt = false\n' >> "$work/supabase/config.toml"
python3 - "$work" <<'PY'
import pathlib, re, sys
root = pathlib.Path(sys.argv[1]) / 'supabase'
config = root / 'config.toml'
text = config.read_text()
text, count = re.subn(r'(\[auth\.mfa\.totp\]\nenroll_enabled = )false(\nverify_enabled = )false', r'\g<1>true\g<2>true', text)
assert count == 1, 'Expected the isolated CLI TOTP section'
config.write_text(text)
# The committed bootstrap is followed by the diagnostic, data history and Auth
# migrations. Unrelated Stata monitoring assumes an out-of-repo loaded service.
required = {
    '20261122031218', '20261122031608', '20261122031649', '20261122042128',
    '20261123171240', '20261126090000', '20261126120000', '20261129070831',
    '20261130064955',
}
migrations = root / 'migrations'
available = {path.name.split('_', 1)[0] for path in migrations.glob('*.sql')}
assert required <= available, required - available
for p in migrations.glob('*.sql'):
    version = p.name.split('_', 1)[0]
    if version >= '20261106000000' and version not in required:
        p.unlink()
        continue
    sql = p.read_text()
    p.write_text(re.sub(r"https://(?:[a-z0-9.-]+\.)?(?:supabase\.co|iskra-study\.ru)(?=/|\b)", "https://example.invalid", sql))
PY
docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 iskra-task-types >/dev/null
if ! supabase start --workdir "$work" --network-id iskra-task-types --exclude studio,postgres-meta,logflare,vector,supavisor,imgproxy,realtime > "$work/start.log" 2>&1; then
  grep -Ei 'error|failed|unhealthy|applying migration|no space' "$work/start.log" | tail -15
  exit 1
fi
umask 077
supabase status --workdir "$work" --output json > "$work/status.json"
