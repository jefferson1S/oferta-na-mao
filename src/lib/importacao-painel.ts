/**
 * Entrada assistida de conteúdo copiado da Central oficial pelo operador.
 * Nenhuma consulta privada, troca de tag ou inferência de comissão.
 */
export type EntradaPainel = {
  titulo: string; url: string; link: string; preco: string; cupom: string;
  painelGanhoPct?: number; painelTipoGanho?: "extra" | "normal";
};
const CURTO = /^https:\/\/meli\.la\/[A-Za-z0-9]+$/;
export function urlDiretaPainelML(valor: string): boolean {
  try {
    const u = new URL(valor);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      ["mercadolivre.com.br", "www.mercadolivre.com.br", "produto.mercadolivre.com.br"].includes(u.hostname) &&
      /(?:\/(?:p|up)\/MLB[A-Z]?\d+(?:\/|$)|\/MLB-\d+(?:[-/]|$))/i.test(u.pathname);
  } catch { return false; }
}
// A URL direta identifica o produto; não é o link de divulgação.
function urlSemRastreio(valor: string): string {
  const original = new URL(valor);
  const limpa = new URL(original.origin + original.pathname);
  const item = original.searchParams.get("pdp_filters")?.match(/(?:^|\|)item_id:(MLB\d+)/i)?.[1];
  if (item) limpa.searchParams.set("pdp_filters", "item_id:" + item.toUpperCase());
  for (const k of ["variation", "variation_id"]) {
    const v = original.searchParams.get(k);
    if (v && /^\d+$/.test(v)) limpa.searchParams.set(k, v);
  }
  return limpa.href;
}
function limpaLinha(s: string): string {
  return s.replace(/https?:\/\/[^\s<>()]+/gi, "").replace(/[*~`]/g, "")
    .replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D•:–-]+/u, "").trim();
}
type LerPreco = (s: string) => { preco: number };

export function lerImportacaoPainel(texto: string, lerPreco: LerPreco): EntradaPainel[] {
  if (!texto.trim() || texto.length > 60000) throw new Error("Cole até 60 mil caracteres.");
  const linhas = texto.trim().split(/\r?\n/).filter(l => l.trim());
  const apenasLinks = linhas.every(l => CURTO.test(l.trim()));
  const blocos = apenasLinks ? linhas : texto.trim().split(/^\s*---\s*$/m).filter(b => b.trim());
  if (blocos.length > 30) throw new Error("Importe até 30 ofertas por vez.");
  const usados = new Set<string>();
  const resultado: EntradaPainel[] = [];
  for (let i = 0; i < blocos.length; i++) {
    const bloco = blocos[i];
    const urls = [...new Set((bloco.match(/https?:\/\/[^\s<>()]+/gi) || []).map(u => u.replace(/[.,;!?*~"'\])]+$/, "")))];
    const links = urls.filter(u => CURTO.test(u));
    const diretas = urls.filter(urlDiretaPainelML);
    if (links.length !== 1 || diretas.length > 1 || urls.some(u => !CURTO.test(u) && !urlDiretaPainelML(u))) {
      throw new Error("Oferta " + (i + 1) + ": informe um link meli.la e, opcionalmente, uma URL direta. Separe mensagens com ---.");
    }
    const link = links[0];
    if (usados.has(link)) continue;
    usados.add(link);
    const partes = bloco.split(/\r?\n/).map(limpaLinha).filter(Boolean);
    const nome = partes.find(l => /^(?:produto|t[ií]tulo)\s*:/i.test(l))?.replace(/^[^:]+:\s*/, "") ||
      partes.find(l => l.length >= 6 && !/^[A-Z0-9]{5,}-[A-Z0-9]{3,}$/.test(l) && !/^(?:informaç|informa[cç][aã]o|cole|copie|acesse|ou acesse|link|id\s*:|c[oó]digo|cupom|use|por\s|de\s+r\$|r\$|pre[cç]o|ganhos?|comiss[aã]o|publicidade|loja|compartilhe|frete|desconto|validade|condi[cç]|m[ií]nimo|teto|at[eé]\s+r\$|\d+\s*%)/i.test(l)) || "";
    // Reutiliza o parser original apenas em linhas explicitamente de preço.
    // Cupom, frete, teto, mínimo e comissão nunca viram preço do produto.
    const linhasPreco = partes.filter(l =>
      /^(?:pre[cç]o\s*:?\s*|por\s+|de\s+|agora\s+|apenas\s+)?R\$\s*\d/i.test(l));
    const textoPreco = linhasPreco.join("\n").trim();
    const moeda = String.raw`R\$\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?`;
    const sufixo = String.raw`(?:\s*\(?-?\d{1,3}\s*%\s*(?:off|de desconto)?\)?)?`;
    // Uma única quantia ou um par explícito "de/por"; não escolher o menor
    // entre preços ambíguos, variantes, parcelas, cashback ou valores mínimos.
    const unico = new RegExp("^(?:pre[cç]o\\s*:?\\s*|por\\s+|agora\\s+|apenas\\s+)?" + moeda + sufixo + "$", "i");
    const dePor = new RegExp("^de\\s+" + moeda + "\\s+por\\s+" + moeda + sufixo + "$", "i");
    const { preco } = unico.test(textoPreco) || dePor.test(textoPreco) ? lerPreco(textoPreco) : { preco: 0 };
    const cupom = partes.filter(l => /^(?:cupom|c[oó]digo do cupom|condi[cç][oõ]es|validade|m[ií]nimo|teto|elegibilidade)\s*:/i.test(l)).join("\n").slice(0, 350);
    const ganho = partes.map(l => l.match(/^ganhos?\s*(extras?)?\s*:?\s*(\d{1,3}(?:[,.]\d{1,2})?)\s*%$/i)).find(Boolean);
    const pct = ganho ? Number(ganho[2].replace(",", ".")) : NaN;
    resultado.push({ titulo: nome.slice(0, 200), url: diretas[0] ? urlSemRastreio(diretas[0]) : link, link,
      preco: Number.isFinite(preco) && preco > 0 ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(preco) : "",
      cupom, ...(Number.isFinite(pct) && pct >= 0 && pct <= 100 ? { painelGanhoPct: pct, painelTipoGanho: ganho?.[1] ? "extra" as const : "normal" as const } : {}) });
  }
  return resultado;
}

// A importação não verifica a campanha. Só permite redescobrir oportunidades
// quando o conteúdo traz uma melhoria explícita; ainda exige revisão humana.
export function reabrirOfertaPainel(
  anterior: Pick<EntradaPainel, "preco" | "cupom">,
  novo: Pick<EntradaPainel, "preco" | "cupom">,
): boolean {
  const centavos = (s: string) => {
    const m = s.trim().match(/^R\$\s*(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})$/i);
    if (!m) return null;
    const n = Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  };
  const antigo = centavos(anterior.preco), atual = centavos(novo.preco);
  if (antigo !== null && atual !== null && atual < antigo) return true;
  // Não confunda mudança de condição, validade ou texto promocional com novo código.
  const code = novo.cupom.match(/^(?:cupom|c[oó]digo do cupom)\s*:\s*([A-Z0-9][A-Z0-9_-]{3,31})\s*$/im)?.[1]?.toUpperCase();
  if (!code || /^(?:CUPOM|EXCLUSIVO|DESCONTO|ATIVO|AUTOMATICO|ATIVAR|NENHUM|INDISPONIVEL)$/.test(code)) return false;
  return !anterior.cupom.toUpperCase().split(/[^A-Z0-9_-]+/).includes(code);
}
