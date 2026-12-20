import test from "node:test";
import assert from "node:assert/strict";
import { lerImportacaoPainel, reabrirOfertaPainel } from "../src/lib/importacao-painel.ts";
import { extrairPrecos } from "../src/lib/preco.ts";

const ler = (s) => lerImportacaoPainel(s, extrairPrecos);
test("importa links puros em lote, sem inventar preço ou título", () => {
  const r = ler("https://meli.la/AAA1\nhttps://meli.la/bBB2\nhttps://meli.la/AAA1");
  assert.equal(r.length, 2);
  assert.equal(r[0].link, "https://meli.la/AAA1");
  assert.equal(r[0].url, r[0].link);
  assert.equal(r[0].titulo, "");
  assert.equal(r[0].preco, "");
  assert.equal(r[1].link, "https://meli.la/bBB2");
});
test("reaproveita parser de preço sem confundir mínimo, teto ou comissão", () => {
  const [x] = ler("Produto: Furadeira\nDe R$ 199,90 por R$ 119,90\nGanhos extras: 17%\nCupom: OFERTA10\nMínimo: R$ 100,00\nTeto: R$ 20,00\nhttps://www.mercadolivre.com.br/furadeira/p/MLB123456\nhttps://meli.la/AaA1");
  assert.equal(x.titulo, "Furadeira");
  assert.equal(x.preco.replace(/\s+/g, " "), "R$ 119,90");
  assert.equal(x.painelGanhoPct, 17);
  assert.equal(x.painelTipoGanho, "extra");
  assert.match(x.cupom, /Mínimo: R\$ 100,00/);
  assert.equal(x.url, "https://www.mercadolivre.com.br/furadeira/p/MLB123456");
  assert.equal(x.link, "https://meli.la/AaA1");
});
test("não trata instruções do compartilhamento como nome ou preço", () => {
  const [x] = ler("Informação\n🔍 Cole este texto no buscador do Mercado Livre: 7EYLL1-4D8D\n🔗 Ou acesse o link:\nhttps://meli.la/AbC");
  assert.equal(x.titulo, "");
  assert.equal(x.preco, "");
  assert.equal(x.cupom, "");
});
test("separa mensagens por delimitador e recusa associação ambígua", () => {
  const r = ler("Produto: Mouse\nPor R$ 49,90\nhttps://meli.la/AAA\n---\nProduto: Panela\nPor R$ 89,90\nhttps://meli.la/BBB");
  assert.equal(r[1].titulo, "Panela");
  assert.throws(() => ler("Mouse\nhttps://meli.la/AAA\nPanela\nhttps://meli.la/BBB"));
  assert.throws(() => ler("https://meli.la/AAA?tag=outro"));
  assert.throws(() => ler("https://example.com/AAA\nhttps://meli.la/AAA"));
});
test("sem anúncio de preço, valor mínimo não vira oferta", () => {
  const [x] = ler("Produto: Mouse\nCupom: TESTE10\nMínimo: R$ 100,00\nGanhos extras: 140%\nhttps://meli.la/XYZ");
  assert.equal(x.preco, "");
  assert.equal(x.painelGanhoPct, undefined);
});


test("preserva a identidade do anúncio e o link curto sem manter rastreio alheio", () => {
  const [x] = ler("Produto: Copo\nhttps://www.mercadolivre.com.br/copo/up/MLBU123?pdp_filters=item_id%3AMLB1234&variation_id=567&matt_tool=999#origin=copy_link\nhttps://meli.la/AAA");
  assert.equal(x.url, "https://www.mercadolivre.com.br/copo/up/MLBU123?pdp_filters=item_id%3AMLB1234&variation_id=567");
  assert.equal(x.link, "https://meli.la/AAA");
});
test("não assume preço em valores conflitantes, parcelas ou preço antigo isolado", () => {
  for (const p of ["R$ 299,90\nR$ 49,90", "De R$ 299,90", "R$ 29,90 em 10x", "R$ 29,90 de cashback", "Preço: R$ 29,90 por parcela"]) {
    assert.equal(ler("Produto: Produto de teste\n" + p + "\nhttps://meli.la/AAA")[0].preco, "", p);
  }
  assert.equal(ler("Produto: Produto de teste\nDe R$ 299,90\nPor R$ 199,90\nhttps://meli.la/AAA")[0].preco.replace(/\s+/g, " "), "R$ 199,90");
});

test("reabre somente por preço menor ou código novo e não por texto ou comissão", () => {
  const a = {preco: "R$ 199,90", cupom: "Cupom: TESTE10\nValidade: hoje"};
  assert.equal(reabrirOfertaPainel(a, {preco: "R$ 189,90", cupom: ""}), true);
  assert.equal(reabrirOfertaPainel(a, {preco: "", cupom: "Cupom: TESTE20"}), true);
  assert.equal(reabrirOfertaPainel(a, {preco: "R$ 209,90", cupom: "Cupom: teste10\nValidade: amanhã"}), false);
  assert.equal(reabrirOfertaPainel(a, {preco: "R$ 199,90", cupom: "Cupom: exclusivo"}), false);
  assert.equal(reabrirOfertaPainel(a, {preco: "", cupom: "Cupom: 10% de desconto"}), false);
  assert.equal(reabrirOfertaPainel({preco: "", cupom: ""}, {preco: "R$ 199,90", cupom: ""}), false);
});
