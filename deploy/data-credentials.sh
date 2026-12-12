#!/bin/bash
# Run interactively as root. No keys in arguments, environment or shell history.
set -euo pipefail
set +x
umask 077
[[ $EUID -eq 0 && -t 0 ]] || { echo 'Uruchom w terminalu jako root.' >&2; exit 1; }
conf=/etc/systemd/system/globalpulse.service.d
[[ -d $conf && -d /etc/globalpulse ]]
changed=0
tmp=''
trap 'unset secret; if [[ -n $tmp ]]; then unlink "$tmp"; fi' EXIT
for name in GP_EIA_API_KEY GP_GIE_API_KEY GP_ENTSOE_API_TOKEN GP_COMTRADE_API_KEY; do
  printf '%s (Enter pomija): ' "$name"
  IFS= read -rs secret
  printf '\n'
  [[ -n $secret ]] || continue
  if [[ ${#secret} -lt 8 || ${#secret} -gt 1024 || $secret =~ [[:space:][:cntrl:]] ]]; then
    echo 'Niepoprawna długość lub białe znaki. Pomijam.' >&2
    unset secret
    continue
  fi
  tmp=$(mktemp /etc/globalpulse/.key-XXXXXXXX)
  printf '%s' "$secret" > "$tmp"
  unset secret
  mv -T "$tmp" "/etc/globalpulse/$name"
  tmp=$(mktemp "$conf/.data-XXXXXXXX")
  printf '[Service]\nLoadCredential=%s:/etc/globalpulse/%s\n' "$name" "$name" > "$tmp"
  mv -T "$tmp" "$conf/95-$name.conf"
  tmp=''
  changed=1
done
if (( changed )); then
  systemctl daemon-reload
  systemctl restart globalpulse.service
  systemctl is-active globalpulse.service
fi
