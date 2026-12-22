#!/usr/bin/env bash
# Sessão de testes no Codespace. Horário de Fortaleza, sem alterar o fuso do banco.
# bash scripts/piloto-telegram.sh AAAA-MM-DD HH:MM [--verificar]
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# -ge 2 && $# -le 3 && "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && "$2" =~ ^[0-9]{2}:[0-9]{2}$ ]] ||
  { echo "Informe a data e a hora de encerramento."; exit 2; }
[[ -z "${3:-}" || "$3" == --verificar ]] || exit 2
export PEGA_TELEGRAM_ATE="$1T$2:00-03:00"
fim=$(date -d "$PEGA_TELEGRAM_ATE" +%s)
agora=$(date +%s)
[[ "$1" == "$(TZ=America/Fortaleza date +%F)" && "$2" > "08:00" && "$2" < "23:01" && $fim -gt $agora ]] ||
  { echo "Prazo vencido ou fora do dia de teste."; exit 2; }
: "${CODESPACE_NAME:?Execute no Codespace do projeto}"
: "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:?Falta domínio do Codespace}"
export PEGA_HOSTS_PERMITIDOS="${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
export PEGA_TELEGRAM_DESTINO=-1005660873061 PEGA_TELEGRAM_AUTO=1 PEGA_VALIDAR_TELEGRAM=1
export PEGA_SO_TELEGRAM=1 PEGA_FUSO=America/Fortaleza
export PEGA_DADOS_DIR="$PWD/dados"
node --input-type=module <<'NODE'
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("dados/pega-oferta.db", {readOnly: true});
const cfg = Object.fromEntries(db.prepare("SELECT chave, valor FROM configuracoes").all().map(r => [r.chave, r.valor]));
const canal = db.prepare("SELECT count(*) AS n FROM conexoes WHERE ativa=1 AND tipo='telegram' AND destino=?").get(process.env.PEGA_TELEGRAM_DESTINO);
if (canal.n !== 1 || cfg.auto_ativo !== "true" || cfg.auto_disparar_aprovadas !== "true" ||
    cfg.modo_teste !== "false" || cfg.horario_inicio !== "08:00" || cfg.horario_fim !== "23:00" ||
    !(Number(cfg.intervalo_segundos) >= 120) || !(Number(cfg.limite_diario) > 0 && Number(cfg.limite_diario) <= 80)) {
  throw Error("Confira a conexão e os limites do piloto. Nenhum disparo iniciado.");
}
db.close();
NODE
echo "Telegram exclusivo. Encerramento em $1 às $2 (Fortaleza)."
[[ "${3:-}" != --verificar ]] || exit 0
exec 9>dados/.piloto-telegram.lock
flock -n 9 || { echo "Já existe uma sessão."; exit 1; }
if pgrep -f '^node scripts/tudo[.]mjs( |$)' >/dev/null; then
  echo "Outra instância já está rodando."; exit 1
fi
restante=$((fim - $(date +%s)))
(( restante > 0 )) || exit 2
exec timeout --signal=INT --kill-after=10s "${restante}s" npm run tudo -- --so-telegram
