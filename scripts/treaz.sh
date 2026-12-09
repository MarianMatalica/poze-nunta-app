#!/usr/bin/env bash
# Tine serverul treaz doar in perioada evenimentelor.
#
# Programarile GitHub (cron) pornesc foarte neregulat, uneori la 10-14 ore distanta.
# De aceea, cand un eveniment e la mai putin de o zi distanta, rularea nu se mai
# termina: sta pornita pana la ~5h45m (GitHub permite maximum 6 ore), atinge serverul
# la 4 minute cat timp evenimentul e in desfasurare, apoi porneste singura rularea
# urmatoare (continua=1). Asa lantul tine pana la sfarsitul evenimentului.
#
# Programul (perioade.json) se citeste de pe server cel mult o data la 6 ore,
# ca serverul sa nu fie trezit degeaba in rest.
set -u
SITE="${SITE:-https://poze.marianm.ro}"
FISIER="${FISIER:-perioade.json}"
INAINTE="${INAINTE:-86400}"   # lantul porneste cu o zi inainte de eveniment
DURATA="${DURATA:-20700}"     # cat sta pornita o rulare (5h45m)
PAS="${PAS:-240}"             # la cate secunde atinge serverul (4 minute)
CITIT=0
CONTINUA=0
start=$(date +%s)
limita=$((start + DURATA))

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

iesire() {
  echo "citit=$CITIT" >> "${GITHUB_OUTPUT:-/dev/null}"
  echo "continua=$CONTINUA" >> "${GITHUB_OUTPUT:-/dev/null}"
  exit 0
}

ora() { TZ=Europe/Bucharest date -d "@$1" '+%d.%m.%Y %H:%M' 2>/dev/null || echo "$1"; }

# evenimente in desfasurare (cu 30 de minute inainte de inceput)
in_perioada() {
  jq --argjson t "$1" '[.perioade[] | select(.de - 1800 <= $t and $t <= .pana)] | length' "$FISIER"
}
# evenimente care nu s-au terminat si incep in mai putin de INAINTE secunde
urmeaza() {
  jq --argjson t "$1" --argjson a "$INAINTE" '[.perioade[] | select(.pana > $t and .de - 1800 <= $t + $a)] | length' "$FISIER"
}

acum=$(date +%s)
actualizat=$( [ -f "$FISIER" ] && jq -r '.actualizat // 0' "$FISIER" || echo 0 )
if [ "${FORTEAZA:-0}" = "1" ] || [ $((acum - actualizat)) -ge 21600 ]; then
  citeste
fi

if [ ! -f "$FISIER" ]; then
  echo "Nu am niciun program."
  iesire
fi

if [ "$(urmeaza "$acum")" -eq 0 ]; then
  urm=$(jq -r --argjson t "$acum" '[.perioade[] | select(.pana > $t) | .de] | min // empty' "$FISIER")
  if [ -n "$urm" ]; then echo "Niciun eveniment în următoarea zi. Următorul începe la $(ora "$urm")."; else echo "Niciun eveniment programat."; fi
  iesire
fi

echo "Eveniment în mai puțin de o zi: rămân pornit până la $(ora "$limita")."
treaz=0
while :; do
  acum=$(date +%s)
  [ "$acum" -ge "$limita" ] && break
  [ "$(urmeaza "$acum")" -eq 0 ] && break
  if [ "$(in_perioada "$acum")" -gt 0 ]; then
    if curl -fsS --max-time 120 --retry 2 --retry-delay 15 "$SITE/api/ping" > /dev/null; then
      [ "$treaz" -eq 0 ] && echo "$(ora "$acum"): eveniment în desfășurare, serverul răspunde."
      treaz=1
    else
      echo "$(ora "$acum"): serverul nu a răspuns, încerc din nou."
    fi
  else
    [ "$treaz" -eq 1 ] && echo "$(ora "$acum"): în afara perioadei, nu mai trezesc serverul."
    treaz=0
  fi
  sleep "$PAS"
done

acum=$(date +%s)
if [ "$(urmeaza "$acum")" -gt 0 ]; then
  echo "Evenimentul nu s-a terminat: pornesc rularea următoare."
  CONTINUA=1
else
  echo "Evenimentul s-a terminat."
fi
iesire
