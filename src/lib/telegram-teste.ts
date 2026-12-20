/** Descoberta e envio de uma mensagem fixa de teste via Bot API oficial.
 * Sem persistir token, ler o conteúdo dos posts, confirmar updates ou alterar webhooks. */
type Canal = { id: string; titulo: string };
type Objeto = Record<string, unknown>;
const obj = (v: unknown): Objeto => v && typeof v === "object" && !Array.isArray(v) ? v as Objeto : {};
const idCanal = (v: unknown): string | null => {
  if (typeof v === "number" && !Number.isSafeInteger(v)) return null;
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v);
  return /^-100\d{5,16}$/.test(s) ? s : null;
};
function canalPrivado(v: unknown): Canal | null {
  const c = obj(v);
  const id = idCanal(c.id);
  if (!id || c.type !== "channel" || c.username ||
      (Array.isArray(c.active_usernames) && c.active_usernames.length)) return null;
  return { id, titulo: typeof c.title === "string" ? c.title.slice(0, 150) : "Canal privado" };
}
export function canaisTelegramDosUpdates(updates: unknown): Canal[] {
  if (!Array.isArray(updates)) return [];
  const canais = new Map<string, Canal>();
  for (const u of updates.slice(0, 100)) {
    const x = obj(u);
    const c = canalPrivado(obj(x.my_chat_member).chat) ||
      canalPrivado(obj(x.channel_post).chat) || canalPrivado(obj(x.edited_channel_post).chat);
    if (c) canais.set(c.id, c);
  }
  return [...canais.values()];
}
export const TOKEN_TELEGRAM = /^\d{5,20}:[A-Za-z0-9_-]{20,120}$/;
export class ErroTelegramTeste extends Error {}
type Metodo = "getMe" | "getUpdates" | "getChat" | "getChatMember" | "sendMessage";
type Fetcher = typeof fetch;
async function apiTelegram(token: string, metodo: Metodo, dados: Objeto, requisitar: Fetcher): Promise<unknown> {
  let res: Response, json: Objeto;
  try {
    res = await requisitar("https://api.telegram.org/bot" + token + "/" + metodo, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dados), cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    json = obj(await res.json());
  } catch {
    // Nunca incluir o erro original: URLs da Bot API contêm o token.
    throw new ErroTelegramTeste("Não foi possível consultar o Telegram. Tente novamente.");
  }
  if (!res.ok || json.ok !== true) {
    if (res.status === 401) throw new ErroTelegramTeste("Token inválido. Confira o token atual do BotFather.");
    if (res.status === 409) throw new ErroTelegramTeste("O bot está usando webhook ou outro coletor. Não alteramos a conexão existente.");
    if (res.status === 429) throw new ErroTelegramTeste("Limite temporário do Telegram. Aguarde antes de repetir.");
    throw new ErroTelegramTeste("Telegram recusou a solicitação. Confira o canal e as permissões do bot.");
  }
  return json.result;
}
export async function descobrirCanaisTelegram(token: string, requisitar: Fetcher = fetch): Promise<Canal[]> {
  if (!TOKEN_TELEGRAM.test(token)) throw new ErroTelegramTeste("Cole o token atual do BotFather.");
  // Sem offset: não confirma nem elimina as atualizações pendentes.
  const result = await apiTelegram(token, "getUpdates", { timeout: 0, limit: 100 }, requisitar);
  return canaisTelegramDosUpdates(result);
}
export async function enviarTesteTelegramPrivado(token: string, destino: string, requisitar: Fetcher = fetch): Promise<Canal> {
  const id = idCanal(destino);
  if (!TOKEN_TELEGRAM.test(token) || !id) throw new ErroTelegramTeste("Informe o token e selecione um canal privado identificado.");
  const bot = obj(await apiTelegram(token, "getMe", {}, requisitar));
  if (typeof bot.id !== "number" || !Number.isSafeInteger(bot.id)) throw new ErroTelegramTeste("Bot não identificado.");
  const canal = canalPrivado(await apiTelegram(token, "getChat", { chat_id: id }, requisitar));
  if (!canal || canal.id !== id) throw new ErroTelegramTeste("O teste só pode ser enviado para um canal privado.");
  const membro = obj(await apiTelegram(token, "getChatMember", { chat_id: id, user_id: bot.id }, requisitar));
  if (membro.status !== "administrator" || membro.can_post_messages !== true)
    throw new ErroTelegramTeste("Adicione o bot como administrador com permissão de publicar mensagens.");
  // A ação explícita do operador envia apenas o texto fixo, não uma oferta real.
  await apiTelegram(token, "sendMessage", {
    chat_id: id, text: "✅ Oferta Na Mão — teste de conexão com o Telegram. Nenhuma oferta publicada.",
    disable_notification: true,
  }, requisitar);
  return canal;
}
