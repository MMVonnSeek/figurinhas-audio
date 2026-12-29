#!/usr/bin/env bash
# Liga o túnel, publica o endereço novo no GitHub Pages e inicia o robô. Ctrl+C encerra tudo.
set -e
cd "$(dirname "$(readlink -f "$0")")"
LOG=$(mktemp)

cloudflared tunnel --url http://localhost:3000 >"$LOG" 2>&1 &
TUNEL=$!
trap 'kill $TUNEL 2>/dev/null; rm -f "$LOG"' EXIT

echo "Abrindo o túnel..."
URL=""
for _ in $(seq 30); do
  URL=$(grep -oE 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com' "$LOG" | head -n1 || true)
  [ -n "$URL" ] && break
  sleep 1
done
if [ -z "$URL" ]; then echo "O túnel não abriu:"; tail -n 20 "$LOG"; exit 1; fi

echo "const API = '$URL'" > docs/config.js
if ! git diff --quiet -- docs/config.js; then
  git commit -q -m "Atualiza endereço do servidor" -- docs/config.js
fi
git push -q || echo "AVISO: não consegui enviar ao GitHub. O site pode estar com o endereço antigo."
echo "Endereço publicado. O site atualiza em 1 a 2 minutos."

cd servidor
# impede o notebook de suspender enquanto o robô roda
systemd-inhibit --what=sleep:idle --why="Robô de figurinhas" npm start
