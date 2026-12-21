import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { lerCuponsCanalML, persistirAnunciosCanalML } from "../src/lib/cupons-canal-ml.ts";
const data = "2026-12-21T13:00:00Z";
const bloco = (codigo, pct, extra="", link="https://bit.ly/exemplo") =>
  "🎟️ "+codigo+" 👉 "+pct+"% OFF"+extra+"\nCompra mínima: R$1 | Desconto máx: R$500\n🔗 "+link;
test("quatro cupons e data compartilhada, asterisco preservado", () => {
  const texto = [bloco("CUPOMESPECIAL25",25),bloco("DESCONTOEXTRA25",25,"*"),bloco("CUPOMNAHORA25",25,"*"),bloco("DESCONTOEXTRA30",30,"*"),"Válidos até 04.01, em produtos elegíveis."].join("\n\n");
  const r=lerCuponsCanalML(texto,data);
  assert.deepEqual(r.map(c=>c.codigo),["CUPOMESPECIAL25","DESCONTOEXTRA25","CUPOMNAHORA25","DESCONTOEXTRA30"]);
  assert.ok(r.every(c=>c.validade==="2027-01-04" && c.valorMinimo===1 && c.descontoMaximo===500));
  assert.deepEqual(r.map(c=>c.restricao),[false,true,true,true]);
});
test("cada cupom tem a própria validade; anúncio sem data não inventa validade", () => {
  const r=lerCuponsCanalML([bloco("MAISOFERTAS15",15),"Válido até 09.01",bloco("LEVEAGORA18",18),"Válido até 31.01",bloco("VICHY15OFF",15)].join("\n"),data);
  assert.deepEqual(r.map(c=>c.validade),["2027-01-09","2027-01-31",""]);
});
test("não confunde uma oferta de produto ou anúncio patrocinado com cupom", () => {
  assert.deepEqual(lerCuponsCanalML("Kit 4 Cuecas Lupo Boxer\nDe R$209,99 por R$76,02\nhttps://bit.ly/produto",data),[]);
  assert.deepEqual(lerCuponsCanalML("CUPOMESPECIAL25 👉 25% OFF",data),[]);
});
test("data inválida e código duplicado", () => {
  const r=lerCuponsCanalML([bloco("CUPOMESPECIAL25",25),bloco("CUPOMESPECIAL25",25),"Válidos até 31.02"].join("\n"),data);
  assert.equal(r.length,1); assert.equal(r[0].validade,"");
  assert.deepEqual(lerCuponsCanalML(bloco("CUPOMESPECIAL25",25),""),[]);
});
test("valores com separador e link apenas para referência",()=>{
  const [c]=lerCuponsCanalML("🎫 VICHY15OFF 👉 15% OFF\nCompra mín.: R$1.199,00 | Desconto máx.: R$300,50\nhttps://bit.ly/abc",data);
  assert.equal(c.valorMinimo,1199);assert.equal(c.descontoMaximo,300.5);assert.equal(c.origemUrl,"https://bit.ly/abc");
});

test("persiste sem duplicar ou reativar registro expedido; origem não vira link de publicação", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE cupons (id TEXT PRIMARY KEY,codigo TEXT,loja TEXT,descricao TEXT,valor_minimo REAL,status TEXT,reportes_expirado INTEGER,validade TEXT,criado_em TEXT)");
  let n=0;
  const id = p=>p+"_"+(++n);
  const texto=bloco("CUPOMESPECIAL25",25)+"\nVálido até 04.01";
  const t=Date.parse(data);
  assert.equal(persistirAnunciosCanalML(db,id,texto,data,"oficial",t),1);
  assert.equal(persistirAnunciosCanalML(db,id,texto,data,"oficial",t),0);
  let c=db.prepare("SELECT * FROM cupons").get();
  assert.equal(c.status,"anunciado"); assert.equal(c.validade,"2027-01-04");
  assert.ok(!c.descricao.includes("bit.ly"));
  assert.equal(db.prepare("SELECT origem_url FROM cupons_ml_anuncios").get().origem_url,"https://bit.ly/exemplo");
  db.prepare("UPDATE cupons SET status='expirado'").run();
  const posterior="2026-12-22T13:00:00Z";
  assert.equal(persistirAnunciosCanalML(db,id,texto,posterior,"oficial",Date.parse(posterior)),0);
  assert.equal(db.prepare("SELECT status FROM cupons").get().status,"expirado");
  assert.equal(persistirAnunciosCanalML(db,id,bloco("OUTRO30",30)+"\nVálido até 04.01",data,"oficial",Date.parse("2027-01-05T04:00:00Z")),0);
  assert.equal(db.prepare("SELECT COUNT(*) total FROM cupons").get().total,1);
  db.close();
});
