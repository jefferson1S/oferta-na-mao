"use client";

import { useRef, useState } from "react";

type Item = { id: string; titulo: string; preco: number; url: string };

export function CanalAssistente({ itens }: { itens: Item[] }) {
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [pronto, setPronto] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const escolhidos = itens.filter((o) => selecionados.includes(o.id));
  function carregar() {
    if (!pronto || !escolhidos.length) return;
    frame.current?.contentWindow?.postMessage(
      { tipo: "oferta-na-mao:catalogo", itens: escolhidos },
      window.location.origin
    );
    frame.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <>
      <section className="caixa space-y-3 p-4 sm:p-6">
        <h2 className="text-lg font-bold text-tinta">Ofertas do catálogo</h2>
        <p className="text-sm text-tinta-3">Preços capturados anteriormente; confirme os valores e a disponibilidade antes de publicar. Nenhum envio é automático nesta tela.</p>
        {itens.length === 0 ? (
          <p className="text-sm text-tinta-3">Nenhuma oferta elegível. Você também pode colar os endereços diretamente no assistente abaixo.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn-secundario" onClick={() => setSelecionados(itens.map((o) => o.id))}>Selecionar todas</button>
              <button type="button" className="btn-secundario" onClick={() => setSelecionados([])}>Limpar seleção</button>
              <span className="text-sm text-tinta-3">{escolhidos.length} selecionadas</span>
            </div>
            <div className="max-h-[360px] divide-y divide-linha overflow-y-auto">
              {itens.map((o) => (
                <label key={o.id} className="flex items-center gap-3 py-3 text-sm">
                  <input type="checkbox" checked={selecionados.includes(o.id)} onChange={(e) => {
                    const marcado = e.target.checked;
                    setSelecionados((s) => marcado ? [...s, o.id] : s.filter((id) => id !== o.id));
                  }} />
                  <span className="min-w-0 flex-1 break-words text-tinta">{o.titulo}</span>
                  <span className="shrink-0 text-tinta-3">{o.preco > 0 ? o.preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "Sem preço"}</span>
                </label>
              ))}
            </div>
            <button type="button" className="btn-secundario disabled:opacity-50" disabled={!pronto || !escolhidos.length} onClick={carregar}>Carregar selecionadas no assistente</button>
          </>
        )}
      </section>
      <iframe ref={frame} title="Assistente de links e fila do WhatsApp" src="/oferta-na-mao-lote.html" onLoad={() => setPronto(true)} allow="clipboard-write" className="h-[76vh] min-h-[480px] w-full rounded-xl border border-linha bg-white" />
      <p className="text-xs text-tinta-3">A fila deste assistente é armazenada no navegador e não é sincronizada com a esteira original nem com outros dispositivos.</p>
    </>
  );
}
