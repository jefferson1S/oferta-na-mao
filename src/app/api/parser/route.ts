import { NextResponse } from "next/server";
import { getDb, type Marca } from "@/lib/db";
import { parsearTextoOferta, prepararLinkOficialML } from "@/lib/parser";
import { jaExisteRecente } from "@/lib/coletor";

export async function POST(req: Request) {
  const db = getDb();
  const body = (await req.json()) as { texto?: string; marca_id?: string; preservar_ml?: boolean };
  if (!body.texto || !body.texto.trim()) {
    return NextResponse.json({ erro: "Informe um texto ou link." }, { status: 400 });
  }

  const marca = (
    body.marca_id
      ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(body.marca_id)
      : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
  ) as Marca | undefined;

  if (!marca) {
    return NextResponse.json({ erro: "Marca nao encontrada." }, { status: 404 });
  }

  if (body.preservar_ml === true) {
    try {
      return NextResponse.json({ parseada: prepararLinkOficialML(body.texto, marca), duplicada: false });
    } catch (e) {
      return NextResponse.json({ erro: e instanceof Error ? e.message : "Não foi possível preparar a mensagem." }, { status: 400 });
    }
  }
  const parseada = await parsearTextoOferta(body.texto, marca);
  const duplicada = jaExisteRecente(parseada.hash_dedup);
  return NextResponse.json({ parseada, duplicada });
}
