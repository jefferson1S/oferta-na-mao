"use client";

import { useRef, useState } from "react";
import { Chave } from "@/components/ui/chave";
import { formatarMensagemOferta } from "@/lib/mensagem-oferta";
import { legendaOferta, svgOferta } from "@/lib/card-oferta";

interface Props {
  marcaNome: string;
  templateInicial: string;
  /** Previa com as cores do Telegram. */
  telegram?: boolean;
  salvar: (texto: string) => Promise<unknown>;
}

const VARIAVEIS: Array<{ chave: string; label: string; exemplo: string }> = [
  { chave: "{{titulo}}", label: "Título", exemplo: "Fone JBL Tune 520BT Bluetooth" },
  { chave: "{{loja}}", label: "Loja", exemplo: "Amazon" },
  { chave: "{{bloco_preco}}", label: "Preço completo", exemplo: "De ~R$ 299,00~ por *R$ 179,90* (-40%)" },
  { chave: "{{preco}}", label: "Preço atual", exemplo: "R$ 179,90" },
  { chave: "{{preco_antigo}}", label: "Preço antigo", exemplo: "R$ 299,00" },
  { chave: "{{desconto}}", label: "Desconto", exemplo: "40%" },
  { chave: "{{economia}}", label: "Economia", exemplo: "R$ 119,10" },
  { chave: "{{parcelas}}", label: "Parcelas", exemplo: "10x de R$ 17,99 sem juros" },
  { chave: "{{bloco_cupom}}", label: "Cupom completo", exemplo: "🏷️ Cupom: `JBL15`" },
  { chave: "{{cupom}}", label: "Código do cupom", exemplo: "JBL15" },
  { chave: "{{link}}", label: "Link", exemplo: "https://amzn.to/pega-oferta" },
  { chave: "{{marca}}", label: "Sua marca", exemplo: "Pega Oferta" },
  { chave: "{{vitrine}}", label: "Sua vitrine", exemplo: "https://seusite.com/vitrine" },
];

const PRESETS: Array<{ nome: string; texto: string }> = [
  {
    nome: "Padrão",
    texto: `🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n🏪 Loja: {{loja}}\n\n🛒 *Compre aqui:* {{link}}`,
  },
  {
    nome: "Relâmpago",
    texto: `🚨 *BAIXOU MUITO na {{loja}}!*\n\n*{{titulo}}*\n\n💸 De ~{{preco_antigo}}~ por *{{preco}}* ({{desconto}} OFF)\n✨ Você economiza *{{economia}}*\n{{bloco_cupom}}\n\n👉 Garanta antes que acabe:\n{{link}}`,
  },
  {
    nome: "Curta",
    texto: `*{{titulo}}*\n{{bloco_preco}}\n{{bloco_cupom}}\n{{link}}`,
  },
  {
    nome: "Com parcelas",
    texto: `⚡ *{{titulo}}*\n\n💰 {{bloco_preco}}\n💳 {{parcelas}}\n{{bloco_cupom}}\n🏪 {{loja}}\n\n🔗 *Link oficial:* {{link}}\n\n_{{marca}}_`,
  },
];

function formatarLinhaWhatsApp(linha: string) {
  const partes = linha.split(/(\*[^*]+\*|~[^~]+~|`[^`]+`|_[^_]+_)/g);
  return partes.map((p, idx) => {
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
      return <strong key={idx}>{p.slice(1, -1)}</strong>;
    }
    if (p.startsWith("~") && p.endsWith("~") && p.length > 2) {
      return (
        <span key={idx} className="line-through opacity-65">
          {p.slice(1, -1)}
        </span>
      );
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return (
        <code key={idx} className="rounded bg-black/10 px-1 py-0.5 font-mono text-[13px] font-bold">
          {p.slice(1, -1)}
        </code>
      );
    }
    if (p.startsWith("_") && p.endsWith("_") && p.length > 2) {
      return <em key={idx}>{p.slice(1, -1)}</em>;
    }
    return <span key={idx}>{p}</span>;
  });
}

export function EditorMensagemOferta({
  marcaNome,
  templateInicial,
  telegram,
  salvar,
}: Props) {
  const [template, setTemplate] = useState(templateInicial || PRESETS[0].texto);
  const [comCupom, setComCupom] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function inserirVariavel(chave: string) {
    const el = textareaRef.current;
    if (!el) {
      setTemplate((t) => `${t}${t.endsWith(" ") || !t ? "" : " "}${chave}`);
      return;
    }
    const inicio = el.selectionStart ?? template.length;
    const fim = el.selectionEnd ?? template.length;
    const novo = template.slice(0, inicio) + chave + template.slice(fim);
    setTemplate(novo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(inicio + chave.length, inicio + chave.length);
    });
  }

  async function guardar() {
    setSalvando(true);
    try {
      await salvar(template);
    } finally {
      setSalvando(false);
    }
  }

  const exemplo = {
    titulo: "Fone JBL Tune 520BT Bluetooth 57h",
    loja: "amazon",
    preco: 179.90,
    preco_antigo: 299,
    desconto_pct: 40,
    cupom: comCupom ? "JBL15" : "",
    url_afiliado: "https://amzn.to/pega-oferta",
    imagem_url: "",
  };
  const previewTexto = comCupom ? formatarMensagemOferta(exemplo, template) : legendaOferta(exemplo, template);

  return (
    <div className="editor">
      <div>
        <div role="radiogroup" aria-label="Modelo pronto" className="troca">
          {PRESETS.map((p) => (
            <button key={p.nome} type="button" role="radio" aria-checked={template === p.texto} onClick={() => setTemplate(p.texto)}>
              {p.nome}
            </button>
          ))}
        </div>
        <textarea ref={textareaRef} rows={11} value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="Modelo da mensagem" className="campo" />
        <p className="dica">Clique para pôr no texto</p>
        <div className="editor-pecas">
          {VARIAVEIS.map((v) => (
            <button key={v.chave} type="button" onClick={() => inserirVariavel(v.chave)} title={v.exemplo}>
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className={`editor-zap ${telegram ? "is-telegram" : ""}`}>
          <div>
            {comCupom ? <span>Foto do produto</span> : (
              <img alt="Exemplo de oferta com fone ilustrativo" width={1080} height={1350}
                style={{ width: "100%", height: "auto", marginBottom: 8, borderRadius: 8 }}
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOferta(exemplo, marcaNome))}`} />
            )}
            {previewTexto.split("\n").map((l, i) => (
              <p key={i} className={l === "" ? "h-2.5" : undefined}>
                {formatarLinhaWhatsApp(l)}
              </p>
            ))}
          </div>
        </div>
        <div className="editor-fim">
          <span>Ver com cupom</span>
          <Chave ligada={comCupom} rotulo="Ver com cupom" onClick={() => setComCupom(!comCupom)} />
          <button type="button" onClick={guardar} disabled={salvando} className="fn-bot is-forte">
            {salvando ? "Salvando" : "Salvar mensagem"}
          </button>
        </div>
      </div>
    </div>
  );
}
