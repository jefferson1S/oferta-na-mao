import test from "node:test";
import assert from "node:assert/strict";
import { limiteCupom, cupomRegistrado, cupomBloqueado } from "../src/lib/radar-cupom.ts";

const base = { codigo: "OFERTA20", loja: "mercadolivre", descricao: "", validade: "", valor_minimo: 100, status: "ativo", criado_em: "2026-12-20T10:00:00Z" };
const agora = Date.parse("2026-12-21T03:00:00Z");

test("validade usa o fim do dia em Fortaleza e rejeita datas impossíveis", () => {
  assert.equal(limiteCupom("20/12/2026"), agora - 1);
  assert.equal(limiteCupom("2026-12-20"), agora - 1);
  assert.equal(limiteCupom("31/02/2026"), null);
  assert.equal(limiteCupom("Até acabar verba"), null);
  assert.equal(limiteCupom("2026-12-20T22:08:00-03:00"), Date.parse("2026-12-21T01:08:00Z"));
});
test("não aplica cupom de outra loja nem código genérico ausente", () => {
  assert.equal(cupomRegistrado("Sem cupom", [base]), undefined);
  assert.equal(cupomRegistrado("OFERTA200", [base]), undefined);
  assert.equal(cupomRegistrado("OFERTA20", [{ ...base, loja: "amazon" }]), undefined);
  assert.equal(cupomRegistrado("Cupom: oferta20 (mínimo R$100)", [base]), base);
});
test("cupom expirado ou data passada impede compartilhamento; desconhecido não comprova validade", () => {
  assert.equal(cupomBloqueado({ ...base, status: "expirado" }, agora), true);
  assert.equal(cupomBloqueado({ ...base, validade: "20/12/2026" }, agora), true);
  assert.equal(cupomBloqueado({ ...base, validade: "21/12/2026" }, agora), false);
  assert.equal(cupomBloqueado(base, agora), false);
  assert.equal(cupomBloqueado(undefined, agora), false);
});
test("quando há vários códigos, aponta primeiro o vencido", () => {
  const vencido = { ...base, codigo: "EXTRA10", validade: "20/12/2026" };
  assert.equal(cupomRegistrado("OFERTA20 EXTRA10", [base, vencido], agora), vencido);
});
