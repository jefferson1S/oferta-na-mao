import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

const html = readFileSync(new URL("../public/oferta-na-mao-lote.html", import.meta.url), "utf8");
const js = html.split("<script>")[1].split("</script>")[0];
const extract = (start, end) => {
  const a = js.indexOf(start), b = js.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, "Bloco de funções não localizado");
  return js.slice(a, b);
};
const core = new Function(extract("function lerLote", "const el=") +
  extract("function inserirFila", "const chaveFila=") +
  ";return {lerLote,mensagem,inserirFila,pronta,importarRadar};")();
const link = "https://meli.la/EXEMPLO";

test("script do assistente tem sintaxe válida", () => { new Script(js); });
test("URLs de produtos válidas, duplicatas e domínio falso", () => {
  const r = core.lerLote([
    "https://www.mercadolivre.com.br/p/MLB12345678",
    "https://www.mercadolivre.com.br/p/MLB12345678?x=1",
    "https://evil.example/p/MLB12345678",
    "https://produto.mercadolivre.com.br/MLB-987654321-produto"
  ].join("\n"));
  assert.equal(r.itens.length, 2);
  assert.equal(r.erros.length, 2);
});
test("mensagem preserva link, preço e publicidade sem inventar parcelas", () => {
  const m = core.mensagem("Produto teste", 49.9, link);
  assert.ok(m.includes("49,90"));
  assert.ok(m.includes(link));
  assert.ok(m.includes("Publicidade"));
  assert.ok(!m.includes("sem juros"));
  assert.throws(() => core.mensagem("Produto", 0, link));
  assert.throws(() => core.mensagem("Produto", 1, "https://meli.la.evil.example/X"));
});
test("fila barra duplicatas, expira após duas horas e exclui publicados", () => {
  const item = {id:"MLB1",link,texto:"Teste "+link};
  const fila = core.inserirFila([], item, 1000);
  assert.throws(() => core.inserirFila(fila, item, 2000));
  assert.equal(core.pronta(fila[0], 1001), true);
  assert.equal(core.pronta(fila[0], 7201001), false);
  assert.equal(core.pronta({...fila[0],publicadoEm:2000}, 2001), false);
});
test("CLI executável prepara lote e rejeita inválidos sem conexão externa", () => {
  const dir=mkdtempSync(join(tmpdir(),"oferta-na-mao-"));
  try {
    const path=join(dir,"ofertas.json");
    const a={titulo:"Produto teste",preco_centavos:4990,referencia_centavos:9990,link,verificado_em:new Date().toISOString()};
    writeFileSync(path,JSON.stringify([a,a,{...a,link:"https://evil.example/x"},{...a,verificado_em:"2000-01-01T00:00:00Z"}]));
    const result=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL("../scripts/oferta-na-mao-lote.mjs",import.meta.url)),path],{encoding:"utf8"}));
    assert.equal(result.mensagens.length,1);
    assert.equal(result.ignoradas.length,3);
    assert.ok(result.mensagens[0].mensagem.includes("49,90"));
    assert.equal(result.mensagens[0].link,link);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("radar importa dados atuais e rejeita duplicidade, domínio inválido, preço zero e ofertas antigas", () => {
  const agora = Date.now();
  const a = {url:"https://www.mercadolivre.com.br/p/MLB12345678",titulo:"Produto teste",preco_centavos:4990,verificado_em:new Date(agora).toISOString()};
  const r = core.importarRadar(JSON.stringify([a,a,{...a,url:"https://evil.example/p/MLB12345678"},{...a,verificado_em:"2000-01-01T00:00:00Z"},{...a,preco_centavos:0}]),agora);
  assert.equal(r.itens.length,1);
  assert.equal(r.erros.length,4);
  assert.equal(r.itens[0].preco,49.9);
});
