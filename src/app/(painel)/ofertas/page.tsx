"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { Gaveta } from "@/components/ui/gaveta";
import { GeradorCardModal } from "@/components/gerador-card";
import { cupomBloqueado, cupomRegistrado, type CupomRadar } from "@/lib/radar-cupom";
import { lerImportacaoPainel, reabrirOfertaPainel } from "@/lib/importacao-painel";
import { extrairPrecos } from "@/lib/preco";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";

interface Oferta {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string;
  status: "nova" | "aprovada" | "enviada" | "descartada";
  cliques: number;
  exemplo: number;
  origem_label?: string;
  criado_em?: string;
}

interface PreviewParse {
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_afiliado: string;
  imagem_url: string;
  convertido: boolean;
  preservado?: boolean;
  preview_mensagem: string;
}

const LOJAS: Record<string, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
  outra: "Loja",
};

function brl(v: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
}

export default function OfertasPage() {
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [statusFiltro, setStatusFiltro] = useState("todas");
  const [periodoFiltro, setPeriodoFiltro] = useState<"hoje" | "anteriores" | "todas">("todas");
  const [nichoFiltro, setNichoFiltro] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const [lojaFiltro, setLojaFiltro] = useState("todas");
  const [busca, setBusca] = useState("");
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [filaAberta, setFilaAberta] = useState(false);

  const [textoCola, setTextoCola] = useState("");
  const [preservarMl, setPreservarMl] = useState(true);
  const [copiado, setCopiado] = useState(false);
  const [erroPreview, setErroPreview] = useState("");
  const [preview, setPreview] = useState<PreviewParse | null>(null);
  const [duplicadaAviso, setDuplicadaAviso] = useState(false);
  const [carregandoParse, setCarregandoParse] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [disparandoId, setDisparandoId] = useState<string | null>(null);
  const [ofertaCard, setOfertaCard] = useState<Oferta | null>(null);
  const [identidade, setIdentidade] = useState({ arroba: "@pegaoferta", logo: "" });
  const [contagem, setContagem] = useState<Record<string, number>>({});
  const [sincronizando, setSincronizando] = useState(false);

  const carregar = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFiltro !== "todas") qs.set("status", statusFiltro);
    if (lojaFiltro !== "todas") qs.set("loja", lojaFiltro);
    if (busca.trim()) qs.set("q", busca.trim());
    const res = await fetch(`/api/ofertas?${qs.toString()}`);
    const data = (await res.json()) as { ofertas: Oferta[]; contagem?: Record<string, number> };
    setOfertas(data.ofertas || []);
    if (data.contagem) setContagem(data.contagem);
  }, [statusFiltro, lojaFiltro, busca]);

  // Bookmarklet: abre /ofertas?colar=<titulo + link> e ja deixa o texto pronto na gaveta
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const colar = params.get("colar");
    if (colar) {
      setTextoCola(colar.slice(0, 4000));
      setGavetaAberta(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    carregar();
    const id = window.setInterval(() => {
      carregar().catch(() => {});
    }, 15000);
    fetch("/api/config")
      .then((r) => r.json())
      .then((d: { config?: { arroba_marca?: string; logo_data_url?: string } }) => {
        if (d.config) {
          setIdentidade({
            arroba: d.config.arroba_marca || "@pegaoferta",
            logo: d.config.logo_data_url || "",
          });
        }
      })
      .catch(() => {});
    return () => window.clearInterval(id);
  }, [carregar]);

  async function testarConversao() {
    if (!textoCola.trim()) return;
    setCarregandoParse(true);
    setFeedback(null);
    setErroPreview("");
    setCopiado(false);
    setPreview(null);
    try {
      const res = await fetch("/api/parser", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: textoCola, preservar_ml: preservarMl }),
      });
      const data = (await res.json()) as {
        parseada?: PreviewParse;
        duplicada?: boolean;
        erro?: string;
      };
      if (data.parseada) {
        setPreview(data.parseada);
        setDuplicadaAviso(Boolean(data.duplicada));
      } else if (data.erro) {
        setErroPreview(data.erro);
      }
    } catch {
      setErroPreview("Falha ao preparar a mensagem. Tente novamente.");
    } finally {
      setCarregandoParse(false);
    }
  }

  async function salvarOferta(forcar = false) {
    if (preservarMl || !textoCola.trim()) return;
    setCarregandoParse(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/ofertas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: textoCola, aprovar: true, forcar_duplicada: forcar }),
      });
      const data = (await res.json()) as { erro?: string; duplicada?: boolean };
      if (res.status === 409 && data.duplicada) {
        setDuplicadaAviso(true);
        setFeedback("Oferta repetida bloqueada pela deduplicacao.");
        return;
      }
      if (!res.ok) {
        setFeedback(data.erro || "Erro ao salvar oferta.");
        return;
      }
      setTextoCola("");
      setPreview(null);
      setDuplicadaAviso(false);
      setGavetaAberta(false);
      setFeedback("Oferta salva com foto, tag aplicada e cupom registrado no Radar.");
      await carregar();
    } finally {
      setCarregandoParse(false);
    }
  }

  async function disparar(id: string) {
    setDisparandoId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/ofertas/${id}/disparar`, { method: "POST" });
      const data = (await res.json()) as { detalhe?: string; status?: string };
      setFeedback(data.detalhe || `Status: ${data.status}`);
      await carregar();
    } finally {
      setDisparandoId(null);
    }
  }

  async function excluir(id: string) {
    await fetch(`/api/ofertas/${id}`, { method: "DELETE" });
    await carregar();
  }

  async function sincronizarAgora() {
    setSincronizando(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/fontes/coletar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const d = (await res.json().catch(() => ({}))) as {
        novas?: number;
        duplicadas?: number;
        resultados?: Array<{ novas: number; duplicadas?: number }>;
      };
      const novas = d.novas ?? (d.resultados || []).reduce((s, r) => s + (r.novas || 0), 0);
      const repetidas = d.duplicadas ?? (d.resultados || []).reduce((s, r) => s + (r.duplicadas || 0), 0);
      setFeedback(
        (d.resultados || []).length === 0
          ? "Nenhuma fonte ativa. Ative as fontes gratuitas em Fontes & Espelho."
          : novas > 0
            ? `Sincronizado: ${novas} oferta(s) nova(s)${repetidas ? `, ${repetidas} repetida(s) barrada(s)` : ""}.`
            : "Tudo em dia: nenhuma oferta nova desde a última sincronização."
      );
      await carregar();
    } finally {
      setSincronizando(false);
    }
  }

  async function limparExemplos() {
    await fetch("/api/ofertas?exemplos=1", { method: "DELETE" });
    setFeedback("Ofertas de exemplo removidas.");
    await carregar();
  }

  const temExemplos = ofertas.some((o) => o.exemplo === 1);

  return (
    <div>
      <PageHeader
        sobrelinha="CATALOGO · FOTO E TAG AUTOMATICAS"
        titulo="Ofertas."
        subtitulo="Cada oferta mostra de onde veio. Apenas ofertas enviadas aparecem na sua Vitrine Publica. Cada card ja puxa foto do link, injeta sua tag, registra o cupom no Radar e gera Story 9:16."
        acoes={
          <>
            {temExemplos && (
              <button
                type="button"
                onClick={limparExemplos}
                className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3.5 text-xs font-semibold text-tinta-2 hover:text-erro"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpar exemplos</span>
              </button>
            )}
            <button
              type="button"
              disabled={sincronizando}
              onClick={sincronizarAgora}
              title="Puxa agora as ofertas de todas as fontes ativas (o automático roda a cada 20s)"
              className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta transition hover:border-tinta-3 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${sincronizando ? "animate-spin" : ""}`} />
              <span>{sincronizando ? "Sincronizando..." : "Sincronizar agora"}</span>
            </button>
            <button type="button" onClick={() => setFilaAberta(true)} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-linha-forte bg-superficie px-4 text-sm font-semibold text-tinta"><Send className="h-4 w-4" />Fila WhatsApp</button>
            <button
              type="button"
              onClick={() => setGavetaAberta(true)}
              className="glow-fogo inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte"
            >
              <Plus className="h-4 w-4" />
              <span>Colar oferta</span>
            </button>
          </>
        }
      />

      {feedback && (
        <div className="mb-5 rounded-[12px] border border-linha bg-superficie px-4 py-3 text-sm font-medium text-tinta shadow-[var(--sombra)]">
          {feedback}
        </div>
      )}

      <div className="caixa mb-6 flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Grupo 1: Período */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Período:
            </span>
            <div className="inline-flex rounded-[10px] bg-rebaixo/70 p-0.5">
              {(
                [
                  { id: "hoje", label: "Hoje" },
                  { id: "anteriores", label: "Anteriores" },
                  { id: "todas", label: "Todas" },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPeriodoFiltro(p.id);
                    setPagina(1);
                  }}
                  className={`h-8 rounded-[8px] px-3 text-xs font-semibold transition ${
                    periodoFiltro === p.id
                      ? "bg-superficie text-tinta shadow-xs"
                      : "text-tinta-2 hover:text-tinta"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Grupo 2: Status */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Status:
            </span>
            <div className="inline-flex flex-wrap rounded-[10px] bg-rebaixo/70 p-0.5">
              {["todas", "nova", "aprovada", "enviada", "expiradas"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFiltro(st);
                    setPagina(1);
                  }}
                  className={`h-8 rounded-[8px] px-2.5 text-xs font-semibold capitalize transition ${
                    statusFiltro === st
                      ? "bg-fogo text-white shadow-xs"
                      : "text-tinta-2 hover:text-tinta"
                  }`}
                >
                  {st}
                  {contagem[st] !== undefined && (
                    <span className="num ml-1 opacity-70">{contagem[st]}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={nichoFiltro}
            onChange={(e) => {
              setNichoFiltro(e.target.value);
              setPagina(1);
            }}
            aria-label="Filtrar por nicho"
            className="campo !min-h-[36px] !h-9 !w-auto !py-1 text-xs"
          >
            <option value="todos">Todos os nichos</option>
            <option value="tech">Tech &amp; Eletrônicos</option>
            <option value="casa">Casa &amp; Cozinha</option>
            <option value="moda">Moda &amp; Esporte</option>
            <option value="games">Games &amp; PC</option>
            <option value="mercado">Mercado &amp; Saúde</option>
          </select>

          <select
            value={lojaFiltro}
            onChange={(e) => setLojaFiltro(e.target.value)}
            aria-label="Filtrar por loja"
            className="campo !min-h-[36px] !h-9 !w-auto !py-1 text-xs"
          >
            <option value="todas">Todas as lojas</option>
            <option value="amazon">Amazon</option>
            <option value="mercadolivre">Mercado Livre</option>
            <option value="shopee">Shopee</option>
            <option value="aliexpress">AliExpress</option>
            <option value="awin">Awin</option>
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tinta-3" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar produto ou cupom..."
              className="campo !min-h-[36px] !h-9 !w-52 !py-1 !pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {(() => {
        const hojeStr = new Date().toLocaleDateString("pt-BR");
        const RE_NICHO: Record<string, RegExp> = {
          tech: /(ssd|fone|iphone|samsung|celular|notebook|tv|monitor|carregador|alexa|kindle|tablet|smartwatch|jbl)/i,
          casa: /(air\s*fryer|fritadeira|cafeteira|aspirador|panela|ventilador|geladeira|micro|casa|cozinha|cama)/i,
          moda: /(t[eê]nis|nike|adidas|fila|camiseta|jaqueta|mochila|rel[oó]gio|perfume|esporte)/i,
          games: /(ps5|playstation|xbox|nintendo|switch|rtx|teclado|mouse|headset|gamer|controle|cadeira)/i,
          mercado: /(whey|creatina|caf[eé]|fralda|sab[aã]o|shampoo|mercado|cerveja|chocolate|suplemento)/i,
        };
        const ofertasVisiveis = ofertas.filter((o) => {
          if (periodoFiltro !== "todas") {
            const ehHoje = o.criado_em
              ? new Date(o.criado_em).toLocaleDateString("pt-BR") === hojeStr
              : true;
            if (periodoFiltro === "hoje" && !ehHoje) return false;
            if (periodoFiltro === "anteriores" && ehHoje) return false;
          }
          if (nichoFiltro !== "todos" && RE_NICHO[nichoFiltro]) {
            if (!RE_NICHO[nichoFiltro].test(o.titulo)) return false;
          }
          return true;
        });

        const POR_PAGINA = 12;
        const totalPaginas = Math.max(1, Math.ceil(ofertasVisiveis.length / POR_PAGINA));
        const pagAtual = Math.min(pagina, totalPaginas);
        const fatiadas = ofertasVisiveis.slice((pagAtual - 1) * POR_PAGINA, pagAtual * POR_PAGINA);

        if (ofertasVisiveis.length === 0) {
          return (
            <div className="caixa hachura p-12 text-center">
              <Flame className="mx-auto h-8 w-8 text-fogo" />
              <p className="mt-3 text-[15px] font-semibold text-tinta">Nenhuma oferta neste filtro.</p>
              <p className="mt-1 text-sm text-tinta-3">
                Alterne entre Hoje / Todas ou clique em &ldquo;Sincronizar agora&rdquo; aqui em cima.
              </p>
            </div>
          );
        }

        return (
          <>
          <p className="mb-3 text-xs font-semibold text-tinta-3">
            <span className="num text-tinta">{ofertasVisiveis.length}</span>{" "}
            {ofertasVisiveis.length === 1 ? "oferta" : "ofertas"} neste filtro
          </p>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {fatiadas.map((o) => (
            <article key={o.id} className="caixa caixa-viva flex flex-col overflow-hidden">
              <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-linha bg-rebaixo">
                {o.imagem_url ? (
                  <img src={o.imagem_url} alt={o.titulo} className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-tinta-3">
                    <Flame className="h-8 w-8 opacity-40" />
                  </div>
                )}

                <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                    {LOJAS[o.loja] || o.loja}
                  </span>
                  {o.desconto_pct && (
                    <span className="rounded-full bg-fogo px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                      -{o.desconto_pct}%
                    </span>
                  )}
                </div>

                <span className="absolute right-3 top-3 rounded-full bg-superficie/90 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-tinta backdrop-blur-sm">
                  {o.cliques} cliques
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-medium text-tinta-3">
                      {o.origem_label || (o.exemplo === 1 ? "Exemplo" : "Catalogo")}
                    </span>
                    <span className="truncate font-mono text-[10px] text-tinta-3">
                      {(() => {
                        try {
                          return new URL(o.url_afiliado || o.url_original).hostname.replace(/^www\./, "");
                        } catch {
                          return o.loja;
                        }
                      })()}
                    </span>
                  </div>
                  <h3 className="line-clamp-2 min-h-[44px] text-[15px] font-semibold leading-snug text-tinta">
                    {o.titulo}
                  </h3>

                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <div>
                      {o.preco_antigo && (
                        <span className="block font-mono text-xs text-tinta-3 line-through">
                          {brl(o.preco_antigo)}
                        </span>
                      )}
                      <span className="font-display text-2xl font-bold text-tinta">
                        {o.preco > 0 ? brl(o.preco) : "Ver loja"}
                      </span>
                    </div>

                    {o.cupom && (
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(o.cupom)}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-dashed border-linha-forte bg-rebaixo px-2.5 py-1 font-mono text-xs font-semibold text-tinta hover:border-fogo"
                        title="Copiar cupom"
                      >
                        <span>{o.cupom}</span>
                        <Copy className="h-3 w-3 text-tinta-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-linha pt-3.5">
                  <button
                    type="button"
                    onClick={() => disparar(o.id)}
                    disabled={disparandoId === o.id}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[9px] bg-acao px-3 text-xs font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{disparandoId === o.id ? "Enviando..." : "Disparar"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOfertaCard(o)}
                    className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-linha-forte px-2.5 text-xs font-semibold text-tinta hover:border-fogo"
                    title="Gerar Card 9:16"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-fogo" />
                    <span>Story</span>
                  </button>

                  <a
                    href={`/ir/${o.id}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Abrir link"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] border border-linha-forte text-tinta-3 hover:text-tinta"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  <button
                    type="button"
                    onClick={() => excluir(o.id)}
                    aria-label="Excluir"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] border border-linha-forte text-tinta-3 hover:border-erro hover:text-erro"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
            ))}
          </div>
          {totalPaginas > 1 && (
            <div className="mt-6 flex items-center justify-between rounded-[12px] border border-linha bg-superficie px-4 py-3 text-xs">
              <span className="text-tinta-3">
                Mostrando <strong className="text-tinta">{fatiadas.length}</strong> de{" "}
                <strong className="text-tinta">{ofertasVisiveis.length}</strong> ofertas · Página{" "}
                <strong className="text-tinta">{pagAtual}/{totalPaginas}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pagAtual <= 1}
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="rounded-[8px] border border-linha px-3 py-1.5 font-semibold text-tinta disabled:opacity-40 hover:bg-fundo"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={pagAtual >= totalPaginas}
                  onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                  className="rounded-[8px] border border-linha px-3 py-1.5 font-semibold text-tinta disabled:opacity-40 hover:bg-fundo"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
          </>
        );
      })()}

      <Gaveta
        aberta={gavetaAberta}
        aoFechar={() => setGavetaAberta(false)}
        sobrelinha="PARSER INTELIGENTE"
        titulo="Colar oferta ou link"
        subtitulo={preservarMl ? "Prepare uma mensagem sem alterar seu link oficial. A foto pode aparecer na prévia do próprio WhatsApp." : "Desencurta o link, puxa a foto automaticamente, aplica sua tag e salva o cupom no Radar."}
      >
        <div className="space-y-4">
          <label className="flex items-start gap-2 rounded-[10px] border border-linha bg-superficie p-3 text-sm text-tinta">
            <input type="checkbox" checked={preservarMl} disabled={carregandoParse} onChange={(e) => { setPreservarMl(e.target.checked); setPreview(null); setDuplicadaAviso(false); setErroPreview(""); setCopiado(false); }} />
            <span>Já gerei meu link oficial no Mercado Livre — preservar endereço original</span>
          </label>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-tinta-3">
              Texto ou link da promocao
            </label>
            <textarea
              rows={5}
              disabled={carregandoParse}
              value={textoCola}
              onChange={(e) => { setTextoCola(e.target.value); setPreview(null); setDuplicadaAviso(false); setCopiado(false); setErroPreview(""); }}
              placeholder={preservarMl ? "Nome do produto, preço e cupom (se conferidos), e seu link https://meli.la/..." : "Cole aqui o texto ou link da oferta..."}
              className="campo resize-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={testarConversao}
              disabled={carregandoParse || !textoCola.trim()}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:border-fogo disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-fogo" />
              <span>{preservarMl ? "Preparar mensagem" : "Testar e puxar foto"}</span>
            </button>
            {!preservarMl && <button
              type="button"
              onClick={() => salvarOferta(false)}
              disabled={carregandoParse || !textoCola.trim()}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Salvar oferta</span>
            </button>}
          </div>

          {erroPreview && <p role="alert" className="text-sm text-erro">{erroPreview}</p>}
          {!preservarMl && duplicadaAviso && (
            <button
              type="button"
              onClick={() => salvarOferta(true)}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-alerta-suave px-4 text-xs font-semibold text-alerta"
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Repetida detectada — salvar mesmo assim</span>
            </button>
          )}

          {preview && (
            <div className="rounded-[14px] border border-linha bg-rebaixo/60 p-4">
              {preview.imagem_url && (
                <img
                  src={preview.imagem_url}
                  alt={preview.titulo}
                  className="mb-3 aspect-[16/10] w-full rounded-[10px] border border-linha object-cover"
                />
              )}
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-tinta">
                {preview.preview_mensagem}
              </pre>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="selo selo-info">{LOJAS[preview.loja] || preview.loja}</span>
                <span className={`selo ${preview.convertido ? "selo-ok" : "selo-alerta"}`}>
                  {preview.preservado ? "Link original preservado; titularidade não verificada" : preview.convertido ? "Tag aplicada" : "Sem tag nesta loja"}
                </span>
                {preview.imagem_url && <span className="selo selo-ok">Foto capturada</span>}
              </div>
              {preview.preservado && (
                <div className="mt-3 space-y-2">
                  <button type="button"
                    onClick={async () => {
                      setErroPreview("");
                      if (typeof navigator.share === "function") {
                        try {
                          await navigator.share({ text: preview.preview_mensagem });
                        } catch (e) {
                          if (e instanceof Error && e.name === "AbortError") return;
                          setErroPreview("Não foi possível abrir o compartilhamento. Use Copiar mensagem.");
                        }
                      } else {
                        try {
                          await navigator.clipboard.writeText(preview.preview_mensagem);
                          setCopiado(true);
                          setErroPreview("Mensagem copiada. Abra seu canal no WhatsApp para colar.");
                        } catch {
                          setErroPreview("Selecione e copie o texto da prévia manualmente.");
                        }
                      }
                    }}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto"
                  ><Share2 className="h-4 w-4" />Compartilhar no WhatsApp</button>
                  <button type="button"
                    onClick={async () => { try { await navigator.clipboard.writeText(preview.preview_mensagem); setCopiado(true); } catch { setErroPreview("Não foi possível copiar. Selecione o texto da prévia manualmente."); } }}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-linha-forte px-4 text-xs font-semibold text-tinta"
                  ><Copy className="h-4 w-4" />{copiado ? "Mensagem copiada" : "Copiar mensagem"}</button>
                  <p className="text-xs text-tinta-3">Selecione o WhatsApp e seu destino, se estiver disponível. O envio depende da sua confirmação.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </Gaveta>

      <FilaWhatsApp aberta={filaAberta} aoFechar={() => setFilaAberta(false)} />

      {ofertaCard && (
        <GeradorCardModal
          oferta={ofertaCard}
          arrobaInicial={identidade.arroba}
          logoInicial={identidade.logo}
          onClose={() => setOfertaCard(null)}
        />
      )}
    </div>
  );
}

type ItemFila = {
  titulo: string;
  url: string;
  preco: string;
  cupom: string;
  link: string;
  publicado: boolean;
  radarVerificadoEm?: string;
  radarUltimaLeituraEm?: string;
  radarPreco?: string;
  radarCupom?: string;
  radarReaberta?: boolean;
  radarOrigem?: "feed" | "catalogo";
  painelImportadoEm?: string;
  painelGanhoPct?: number;
  painelTipoGanho?: "extra" | "normal";
  painelPreco?: string;
  painelCupom?: string;
};

const URL_RADAR = "https://raw.githubusercontent.com/jefferson1S/oferta-na-mao/radar-feed/radar/ofertas.json";
const API_RADAR = "https://api.github.com/repos/jefferson1S/oferta-na-mao/contents/radar/ofertas.json";

function horaRadar(data: number, segundos = false): string {
  return new Date(data).toLocaleString("pt-BR", {
    timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit", second: segundos ? "2-digit" : undefined,
  });
}

async function lerRadar(signal: AbortSignal) {
  // A API de conteúdo consulta a branch; a CDN do raw pode retornar uma revisão antiga.
  const nonce = Date.now().toString(36);
  const fontes = [
    { url: API_RADAR + "?ref=radar-feed&_=" + nonce, nome: "GitHub API", api: true },
    { url: URL_RADAR + "?v=" + nonce, nome: "cache público (reserva)", api: false },
  ];
  let falha = "";
  for (const fonte of fontes) {
    if (signal.aborted) throw new Error("Consulta cancelada.");
    try {
      const r = await fetch(fonte.url, {
        cache: "no-store", credentials: "omit",
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        ...(fonte.api ? { headers: { Accept: "application/vnd.github.raw+json" } } : {}),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      let bruto = await r.text();
      if (bruto.length > 150000) throw new Error("Feed grande demais.");
      let feed = JSON.parse(bruto);
      // Compatível também com a representação padrão da API de conteúdo.
      if (fonte.api && feed?.encoding === "base64" && typeof feed.content === "string") {
        bruto = new TextDecoder().decode(Uint8Array.from(atob(feed.content.replace(/\s/g, "")), c => c.charCodeAt(0)));
        if (bruto.length > 100000) throw new Error("Feed grande demais.");
        feed = JSON.parse(bruto);
      }
      if (bruto.length > 100000 || feed?.schema !== 1 || !Array.isArray(feed.ofertas) || feed.ofertas.length > 100)
        throw new Error("Formato de feed inválido.");
      return { feed, origem: fonte.nome };
    } catch (e) {
      if (signal.aborted) throw e;
      falha += (falha ? "; " : "") + fonte.nome + ": " + (e instanceof Error ? e.message : "erro de leitura");
    }
  }
  throw new Error(falha);
}
const CHAVE_FILA = "oferta-na-mao:fila-whatsapp:v1";
const CHAVE_LOTE = "oferta-na-mao:lote-whatsapp:v1";
const CANAL_OFERTAS = "https://whatsapp.com/channel/0029Vb9comLBlHpk7uvfQe3r";
function extrairLinksLote(texto: string): string[] {
  return texto.match(/https:\/\/meli\.la\/[A-Za-z0-9]+(?=$|[\s<>()\[\]{}.,;!\'"•])/g) || [];
}
function urlProdutoML(valor: string): boolean {
  try {
    const u = new URL(valor);
    return u.protocol === "https:" && !u.username && !u.password && !u.port &&
      ["www.mercadolivre.com.br", "mercadolivre.com.br", "produto.mercadolivre.com.br"].includes(u.hostname) &&
      /(?:\/(?:p|up)\/MLB[A-Z]?\d+|\/MLB-\d+)/i.test(u.pathname);
  } catch { return false; }
}
function chaveProduto(valor: string): string {
  const u = new URL(valor);
  const item = u.searchParams.get("pdp_filters")?.match(/item_id:(MLB\d+)/i)?.[1] ||
    u.pathname.match(/\/(MLB-\d+)/i)?.[1] ||
    u.pathname.match(/\/(?:p|up)\/(MLB[A-Z]?\d+)/i)?.[1];
  const variante = u.searchParams.get("variation_id") || u.searchParams.get("variation");
  const base = item ? item.toUpperCase().replace("-", "") : u.origin + u.pathname;
  return variante && /^\d+$/.test(variante) ? base + ":v" + variante : base;
}
function linkOficialFila(valor: string): boolean {
  return /^https:\/\/meli\.la\/[A-Za-z0-9]+$/.test(valor.trim());
}

function textoRadar(valor: string): string {
  return valor.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}
function centavosRadar(valor: string): number | null {
  const m = valor.match(/R\$\s*([\d.]+),(\d{2})/i);
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function mesclarRadar(fila: ItemFila[], candidatos: ItemFila[]): ItemFila[] {
  const resultado = [...fila];
  const posicoes = new Map(resultado.map((i, n) => [chaveProduto(i.url), n]));
  for (const candidato of candidatos) {
    const chave = chaveProduto(candidato.url);
    const pos = posicoes.get(chave);
    const data = Date.parse(candidato.radarVerificadoEm || "");
    if (!Number.isFinite(data)) continue;
    const metadados = {
      radarUltimaLeituraEm: candidato.radarVerificadoEm,
      radarPreco: candidato.preco,
      radarCupom: candidato.cupom,
      radarOrigem: candidato.radarOrigem,
    };
    if (pos === undefined) {
      if (resultado.length >= 300) continue;
      posicoes.set(chave, resultado.length);
      resultado.push({ ...candidato, ...metadados });
      continue;
    }
    const anterior = resultado[pos];
    const ultima = Date.parse(anterior.radarUltimaLeituraEm || anterior.radarVerificadoEm || "");
    if (Number.isFinite(ultima) && data <= ultima) continue;
    const precoAnterior = anterior.radarPreco ?? anterior.preco;
    const cupomAnterior = anterior.radarCupom ?? anterior.cupom;
    const mudouPreco = textoRadar(precoAnterior) !== textoRadar(candidato.preco);
    const mudouCupom = textoRadar(cupomAnterior) !== textoRadar(candidato.cupom);
    const precoPublicado = centavosRadar(anterior.preco);
    const precoNovo = centavosRadar(candidato.preco);
    const melhorPreco = mudouPreco && precoPublicado !== null && precoNovo !== null && precoNovo < precoPublicado;
    const novoCupom = mudouCupom && !!candidato.cupom.trim() &&
      textoRadar(candidato.cupom) !== textoRadar(anterior.cupom);
    // Uma oferta já publicada só volta quando há uma oportunidade nova: preço menor ou cupom novo.
    // Não altere o texto histórico quando a oferta piora ou perde o cupom.
    if ((!mudouPreco && !mudouCupom) || (anterior.publicado && !melhorPreco && !novoCupom)) {
      resultado[pos] = { ...anterior, ...metadados, radarOrigem: anterior.radarOrigem };
      continue;
    }
    // Cupom manual/exclusivo não é considerado inválido só porque o feed público não o encontrou.
    const cupomManual = anterior.radarCupom !== undefined
      ? textoRadar(anterior.cupom) !== textoRadar(anterior.radarCupom)
      : !anterior.radarVerificadoEm && !!anterior.cupom.trim();
    resultado[pos] = {
      ...anterior, ...metadados,
      titulo: candidato.titulo,
      preco: mudouPreco ? candidato.preco : anterior.preco,
      cupom: mudouCupom && !(cupomManual && !candidato.cupom.trim()) ? candidato.cupom : anterior.cupom,
      publicado: false,
      radarVerificadoEm: candidato.radarVerificadoEm,
      radarReaberta: anterior.publicado || anterior.radarReaberta,
    };
  }
  return resultado;
}

// O prazo é operacional, não garantia do Mercado Livre. Uma leitura do feed
// não substitui a conferência do anúncio; a conferência não é persistida.
type ModoRadar = "normal" | "evento";
function prazoOferta(item: Pick<ItemFila, "titulo" | "cupom">, modo: ModoRadar): number {
  if (modo === "evento") return 30_000;
  if (/rel[aâ]mpago|flash\s*sale/i.test(item.titulo + " " + item.cupom)) return 60_000;
  return item.cupom.trim() ? 120_000 : 600_000;
}
function conferenciaDentroDoPrazo(em: number, prazo: number, agora: number): boolean {
  return Number.isFinite(em) && em > 0 && Number.isFinite(agora) &&
    agora >= em && agora - em < prazo;
}

function FilaWhatsApp({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const [fila, setFila] = useState<ItemFila[]>([]);
  const [pronta, setPronta] = useState(false);
  const [lote, setLote] = useState("");
  const [textoPainel, setTextoPainel] = useState("");
  const [linksPainelConfirmados, setLinksPainelConfirmados] = useState(false);
  const [linksLote, setLinksLote] = useState("");
  const [confirmadoLote, setConfirmadoLote] = useState(false);
  const [confirmarImportados, setConfirmarImportados] = useState(false);
  const [aviso, setAviso] = useState("");
  const [selecionado, setSelecionado] = useState("");
  const [conferido, setConferido] = useState(false);
  const [conferidoAssinatura, setConferidoAssinatura] = useState("");
  const [conferidoEm, setConferidoEm] = useState(0);
  const [entregaAssinatura, setEntregaAssinatura] = useState("");
  const [canaisTeste, setCanaisTeste] = useState<{ id: string; nome: string; destino: string }[]>([]);
  const [canalTeste, setCanalTeste] = useState("");
  const [enviandoTeste, setEnviandoTeste] = useState(false);
  const [resultadoTeste, setResultadoTeste] = useState("");
  const [consultaML, setConsultaML] = useState<{ assinatura: string; mensagem: string; estado?: string; preco?: number; consultadoEm?: number; estoque?: string } | null>(null);
  const [consultandoML, setConsultandoML] = useState(false);
  useEffect(() => {
    if (!aberta) return;
    let ativo = true;
    setResultadoTeste("");
    fetch("/api/conexoes", { cache: "no-store" }).then(r => {
      if (!r.ok) throw new Error();
      return r.json();
    }).then(d => {
      if (!ativo) return;
      const cs = (Array.isArray(d.conexoes) ? d.conexoes : []).filter((c: { tipo: string; ativa: number; destino: string }) =>
        c.tipo === "telegram" && c.ativa === 1 && /^-100\d{5,16}$/.test(c.destino))
        .map((c: { id: string; nome: string; destino: string }) => ({ id: c.id, nome: c.nome, destino: c.destino }));
      setCanaisTeste(cs);
      setCanalTeste(cs.length === 1 ? cs[0].id : "");
    }).catch(() => { if (ativo) { setCanaisTeste([]); setCanalTeste(""); setResultadoTeste("Não foi possível listar conexões Telegram."); } });
    return () => { ativo = false; };
  }, [aberta]);
  const [modoRadar, setModoRadar] = useState<ModoRadar>("normal");
  const [agora, setAgora] = useState(Date.now);
  useEffect(() => {
    if (!aberta) { setConferido(false); setConferidoEm(0); return; }
    const tick = () => setAgora(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [aberta]);
  const [mostrarPublicados, setMostrarPublicados] = useState(false);
  const [radarStatus, setRadarStatus] = useState("Aguardando leitura do Radar.");
  const [buscandoRadar, setBuscandoRadar] = useState(false);
  const [radarRefresh, setRadarRefresh] = useState(0);
  const [catalogoStatus, setCatalogoStatus] = useState("Aguardando catálogo do Pega-Oferta.");
  const [cuponsRadar, setCuponsRadar] = useState<CupomRadar[]>([]);
  const [cuponsDisponiveis, setCuponsDisponiveis] = useState(false);
  const [chavesLote, setChavesLote] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHAVE_FILA);
      if (raw) {
        const dados: unknown = JSON.parse(raw);
        if (Array.isArray(dados)) setFila(dados.filter((i): i is ItemFila =>
          !!i && typeof i.titulo === "string" && typeof i.url === "string" &&
          typeof i.preco === "string" && typeof i.cupom === "string" && typeof i.link === "string" &&
          (urlProdutoML(i.url) || (linkOficialFila(i.url) && i.url === i.link && typeof i.painelImportadoEm === "string")) &&
          typeof i.publicado === "boolean"));
      }
    } catch { setAviso("Não foi possível ler a fila salva neste navegador."); }
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_LOTE) || "null");
      if (salvo && Array.isArray(salvo.chaves) && salvo.chaves.length <= 30 && salvo.chaves.every((x: unknown) => typeof x === "string") && new Set(salvo.chaves).size === salvo.chaves.length) {
        setChavesLote(salvo.chaves);
        if (typeof salvo.links === "string") setLinksLote(salvo.links.slice(0, 60000));
      }
    } catch { /* A fila original permanece preservada. */ }
    setPronta(true);
  }, []);
  useEffect(() => {
    if (!pronta) return;
    try { localStorage.setItem(CHAVE_FILA, JSON.stringify(fila)); }
    catch { setAviso("O navegador não salvou a fila. Mantenha esta página aberta."); }
  }, [fila, pronta]);
  useEffect(() => {
    if (!pronta) return;
    try {
      localStorage.setItem(CHAVE_LOTE, JSON.stringify({ chaves: chavesLote, links: linksLote }));
    } catch { /* A fila continua disponível nesta página. */ }
  }, [pronta, chavesLote, linksLote]);

  useEffect(() => {
    if (!aberta || !pronta) return;
    let ativo = true;
    let carregando = false;
    const ctl = new AbortController();
    async function atualizar() {
      if (carregando) return;
      carregando = true;
      setBuscandoRadar(true);
      setRadarStatus("Consultando a última rodada do Radar...");
      try {
        const { feed, origem } = await lerRadar(ctl.signal);
        if (!ativo) return;
        const consulta = " · Consulta: " + horaRadar(Date.now(), true) + " · " + origem;
        if (feed.verificado_em === null && feed.ofertas.length === 0) {
          setRadarStatus("Radar conectado. Aguardando a primeira rodada de pesquisa." + consulta);
          return;
        }
        if (typeof feed.verificado_em !== "string") throw new Error("Data de verificação ausente.");
        const data = Date.parse(feed.verificado_em);
        const idade = Date.now() - data;
        // Não confunda uma nova leitura do GitHub com nova verificação do anúncio.
        if (!Number.isFinite(data) || idade < -300000 || idade > 90 * 60000) {
          setRadarStatus("Última rodada antiga ou sem data válida. Nenhuma oferta importada." + consulta);
          return;
        }
        const hora = horaRadar(data);
        const candidatos: ItemFila[] = [];
        for (const x of feed.ofertas) {
          if (!x || typeof x.titulo !== "string" || !x.titulo.trim() || typeof x.url !== "string" ||
            !urlProdutoML(x.url.trim()) || typeof x.preco !== "string" || !x.preco.trim() ||
            typeof x.cupom !== "string" || x.link || /https?:\/\/|www\.|meli\.la\//i.test([x.titulo, x.preco, x.cupom].join(" "))) continue;
          const u = new URL(x.url.trim());
          // O feed carrega URLs de produto públicas, sem tags de afiliado.
          if ([...u.searchParams.keys()].some(k => /^(matt_|affiliate|aff_|utm_)/i.test(k)) || /(?:matt_|affiliate)/i.test(u.hash)) continue;
          candidatos.push({ titulo: x.titulo.trim().slice(0, 200), url: u.href,
            preco: x.preco.trim().slice(0, 100), cupom: x.cupom.trim().slice(0, 350),
            link: "", publicado: false, radarVerificadoEm: new Date(data).toISOString(), radarOrigem: "feed" });
        }
        setFila(prev => mesclarRadar(prev, candidatos));
        setRadarStatus("Rodada: " + hora + " · " + candidatos.length + " candidatos válidos." + consulta + ". Novos produtos e alterações de preço/cupom são integrados à mesma fila.");
      } catch (e) {
        if (ativo) setRadarStatus("Radar indisponível às " + horaRadar(Date.now(), true) + ". " + (e instanceof Error ? e.message : "Falha na consulta") + ". A fila atual foi preservada.");
      } finally {
        carregando = false;
        if (ativo) setBuscandoRadar(false);
      }
    }
    void atualizar();
    const intervalo = window.setInterval(atualizar, 120000);
    return () => { ativo = false; ctl.abort(); window.clearInterval(intervalo); };
  }, [aberta, pronta, radarRefresh]);

  useEffect(() => {
    if (!aberta || !pronta) return;
    let ativo = true;
    let ocupado = false;
    const ctl = new AbortController();
    async function lerCatalogo() {
      if (ocupado) return;
      ocupado = true;
      try {
        const r = await fetch("/api/ofertas?loja=mercadolivre&status=nova", { cache: "no-store", signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(12000)]) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const d = await r.json() as { ofertas?: Oferta[] };
        if (!Array.isArray(d.ofertas)) throw new Error("Catálogo inválido.");
        const candidatos: ItemFila[] = [];
        const leitura = Date.now();
        // Reutiliza a base do coletor original. Não dispara, não copia tag e não abre contas.
        for (const o of d.ofertas) {
          const data = Date.parse(o.criado_em || "");
          if (o.loja !== "mercadolivre" || o.status !== "nova" || o.exemplo !== 0 ||
              !Number.isFinite(o.preco) || o.preco <= 0 || !Number.isFinite(data) ||
              data > leitura || leitura - data > 90 * 60000 || typeof o.titulo !== "string" ||
              !o.titulo.trim() || typeof o.url_original !== "string" || !urlProdutoML(o.url_original)) continue;
          const original = new URL(o.url_original);
          const url = new URL(original.origin + original.pathname);
          const item = original.searchParams.get("pdp_filters")?.match(/(?:^|\|)item_id:(MLB\d+)/i)?.[1];
          if (item) url.searchParams.set("pdp_filters", "item_id:" + item.toUpperCase());
          for (const param of ["variation", "variation_id"]) {
            const value = original.searchParams.get(param);
            if (value && /^\d+$/.test(value)) url.searchParams.set(param, value);
          }
          // Cupom e preço são candidatos do catálogo: exigem conferência do anúncio.
          const cupom = typeof o.cupom === "string" ? o.cupom.trim().slice(0, 350) : "";
          if (/https?:\/\/|www\.|meli\.la\//i.test([o.titulo, cupom].join(" "))) continue;
          candidatos.push({ titulo: o.titulo.trim().slice(0, 200), url: url.href, preco: brl(o.preco), cupom,
            link: "", publicado: false, radarVerificadoEm: new Date(data).toISOString(), radarOrigem: "catalogo" });
        }
        if (!ativo) return;
        // Processar em ordem cronológica evita que um item velho sobrescreva o mais recente.
        candidatos.sort((a, b) => Date.parse(a.radarVerificadoEm!) - Date.parse(b.radarVerificadoEm!));
        setFila(prev => mesclarRadar(prev, candidatos));
        setCatalogoStatus("Catálogo original: " + candidatos.length + " candidatos recentes · " + horaRadar(leitura, true) + ".");
      } catch (e) {
        if (ativo) setCatalogoStatus("Catálogo indisponível. Fila preservada.");
      } finally { ocupado = false; }
    }
    void lerCatalogo();
    const timer = window.setInterval(lerCatalogo, 20000);
    return () => { ativo = false; ctl.abort(); window.clearInterval(timer); };
  }, [aberta, pronta, radarRefresh]);

  // O cadastro original de cupons complementa a mesma fila, sem sugerir
  // códigos genéricos automaticamente nem comprovar elegibilidade no caixa.
  useEffect(() => {
    if (!aberta || !pronta) return;
    let ativo = true;
    let ocupado = false;
    const ctl = new AbortController();
    async function lerCupons() {
      if (ocupado) return;
      ocupado = true;
      try {
        const r = await fetch("/api/cupons", { cache: "no-store", signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(12000)]) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const d = await r.json() as { cupons?: CupomRadar[] };
        if (!Array.isArray(d.cupons)) throw new Error("Cadastro inválido.");
        if (ativo) {
          setCuponsRadar(d.cupons.filter(c => c && typeof c.codigo === "string" && typeof c.loja === "string" &&
            typeof c.validade === "string" && typeof c.status === "string" && typeof c.criado_em === "string"));
          setCuponsDisponiveis(true);
        }
      } catch { if (ativo) setCuponsDisponiveis(false); }
      finally { ocupado = false; }
    }
    void lerCupons();
    const timer = window.setInterval(lerCupons, 20000);
    return () => { ativo = false; ctl.abort(); window.clearInterval(timer); };
  }, [aberta, pronta, radarRefresh]);

  function importarPainel() {
    if (!linksPainelConfirmados) return;
    try {
      const entradas = lerImportacaoPainel(textoPainel, extrairPrecos);
      const atualizada = [...fila];
      const importado = new Date().toISOString();
      let adicionadas = 0, atualizadas = 0, repetidas = 0, reabertas = 0;
      let primeira = "";
      for (const x of entradas) {
        const chave = chaveProduto(x.url);
        const porUrl = atualizada.findIndex(i => chaveProduto(i.url) === chave);
        const porLink = atualizada.findIndex(i => i.link.trim() === x.link);
        if (porUrl >= 0 && porLink >= 0 && porUrl !== porLink)
          throw new Error("O mesmo link e o mesmo produto aparecem em registros diferentes. Revise a correspondência na fila antes de importar.");
        const pos = porUrl >= 0 ? porUrl : porLink;
        const dados = { painelImportadoEm: importado, painelPreco: x.preco, painelCupom: x.cupom,
          painelGanhoPct: x.painelGanhoPct, painelTipoGanho: x.painelTipoGanho };
        if (pos >= 0) {
          const anterior = atualizada[pos];
          if (porLink >= 0 && urlProdutoML(anterior.url) && urlProdutoML(x.url) && chaveProduto(anterior.url) !== chave)
            throw new Error("O link oficial já pertence a outro anúncio na fila.");
          // Ao conhecer a URL direta de uma oferta curta, adota a identidade do anúncio.
          const url = urlProdutoML(anterior.url) ? anterior.url : x.url;
          if (anterior.publicado) {
            if (!reabrirOfertaPainel(anterior, x)) {
              if (url !== anterior.url) atualizada[pos] = { ...anterior, url };
              repetidas++; continue;
            }
            // Não reaproveita preço ou cupom histórico como se ainda estivessem válidos.
            // O novo link foi informado pelo operador na Central; exige nova conferência.
            atualizada[pos] = { ...anterior, ...dados, url, link: x.link,
              titulo: x.titulo || anterior.titulo, preco: x.preco, cupom: x.cupom,
              publicado: false, radarReaberta: true };
            reabertas++;
            primeira ||= chaveProduto(url);
            continue;
          }
          // Se a oferta já tinha link oficial, não o substitui silenciosamente.
          atualizada[pos] = { ...anterior, ...dados, url,
            titulo: x.titulo || anterior.titulo,
            link: anterior.link || x.link, preco: x.preco || anterior.preco,
            cupom: x.cupom || anterior.cupom };
          atualizadas++;
          primeira ||= chaveProduto(url);
        } else {
          atualizada.push({ ...x, ...dados, publicado: false });
          adicionadas++;
          primeira ||= chave;
        }
      }
      if (atualizada.length > 300) throw new Error("Limite de 300 itens. Remova produtos antigos antes de importar.");
      setFila(atualizada);
      setTextoPainel("");
      setLinksPainelConfirmados(false);
      setChavesLote([]); setLinksLote(""); setConfirmadoLote(false);
      if (primeira) setSelecionado(primeira);
      setConferido(false); setConferidoEm(0); setEntregaAssinatura("");
      setAviso(adicionadas + " oferta(s) do painel adicionada(s), " + atualizadas + " atualizada(s), " + repetidas + " já publicada(s), " + reabertas + " reaberta(s) por melhoria. Confira os dados antes de enviar.");
    } catch (e) { setAviso(e instanceof Error ? e.message : "Não foi possível importar."); }
  }

  function importar() {
    try {
      const dados: unknown = JSON.parse(lote.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
      if (!Array.isArray(dados) || !dados.length || dados.length > 100) throw new Error("Cole uma lista JSON de 1 a 100 produtos.");
      const atualizada = [...fila];
      const vistos = new Set<string>();
      let novos = 0, vinculados = 0, repetidos = 0;
      let primeiro = "";
      for (const [n, x] of dados.entries()) {
        if (!x || typeof x.titulo !== "string" || !x.titulo.trim() ||
          typeof x.url !== "string" || !urlProdutoML(x.url.trim())) {
          throw new Error("Produto " + (n + 1) + ": informe titulo e url direta de um anúncio do Mercado Livre.");
        }
        const url = x.url.trim();
        const chave = chaveProduto(url);
        const link = typeof x.link === "string" ? x.link.trim() : "";
        if (x.link !== undefined && typeof x.link !== "string") throw new Error("Produto " + (n + 1) + ": link inválido.");
        if (link && (!linkOficialFila(link) || !confirmarImportados)) throw new Error("Produto " + (n + 1) + ": confirme a origem dos links oficiais meli.la.");
        if (vistos.has(chave)) { repetidos++; continue; }
        vistos.add(chave);
        const pos = atualizada.findIndex(i => chaveProduto(i.url) === chave);
        if (link && atualizada.some(i => chaveProduto(i.url) !== chave && i.link.trim() === link))
          throw new Error("Produto " + (n + 1) + ": link já vinculado a outro produto.");
        if (pos >= 0) {
          if (!atualizada[pos].publicado && !linkOficialFila(atualizada[pos].link) && link) {
            atualizada[pos] = { ...atualizada[pos], link,
              preco: typeof x.preco === "string" ? x.preco.trim().slice(0, 100) : atualizada[pos].preco,
              cupom: typeof x.cupom === "string" ? x.cupom.trim().slice(0, 350) : atualizada[pos].cupom };
            vinculados++;
            primeiro ||= chave;
          } else { repetidos++; }
          continue;
        }
        atualizada.push({ titulo: x.titulo.trim().slice(0, 200), url, preco: typeof x.preco === "string" ? x.preco.trim().slice(0, 100) : "", cupom: typeof x.cupom === "string" ? x.cupom.trim().slice(0, 350) : "", link, publicado: false });
        novos++;
        if (link) vinculados++;
        primeiro ||= chave;
      }
      if (atualizada.length > 300) throw new Error("Limite de 300 itens. Remova os produtos antigos antes de importar.");
      setFila(atualizada);
      setLote("");
      setConfirmarImportados(false);
      setLinksLote("");
      setConfirmadoLote(false);
      setChavesLote([]);
      if (primeiro) { setSelecionado(primeiro); setConferido(false); }
      setAviso(novos + " produtos adicionados; " + vinculados + " links vinculados; " + repetidos + " repetidos ignorados.");
    } catch (e) { setAviso(e instanceof Error ? e.message : "Lista inválida."); }
  }
  const todosSemLink = fila.filter(i => !i.publicado && !linkOficialFila(i.link));
  const pendentesSemLink = chavesLote.length
    ? chavesLote.map(chave => todosSemLink.find(i => chaveProduto(i.url) === chave)).filter((i): i is ItemFila => !!i)
    : todosSemLink.slice(0, 30);
  const retornoLote = extrairLinksLote(linksLote);
  const loteValido = pendentesSemLink.length > 0 && (!chavesLote.length || chavesLote.length === pendentesSemLink.length) && retornoLote.length === pendentesSemLink.length &&
    retornoLote.every(linkOficialFila) && new Set(retornoLote).size === retornoLote.length &&
    !retornoLote.some(link => fila.some(i => i.link.trim() === link));
  async function copiarURLs() {
    try {
      await navigator.clipboard.writeText(pendentesSemLink.map(i => i.url).join("\n"));
      const chaves = pendentesSemLink.map(i => chaveProduto(i.url));
      setChavesLote(chaves);
      setLinksLote("");
      setConfirmadoLote(false);
      try { localStorage.setItem(CHAVE_LOTE, JSON.stringify({ chaves, links: "" })); } catch { /* O lote permanece em memória. */ }
      setAviso("URLs copiadas. Cole no gerador oficial, uma por linha.");
    } catch { setAviso("Não foi possível copiar. Selecione as URLs abaixo manualmente."); }
  }
  async function colarLinks() {
    try {
      const texto = await navigator.clipboard.readText();
      setLinksLote(texto.slice(0, 60000));
      setConfirmadoLote(false);
      if (!extrairLinksLote(texto).length) setAviso("Não encontrei links oficiais meli.la na área de transferência.");
    } catch { setAviso("Use o campo de links abaixo e cole pelo teclado do celular."); }
  }
  function vincularLote() {
    if (!loteValido || !confirmadoLote) return;
    const mapa = new Map(pendentesSemLink.map((i, n) => [chaveProduto(i.url), retornoLote[n]]));
    setFila(prev => prev.map(i => !i.publicado && !linkOficialFila(i.link) && mapa.has(chaveProduto(i.url))
      ? { ...i, link: mapa.get(chaveProduto(i.url))! } : i));
    setSelecionado(chaveProduto(pendentesSemLink[0].url));
    setConferido(false);
    setLinksLote("");
    setConfirmadoLote(false);
    setChavesLote([]);
    setAviso(retornoLote.length + " links vinculados. Confira o produto e o preço antes de compartilhar.");
  }
  const item = fila.find(i => chaveProduto(i.url) === selecionado);
  function editar(patch: Partial<ItemFila>) {
    setFila(prev => prev.map(i => chaveProduto(i.url) === selecionado ? { ...i, ...patch } : i));
    setConferido(false);
    setConferidoEm(0);
    setEntregaAssinatura("");
    setConfirmadoLote(false);
  }
  const mensagem = item ? [
    "*" + item.titulo.replace(/[*_~`]/g, "").trim() + "*",
    item.preco.trim() ? "💰 " + item.preco.trim() : "",
    item.cupom.trim() ? "🏷️ " + item.cupom.trim() : "",
    "Loja: Mercado Livre",
    "Pegar oferta: " + item.link.trim(),
    "",
    "Publicidade / link de afiliado: podemos receber comissão. Preço e disponibilidade sujeitos a alteração."
  ].filter((v, n) => v || n === 5).join("\n") : "";
  const assinaturaItem = item ? JSON.stringify([item.titulo, item.url, item.preco, item.cupom, item.link, item.radarVerificadoEm]) : "";
  const prazo = item ? prazoOferta(item, modoRadar) : 0;
  const consultaAtual = consultaML?.assinatura === assinaturaItem ? consultaML : null;
  const consultaRecente = !!consultaAtual?.consultadoEm && conferenciaDentroDoPrazo(consultaAtual.consultadoEm, prazo, agora);
  async function consultarPrecoML() {
    if (!item || consultandoML) return;
    setConsultandoML(true);
    setConsultaML(null);
    try {
      const r = await fetch("/api/ofertas/validar-ml", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ url: item.url }), signal: AbortSignal.timeout(18000),
      });
      const d = await r.json();
      setConsultaML({ assinatura: assinaturaItem, mensagem: d.mensagem || d.erro || "Consulta não concluída.", estado: d.estado,
        preco: r.ok && d.estado === "consultado" && typeof d.preco === "number" && Number.isFinite(d.preco) ? d.preco : undefined,
        consultadoEm: r.ok && d.estado === "consultado" ? d.consultadoEm : undefined, estoque: d.estoque });
    } catch { setConsultaML({ assinatura: assinaturaItem, mensagem: "Não foi possível consultar o preço. Não considere o preço anterior confirmado." }); }
    finally { setConsultandoML(false); }
  }
  const dadosConferidos = conferido && conferidoAssinatura === assinaturaItem;
  const conferenciaValida = dadosConferidos && conferenciaDentroDoPrazo(conferidoEm, prazo, agora);
  const segundosRestantes = conferenciaValida ? Math.ceil((conferidoEm + prazo - agora) / 1000) : 0;
  const dadosValidos = !!item && !item.publicado && !!item.titulo.trim() && !!item.preco.trim() && linkOficialFila(item.link) && !/https?:\/\/|www\.|meli\.la\//i.test([item.titulo, item.preco, item.cupom].join(" "));
  const registroCupom = item?.cupom.trim() ? cupomRegistrado(item.cupom, cuponsRadar) : undefined;
  const bloqueioCupom = cupomBloqueado(registroCupom, agora);
  const divergenciaML = consultaAtual?.estado === "inativo" ||
    (!!consultaAtual?.consultadoEm && consultaAtual.preco !== undefined &&
      item !== undefined && centavosRadar(item.preco) !== Math.round(consultaAtual.preco * 100));
  const podeCompartilhar = dadosValidos && conferenciaValida && !bloqueioCupom && !divergenciaML;
  const podeEntregarAgora = () => dadosValidos && dadosConferidos && !divergenciaML && !cupomBloqueado(registroCupom, Date.now()) && conferenciaDentroDoPrazo(conferidoEm, prazo, Date.now());
  const podeRegistrarPublicacao = dadosValidos && (entregaAssinatura === assinaturaItem || conferenciaValida);
  const desatualizadas = fila.filter(i => !i.publicado && !conferenciaDentroDoPrazo(Date.parse(i.radarUltimaLeituraEm || i.radarVerificadoEm || ""), prazoOferta(i, modoRadar), agora)).length;
  async function copiar() {
    if (!podeEntregarAgora()) { setAviso("A conferência venceu. Verifique a oferta novamente."); return; }
    try {
      await navigator.clipboard.writeText(mensagem);
      setEntregaAssinatura(assinaturaItem);
      setAviso("Mensagem copiada. Cole no seu canal do WhatsApp.");
    } catch { setAviso("Não foi possível copiar. Selecione o texto da prévia."); }
  }
  async function compartilhar() {
    if (!podeEntregarAgora()) { setAviso("A conferência venceu. Verifique a oferta novamente."); return; }
    if (typeof navigator.share !== "function") { await copiar(); return; }
    try { await navigator.share({ text: mensagem }); setEntregaAssinatura(assinaturaItem); setAviso("Confirme no WhatsApp. Marque como publicado só depois de conferir o canal."); }
    catch (e) { if (!(e instanceof Error && e.name === "AbortError")) setAviso("Compartilhamento indisponível. Use Copiar mensagem."); }
  }
  async function enviarTeste() {
    const canal = canaisTeste.find(c => c.id === canalTeste);
    if (!item || !canal || enviandoTeste || !podeEntregarAgora()) { setResultadoTeste("Confira novamente a oferta e selecione o canal privado."); return; }
    if (!window.confirm("Enviar somente ao canal de teste " + canal.nome + "? Nenhuma publicação no WhatsApp será registrada.")) return;
    if (!podeEntregarAgora()) { setResultadoTeste("Conferência vencida. Confira novamente."); return; }
    setEnviandoTeste(true);
    setResultadoTeste("Verificando canal privado e enviando...");
    try {
      const r = await fetch("/api/conexoes/telegram-oferta-teste", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmado: true, conexaoId: canal.id, destino: canal.destino,
          oferta: { titulo: item.titulo, preco: item.preco, cupom: item.cupom, link: item.link, conferidoEm, modo: modoRadar } }),
      });
      const d = await r.json();
      setResultadoTeste(r.ok && d.ok ? "Teste enviado a " + d.canal.titulo + ". A oferta continua pendente na fila." :
        d.erro || "Envio não confirmado. Confira o Telegram antes de repetir.");
    } catch { setResultadoTeste("Envio não confirmado. Confira o Telegram antes de repetir."); }
    finally { setEnviandoTeste(false); }
  }
  const publicados = fila.filter(i => i.publicado).length;
  const btn = "inline-flex min-h-10 items-center justify-center gap-2 rounded-[10px] border border-linha-forte px-3 py-2 text-sm font-semibold text-tinta disabled:opacity-40";
  return (
    <Gaveta aberta={aberta} aoFechar={aoFechar} sobrelinha="OFERTA NA MÃO" titulo="Fila WhatsApp"
      subtitulo="Importe ofertas e vincule seus links oficiais em lote. Revise e compartilhe cada mensagem. Nenhuma publicação automática.">
      <div className="space-y-4">
        <div className="space-y-2 rounded-[12px] border border-linha p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm">Radar de ofertas</h3>
            <button type="button" disabled={buscandoRadar || !pronta} onClick={() => setRadarRefresh(n => n + 1)} className={btn}><RefreshCw className={`h-4 w-4 ${buscandoRadar ? "animate-spin" : ""}`} /> {buscandoRadar ? "Consultando" : "Atualizar"}</button>
          </div>
          <p role="status" className="text-xs text-tinta-3">{radarStatus}</p>
          <p role="status" className="text-xs text-tinta-3">{catalogoStatus}</p>
          <p className="text-xs text-tinta-3">Uma fila: catálogo do coletor original a cada 20 s e feed do GitHub a cada 2 min. Nenhuma dessas leituras comprova estoque ou preço ao vivo. A publicação continua manual.</p>
          <label className="block text-xs font-semibold">Modo de validade<select className="campo mt-1" value={modoRadar} onChange={e => { setModoRadar(e.target.value as ModoRadar); setConferido(false); setConferidoEm(0); }}><option value="normal">Normal · 10 min / cupom 2 min / relâmpago 1 min</option><option value="evento">Evento especial · 30 segundos</option></select></label>
          {desatualizadas > 0 && <p className="text-xs text-alerta">{desatualizadas} oferta(s) pendente(s) sem leitura recente do Radar. Verifique no anúncio antes de compartilhar.</p>}
          {fila.length >= 300 && <p className="text-xs text-alerta">Fila no limite de 300 produtos; remova itens antigos para receber novidades.</p>}
        </div>
        <details className="rounded-[12px] border border-linha p-3">
          <summary className="cursor-pointer text-sm font-semibold">Ofertas da Central oficial · ganhos extras e exclusivos</summary>
          <p className="mt-2 text-xs text-tinta-3">Cole o conteúdo compartilhado pela Central de Afiliados, mantendo seus links oficiais. Vários links puros podem ser colados de uma vez; para mensagens completas, separe cada produto com uma linha contendo ---.</p>
          <a href="https://www.mercadolivre.com.br/afiliados" target="_blank" rel="noopener noreferrer" className={btn + " mt-2 w-full"}><ExternalLink className="h-4 w-4" /> Abrir Central de Afiliados</a>
          <textarea aria-label="Conteúdo copiado do painel oficial" className="campo mt-2 resize-y" rows={5} value={textoPainel} onChange={e => { setTextoPainel(e.target.value.slice(0, 60000)); setLinksPainelConfirmados(false); }} placeholder={"Produto: nome do produto\nPor R$...\nGanhos extras: ...%\nCupom: ...\nhttps://meli.la/..."} />
          <label className="mt-2 flex items-start gap-2 text-xs"><input type="checkbox" checked={linksPainelConfirmados} onChange={e => setLinksPainelConfirmados(e.target.checked)} /> Estes links foram gerados na minha conta; conferirei os dados e as condições antes de compartilhar.</label>
          <button type="button" disabled={!pronta || !linksPainelConfirmados || !textoPainel.trim()} onClick={importarPainel} className={btn + " mt-2 w-full"}>Adicionar à mesma fila</button>
          <p className="mt-2 text-xs text-tinta-3">O programa não oferece API de afiliados documentada. Esta entrada é feita pelo operador, não por acesso à conta. Os ganhos registrados ficam só no painel. Sem URL direta, a identificação é pelo link curto e não garante deduplicação entre links de um mesmo anúncio.</p>
        </details>
        <details className="rounded-[12px] border border-linha p-3">
          <summary className="cursor-pointer text-sm font-semibold">Importação manual (opcional)</summary>
          <label className="sr-only" htmlFor="lote-fila">Importar JSON do Radar</label>
          <textarea id="lote-fila" className="campo mt-2 resize-y" rows={3} value={lote} onChange={e => { setLote(e.target.value); setConfirmarImportados(false); }} placeholder='Cole o JSON do Radar: [{"titulo":"...","url":"https://www.mercadolivre.com.br/...","preco":"R$ ...","cupom":""}]' />
          {/"link"\s*:/.test(lote) && <label className="mt-2 flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmarImportados} onChange={e => setConfirmarImportados(e.target.checked)} /> Confirmei que os links meli.la do JSON foram gerados na minha conta e correspondem a cada produto.</label>}
          <button type="button" disabled={!pronta || !lote.trim()} onClick={importar} className={btn + " mt-2 w-full"}>Importar ofertas</button>
          <p className="mt-2 text-xs text-tinta-3">Fila salva apenas neste navegador. Não apague os dados do site se quiser mantê-la.</p>
        </details>
        {chavesLote.length > 0 && chavesLote.length !== pendentesSemLink.length && <div className="rounded-[12px] border border-linha p-3 space-y-2"><p className="text-xs text-alerta">O lote salvo mudou. Cancele-o e copie o novo lote para não vincular links ao produto errado.</p><button type="button" className={btn + " w-full"} onClick={() => { setChavesLote([]); setLinksLote(""); setConfirmadoLote(false); }}>Cancelar lote salvo</button></div>}
        {pendentesSemLink.length > 0 && (
          <div className="space-y-2 rounded-[12px] border border-linha p-3">
            <h3 className="font-semibold text-sm">Gerar links em lote · {pendentesSemLink.length} produtos</h3>
            {chavesLote.length > 0 && <><p className="text-xs text-tinta-3">Lote fixado na ordem copiada; novidades ficam para o próximo.</p><button type="button" onClick={() => { setChavesLote([]); setLinksLote(""); setConfirmadoLote(false); }} className={btn + " w-full"}>Cancelar lote atual</button></>}
            <button type="button" onClick={copiarURLs} className={btn + " w-full"}><Copy className="h-4 w-4" /> Copiar URLs dos produtos</button>
            <details className="text-xs"><summary>Ver URLs na ordem de envio</summary><textarea readOnly rows={3} className="campo mt-1" value={pendentesSemLink.map(i => i.url).join("\n")} /></details>
            <a href="https://www.mercadolivre.com.br/afiliados/linkbuilder" target="_blank" rel="noopener noreferrer" className={btn + " w-full"}><ExternalLink className="h-4 w-4" /> Abrir gerador oficial do Mercado Livre</a>
            <label htmlFor="retorno-links" className="block text-xs">Cole a lista retornada pelo gerador, mesmo com títulos e outros textos. Os links oficiais serão extraídos na ordem em que aparecem.</label>
            <button type="button" onClick={colarLinks} className={btn + " w-full"}><Copy className="h-4 w-4" /> Colar links da área de transferência</button>
            <textarea id="retorno-links" className="campo resize-y" rows={3} value={linksLote} onChange={e => { setLinksLote(e.target.value.slice(0, 60000)); setConfirmadoLote(false); }} placeholder="https://meli.la/..." />
            {linksLote.trim() && !loteValido && <p className="text-xs text-alerta">São necessários {pendentesSemLink.length} links meli.la válidos, distintos e ainda não usados. Recebidos: {retornoLote.length}.</p>}
            {loteValido && <>
              <ol className="space-y-2 text-xs">{pendentesSemLink.map((i, n) => <li key={chaveProduto(i.url)} className="break-words"><strong>{n + 1}. {i.titulo}</strong><br /><a className="underline" href={retornoLote[n]} target="_blank" rel="noopener noreferrer">{retornoLote[n]}</a></li>)}</ol>
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmadoLote} onChange={e => setConfirmadoLote(e.target.checked)} /> Conferi que cada link corresponde ao produto indicado e foi gerado na minha conta.</label>
              <button type="button" disabled={!confirmadoLote} onClick={vincularLote} className={btn + " w-full bg-acao text-acao-texto"}>Vincular {retornoLote.length} links</button>
            </>}
          </div>
        )}
        {aviso && <p role="status" className="rounded-[10px] border border-linha p-3 text-sm">{aviso}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">{fila.length - publicados} pendentes · {publicados} publicadas</span>
          <label className="text-xs flex items-center gap-1"><input type="checkbox" checked={mostrarPublicados} onChange={e => setMostrarPublicados(e.target.checked)} /> Ver publicadas</label>
        </div>
        <label className="block text-sm font-semibold">Escolha a oferta
          <select className="campo mt-1" value={selecionado} onChange={e => { setSelecionado(e.target.value); setConferido(false); setConferidoEm(0); setEntregaAssinatura(""); setAviso(""); }}>
            <option value="">Selecione um produto</option>
            {fila.filter(i => mostrarPublicados || !i.publicado || chaveProduto(i.url) === selecionado).map(i => (
              <option key={chaveProduto(i.url)} value={chaveProduto(i.url)}>{i.publicado ? "✓ " : ""}{i.titulo || "Identificar produto"}{i.preco ? " · " + i.preco : ""}{i.painelTipoGanho === "extra" && Number.isFinite(i.painelGanhoPct) ? " · Ganhos extras " + i.painelGanhoPct + "%" : ""}</option>
            ))}
          </select>
        </label>
        {item && (
          <div className="space-y-3 rounded-[12px] border border-linha bg-superficie p-3">
            <a href={item.url} target="_blank" rel="noopener noreferrer" className={btn + " w-full"}><ExternalLink className="h-4 w-4" /> {urlProdutoML(item.url) ? "Abrir anúncio no Mercado Livre" : "Abrir link oficial"}</a>
            {item.painelImportadoEm && <div className="rounded-[10px] border border-linha p-2 space-y-1 text-xs">
              <strong>Central de Afiliados · dados importados pelo operador</strong>
              <p>Importação: {horaRadar(Date.parse(item.painelImportadoEm), true)}. Não é confirmação de disponibilidade.</p>
              {Number.isFinite(item.painelGanhoPct) && <p>{item.painelTipoGanho === "extra" ? "Ganhos extras exibidos" : "Ganhos exibidos"}: {item.painelGanhoPct}%. Confira a campanha vigente.</p>}
              {item.painelPreco && <p>Preço informado na Central: {item.painelPreco}</p>}
              {item.painelCupom && <p className="whitespace-pre-wrap">Condições informadas: {item.painelCupom}</p>}
              {!urlProdutoML(item.url) && <p className="text-alerta">Somente link curto: confirme o anúncio e a variante. Se possível, importe também a URL direta para deduplicar com o Radar.</p>}
            </div>}
            {item.radarVerificadoEm && Number.isFinite(Date.parse(item.radarVerificadoEm)) && <p className="text-xs text-alerta">{item.radarOrigem === "catalogo" ? "Data de origem no catálogo (não é verificação do anúncio): " : "Preço informado pelo Radar em "}{new Date(item.radarVerificadoEm).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}. Confira antes de publicar.</p>}
            <p className="text-xs text-tinta-3">{linkOficialFila(item.link) ? "Link oficial já vinculado. Confira preço, produto e disponibilidade." : "Confira o preço e gere o link de afiliado pelo Mercado Livre. Cole o endereço curto, sem modificar."}</p>
            {item.radarReaberta && !item.publicado && <p className="text-xs text-alerta">Oportunidade revisitada: houve indicação de preço menor ou novo cupom. Confira as condições atuais antes de compartilhar novamente.</p>}
            <label className="block text-sm">Produto<input className="campo mt-1" value={item.titulo} disabled={item.publicado} onChange={e => editar({ titulo: e.target.value })} /></label>
            <label className="block text-sm">Preço conferido<input className="campo mt-1" value={item.preco} disabled={item.publicado} onChange={e => editar({ preco: e.target.value })} placeholder="R$ ... (confira no anúncio)" /></label>
            {!item.publicado && <div className="rounded-[10px] border border-linha p-2 space-y-2 text-xs">
              <strong>Validação na API oficial do Mercado Livre</strong>
              <button type="button" disabled={consultandoML} onClick={consultarPrecoML} className={btn + " w-full"}>{consultandoML ? "Consultando..." : "Consultar preço agora"}</button>
              {consultaAtual && <div role="status" className="space-y-1">
                <p>{consultaAtual.mensagem}</p>
                {consultaAtual.estado === "inativo" && <p className="text-erro">Envio bloqueado para esta revisão do anúncio.</p>}
                {consultaAtual.preco !== undefined && <>
                  <p className="font-semibold">Preço retornado: {brl(consultaAtual.preco)} · {consultaAtual.consultadoEm ? horaRadar(consultaAtual.consultadoEm, true) : ""}</p>
                  <p>{consultaAtual.estoque === "indicado" ? "Indicação de estoque na API; não garante disponibilidade no carrinho." : "Estoque não confirmado."}</p>
                  {!consultaRecente && <p className="text-alerta">Consulta vencida. Consulte novamente.</p>}
                  {consultaRecente && centavosRadar(item.preco) !== Math.round(consultaAtual.preco * 100) && <div className="space-y-1"><p className="text-alerta">O preço informado na fila é diferente do retornado. Corrija antes de publicar.</p><button type="button" className={btn + " w-full"} onClick={() => editar({ preco: brl(consultaAtual.preco!) })}>Usar preço retornado</button></div>}
                </>}
              </div>}
              <p className="text-tinta-3">A consulta não publica nem confirma o cupom ou a titularidade do link.</p>
            </div>}
            <label className="block text-sm">Cupom e condições<textarea className="campo mt-1" rows={2} value={item.cupom} disabled={item.publicado} onChange={e => editar({ cupom: e.target.value })} placeholder="Opcional; inclua condições e limite, sem outros links" /></label>
            {item.cupom.trim() && <div className="rounded-[10px] border border-linha p-2 text-xs space-y-1">
              <strong>Condições do cupom</strong>
              {registroCupom ? <>
                <p className={bloqueioCupom ? "text-erro" : "text-tinta-2"}>{registroCupom.codigo} · {bloqueioCupom ? "Expirado no cadastro. Retire o cupom ou revise o cadastro antes de compartilhar." : "Encontrado no cadastro; elegibilidade ainda não confirmada."}</p>
                {registroCupom.validade && <p>Validade informada: {registroCupom.validade}</p>}
                {Number.isFinite(registroCupom.valor_minimo) && registroCupom.valor_minimo > 0 && <p>Compra mínima informada: {brl(registroCupom.valor_minimo)}. Confira no carrinho.</p>}
                {registroCupom.descricao && <p className="break-words">{registroCupom.descricao}</p>}
              </> : <p className="text-alerta">{cuponsDisponiveis ? "Cupom não localizado no cadastro. Confirme código, mínimo, teto e elegibilidade." : "Cadastro de cupons indisponível. Confira todas as condições no Mercado Livre."}</p>}
            </div>}
            <label className="block text-sm">Seu link oficial<input className="campo mt-1" type="url" value={item.link} disabled={item.publicado || !urlProdutoML(item.url)} onChange={e => editar({ link: e.target.value })} placeholder="https://meli.la/..." /></label>
            {!item.publicado && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={conferenciaValida} onChange={e => { const n = Date.now(); setAgora(n); setConferido(e.target.checked); setConferidoEm(e.target.checked ? n : 0); setConferidoAssinatura(e.target.checked ? assinaturaItem : ""); }} /> Conferi preço, validade do cupom, disponibilidade e correspondência do link oficial na minha conta. </label>}
            {!item.publicado && <p role="status" className={conferenciaValida ? "text-xs text-tinta-2" : "text-xs text-alerta"}>{conferenciaValida ? "Conferência válida por mais " + segundosRestantes + " s. Consulte novamente se houver alteração." : dadosConferidos ? "Conferência vencida. Confira novamente para liberar o envio." : "A oferta precisa de conferência atual antes do envio."}</p>}
            {linkOficialFila(item.link) && <pre className="whitespace-pre-wrap break-words rounded-[10px] border border-linha p-3 text-xs">{mensagem}</pre>}
            {!item.publicado && (
              <>
                <button type="button" disabled={!podeCompartilhar} onClick={compartilhar} className={btn + " w-full bg-acao text-acao-texto"}><Share2 className="h-4 w-4" /> Compartilhar no WhatsApp</button>
                <button type="button" disabled={!podeCompartilhar} onClick={copiar} className={btn + " w-full"}><Copy className="h-4 w-4" /> Copiar mensagem</button>
                <div className="space-y-2 rounded-[12px] border border-linha p-3">
                  <h3 className="font-semibold text-sm">Telegram — teste privado</h3>
                  <p className="text-xs text-tinta-3">Usa sua conexão salva. Não marca a oferta como publicada nem liga a automação.</p>
                  <label className="block text-xs">Canal de teste
                    <select className="campo mt-1" value={canalTeste} onChange={e => { setCanalTeste(e.target.value); setResultadoTeste(""); }} disabled={enviandoTeste}>
                      <option value="">Selecione um canal Telegram</option>
                      {canaisTeste.map(c => <option key={c.id} value={c.id}>{c.nome} ({c.destino})</option>)}
                    </select>
                  </label>
                  <button type="button" disabled={!podeCompartilhar || !canalTeste || enviandoTeste} onClick={enviarTeste} className={btn + " w-full"}>{enviandoTeste ? "Enviando..." : "Enviar produto ao Telegram de teste"}</button>
                  {resultadoTeste && <p role="status" className="text-xs break-words">{resultadoTeste}</p>}
                </div>
                <a href={CANAL_OFERTAS} target="_blank" rel="noopener noreferrer" className={btn + " w-full"}><ExternalLink className="h-4 w-4" /> Abrir canal Oferta Na Mão</a>
                <button type="button" disabled={!podeRegistrarPublicacao} onClick={() => {
                  if (!podeRegistrarPublicacao) return;
                  const proximo = fila.find(i => !i.publicado && chaveProduto(i.url) !== selecionado);
                  editar({ publicado: true, radarReaberta: false }); setSelecionado(proximo ? chaveProduto(proximo.url) : "");
                  setEntregaAssinatura("");
                  setAviso("Marcada como publicada por você.");
                }} className={btn + " w-full"}><Check className="h-4 w-4" /> Já publiquei — próxima oferta</button>
              </>
            )}
            <button type="button" onClick={() => { if (window.confirm("Remover esta oferta da fila?")) { setFila(prev => prev.filter(i => chaveProduto(i.url) !== selecionado)); setSelecionado(""); setConferido(false); setConfirmadoLote(false); setLinksLote(""); setChavesLote([]); } }} className={btn + " w-full text-erro"}>Remover da fila</button>
          </div>
        )}
      </div>
    </Gaveta>
  );
}
