export type CupomRadar = {
  codigo: string; loja: string; descricao?: string; validade: string;
  valor_minimo: number; status: string; criado_em: string;
};

// Só datas inequívocas. "Até acabar verba" e textos relativos não provam validade.
// Data sem hora significa fim daquele dia, no fuso operacional de Fortaleza.
export function limiteCupom(validade: string): number | null {
  const s = validade.trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (iso || br) {
    const [a, m, d] = iso ? [iso[1], iso[2], iso[3]] : [br![3], br![2], br![1]];
    const dia = a + "-" + m + "-" + d;
    const teste = Date.parse(dia + "T00:00:00Z");
    if (!Number.isFinite(teste) || new Date(teste).toISOString().slice(0, 10) !== dia) return null;
    return Date.parse(dia + "T23:59:59.999-03:00");
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)) return null;
  const data = Date.parse(s);
  return Number.isFinite(data) ? data : null;
}

export function cupomRegistrado(texto: string, registros: CupomRadar[], agora = Date.now()): CupomRadar | undefined {
  // Só códigos já explicitamente presentes na oferta. Não aplique cupom "da loja"
  // a todos os produtos sem regras verificadas de elegibilidade.
  const tokens = new Set(texto.toUpperCase().match(/[A-Z0-9_-]+/g) || []);
  const candidatos = registros.filter(c =>
    c.loja.toLowerCase().replace(/\s+/g, "") === "mercadolivre" &&
    c.codigo.length >= 3 && tokens.has(c.codigo.trim().toUpperCase()));
  // Se houver mais de um código na mensagem, exponha primeiro o que já consta como expirado.
  return candidatos.sort((a, b) => Number(cupomBloqueado(b, agora)) - Number(cupomBloqueado(a, agora)) ||
    (Date.parse(b.criado_em) || 0) - (Date.parse(a.criado_em) || 0))[0];
}

export function cupomBloqueado(cupom: CupomRadar | undefined, agora: number): boolean {
  if (!cupom) return false;
  const limite = limiteCupom(cupom.validade);
  return cupom.status === "expirado" || (limite !== null && agora >= limite);
}
