import test from "node:test";
import assert from "node:assert/strict";
import { canaisTelegramDosUpdates, descobrirCanaisTelegram, enviarTesteTelegramPrivado, enviarOfertaTesteTelegramPrivado } from "../src/lib/telegram-teste.ts";
const token = "123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const privado = { id: -1001234567890, type: "channel", title: "Oferta Na Mão — Testes" };
const publique = { id: -1001234567891, type: "channel", title: "Público", username: "publico" };
const fake = (responses) => {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ method: url.split("/").pop(), body: JSON.parse(init.body) });
    const result = responses.shift();
    return new Response(JSON.stringify({ ok: true, result }), { status: 200 });
  };
  return { f, calls };
};
test("extrai só IDs de canais privados e deduplica sem expor mensagens", () => {
  assert.deepEqual(canaisTelegramDosUpdates([
    {my_chat_member: {chat: privado}}, {channel_post: {chat: privado, text: "privado"}},
    {channel_post: {chat: publique}}, {message: {chat: {type: "private", id: 999}}},
  ]), [{id: String(privado.id), titulo: privado.title}]);
});
test("descoberta não confirma updates nem envia mensagens", async () => {
  const {f, calls} = fake([[{channel_post: {chat: privado}}]]);
  assert.equal((await descobrirCanaisTelegram(token, f)).length, 1);
  assert.deepEqual(calls, [{method:"getUpdates", body:{timeout:0, limit:100}}]);
});
test("só envia a mensagem fixa após verificar canal privado e permissão", async () => {
  const {f,calls} = fake([{id:12345}, privado, {status:"administrator", can_post_messages:true}, {message_id:1}]);
  const c = await enviarTesteTelegramPrivado(token, String(privado.id), f);
  assert.equal(c.id, String(privado.id));
  assert.deepEqual(calls.map(x=>x.method), ["getMe","getChat","getChatMember","sendMessage"]);
  assert.match(calls[3].body.text, /teste de conexão/);
  assert.equal(calls[3].body.chat_id, String(privado.id));
});
test("recusa canal público, permissão ausente e token inválido sem enviar", async () => {
  const pub = fake([{id:12345}, publique]);
  await assert.rejects(enviarTesteTelegramPrivado(token, String(publique.id), pub.f), /privado/);
  assert.equal(pub.calls.length, 2);
  const sem = fake([{id:12345}, privado, {status:"administrator", can_post_messages:false}]);
  await assert.rejects(enviarTesteTelegramPrivado(token, String(privado.id), sem.f), /permissão/);
  assert.equal(sem.calls.length, 3);
  await assert.rejects(descobrirCanaisTelegram("token inválido", sem.f), /token/);
  assert.equal(sem.calls.length, 3);
});
test("erros de rede não devolvem token ou URL", async () => {
  await assert.rejects(descobrirCanaisTelegram(token, async () => { throw Error("https://api.telegram.org/bot" + token); }),
    err => !err.message.includes(token) && /consultar o Telegram/.test(err.message));
});

const agora = 1800000000000;
const oferta = { titulo: "Produto fictício para teste unitário", preco: "R$ 99,90", cupom: "", link: "https://meli.la/AbCd", conferidoEm: agora, modo: "normal" };
test("envia oferta apenas para canal privado com link oficial intacto e aviso", async () => {
  const {f,calls} = fake([{id:12345}, privado, {status:"administrator", can_post_messages:true}, {message_id:1}]);
  await enviarOfertaTesteTelegramPrivado(token, String(privado.id), oferta, f, () => agora);
  assert.equal(calls.length, 4);
  assert.match(calls[3].body.text, /TESTE PRIVADO/);
  assert.match(calls[3].body.text, /https:\/\/meli\.la\/AbCd/);
  assert.match(calls[3].body.text, /R\$ 99,90/);
  assert.equal(calls[3].body.disable_notification, true);
});
test("não envia links alterados, preços inválidos, conferências vencidas ou canais públicos", async () => {
  for (const patch of [{link:"https://example.com"}, {preco:"99"}, {conferidoEm: agora-600000}, {modo:"evento", conferidoEm:agora-30000}, {cupom:"https://example.com"}]) {
    const {f,calls} = fake([]);
    await assert.rejects(enviarOfertaTesteTelegramPrivado(token, String(privado.id), {...oferta,...patch}, f, () => agora));
    assert.equal(calls.length, 0);
  }
  const pub = fake([{id:12345}, publique]);
  await assert.rejects(enviarOfertaTesteTelegramPrivado(token, String(publique.id), oferta, pub.f, () => agora), /privado/);
  assert.equal(pub.calls.length, 2);
});
test("revalida imediatamente antes do envio e respeita bloqueio de duplicidade", async () => {
  const {f,calls} = fake([{id:12345}, privado, {status:"administrator", can_post_messages:true}]);
  let n = 0;
  await assert.rejects(enviarOfertaTesteTelegramPrivado(token, String(privado.id), {...oferta,modo:"evento"}, f, () => n++ ? agora + 30000 : agora), /vencida/);
  assert.equal(calls.length, 3);
  const dup = fake([{id:12345}, privado, {status:"administrator", can_post_messages:true}]);
  await assert.rejects(enviarOfertaTesteTelegramPrivado(token, String(privado.id), oferta, dup.f, () => agora, () => { throw new Error("duplicado"); }), /duplicado/);
  assert.equal(dup.calls.length, 3);
});
