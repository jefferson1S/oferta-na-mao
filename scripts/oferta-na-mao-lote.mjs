// Preparação local em lote. Não consulta lojas, não converte links e não publica.
// Uso: node scripts/oferta-na-mao-lote.mjs ofertas.json
import fs from "node:fs";

function prepararOfertas(ofertas) {
  if (!Array.isArray(ofertas)) throw new Error("Informe uma lista JSON de ofertas.");
  const brl = (c) => (c / 100).toLocaleString("pt-BR", {style:"currency", currency:"BRL"}).replace(/\u00a0/g," ");
  const vistos = new Set();
  const mensagens = [], ignoradas = [];
  for (const [i, oferta] of ofertas.entries()) {
    const {titulo, preco_centavos, referencia_centavos, link, detalhe, verificado_em, id_produto} = oferta ?? {};
    const erro = (motivo) => ignoradas.push({linha:i+1,motivo});
    if (typeof titulo !== "string" || !titulo.trim() || /[\r\n]/.test(titulo)) {erro("Título inválido"); continue;}
    if (!Number.isSafeInteger(preco_centavos) || preco_centavos <= 0) {erro("Preço inválido em centavos"); continue;}
    if (typeof link !== "string" || !/^https:\/\/meli\.la\/[A-Za-z0-9]+$/.test(link)) {erro("Informe o link curto oficial gerado na sua conta"); continue;}
    if (typeof verificado_em !== "string" || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(verificado_em) || !Number.isFinite(Date.parse(verificado_em))) {erro("Informe a data e hora da verificação com fuso"); continue;}
    const idade = Date.now() - Date.parse(verificado_em);
    if (idade < -60000 || idade > 2*60*60*1000) {erro("Oferta precisa de nova verificação (limite de 2 horas)"); continue;}
    if (referencia_centavos != null && (!Number.isSafeInteger(referencia_centavos) || referencia_centavos <= preco_centavos)) {erro("Preço de referência inválido"); continue;}
    if (detalhe != null && (typeof detalhe !== "string" || /https?:\/\//i.test(detalhe))) {erro("Detalhe inválido"); continue;}
    const chave = typeof id_produto === "string" && id_produto.trim() ? id_produto.trim() : link;
    if (vistos.has(chave) || vistos.has(link)) {erro("Duplicada no lote"); continue;}
    vistos.add(chave); vistos.add(link);
    const preco = referencia_centavos == null ? `💰 Por *${brl(preco_centavos)}*` : `💰 De ~${brl(referencia_centavos)}~ por *${brl(preco_centavos)}*`;
    mensagens.push({titulo:titulo.trim(), link, mensagem:[`🔥 *${titulo.trim()}*`,detalhe?.trim(),preco,link,"Preço sujeito a alteração.\nPublicidade | Link de afiliado"].filter(Boolean).join("\n\n")});
  }
  return {mensagens, ignoradas};
}

try {
  if (!process.argv[2]) throw new Error("Uso: node scripts/oferta-na-mao-lote.mjs ofertas.json");
  const ofertas = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(prepararOfertas(ofertas), null, 2));
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
}
