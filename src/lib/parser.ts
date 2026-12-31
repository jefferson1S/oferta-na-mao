import {
  converterLinkAfiliado,
  desencurtarUrl,
  extrairHashDedup,
  chegouNaLoja,
  type LojaDetectada,
} from "./afiliado";
import type { Marca } from "./db";
import { extrairMetadadosUrl } from "./scraper-og";
import { finalizarLinkAfiliado, fotoProdutoShopee } from "./shopee-api";
import { extrairFotoProdutoMercadoLivre } from "./mercado-livre";
import { extrairPrecos } from "./preco";
import { formatarMensagemOferta, limparTituloOferta } from "./mensagem-oferta";

export { extrairPrecos, formatarMensagemOferta, limparTituloOferta };
export { parcelasDaMensagem } from "./mensagem-oferta";

export interface OfertaParseada {
  titulo: string;
  loja: LojaDetectada;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string;
  convertido: boolean;
  hash_dedup: string;
  preview_mensagem: string;
}

/** Palavras que aparecem depois de "cupom"/"codigo" e nunca sao o codigo. */
const NAO_E_CUPOM = new Set([
  "DE", "DO", "DA", "POR", "PARA", "COM", "LINK", "LOJA", "OFERTA", "GRATIS", "ABAIXO", "ACIMA", "AQUI",
  "AGORA", "HOJE", "NO", "NA", "EXCLUSIVO", "EXCLUSIVA", "PROMOCIONAL", "DESCONTO", "DISPONIVEL", "VALIDO",
  "ATIVO", "APLICADO", "AUTOMATICO", "CARRINHO", "SITE", "APP", "PAGINA", "PRODUTO", "FRETE", "CUPOM",
  "CUPONS", "CODIGO", "NOVO", "NOVA", "SECRETO", "SECRETA", "ESPECIAL", "MELI", "SHOPEE", "AMAZON",
]);

/**
 * O texto capturado tem cara de codigo de cupom? Codigo de verdade e escrito em maiusculas ou tem
 * numero (MELI20, VALE10). "use o cupom abaixo" nao vira o cupom ABAIXO.
 */
export function pareceCodigoCupom(bruto: string): boolean {
  const c = (bruto || "").trim();
  if (c.length < 4 || c.length > 22) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(c)) return false;
  if (NAO_E_CUPOM.has(c.toUpperCase())) return false;
  return /\d/.test(c) || c === c.toUpperCase();
}

export function extrairCupom(texto: string): string {
  const semUrls = texto.replace(/https?:\/\/\S+/gi, " ");
  const padroes = [
    /\b(?:cupom|c[oó]digo|use\s+o\s+cupom|aplicar)\s*[:\-]?\s*[`"'*]?([A-Za-z0-9_-]{4,22})[`"'*]?/gi,
    /🏷️?\s*(?:cupom:?\s*)?[`*]?([A-Z0-9]{5,18})\b/g,
  ];
  for (const r of padroes) {
    for (const m of semUrls.matchAll(r)) {
      if (m[1] && pareceCodigoCupom(m[1])) return m[1].toUpperCase();
    }
  }
  // Falou de cupom e tem um codigo em maiusculas com numero na mensagem (ex.: "codigo promocional VALE10")
  if (/\b(?:cupom|c[oó]digo)\b/i.test(semUrls)) {
    const m = semUrls.match(/\b([A-Z]{2,}\d+[A-Z0-9]*)\b/);
    if (m && pareceCodigoCupom(m[1])) return m[1];
  }
  return "";
}

/** Links que nunca sao da oferta: convite de grupo, rede social, etc. */
const HOST_NAO_E_OFERTA =
  /(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com|t\.me|telegram\.me|instagram\.com|facebook\.com|fb\.me|youtube\.com|youtu\.be|tiktok\.com|twitter\.com|x\.com|linktr\.ee|discord\.gg)$/i;

function limparFimDoLink(u: string): string {
  return u.replace(/[.,;:!?*_~'"”’)\]]+$/, "");
}

/** Todos os links da mensagem, na ordem, sem convite de grupo/rede social. Aceita link sem "https://". */
export function extrairUrls(texto: string): string[] {
  const achados: Array<{ pos: number; url: string }> = [];
  for (const m of texto.matchAll(/https?:\/\/[^\s<>()]+/gi)) {
    achados.push({ pos: m.index ?? 0, url: limparFimDoLink(m[0]) });
  }
  // Grupo de WhatsApp costuma mandar o link sem "https://" (ex.: amzn.to/xyz, link.amazon/abc, meli.la/abc)
  const semEsquema =
    /(?:^|[\s(*_~])((?:[a-z0-9-]+\.)*(?:amzn\.[a-z]{2,3}|a\.co|[a-z0-9-]+\.amazon|amazon\.com(?:\.br)?|meli\.la|mercadoli[vb]re\.com(?:\.br)?|shopee\.com\.br|shope\.ee|shp\.ee|aliexpress\.com|bit\.ly|tinyurl\.com|cutt\.ly|tidd\.ly)\/[^\s<>()]+)/gi;
  for (const m of texto.matchAll(semEsquema)) {
    if (/https?:\/\/$/i.test(texto.slice(0, (m.index ?? 0) + m[0].indexOf(m[1])))) continue;
    achados.push({ pos: m.index ?? 0, url: `https://${limparFimDoLink(m[1])}` });
  }
  const vistos = new Set<string>();
  return achados
    .sort((a, b) => a.pos - b.pos)
    .map((a) => a.url)
    .filter((u) => {
      let host = "";
      try {
        host = new URL(u).hostname;
      } catch {
        return false;
      }
      if (HOST_NAO_E_OFERTA.test(host) || vistos.has(u)) return false;
      vistos.add(u);
      return true;
    });
}

/** Abre os links da mensagem (ate 4) e fica com o primeiro que chega numa loja oficial. */
export async function urlDaLojaNaMensagem(texto: string): Promise<{ encontrada: string; expandida: string }> {
  const urls = extrairUrls(texto).slice(0, 4);
  let primeiro = { encontrada: urls[0] || "", expandida: "" };
  for (const u of urls) {
    const exp = await desencurtarUrl(u);
    if (!primeiro.expandida) primeiro = { encontrada: u, expandida: exp };
    if (chegouNaLoja(exp)) return { encontrada: u, expandida: exp };
  }
  return primeiro;
}

export function extrairTitulo(texto: string): string {
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => limparTituloOferta(l.replace(/https?:\/\/\S+/gi, "")))
    .filter((l) => l.length >= 6);

  const candidata =
    linhas.find(
      (l) =>
        !/^(de\s+r\$|por\s+r\$|r\$|cupom|use\s+o\s+cupom|compre\s+aqui|link|loja)/i.test(
          l
        )
    ) ||
    linhas[0] ||
    "Oferta sem titulo";

  // Remove trechos de preco colados no fim da linha
  const limpa = candidata
    .replace(/\s*(?:de\s+)?R\$\s*[\d.,]+.*$/i, "")
    .replace(/\s*cupom\s*:?.*$/i, "")
    .trim();

  const finalStr = limpa.length >= 4 ? limpa : candidata;
  // Se estiver tudo em caixa alta, normaliza capitalizacao
  if (finalStr === finalStr.toUpperCase() && finalStr.length > 10) {
    return finalStr.charAt(0).toUpperCase() + finalStr.slice(1).toLowerCase();
  }
  return finalStr.slice(0, 140);
}

export async function parsearTextoOferta(
  textoBruto: string,
  marca: Marca,
  /** Mensagem copiada de grupo/canal: so vale a foto da pagina do produto (nunca logo ou banner). */
  exigirFotoDaLoja = false
): Promise<OfertaParseada> {
  const { encontrada: urlEncontrada, expandida: urlExpandida } = await urlDaLojaNaMensagem(textoBruto);
  const meta = urlExpandida
    ? await extrairMetadadosUrl(urlExpandida, exigirFotoDaLoja)
    : { imagemUrl: "", tituloPagina: "" };
  // A pagina nao entregou a foto: Mercado Livre pelo Chrome logado, Shopee pela API de afiliados
  if (urlExpandida && !meta.imagemUrl) {
    meta.imagemUrl =
      (await extrairFotoProdutoMercadoLivre(urlExpandida).catch(() => "")) ||
      (await fotoProdutoShopee(urlExpandida).catch(() => ""));
  }
  const { preco, precoAntigo, descontoPct } = extrairPrecos(textoBruto);
  const cupom = extrairCupom(textoBruto);
  const tituloExtraido = extrairTitulo(textoBruto);
  const titulo = tituloExtraido === "Oferta sem titulo" && meta.tituloPagina ? meta.tituloPagina.slice(0, 140) : tituloExtraido;

  const conv = urlExpandida
    ? await finalizarLinkAfiliado(converterLinkAfiliado(urlExpandida, marca), urlExpandida)
    : { urlAfiliado: "", loja: "outra" as LojaDetectada, convertido: false };

  const hashDedup = extrairHashDedup(urlExpandida || titulo, titulo);

  const preview = formatarMensagemOferta(
    {
      titulo,
      loja: conv.loja,
      preco,
      preco_antigo: precoAntigo,
      desconto_pct: descontoPct,
      cupom,
      url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    },
    marca.template_mensagem
  );

  return {
    titulo,
    loja: conv.loja,
    preco,
    preco_antigo: precoAntigo,
    desconto_pct: descontoPct,
    cupom,
    url_original: urlExpandida || urlEncontrada,
    url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    convertido: conv.convertido,
    hash_dedup: hashDedup,
    preview_mensagem: preview,
  };
}
