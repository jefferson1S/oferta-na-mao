// O Next instalado já traz este parser. Ele não executa scripts nem carrega recursos.
import parser from "next/dist/compiled/node-html-parser/index.js";

/** @param {string} url */
export function produto(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
    if (/^(www\.)?amazon\.com\.br$/.test(u.hostname)) {
      const asin = u.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/)?.[1];
      if (asin) return "amazon:" + asin;
    }
    if (/^(www\.|produto\.)?mercadolivre\.com\.br$/.test(u.hostname)) {
      const mlb = u.pathname.match(/^\/(?:p\/)?MLB-?(\d+)(?:[-/]|$)/)?.[1];
      if (mlb) return "mercadolivre:" + mlb;
    }
  } catch { /* URL inválida */ }
  return "";
}

function unico(raiz, seletor) {
  const itens = raiz.querySelectorAll(seletor);
  return itens.length === 1 ? itens[0] : null;
}

function ativo(no, raiz) {
  for (let p = no; p; p = p.parentNode) {
    if (p.hasAttribute("disabled") || p.hasAttribute("hidden") ||
        p.getAttribute("aria-disabled") === "true" || p.getAttribute("aria-hidden") === "true" ||
        /\b(?:aok-hidden|a-button-disabled|a-hidden)\b/i.test(p.getAttribute("class") || "") ||
        /display\s*:\s*none|visibility\s*:\s*hidden/i.test(p.getAttribute("style") || "")) return false;
    if (p === raiz) return true;
  }
  return false;
}

function precoIgual(valor, preco) {
  return /^\d+(\.\d{1,2})?$/.test(String(valor)) && Number(valor) === preco;
}

// Nunca usar o menor valor da página. Assinatura, parcelas e recomendações
// podem mostrar outros preços. A confirmação deve vir do mesmo formulário.
function validarAmazon(html, preco, asin) {
  const pagina = parser.parse(html);
  const caixa = unico(pagina, "#buybox");
  if (!caixa) return "sem formulário principal";
  // Em páginas com assinatura, a lista de desejos repete o id addToCart.
  const compras = caixa.querySelectorAll("form#addToCart").filter(f =>
    !f.closest("#addToWishlistAccordion") && f.querySelector("#add-to-cart-button")
  );
  if (compras.length !== 1) return "sem formulário principal";
  const [form] = compras;
  if (form.closest("#buyBoxAccordion") && !form.closest("#newAccordionRow_0"))
    return "compra avulsa não confirmada";
  const campo = nome => unico(form, 'input[name="' + nome + '"]')?.getAttribute("value");
  if (campo("ASIN") !== asin) return "variante diferente";
  const prefixo = "items[0.base][customerVisiblePrice]";
  if (campo(prefixo + "[currencyCode]") !== "BRL" ||
      !precoIgual(campo(prefixo + "[amount]"), preco)) return "preço ou moeda divergente";
  const exibido = campo(prefixo + "[displayString]")?.replace(/\s/g, "");
  if (exibido !== "R$" + preco.toLocaleString("pt-BR", {minimumFractionDigits: 2, maximumFractionDigits: 2}))
    return "preço exibido divergente";
  const estoque = unico(form, "#availability span.a-color-success");
  if (!ativo(estoque, caixa) || !/^em estoque[.!]?$/i.test(estoque.text.trim())) return "estoque não confirmado";
  const botao = unico(form, "input#add-to-cart-button");
  if (!ativo(botao, caixa) || botao.getAttribute("name") !== "submit.add-to-cart" ||
      botao.getAttribute("type") !== "submit") return "compra indisponível";
  return "";
}

/**
 * Devolve o motivo do bloqueio, ou string vazia quando a loja confirma.
 * @param {string} html @param {number} preco @param {string} id
 */
export function bloqueioPagina(html, preco, id) {
  if (!id || !Number.isFinite(preco) || preco <= 0) return "dados inválidos";
  try {
    const itens = [];
    for (const m of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      for (const item of [JSON.parse(m[1])].flat()) {
        for (const p of [item, item?.["@graph"]].flat()) {
          if (p?.["@type"] === "Product") itens.push(p);
        }
      }
    }
    if (itens.length > 1) return "produtos ambíguos";
    const p = itens[0];
    if (id.startsWith("amazon:") && p?.asin && p.asin !== id.slice(7)) return "variante diferente";
    // Ausência de dados estruturados admite uma segunda leitura. Uma oferta
    // explícita vencida, ambígua ou contraditória continua bloqueada.
    if (id.startsWith("amazon:") && p?.offers == null) return validarAmazon(html, preco, id.slice(7));
    const [o, ...outros] = [p?.offers].flat();
    if (!outros.length && o?.["@type"] === "Offer" && o.priceCurrency === "BRL"
        && /^https?:\/\/schema\.org\/InStock$/.test(o.availability)
        && (!o.url || produto(o.url) === id)
        && (!o.priceValidUntil || Date.parse(o.priceValidUntil) > Date.now())
        && precoIgual(o.price, preco)) return "";
    return "oferta estruturada não confirmada";
  } catch {
    return "página inválida";
  }
}
