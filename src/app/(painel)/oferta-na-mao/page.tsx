import { getDb, type Oferta } from "@/lib/db";
import { PageHeader } from "@/components/ui/page-header";
import { CanalAssistente } from "./canal-assistente";

export const dynamic = "force-dynamic";

export default function OfertaNaMaoPage() {
  const rows = getDb().prepare(
    "SELECT id, titulo, preco, url_original, criado_em FROM ofertas WHERE loja = 'mercadolivre' AND exemplo = 0 AND status IN ('nova', 'aprovada') ORDER BY criado_em DESC LIMIT 100"
  ).all() as unknown as Pick<Oferta, "id" | "titulo" | "preco" | "url_original" | "criado_em">[];
  const itens = rows.flatMap((o) => {
    try {
      const u = new URL(o.url_original);
      if (u.protocol !== "https:" || u.username || u.password || u.port ||
        !["mercadolivre.com.br", "www.mercadolivre.com.br", "produto.mercadolivre.com.br"].includes(u.hostname) ||
        !/\/(?:p\/MLB\d+(?:\/|$)|MLB-\d+(?:[-/]|$))/i.test(u.pathname)) return [];
      return [{ id: o.id, titulo: o.titulo, preco: Number.isFinite(o.preco) ? o.preco : 0, url: o.url_original }];
    } catch { return []; }
  });
  return (
    <div className="space-y-6 pb-8">
      <PageHeader sobrelinha="OPERAÇÃO" titulo="Oferta na Mão" subtitulo="Selecione ofertas do catálogo, gere seus links oficiais e organize as publicações no canal." />
      <CanalAssistente itens={itens} />
    </div>
  );
}
