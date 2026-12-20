import { NextResponse } from "next/server";
import { getDb, type Conexao } from "@/lib/db";
import { enviarOfertaTesteTelegramPrivado, ErroTelegramTeste, validarOfertaTelegramTeste } from "@/lib/telegram-teste";

// Registro exclusivo dos testes, em memória. Não toca na fila/envios de produção.
// Bloqueia cliques simultâneos e repetições da mesma revisão nesta execução.
const tentativas = new Map<string, number>();
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body || body.confirmado !== true || typeof body.conexaoId !== "string" || typeof body.destino !== "string")
      return respond({ erro: "Selecione o canal privado e confira a oferta." }, 400);
    const oferta = validarOfertaTelegramTeste(body.oferta, Date.now());
    const conexao = getDb().prepare("SELECT * FROM conexoes WHERE id = ? AND tipo = 'telegram' AND ativa = 1").get(body.conexaoId) as Conexao | undefined;
    if (!conexao || conexao.destino !== body.destino)
      return respond({ erro: "Conexão Telegram ativa não encontrada. Reabra a fila." }, 400);
    const chave = JSON.stringify([conexao.destino, oferta.link, oferta.preco, oferta.cupom]);
    const agora = Date.now();
    for (const [k, t] of tentativas) if (agora - t > 86400000) tentativas.delete(k);
    if (tentativas.has(chave)) return respond({ erro: "Este teste já foi tentado. Confira o canal; não repetiremos a mesma revisão." }, 409);
    const canal = await enviarOfertaTesteTelegramPrivado(conexao.token, conexao.destino, oferta, fetch, Date.now, () => {
      if (tentativas.has(chave)) throw new ErroTelegramTeste("Este teste já foi tentado. Confira o canal.");
      tentativas.set(chave, Date.now());
    });
    return respond({ ok: true, canal });
  } catch (e) {
    return respond({ erro: e instanceof ErroTelegramTeste ? e.message : "Não foi possível concluir o teste. Confira o canal antes de repetir." }, 400);
  }
}
