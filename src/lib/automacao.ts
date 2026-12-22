import { gerarId, getConfigOperacao, type Fonte, type Marca } from "./db";
import { getDbV4, getConfigAutomacao, registrarLogAutomacao, type MonitorPreco } from "./db-v4";
import { registrarPrecoHistorico } from "./db-v3";
import { coletarFonteRss } from "./coletor";
import { dispararOferta } from "./disparador";
import { triarTodos } from "./grupos";
import { extrairMetadadosUrl } from "./scraper-og";
import { converterLinkAfiliado, detectarLoja, extrairHashDedup } from "./afiliado";
import { finalizarLinkAfiliado } from "./shopee-api";


import { fetchSeguro } from "./rede-segura";
import { motivoBloqueioLink } from "./disparador";
import type { Oferta } from "./db";

function produto(url: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
  if (/^(www\.)?amazon\.com\.br$/.test(u.hostname))
    return u.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/)?.[1] || "";
  if (/^(www\.|produto\.)?mercadolivre\.com\.br$/.test(u.hostname))
    return u.pathname.match(/^\/(?:p\/)?MLB-?(\d+)(?:[-/]|$)/)?.[1] || "";
  return "";
}

function confirma(html: string, preco: number, id: string) {
  if (!id || !Number.isFinite(preco) || preco <= 0) return false;
  const itens = [];
  for (const m of html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const data = JSON.parse(m[1]);
    for (const item of [data].flat())
      for (const p of [item, item?.["@graph"]].flat()) {
        if (p?.["@type"] === "Product") itens.push(p);
      }
  }
  if (itens.length !== 1) return false;
  const [o, ...outros] = [itens[0].offers].flat();
  return !outros.length && o?.["@type"] === "Offer" && o.priceCurrency === "BRL"
    && /^https?:\/\/schema\.org\/InStock$/.test(o.availability)
    && (!o.url || produto(o.url) === id)
    && (!o.priceValidUntil || Date.parse(o.priceValidUntil) > Date.now())
    && /^\d+(\.\d{1,2})?$/.test(String(o.price)) && Number(o.price) === preco;
}

async function cicloTelegram() {
  const db = getDbV4();
  const piso = () => new Date(Date.now() - 600000).toISOString();
  const fila = db.prepare("SELECT * FROM ofertas WHERE status IN ('nova','aprovada') AND exemplo=0 AND criado_em BETWEEN ? AND ? AND trim(coalesce(cupom,''))='' ORDER BY criado_em DESC LIMIT 40")
    .all(piso(), new Date().toISOString()) as unknown as Oferta[];
  let consultas = 0;
  for (const item of fila) {
    if (!item.hash_dedup || !item.fonte_id || !item.preco || consultas >= 5) continue;
    const marca = db.prepare("SELECT * FROM marcas WHERE id=?").get(item.marca_id) as unknown as Marca;
    if (!marca || motivoBloqueioLink(item, marca)) continue;
    try {
      const id = produto(item.url_afiliado);
      if (!id || produto(item.url_original) !== id) continue;
      consultas++;
      const res = await fetchSeguro(item.url_original, { cache:"no-store", signal:AbortSignal.timeout(5000) });
      if (!res.ok || produto(res.url) !== id || !confirma(await res.text(), item.preco, id)) continue;
    } catch { continue; }
    const cfg = getConfigAutomacao();
    if (!cfg.ativo || !cfg.disparar_aprovadas) break;
    const atual = db.prepare("SELECT * FROM ofertas WHERE id=? AND criado_em>=? AND NOT EXISTS (SELECT 1 FROM ofertas WHERE status='enviada' AND (hash_dedup=? OR url_afiliado=?) AND enviada_em>=?)")
      .get(item.id,piso(),item.hash_dedup,item.url_afiliado,new Date(Date.now()-86400000).toISOString());
    if (JSON.stringify(item) !== JSON.stringify(atual)) continue;
    // Aprovação transitória. Somente o disparador registra o sucesso.
    const r = await dispararOferta(item.id);
    return r.ok ? "1 enviada" : "envio bloqueado ou falhou";
  }
  return fila.length + " recentes sem cupom, " + consultas + " consultas, nenhuma liberada";
}

export interface ResultadoMonitor {
  monitor_id: string;
  titulo: string;
  preco_anterior: number;
  preco_atual: number;
  alvo_atingido: boolean;
  oferta_criada_id: string | null;
}

export async function checarMonitor(monitorId: string): Promise<ResultadoMonitor | null> {
  const db = getDbV4();
  const monitor = db
    .prepare("SELECT * FROM monitores_preco WHERE id = ?")
    .get(monitorId) as unknown as MonitorPreco | undefined;
  if (!monitor) return null;

  const agora = new Date().toISOString();
  const meta = await extrairMetadadosUrl(monitor.url);

  const precoDetectado = meta.precoAtual > 0 ? meta.precoAtual : monitor.preco_atual;
  const menorPreco =
    precoDetectado > 0
      ? monitor.menor_preco > 0
        ? Math.min(monitor.menor_preco, precoDetectado)
        : precoDetectado
      : monitor.menor_preco;

  const imagem = meta.imagemUrl || monitor.imagem_url;
  const titulo = monitor.titulo || meta.tituloPagina || "Produto monitorado";
  const alvoAtingido = precoDetectado > 0 && monitor.preco_alvo > 0 && precoDetectado <= monitor.preco_alvo;
  const status = alvoAtingido ? "alvo_atingido" : "monitorando";

  db.prepare(`
    UPDATE monitores_preco
    SET titulo = ?, imagem_url = ?, preco_atual = ?, menor_preco = ?, status = ?, ultimo_check = ?
    WHERE id = ?
  `).run(titulo, imagem, precoDetectado, menorPreco, status, agora, monitor.id);

  let ofertaCriadaId: string | null = null;

  if (alvoAtingido) {
    const loja = detectarLoja(monitor.url);
    const hash = extrairHashDedup(monitor.url, titulo);
    registrarPrecoHistorico(hash, precoDetectado);

    const jaExiste = db
      .prepare("SELECT id FROM ofertas WHERE hash_dedup = ? AND criado_em >= ? LIMIT 1")
      .get(hash, new Date(Date.now() - 24 * 3600_000).toISOString()) as { id: string } | undefined;

    if (!jaExiste) {
      const marca = db.prepare("SELECT * FROM marcas LIMIT 1").get() as unknown as Marca | undefined;
      if (marca) {
        const conv = await finalizarLinkAfiliado(
          converterLinkAfiliado(monitor.url, {
            amazon_tag: marca.amazon_tag,
            shopee_id: marca.shopee_id,
            mercadolivre_tag: marca.mercadolivre_tag,
            aliexpress_id: marca.aliexpress_id,
            awin_id: marca.awin_id,
          }),
          monitor.url
        );
        const precoAntigo =
          meta.precoAntigo > precoDetectado
            ? meta.precoAntigo
            : monitor.preco_atual > precoDetectado
            ? monitor.preco_atual
            : 0;
        const desconto =
          precoAntigo > precoDetectado ? Math.round(((precoAntigo - precoDetectado) / precoAntigo) * 100) : 0;

        ofertaCriadaId = gerarId("ofr");
        db.prepare(`
          INSERT INTO ofertas
            (id, marca_id, titulo, loja, url_original, url_afiliado, hash_dedup, preco_antigo, preco, desconto_pct, cupom, imagem_url, texto_original, status, cliques, exemplo, criado_em)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 'aprovada', 0, 0, ?)
        `).run(
          ofertaCriadaId,
          marca.id,
          titulo,
          loja,
          monitor.url,
          conv.urlAfiliado,
          hash,
          precoAntigo,
          precoDetectado,
          desconto,
          imagem,
          `[Monitor de Preco] ${titulo} atingiu R$ ${precoDetectado.toFixed(2)} (alvo R$ ${monitor.preco_alvo.toFixed(2)})`,
          agora
        );
      }
    }
  }

  return {
    monitor_id: monitor.id,
    titulo,
    preco_anterior: monitor.preco_atual,
    preco_atual: precoDetectado,
    alvo_atingido: alvoAtingido,
    oferta_criada_id: ofertaCriadaId,
  };
}

export async function executarCicloAutomacao(forcar = false) {
  const db = getDbV4();
  const cfg = getConfigAutomacao();
  const op = getConfigOperacao();

  if (!forcar && !cfg.ativo) {
    return { executado: false, motivo: "Piloto automatico desligado." };
  }

  let ofertasColetadas = 0;
  let monitoresChecados = 0;
  let alertasDisparados = 0;
  let enviosFeitos = 0;
  const notas: string[] = [];

  if (cfg.coletar_rss) {
    try {
      const fontes = db
        .prepare("SELECT * FROM fontes WHERE ativa = 1 AND tipo = 'rss'")
        .all() as unknown as Fonte[];
      for (const f of fontes) {
        const res = await coletarFonteRss(f);
        ofertasColetadas += res.novas || 0;
      }
      notas.push(`RSS: +${ofertasColetadas}`);
    } catch {
      notas.push("RSS: erro na coleta");
    }
  }

  if (cfg.checar_monitores && process.env.PEGA_SO_TELEGRAM !== "1") {
    const monitores = db
      .prepare("SELECT id FROM monitores_preco WHERE ativo = 1 LIMIT 12")
      .all() as unknown as Array<{ id: string }>;
    for (const m of monitores) {
      try {
        const res = await checarMonitor(m.id);
        monitoresChecados++;
        if (res?.oferta_criada_id) alertasDisparados++;
      } catch {
        /* proximo */
      }
    }
    notas.push(`Monitores: ${monitoresChecados} checados, ${alertasDisparados} alertas`);
  }

  // Ofertas novas ja entram na esteira de cada grupo (fila ou descartada). O envio roda no proprio relogio.
  triarTodos();

  // Conexoes antigas (Telegram, webhook, Evolution...) continuam recebendo o que voce aprovar
  const soTelegram = process.env.PEGA_SO_TELEGRAM === "1";
  const temConexao = soTelegram
    ? db.prepare("SELECT 1 FROM conexoes WHERE ativa = 1 AND tipo = 'telegram' AND destino = ? LIMIT 1").get(process.env.PEGA_TELEGRAM_DESTINO || "")
    : db.prepare("SELECT 1 FROM conexoes WHERE ativa = 1 LIMIT 1").get();
  // A ativação explícita permite o piloto do Telegram; sem ela só há coleta e disparo manual.
  if (soTelegram && process.env.PEGA_VALIDAR_TELEGRAM === "1") {
    if (cfg.ativo && cfg.disparar_aprovadas && temConexao && process.env.PEGA_TELEGRAM_AUTO === "1" && process.env.PEGA_TELEGRAM_DESTINO === "-1005660873061") {
      const resultado = await cicloTelegram();
      if (resultado === "1 enviada") enviosFeitos++;
      notas.push("Telegram: " + resultado);
    }
  } else if (cfg.disparar_aprovadas && temConexao && (!soTelegram || process.env.PEGA_TELEGRAM_AUTO === "1")) {
    // Idade da coleta é apenas uma barreira de segurança, não comprova preço/estoque/cupom.
    const agora = Date.now();
    const aprovadas = (soTelegram
      ? db.prepare(`SELECT id FROM ofertas WHERE status = 'aprovada' AND exemplo = 0
          AND criado_em >= ? AND criado_em <= ?
          AND (TRIM(COALESCE(cupom, '')) = '' OR criado_em >= ?)
          ORDER BY criado_em DESC LIMIT 20`).all(new Date(agora - 10 * 60_000).toISOString(), new Date(agora).toISOString(), new Date(agora - 2 * 60_000).toISOString())
      : db.prepare("SELECT id FROM ofertas WHERE status = 'aprovada' ORDER BY criado_em DESC LIMIT 20").all()) as unknown as Array<{ id: string }>;
    let viaConexao = 0;
    for (const o of aprovadas) {
      if (viaConexao >= 3) break;
      const r = await dispararOferta(o.id);
      if (r.ok) {
        viaConexao++;
        continue;
      }
      // Link sem loja oficial ou sem a sua tag: essa oferta nunca vai sair, entao nao trava as outras
      if (r.status === "erro" && /link oficial|SUA tag/i.test(r.detalhe)) {
        db.prepare("UPDATE ofertas SET status = 'nova' WHERE id = ?").run(o.id);
        continue;
      }
      break; // trava anti-ban ou conexao fora: tenta no proximo ciclo
    }
    enviosFeitos += viaConexao;
    notas.push(`Conexões: ${viaConexao}`);
  }

  const detalhe = notas.join(" | ") || "Ciclo concluido sem pendencias.";
  registrarLogAutomacao({
    ofertas_coletadas: ofertasColetadas,
    monitores_checados: monitoresChecados,
    alertas_disparados: alertasDisparados,
    envios_feitos: enviosFeitos,
    detalhe,
  });

  return {
    executado: true,
    ofertas_coletadas: ofertasColetadas,
    monitores_checados: monitoresChecados,
    alertas_disparados: alertasDisparados,
    envios_feitos: enviosFeitos,
    detalhe,
  };
}

let cicloEmAndamento = false;

/** Chamado pelo agendador do servidor: roda o ciclo so quando o intervalo do Piloto venceu. */
export async function tickPilotoAutomatico() {
  if (cicloEmAndamento) return;
  const cfg = getConfigAutomacao();
  if (!cfg.ativo) return;
  const ultimo = cfg.ultimo_ciclo ? Date.parse(cfg.ultimo_ciclo) : 0;
  if (Date.now() - (ultimo || 0) < cfg.intervalo_minutos * 60_000) return;
  cicloEmAndamento = true;
  try {
    const out = await executarCicloAutomacao(false);
    if (out.executado) console.log(`[piloto] Ciclo concluido: ${out.detalhe}`);
  } catch (e) {
    console.error("[piloto] Falha no ciclo:", e);
  } finally {
    cicloEmAndamento = false;
  }
}
