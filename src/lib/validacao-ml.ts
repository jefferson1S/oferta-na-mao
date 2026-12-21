/** Consulta oficial por anúncio exato. Somente leitura; não cria nem aprova ofertas. */
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
export type ConsultaML = {
  estado: "sem_id" | "sem_token" | "sem_acesso" | "limite" | "indisponivel" | "inativo" | "variante" | "consultado";
  mensagem: string;
  itemId?: string;
  preco?: number;
  precoRegular?: number;
  consultadoEm?: number;
  estoque: "desconhecido" | "sem_estoque" | "indicado";
};
export function idAnuncioML(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.length > 3000) return null;
  try {
    const u = new URL(valor);
    if (u.protocol !== "https:" || u.username || u.password || u.port ||
      !["produto.mercadolivre.com.br", "www.mercadolivre.com.br", "mercadolivre.com.br"].includes(u.hostname)) return null;
    // A URL de catálogo (p/MLB...) e a de produto do usuário (up/MLBU...) não identificam um vendedor.
    if ([...u.searchParams.keys()].some(k => /variation|variante|attributes/i.test(k))) return null;
    const direto = u.hostname === "produto.mercadolivre.com.br" ? u.pathname.match(/^\/MLB-(\d{5,16})(?:[-/]|$)/i)?.[1] : undefined;
    const filtros = u.searchParams.getAll("pdp_filters");
    if (filtros.length > 1) return null;
    const filtrado = filtros[0]?.match(/^item_id:MLB(\d{5,16})$/i)?.[1];
    if (filtros.length && !filtrado) return null;
    if (direto && filtrado && direto !== filtrado) return null;
    if (!direto && !/^\/(?:[^/]+\/)*(?:p\/MLB\d+|up\/MLBU\d+)(?:\/)?$/i.test(u.pathname)) return null;
    const id = direto || filtrado;
    return id ? "MLB" + id : null;
  } catch { return null; }
}
const falha = (estado: ConsultaML["estado"], mensagem: string, itemId?: string): ConsultaML =>
  ({ estado, mensagem, itemId, estoque: "desconhecido" });
const dinheiro = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) &&
  v > 0 && v <= 10000000 && Math.abs(v * 100 - Math.round(v * 100)) < 0.00001;
export async function consultarAnuncioML(url: unknown, token: string | undefined, requisitar: typeof fetch = fetch, relogio = Date.now): Promise<ConsultaML> {
  const id = idAnuncioML(url);
  if (!id) return falha("sem_id", "É necessária a URL direta do anúncio, com ID exato e sem variante. O link de afiliado não será modificado.");
  if (!token?.trim()) return falha("sem_token", "API oficial ainda não autorizada neste servidor. Configure MELI_ACCESS_TOKEN em segredo; não cole o token no painel ou no chat.", id);
  let estoque: ConsultaML["estoque"] = "desconhecido";
  const inicio = relogio();
  const opcoes: RequestInit = { headers: { Authorization: "Bearer " + token.trim(), Accept: "application/json" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) };
  try {
    for (const endpoint of ["items/" + id, "items/" + id + "/sale_price?context=channel_marketplace"]) {
      // A próxima chamada depende da anterior; não tenta contornar uma recusa de acesso.
      const res = await requisitar("https://api.mercadolibre.com/" + endpoint, opcoes);
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) return falha("sem_acesso", "Mercado Livre recusou o acesso oficial (HTTP " + res.status + "). Revise a autorização.", id);
        if (res.status === 429) return falha("limite", "Limite de consultas do Mercado Livre. Aguarde antes de tentar novamente.", id);
        if (res.status === 404) return falha("indisponivel", "Anúncio ou preço não encontrado na API oficial.", id);
        return falha("indisponivel", "Consulta oficial não concluída (HTTP " + res.status + "). Não use o preço anterior como confirmação.", id);
      }
      const d = obj(await res.json());
      if (endpoint === "items/" + id) {
        if (d.id !== id || d.site_id !== "MLB" || typeof d.status !== "string")
          return falha("indisponivel", "A resposta não identificou o anúncio brasileiro solicitado.", id);
        if (d.status !== "active") return falha("inativo", "O anúncio não está ativo na API oficial.", id);
        if (!Array.isArray(d.variations) || d.variations.length !== 0)
          return falha("variante", "A API não confirmou um anúncio sem variantes. Confira a variante específica.", id);
        // O estoque público pode ser apenas referencial ou não estar disponível para afiliados.
        const quantidade = d.available_quantity;
        if (quantidade === 0) return { ...falha("inativo", "A API informou estoque zero.", id), estoque: "sem_estoque" };
        estoque = typeof quantidade === "number" && Number.isSafeInteger(quantidade) && quantidade > 0 ? "indicado" : "desconhecido";
      } else {
        if (d.currency_id !== "BRL" || !dinheiro(d.amount) || relogio() - inicio > 15000)
          return falha("indisponivel", "A API não retornou um preço atual válido em reais.", id);
        return { estado: "consultado", mensagem: "Preço do anúncio consultado na API oficial. Cupom, link de afiliado e disponibilidade para o comprador não foram validados.",
          itemId: id, preco: d.amount, precoRegular: dinheiro(d.regular_amount) && d.regular_amount > d.amount ? d.regular_amount : undefined,
          consultadoEm: relogio(), estoque };
      }
    }
  } catch {
    // Nunca devolve corpo de erro, credenciais ou URL de requisição ao cliente.
    return falha("indisponivel", "Não foi possível consultar a API oficial. Confira a conexão e tente novamente.", id);
  }
  return falha("indisponivel", "Consulta incompleta.", id);
}
