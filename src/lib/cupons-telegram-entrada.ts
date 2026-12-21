// Recebe só encaminhamentos voluntários em conversa privada com o bot.
// Não lê canais de terceiros nem importa texto solto como anúncio oficial.
export function encaminhamentosML(updates: unknown, agora = Date.now()) {
  if (!Array.isArray(updates)) return [];
  return updates.flatMap((u: any) => {
    const m = u?.message;
    const o = m?.forward_origin;
    if (!Number.isSafeInteger(u?.update_id) || u.update_id < 0 ||
      m?.chat?.type !== "private" || !Number.isSafeInteger(m?.from?.id) ||
      m.chat.id !== m.from.id || m.from.is_bot ||
      o?.type !== "channel" || o.chat?.type !== "channel" ||
      !Number.isSafeInteger(o.chat.id) || !Number.isSafeInteger(o.date) ||
      o.date <= 0 || o.date * 1000 > agora + 60_000) return [];
    const canal = typeof o.chat.title === "string" ? o.chat.title : "";
    if (!/afiliados/i.test(canal) || !/mercado\s+livre/i.test(canal)) return [];
    const texto = typeof m.caption === "string" ? m.caption :
      typeof m.text === "string" ? m.text : "";
    if (!texto || texto.length > 16_384) return [];
    const data = new Date(o.date * 1000).toISOString();
    return [{
      updateId: u.update_id as number, canalId: String(o.chat.id), canal,
      remetente: [m.from.first_name, m.from.last_name].filter((n): n is string => typeof n === "string").join(" "),
      data, texto,
    }];
  });
}
