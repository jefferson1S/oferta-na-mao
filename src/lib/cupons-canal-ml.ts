// Anúncios de cupons do canal oficial, sem inferir elegibilidade nem gerar links.
export type CupomAnunciado = {
  codigo: string; percentual: number; valorMinimo: number; descontoMaximo: number;
  validade: string; restricao: boolean; origemUrl: string; anunciadoEm: string;
};

function dinheiro(s: string): number {
  return Number(s.replace(/\./g, "").replace(",", "."));
}

// Datas curtas são relativas à data do anúncio (Fortaleza), nunca à data da coleta.
function dataAnunciada(s: string, publicado: string): string {
  const m = s.match(/\bv[aá]lid[oa]s?\s+at[eé]\s+(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\b/i);
  if (!m) return "";
  const t = Date.parse(publicado);
  if (!Number.isFinite(t)) return "";
  const diaLocal = new Date(t - 10800000).toISOString().slice(0, 10);
  let ano = Number(m[3] || diaLocal.slice(0, 4));
  const dia = m[1].padStart(2, "0"), mes = m[2].padStart(2, "0");
  // Dezembro -> janeiro; não transforma uma data vencida qualquer em próxima campanha.
  if (!m[3] && diaLocal.slice(5, 7) === "12" && mes === "01") ano++;
  const iso = ano + "-" + mes + "-" + dia;
  const prova = Date.parse(iso + "T00:00:00Z");
  if (!Number.isFinite(prova) || new Date(prova).toISOString().slice(0, 10) !== iso) return "";
  return iso;
}

export function lerCuponsCanalML(texto: string, publicado: string): CupomAnunciado[] {
  if (!Number.isFinite(Date.parse(publicado))) return [];
  const linhas = texto.split(/\r?\n/);
  const cabecalho = /^\s*(?:[🎟🎫🏷]\uFE0F?\s*)?([A-Z][A-Z0-9_-]{3,31})\s*(?:👉\s*)?(\d{1,2})%\s*OFF(\*)?\s*$/u;
  const plural = linhas.filter(l => /\bv[aá]lid[oa]s\s+at[eé]\s+/i.test(l));
  const global = plural.length === 1 ? dataAnunciada(plural[0], publicado) : "";
  const lista = new Map<string, CupomAnunciado>();
  for (let i = 0; i < linhas.length; i++) {
    const m = linhas[i].match(cabecalho);
    if (!m) continue;
    const bloco: string[] = [];
    for (let j = i + 1; j < linhas.length && !cabecalho.test(linhas[j]); j++) bloco.push(linhas[j]);
    const detalhe = bloco.join("\n");
    const valores = detalhe.match(/compra\s+m[ií]n(?:ima)?\.?\s*:\s*R\$\s*([\d.]+(?:,\d{1,2})?)\s*\|\s*desconto\s+m[aá]x(?:imo)?\.?\s*:\s*R\$\s*([\d.]+(?:,\d{1,2})?)/i);
    if (!valores) continue;
    const percentual = Number(m[2]), valorMinimo = dinheiro(valores[1]), descontoMaximo = dinheiro(valores[2]);
    if (!(percentual > 0 && percentual < 100 && valorMinimo >= 0 && descontoMaximo > 0 && Number.isFinite(valorMinimo) && Number.isFinite(descontoMaximo))) continue;
    const individual = bloco.find(l => /\bv[aá]lid[oa]\s+at[eé]\s+/i.test(l));
    const validade = individual ? dataAnunciada(individual, publicado) : global;
    const urls = detalhe.match(/https:\/\/(?:bit\.ly|(?:www\.)?mercadolivre\.com\.br|meli\.la)\/[^\s<>]+/gi) || [];
    const origemUrl = urls.length === 1 ? urls[0] : "";
    lista.set(m[1], { codigo: m[1], percentual, valorMinimo, descontoMaximo, validade,
      restricao: Boolean(m[3]), origemUrl, anunciadoEm: new Date(publicado).toISOString() });
  }
  return [...lista.values()];
}

// Metadados privados de origem, jamais usados como link de afiliado.
export function persistirAnunciosCanalML(db: import("node:sqlite").DatabaseSync, gerarId: (prefixo: string) => string,
  texto: string, data: string, canal: string, agora = Date.now()): number {
  const cupons = lerCuponsCanalML(texto, data);
  if (!cupons.length || Date.parse(data) > agora + 60_000) return 0;
  db.exec("CREATE TABLE IF NOT EXISTS cupons_ml_anuncios (codigo TEXT PRIMARY KEY, canal TEXT NOT NULL, origem_url TEXT NOT NULL, percentual REAL NOT NULL, desconto_maximo REAL NOT NULL, restricao INTEGER NOT NULL, anunciado_em TEXT NOT NULL)");
  let total = 0;
  db.exec("SAVEPOINT importar_cupons_ml");
  try {
    for (const c of cupons) {
      const limite = c.validade ? Date.parse(c.validade + "T23:59:59.999-03:00") : null;
      if (limite !== null && limite <= agora) continue;
      const anterior = db.prepare("SELECT id, status, criado_em FROM cupons WHERE UPPER(TRIM(codigo)) = ? AND LOWER(REPLACE(loja, ' ', '')) = 'mercadolivre' ORDER BY criado_em DESC LIMIT 1")
        .get(c.codigo) as { id: string; status: string; criado_em: string } | undefined;
      if (anterior && (!anterior.id.startsWith("cup_ml_anuncio_") || anterior.status !== "anunciado" || anterior.criado_em >= c.anunciadoEm)) continue;
      const descricao = c.percentual + "% OFF · máximo R$ " + c.descontoMaximo.toFixed(2).replace(".", ",") +
        " · produtos elegíveis, enquanto houver disponibilidade" + (c.restricao ? " · condições adicionais não informadas" : "") +
        " · anúncio oficial, aplicação não validada.";
      if (anterior) {
        db.prepare("UPDATE cupons SET descricao=?, valor_minimo=?, validade=?, criado_em=? WHERE id=?")
          .run(descricao,c.valorMinimo,c.validade,c.anunciadoEm,anterior.id);
      } else {
        db.prepare("INSERT INTO cupons (id,codigo,loja,descricao,valor_minimo,status,reportes_expirado,validade,criado_em) VALUES (?,?,'mercadolivre',?,?,'anunciado',0,?,?)")
          .run(gerarId("cup_ml_anuncio"),c.codigo,descricao,c.valorMinimo,c.validade,c.anunciadoEm);
      }
      db.prepare("INSERT INTO cupons_ml_anuncios (codigo,canal,origem_url,percentual,desconto_maximo,restricao,anunciado_em) VALUES (?,?,?,?,?,?,?) ON CONFLICT(codigo) DO UPDATE SET canal=excluded.canal,origem_url=excluded.origem_url,percentual=excluded.percentual,desconto_maximo=excluded.desconto_maximo,restricao=excluded.restricao,anunciado_em=excluded.anunciado_em")
        .run(c.codigo,canal,c.origemUrl,c.percentual,c.descontoMaximo,Number(c.restricao),c.anunciadoEm);
      total++;
    }
    db.exec("RELEASE importar_cupons_ml");
  } catch (e) {
    db.exec("ROLLBACK TO importar_cupons_ml; RELEASE importar_cupons_ml");
    throw e;
  }
  return total;
}
