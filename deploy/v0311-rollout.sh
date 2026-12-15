#!/bin/bash
set -Eeuo pipefail
umask 077

root=/opt/globalpulse
service=globalpulse.service
settings=/etc/globalpulse/settings
override=/etc/systemd/system/globalpulse.service.d/98-v0311-memory.conf
database=/var/lib/globalpulse/globalpulse.sqlite
site=https://globalpulse.bieda.it
reserve=$((1628*1024*1024))
base=$(realpath -- "${1:?private rollout directory required}")
revision=${2:?commit required}
action=${3:?base, catalog or rollback required}
[[ $base =~ ^/opt/globalpulse/pre-v0311-rollout-[0-9]{8}$ ]]
[[ $revision =~ ^[0-9a-f]{40}$ ]]
release=$root/releases/$revision
previous=$(<"$base/previous")
[[ $previous =~ ^/opt/globalpulse/releases/[0-9a-f]{40}$ ]]
[[ -d $previous && -d $release && $(<"$release/REVISION") == "$revision" ]]
exec 9>"$base/switch.lock"
flock -n 9

link_current() {
  local target=$1 temporary
  temporary=$(mktemp -d "$root/.current-v0311.XXXXXXXX")
  ln -s "$target" "$temporary/link"
  mv -Tf "$temporary/link" "$root/current"
  rmdir "$temporary"
}

restore_settings() {
  cp -a -- "$1" "$settings.v0311-new"
  mv -fT "$settings.v0311-new" "$settings"
}

https_code() {
  curl -sS --max-time 8 -o /dev/null -w '%{http_code}' "$site$1"
}

health() {
  local target=$1 attempt local_digest deployed_digest
  for attempt in {1..20}; do
    if systemctl is-active --quiet "$service" &&
      [[ $(https_code /) == 200 && $(https_code /api/statistics) == 401 &&
         $(https_code /api/knowledge/operations) == 401 ]]; then
      break
    fi
    sleep 2
  done
  [[ $attempt -lt 20 ]]
  local_digest=$(curl -fsS --max-time 8 -H 'Host: globalpulse.bieda.it' -H 'X-Forwarded-Proto: https' http://127.0.0.1:8793/ | sha256sum)
  deployed_digest=$(sha256sum <"$target/dist/index.html")
  [[ $local_digest == "$deployed_digest" ]]
  [[ $(readlink -f "/proc/$(systemctl show "$service" -p MainPID --value)/cwd") == "$target" ]]
  [[ $(systemctl show "$service" -p CPUQuotaPerSecUSec --value) == 700ms ]]
  [[ $(systemctl show "$service" -p NRestarts --value) == 0 ]]
  [[ $(df -P -B1 "$root" | awk 'END{print $4}') -ge $reserve ]]
  local group
  group=$(systemctl show "$service" -p ControlGroup --value)
  awk '$1=="oom"||$1=="oom_kill"{if ($2) exit 1}' "/sys/fs/cgroup$group/memory.events"
  printf '%s\n' "HTTPS 200, chronione trasy 401, aktywne $target"
}

remove_catalog_triggers() {
  python3 - "$database" <<'PY'
import sqlite3,sys
with sqlite3.connect(sys.argv[1],timeout=10) as db:
    db.executescript('DROP TRIGGER IF EXISTS si_observation_insert; DROP TRIGGER IF EXISTS si_observation_delete;')
PY
}

revert() {
  trap - ERR
  if [[ $action == catalog ]]; then
    restore_settings "$base/settings.stage-base"
  else
    systemctl stop "$service"
    remove_catalog_triggers
    restore_settings "$base/settings"
    if [[ -f $base/owned-memory-override && -f $override ]]; then
      cmp -s "$base/owned-memory-override" "$override"
      rm -- "$override"
      systemctl daemon-reload
    fi
    link_current "$previous"
  fi
  systemctl reset-failed "$service"
  systemctl restart "$service"
  if [[ $action == catalog ]]; then health "$release"; else health "$previous"; fi
}

if [[ $action == rollback ]]; then
  revert
  exit
fi
[[ $action == base || $action == catalog ]]
[[ ! -e $base/restore ]]
[[ $(df -P -B1 "$root" | awk 'END{print $4}') -ge $reserve ]]
(cd "$base"; sha256sum -c backup.sha256 candidate.sha256)
grep -qx 'CATALOG AND RESTORE PASS' "$base/catalog-acceptance.log"
grep -qx 'HTTP AND OLD RELEASE ROLLBACK PASS' "$base/http-acceptance.log"
if [[ $action == base ]]; then
  [[ $(readlink -f "$root/current") == "$previous" ]]
  cmp -s "$base/settings" "$settings"
  [[ ! -e $override ]]
else
  [[ $(readlink -f "$root/current") == "$release" ]]
  cmp -s "$base/settings.stage-base" "$settings"
  test -f "$base/catalog-approved"
fi

python3 - "$database" <<'PY'
import sqlite3,sys,time
with sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True,timeout=5) as db:
    assert not db.execute("SELECT id FROM intel_premium_calls WHERE ts>? AND status='pending' LIMIT 1",
                          (int(time.time()*1000)-120000,)).fetchone(), 'Trwa naturalna analiza'
PY

cp -a -- "$settings" "$settings.v0311-new"
python3 - "$settings.v0311-new" "$revision" "$action" <<'PY'
from pathlib import Path
import sys
path,release,stage=sys.argv[1:]
file=Path(path)
settings={'GP_RELEASE':release, 'GP_DYNAMIC_STATISTICS':str(int(stage=='catalog')),
          'GP_ADVANCED_STATISTICS':'0','GP_EVENT_STUDIES':'0',
          'GP_STATISTICAL_PUBLICATION':'0','GP_AI_STATISTICAL_EVIDENCE':'0'}
existing=[line for line in file.read_text().splitlines() if line.split('=',1)[0].strip() not in settings]
file.write_text('\n'.join(existing+[f'{key}={value}' for key,value in settings.items()])+'\n')
PY

trap 'result=$?; printf "Rollout check failed (%s), restoring previous configuration\n" "$result" >&2; revert; exit "$result"' ERR
if [[ $action == base && ${GP_ROLLOUT_MEMORY:-512} == 576 ]]; then
  printf '%s\n' '[Service]' 'MemoryHigh=512M' 'MemoryMax=576M' >"$base/owned-memory-override"
  install -m 0644 "$base/owned-memory-override" "$override"
  systemctl daemon-reload
fi
mv -fT "$settings.v0311-new" "$settings"
if [[ $action == base ]]; then link_current "$release"; fi
systemctl restart "$service"
health "$release"
if [[ $action == base ]]; then cp -a -- "$settings" "$base/settings.stage-base"; fi
trap - ERR
systemctl show "$service" -p MainPID -p ActiveEnterTimestamp -p CPUQuotaPerSecUSec -p MemoryCurrent -p MemoryHigh -p MemoryMax -p NRestarts
date -Is
