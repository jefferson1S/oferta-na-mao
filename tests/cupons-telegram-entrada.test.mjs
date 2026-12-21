import { test } from "node:test";
import assert from "node:assert/strict";
import { encaminhamentosML } from "../src/lib/cupons-telegram-entrada.ts";
import { lerCuponsCanalML } from "../src/lib/cupons-canal-ml.ts";

const data = "2026-12-21T13:00:00Z";
const agora = Date.parse("2026-12-21T13:45:00Z");
const caption = ["CUPOMESPECIAL25", "DESCONTOEXTRA25", "CUPOMNAHORA25", "DESCONTOEXTRA30"]
  .map((cod, i) => `🎟️ ${cod} 👉 ${i === 3 ? 30 : 25}% OFF${i ? "*" : ""}\nCompra mínima: R$1 | Desconto máx: R$500\nhttps://bit.ly/exemplo`)
  .join("\n\n") + "\n\nVálidos até 04.01, enquanto durarem os estoques, em produtos elegíveis.";
const evento = () => ({
  update_id: 10,
  message: { chat: { type: "private", id: 101 }, from: { id: 101, first_name: "Operador", is_bot: false },
    date: agora / 1000, caption, forward_origin: { type: "channel", date: Date.parse(data) / 1000,
      chat: { id: -1001234, type: "channel", title: "Afiliados e Criadores Mercado Livre Brasil" } } }
});
test("legenda encaminhada do canal preserva data original e extrai quatro cupons", () => {
  const [c] = encaminhamentosML([evento()], agora);
  assert.equal(c.canalId, "-1001234"); assert.equal(c.data, data.replace("00Z", "00.000Z"));
  const cupons = lerCuponsCanalML(c.texto, c.data);
  assert.equal(cupons.length, 4);
  assert.ok(cupons.every(x => x.validade === "2027-01-04"));
  assert.equal(cupons[3].percentual, 30);
});
test("texto solto, mensagens do canal de saída, grupos e origem oculta são rejeitados", () => {
  const solto = evento(); delete solto.message.forward_origin;
  const saida = { update_id: 11, channel_post: evento().message };
  const grupo = evento(); grupo.message.chat.type = "supergroup";
  const oculto = evento(); oculto.message.forward_origin.type = "hidden_user";
  assert.deepEqual(encaminhamentosML([solto, saida, grupo, oculto], agora), []);
});
test("ignora outro canal e mensagem com data futura", () => {
  const diferente = evento(); diferente.message.forward_origin.chat.title = "Promoções";
  const futura = evento(); futura.message.forward_origin.date += 86400;
  assert.deepEqual(encaminhamentosML([diferente, futura, null, {}], agora), []);
});
test("exige correspondência entre remetente e chat privado", () => {
  const invalido = evento(); invalido.message.chat.id = 102;
  assert.deepEqual(encaminhamentosML([invalido], agora), []);
});
