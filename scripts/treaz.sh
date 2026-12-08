#!/usr/bin/env bash
# Tine serverul treaz doar in perioada evenimentelor.
# Programul (perioade.json) se citeste de pe server cel mult o data la 6 ore,
# ca serverul sa nu fie trezit degeaba in rest.
set -u
SITE="${SITE:-https://poze.marianm.ro}"
FISIER="${FISIER:-perioade.json}"
acum=$(date +%s)
CITIT=0

citeste() {
  if curl -fsS --max-time 120 --retry 2 --retry-delay 20 "$SITE/api/perioade" -o "$FISIER.nou" \
     && jq -e '.perioade' "$FISIER.nou" > /dev/null; then
    mv "$FISIER.nou" "$FISIER"
    CITIT=1
    echo "Program citit de pe server."
  else
    rm -f "$FISIER.nou"
    echo "Nu am putut citi programul; folosesc ce aveam."
  fi
}

actualizat=$( [ -f "$FISIER" ] && jq -r '.actualizat // 0' "$FISIER" || echo 0 )
if [ "${FORTEAZA:-0}" = "1" ] || [ $((acum - actualizat)) -ge 21600 ]; then
  citeste
fi

if [ ! -f "$FISIER" ]; then
  echo "Nu am niciun program."
  echo "citit=$CITIT" >> "${GITHUB_OUTPUT:-/dev/null}"
  exit 0
fi

# Activ cu 30 de minute inainte de inceput si pana la sfarsit.
activ=$(jq --argjson t "$acum" '[.perioade[] | select(.de - 1800 <= $t and $t <= .pana)] | length' "$FISIER")
if [ "$activ" -gt 0 ]; then
  echo "Eveniment în desfășurare: trezesc serverul."
  curl -fsS --max-time 120 --retry 2 --retry-delay 15 "$SITE/api/ping" > /dev/null && echo "Serverul a răspuns."
else
  urm=$(jq -r --argjson t "$acum" '[.perioade[] | select(.de - 1800 > $t) | .de] | min // empty' "$FISIER")
  if [ -n "$urm" ]; then echo "Niciun eveniment acum. Următorul începe la $(TZ=Europe/Bucharest date -d "@$urm" '+%d.%m.%Y %H:%M' 2>/dev/null || echo "$urm")."; else echo "Niciun eveniment programat."; fi
fi
echo "citit=$CITIT" >> "${GITHUB_OUTPUT:-/dev/null}"
