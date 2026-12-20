import { NextResponse } from "next/server";
import { descobrirCanaisTelegram, enviarTesteTelegramPrivado, ErroTelegramTeste } from "@/lib/telegram-teste";

export async function POST(req: Request) {
  try {
    const body = await req.json() as { acao?: unknown; token?: unknown; destino?: unknown };
    if (!body || typeof body.token !== "string" || body.token.length > 150)
      return NextResponse.json({ erro: "Informe o token do bot." }, { status: 400 });
    const token = body.token.trim();
    if (body.acao === "descobrir") {
      const canais = await descobrirCanaisTelegram(token);
      return NextResponse.json({ canais }, { headers: { "Cache-Control": "no-store" } });
    }
    if (body.acao === "testar" && typeof body.destino === "string") {
      const canal = await enviarTesteTelegramPrivado(token, body.destino);
      return NextResponse.json({ ok: true, canal }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof ErroTelegramTeste ? e.message : "Não foi possível concluir o teste." }, { status: 400 });
  }
}
