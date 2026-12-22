import test from "node:test";
import assert from "node:assert/strict";
import { bloqueioPagina, produto } from "../src/lib/validacao-telegram.mjs";

const asin = "B0DPJCNBK2";
const amazon = produto("https://www.amazon.com.br/dp/" + asin);
const ml = produto("https://produto.mercadolivre.com.br/MLB-1234567890-produto");
const form = `<div id="buybox"><form id="addToCart">
  <input name="ASIN" value="${asin}">
  <input name="items[0.base][customerVisiblePrice][amount]" value="52.9">
  <input name="items[0.base][customerVisiblePrice][currencyCode]" value="BRL">
  <input name="items[0.base][customerVisiblePrice][displayString]" value="R$ 52,90">
  <div id="availability"><span class="a-color-success"> Em estoque </span></div>
  <input type="submit" name="submit.add-to-cart" id="add-to-cart-button">
</form></div>`;
const oferta = { "@type": "Offer", priceCurrency: "BRL", price: "52.90", availability: "https://schema.org/InStock" };
const ld = offers => '<script type="application/ld+json">' + JSON.stringify({ "@type": "Product", offers }) + '</script>';

test("formulário principal confirma a oferta, sem usar preço de recomendações", () => {
  assert.equal(bloqueioPagina(form + "<div>R$ 23,80</div>", 52.90, amazon), "");
  assert.ok(bloqueioPagina(form + "<div>R$ 23,80</div>", 23.80, amazon));
  assert.ok(bloqueioPagina(form, 52.90, ml));
  assert.ok(bloqueioPagina(form + form, 52.90, amazon));
});
for (const [antes, depois] of [
  [asin, "B000000000"], ["BRL", "USD"], ["52.9", "26.9"], ["52,90", "26,90"],
  ["Em estoque", "Fora de estoque"], ["Em estoque", ""], ["Em estoque", "Pré-venda"],
  ["<span", "<span hidden"], ["<div id=\"availability\"", "<div style=\"display: none\""],
  ["type=\"submit\"", "disabled type=\"submit\""], ["submit.add-to-cart", "outro"],
  ["buybox", "sugestoes"], ["addToCart", "outraCompra"]
]) {
  test("bloqueia alteração de " + antes + " para " + depois, () => {
    assert.ok(bloqueioPagina(form.replace(antes, depois), 52.90, amazon));
  });
}
test("dados estruturados válidos de ambas as lojas", () => {
  for (const id of [amazon, ml]) assert.equal(bloqueioPagina(ld(oferta), 52.90, id), "");
  assert.notEqual(produto("https://amazon.com.br/dp/1234567890"), ml);
  assert.equal(produto("https://amazon.com.br.exemplo.com/dp/" + asin), "");
});
test("o formulário não sobrepõe conflito ou erro nos dados estruturados", () => {
  for (const erro of [{ price: "23.80" }, { availability: "https://schema.org/OutOfStock" },
    { priceValidUntil: "2000-01-01" }, { url: "https://amazon.com.br/dp/B000000000" }]) {
    assert.ok(bloqueioPagina(form + ld({ ...oferta, ...erro }), 52.90, amazon));
  }
  assert.ok(bloqueioPagina(form + ld([oferta, oferta]), 52.90, amazon));
  assert.ok(bloqueioPagina(form + ld(oferta) + ld(oferta), 52.90, amazon));
  assert.ok(bloqueioPagina(form + '<script type="application/ld+json">{</script>', 52.90, amazon));
});

test("compra avulsa e lista de desejos com mesmo ID, sem usar o preço de assinatura", () => {
  const avulsa = form.slice(form.indexOf("<form"), form.lastIndexOf("</div>"));
  const lista = avulsa.replace('id="add-to-cart-button"', 'id="wish"');
  const duplo = `<div id="buybox"><div id="buyBoxAccordion">
    <div id="newAccordionRow_0">${avulsa}</div><div id="addToWishlistAccordion">${lista}</div>
  </div></div>`;
  assert.equal(bloqueioPagina(duplo, 52.9, amazon), "");
  assert.match(bloqueioPagina(duplo, 23.8, amazon), /preço/);
  assert.ok(bloqueioPagina(duplo.replace("newAccordionRow_0", "snsAccordionRow"), 52.9, amazon));
  assert.ok(bloqueioPagina(duplo.replace(avulsa, avulsa + avulsa), 52.9, amazon));
});
