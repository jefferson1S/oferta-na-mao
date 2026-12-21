import test from "node:test";
import assert from "node:assert/strict";
import { consultarAnuncioML, idAnuncioML } from "../src/lib/validacao-ml.ts";

const url = "https://produto.mercadolivre.com.br/MLB-123456789-produto";
const id = "MLB123456789";
const item = { id, site_id: "MLB", status: "active", variations: [] };
const preco = { currency_id: "BRL", amount: 199.9, regular_amount: 249.9 };
const resposta = (body, status = 200) => new Response(JSON.stringify(body), { status });
const mock = (...respostas) => {
  const calls = [];
  return { calls, fetch: async (url, opcoes) => {
    calls.push({ url, opcoes });
    if (!respostas.length) throw Error("consulta inesperada");
    return respostas.shift();
  } };
};
test("aceita somente anúncio exato; catálogo, domínio externo e ambiguidades bloqueados", () => {
  assert.equal(idAnuncioML(url), id);
  assert.equal(idAnuncioML("https://www.mercadolivre.com.br/produto/p/MLB456?pdp_filters=item_id%3AMLB123456789"), id);
  for (const v of ["https://meli.la/abc", "https://www.mercadolivre.com.br/produto/p/MLB123456789",
    "https://www.mercadolivre.com.br/produto/up/MLBU123456789", "https://evil.test/MLB-123456789",
    url+"?variation=42", url+"?pdp_filters=item_id:MLB999999999", url+"?pdp_filters=item_id:MLB123456789&pdp_filters=item_id:MLB999999999",
    "https://user@produto.mercadolivre.com.br/MLB-123456789-produto"]) assert.equal(idAnuncioML(v), null, v);
});
test("sem autorização, sem chamadas de rede", async () => {
  const m = mock();
  assert.equal((await consultarAnuncioML(url, "", m.fetch)).estado, "sem_token");
  assert.equal(m.calls.length, 0);
});
test("consulta preço oficial e não inventa estoque", async () => {
  const m = mock(resposta(item), resposta(preco));
  const r = await consultarAnuncioML(url, "token-ficticio", m.fetch, () => 123456);
  assert.equal(r.estado, "consultado");
  assert.equal(r.preco, 199.9);
  assert.equal(r.precoRegular, 249.9);
  assert.equal(r.estoque, "desconhecido");
  assert.equal(r.consultadoEm, 123456);
  assert.equal(m.calls[1].url, "https://api.mercadolibre.com/items/MLB123456789/sale_price?context=channel_marketplace");
  assert.equal(m.calls[1].opcoes.redirect, "error");
  assert.equal(m.calls[1].opcoes.cache, "no-store");
});
test("não usa preço de cache nem tenta contornar 401/403/429", async () => {
  for (const status of [401,403,429,500]) {
    const m = mock(resposta({}, status));
    const r = await consultarAnuncioML(url, "token-ficticio", m.fetch);
    assert.equal(r.preco, undefined);
    assert.equal(r.consultadoEm, undefined);
    assert.equal(m.calls.length, 1);
  }
});
test("bloqueia anúncio divergente, inativo, variante e estoque zero", async () => {
  for (const d of [{...item,id:"MLB999999999"}, {...item,status:"paused"}, {...item,variations:[{id:1}]}, {...item,available_quantity:0}]) {
    const m = mock(resposta(d));
    assert.notEqual((await consultarAnuncioML(url, "token-ficticio", m.fetch)).estado, "consultado");
    assert.equal(m.calls.length, 1);
  }
});
test("estoque positivo é apenas indicação, não garantia", async () => {
  const m = mock(resposta({...item,available_quantity:1}),resposta(preco));
  assert.equal((await consultarAnuncioML(url, "token-ficticio", m.fetch)).estoque, "indicado");
});
test("rejeita moeda errada, preço inválido ou consulta lenta", async () => {
  for (const d of [{...preco,currency_id:"USD"}, {...preco,amount:0}, {...preco,amount:"199.90"}, {...preco,amount:199.999}]) {
    const m = mock(resposta(item),resposta(d));
    assert.equal((await consultarAnuncioML(url, "token-ficticio", m.fetch)).estado, "indisponivel");
  }
  const m = mock(resposta(item),resposta(preco));
  let t=0;
  assert.equal((await consultarAnuncioML(url, "token-ficticio", m.fetch, () => t+=16000)).estado,"indisponivel");
});
