import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { encaminhamentosML } from "@/lib/cupons-telegram-entrada";
import { lerCuponsCanalML } from "@/lib/cupons-canal-ml";
import { registrarAnunciosCanalML } from "@/lib/cupons-canal-ml-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const erro = (mensagem: string, status = 400) =>
  NextResponse.json({ erro: mensagem }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !["buscar", "importar"].includes(body.acao)) return erro("Ação inválida.");
  // A API do painel exige login. Token já cadastrado, nunca devolvido ao navegador.
  const bots = getDb().prepare("SELECT id, token FROM conexoes WHERE tipo='telegram' AND ativa=1 AND token<>''")
    .all() as unknown as Array<{ id: string; token: string }>;
  if (bots.length !== 1) return erro("Para este teste, deixe uma única conexão Telegram ativa.");
  const token = bots[0].token.trim();
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) return erro("Token do bot inválido.");
  try {
    // Sem offset: apenas consulta a fila pendente do bot, não confirma nem apaga mensagens.
    // Não altera webhook ou allowed_updates de um bot que já usa outra integração.
    const resp = await fetch("https://api.telegram.org/bot" + token + "/getUpdates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeout: 0, limit: 100 }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (resp.status === 409) return erro("Bot já usa webhook ou outro leitor. Nenhuma configuração foi alterada.", 409);
    if (!resp.ok) return erro("Telegram recusou a consulta (HTTP " + resp.status + "). Confira a conexão.", 502);
    const data = await resp.json();
    if (!data?.ok || !Array.isArray(data.result)) return erro("Resposta inesperada do Telegram.", 502);
    const agora = Date.now();
    const candidatos = encaminhamentosML(data.result, agora).map(c => ({
      ...c, cupons: lerCuponsCanalML(c.texto, c.data).filter(x =>
        !x.validade || Date.parse(x.validade + "T23:59:59.999-03:00") > agora),
    })).filter(c => c.cupons.length > 0);
    if (body.acao === "buscar") {
      return NextResponse.json({ candidatos: candidatos.slice(-20).map(c => ({
        updateId: c.updateId, canalId: c.canalId, canal: c.canal, remetente: c.remetente,
        data: c.data, cupons: c.cupons.map(x => ({ codigo: x.codigo, percentual: x.percentual, validade: x.validade })),
      })) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.confirmado !== true || !Number.isSafeInteger(body.updateId) || typeof body.canalId !== "string") {
      return erro("Confirme a origem da mensagem antes de importar.");
    }
    const c = candidatos.find(x => x.updateId === body.updateId && x.canalId === body.canalId);
    if (!c) return erro("Encaminhamento não encontrado ou já vencido. Busque novamente.", 404);
    const total = registrarAnunciosCanalML(c.texto, c.data, "telegram:" + c.canalId, agora);
    return NextResponse.json({ total }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Nunca inclui URL, resposta bruta ou token no erro.
    return erro("Não foi possível consultar ou importar o encaminhamento. Tente novamente.", 502);
  }
}
