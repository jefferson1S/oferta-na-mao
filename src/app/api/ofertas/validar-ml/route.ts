import { NextResponse } from "next/server";
import { consultarAnuncioML } from "@/lib/validacao-ml";

// O middleware existente exige sessão. O token fica exclusivamente no servidor.
export const runtime = "nodejs";
let emConsulta = false;
let proximaConsulta = 0;
export async function POST(req: Request) {
  const responder = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (emConsulta || Date.now() < proximaConsulta) return responder({ estado: "limite", mensagem: "Aguarde antes de repetir a consulta.", estoque: "desconhecido" }, 429);
  let body: unknown;
  try { body = await req.json(); } catch { return responder({ mensagem: "Pedido inválido." }, 400); }
  if (!body || typeof body !== "object" || !("url" in body)) return responder({ mensagem: "Informe a URL do anúncio." }, 400);
  if (emConsulta || Date.now() < proximaConsulta) return responder({ estado: "limite", mensagem: "Aguarde antes de repetir a consulta.", estoque: "desconhecido" }, 429);
  emConsulta = true;
  try {
    const resultado = await consultarAnuncioML(body.url, process.env.MELI_ACCESS_TOKEN);
    proximaConsulta = Date.now() + (resultado.estado === "limite" ? 15 * 60_000 : 2000);
    return responder(resultado);
  } finally { emConsulta = false; }
}
