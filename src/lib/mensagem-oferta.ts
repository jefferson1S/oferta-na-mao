import type { LojaDetectada } from "./afiliado";

export const NOMES_LOJAS: Record<LojaDetectada, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
  outra: "Loja",
};

/** Criar o formatador e a parte lenta: um so serve para todos os precos. */
const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarMoeda(valor: number): string {
  return REAIS.format(valor);
}

export function limparTituloOferta(raw: string): string {
  return (raw || "")
    .replace(/[\uFE0F\u200D]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s•\-–—|\]>]+|[\s•\-–—|\[]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function limparUrlPlaceholder(urlStr: string): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    const placeholders = new Set([
      "suatag-20",
      "sua_tag_ml",
      "an_seu_id_shopee",
      "seu_id_shopee",
      "seu_id_aliexpress",
      "seu_id_awin",
      "pegaoferta-20",
    ]);
    for (const [k, v] of Array.from(u.searchParams.entries())) {
      if (placeholders.has(v.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}

/** Parcelamento que estava escrito na mensagem e fecha com o preco. Nunca inventa. */
export function parcelasDaMensagem(texto: string, preco: number): string {
  for (const m of texto.matchAll(/(\d{1,2})\s*x\s*(?:de\s*)?R\$\s*(\d[\d.]*,\d{2})(\s*sem\s+juros)?/gi)) {
    const valor = Number(m[2].replace(/\./g, "").replace(",", "."));
    const total = Number(m[1]) * valor;
    if (preco > 0 && total >= preco * 0.97 && total <= preco * 1.35) return `${m[1]}x de ${formatarMoeda(valor)}${m[3] ? " sem juros" : ""}`;
  }
  return "";
}

export function formatarMensagemOferta(
  oferta: {
    titulo: string;
    loja: string;
    preco: number;
    preco_antigo: number | null;
    desconto_pct: number | null;
    cupom: string;
    url_afiliado: string;
    imagem_url: string;
    texto_original?: string;
  },
  template: string,
  extras?: { marca?: string; vitrine?: string }
): string {
  const nomeLoja =
    NOMES_LOJAS[(oferta.loja as LojaDetectada) || "outra"] || oferta.loja;

  const temAntigo = Boolean(
    oferta.preco > 0 && oferta.preco_antigo && oferta.preco_antigo > oferta.preco
  );
  const economiaVal = temAntigo && oferta.preco_antigo ? oferta.preco_antigo - oferta.preco : 0;
  const economiaFmt = economiaVal > 0 ? formatarMoeda(economiaVal) : "";
  const parcelasFmt = parcelasDaMensagem(oferta.texto_original || "", oferta.preco);

  let blocoPreco = "";
  if (temAntigo && oferta.preco_antigo) {
    const desc = oferta.desconto_pct ? ` (-${oferta.desconto_pct}%)` : "";
    blocoPreco = `De ~${formatarMoeda(oferta.preco_antigo)}~ por *${formatarMoeda(
      oferta.preco
    )}*${desc}`;
  } else if (oferta.preco > 0) {
    blocoPreco = `Por *${formatarMoeda(oferta.preco)}*`;
  }

  const blocoCupom = oferta.cupom ? `🏷️ Cupom: \`${oferta.cupom}\`` : "";
  const tituloLimpo = limparTituloOferta(oferta.titulo) || oferta.titulo;
  const linkLimpo = limparUrlPlaceholder(oferta.url_afiliado);

  const mapa: Record<string, string> = {
    "{{titulo}}": tituloLimpo,
    "{{preco}}": oferta.preco > 0 ? formatarMoeda(oferta.preco) : "",
    "{{preco_antigo}}": temAntigo && oferta.preco_antigo ? formatarMoeda(oferta.preco_antigo) : "",
    "{{desconto}}": oferta.desconto_pct ? `${oferta.desconto_pct}%` : "",
    "{{economia}}": economiaFmt,
    "{{parcelas}}": parcelasFmt,
    "{{cupom}}": oferta.cupom || "",
    "{{loja}}": nomeLoja,
    "{{link}}": linkLimpo,
    "{{bloco_preco}}": blocoPreco,
    "{{bloco_cupom}}": blocoCupom,
    "{{marca}}": extras?.marca || "",
    "{{vitrine}}": extras?.vitrine || "",
  };

  // Processa linha por linha: se uma linha continha variaveis opcionais que ficaram vazias, remove a linha inteira para nao deixar lixo visual
  const linhas = template.split(/\r?\n/);
  const saida: string[] = [];
  for (const linha of linhas) {
    const varsNaLinha = linha.match(/\{\{[a-z_]+\}\}/g) || [];
    let substituida = linha;
    for (const [k, v] of Object.entries(mapa)) {
      substituida = substituida.replaceAll(k, v);
    }
    if (varsNaLinha.length > 0) {
      const algumaPreenchida = varsNaLinha.some((v) => Boolean(mapa[v]));
      if (!algumaPreenchida) continue;
    }
    saida.push(substituida.replace(/[ \t]+$/g, ""));
  }

  // O preco sai com espaco comum: com o espaco colado do navegador, o celular pinta o numero como se fosse link
  return saida.join("\n").replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
