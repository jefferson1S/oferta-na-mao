import { formatarMensagemOferta, formatarMoeda, limparTituloOferta, NOMES_LOJAS } from "./mensagem-oferta";
import { classificarNichos, NICHOS_POR_ID } from "./nichos";

// Canva MAHfP-M_YZg, manual 03D, p. 2: símbolo oficial para fundo claro.
const SIMBOLO_OFICIAL = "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";

type Produto = Parameters<typeof formatarMensagemOferta>[0];

export function usarCardOferta(o: Produto) {
  return !o.cupom?.trim() && o.preco > 0 && !!o.imagem_url && !!limparTituloOferta(o.titulo);
}

const desconto = (o: Produto) =>
  o.preco_antigo && o.preco_antigo > o.preco && o.desconto_pct && o.desconto_pct > 0 && o.desconto_pct < 100
    ? o.desconto_pct : null;

export function legendaOferta(o: Produto, modelo: string) {
  const pct = desconto(o);
  const titulo = limparTituloOferta(o.titulo);
  const linhas = formatarMensagemOferta(o, modelo).split("\n");
  // Troca apenas a linha de título padrão. Mantém as outras instruções e o link do destino.
  const cabecalho = `⚡ ${titulo}${pct ? ` · ${pct}% OFF` : ""}`;
  if ([titulo, `*${titulo}*`, `🔥 *${titulo}*`, `⚡ *${titulo}*`].includes(linhas[0])) linhas[0] = cabecalho;
  if (!linhas.join("\n").includes(o.url_afiliado) && !modelo.includes("{{link}}")) linhas.push(formatarMensagemOferta(o, "{{link}}"));
  return linhas.join("\n");
}

const xml = (s: string) => s.replace(/[\u0000-\u001f]/g, " ").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function linhasTitulo(t: string) {
  const linhas: string[] = [];
  while (t && linhas.length < 2) {
    let fim = 0, largura = 0;
    for (const c of t) {
      largura += /[ ilI.]/.test(c) ? 0.3 : /[MW@%]/.test(c) ? 0.96 : /[A-Z]/.test(c) ? 0.74 : 0.59;
      if (largura > 19) break;
      fim += c.length;
    }
    if (fim < t.length) {
      if (linhas.length === 1) return [...linhas, t.slice(0, fim - 2).trimEnd() + "…"];
      fim = t.lastIndexOf(" ", fim) > 0 ? t.lastIndexOf(" ", fim) : fim;
    }
    linhas.push(t.slice(0, fim));
    t = t.slice(fim).trimStart();
  }
  return linhas;
}

// O editor usa o mesmo desenho com um fone ilustrativo. No envio a foto é sempre um PNG interno.
export function svgOferta(o: Produto, marca: string, png?: string) {
  const titulo = limparTituloOferta(o.titulo);
  const categoria = NICHOS_POR_ID.get(classificarNichos(titulo)[0])?.nome || "";
  const loja = NOMES_LOJAS[o.loja as keyof typeof NOMES_LOJAS] || o.loja;
  const anterior = o.preco_antigo && o.preco_antigo > o.preco ? "De " + formatarMoeda(o.preco_antigo) : "";
  const pct = desconto(o);
  const preco = formatarMoeda(o.preco);
  const nome = marca.trim() || "Oferta na Mão";
  const texto = (x: number, y: number, size: number, s: string, peso = 700, cor = "#121212", ancora = "start") =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${peso}" fill="${cor}" text-anchor="${ancora}">${xml(s)}</text>`;
  const largura = anterior.length * 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1350" viewBox="0 0 1080 1350" font-family="Arial, sans-serif">
    <rect width="1080" height="1350" fill="#f6f3ed"/>
    <image x="44" y="34" width="112" height="112" xlink:href="data:image/png;base64,${SIMBOLO_OFICIAL}"/>
    ${nome === "Oferta na Mão" ? texto(163, 89, 43, "Oferta") + texto(163, 126, 43, "na Mão") : texto(163, 110, Math.min(43, 740 / nome.length), nome)}
    ${texto(1016, 86, 25, categoria, 400, "#474747", "end")}
    ${texto(1016, 126, 27, "OFERTA", 700, "#111", "end")}
    <rect x="64" y="180" width="952" height="580" rx="42" fill="white"/>
    ${png ? `<image x="85" y="195" width="910" height="550" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${png}"/>` :
      `<g transform="translate(540 463)"><path d="M-185 30V-24a185 185 0 0 1 370 0V30" fill="none" stroke="#232326" stroke-width="39"/>
      ${[-1, 1].map(k => `<g transform="scale(${k} 1) rotate(15 155 94)"><rect x="116" y="-15" width="104" height="216" rx="52" fill="#252529"/><rect x="85" y="-23" width="74" height="228" rx="37" fill="#414146"/><path d="M185 19v95" stroke="#636368" stroke-width="6" stroke-linecap="round"/></g>`).join("")}</g>`}
    ${linhasTitulo(titulo).map((l, i) => texto(64, 832 + i * 54, 47, l)).join("")}
    ${anterior ? `<g>${texto(64, 941, 31, anterior, 400, "#666")}</g><path stroke="#666" stroke-width="3" d="M64 931h${largura}"/>` : ""}
    ${pct ? `<rect x="${84 + largura}" y="902" width="117" height="52" rx="16" fill="#efa170"/>${texto(142 + largura, 939, 31, `-${pct}%`, 700, "#111", "middle")}` : ""}
    ${texto(64, 1044, Math.min(94, 1380 / preco.length), preco)}
    <rect x="64" y="1090" width="952" height="96" rx="23" fill="#111"/>
    ${texto(89, 1152, 37, "Acesse o link da mensagem", 700, "#fff")}
    <path d="M939 1138h46m-15-15 15 15-15 15" fill="none" stroke="#efa170" stroke-width="4"/>
    ${texto(64, 1253, 28, `${loja} · Publicidade · Link de afiliado`, 400, "#474747")}
  </svg>`;
}
