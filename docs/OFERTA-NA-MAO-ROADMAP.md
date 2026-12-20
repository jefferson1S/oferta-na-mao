# Oferta na Mão — radar único

## Objetivo

Aproveitar o código existente e operar com baixo custo, sem um segundo radar e sem agendar produtos para publicar depois. As ofertas de giro convivem com ofertas excepcionais e campanhas.

## Critérios de entrega

1. **Inventário e integração:** reutilizar coletores e dependências licenciadas. Aceitar somente fontes e APIs permitidas; identificar fonte, ID do anúncio e variante. Separar horário de consulta do feed de horário de verificação de cada oferta.
2. **Captação:** rodadas contínuas, alvo de 20 segundos apenas quando os limites da fonte permitirem, com backoff e registro de falhas. Investigar fonte oficial para oportunidades exclusivas e ganhos extras; não supor que a API de catálogo dê acesso ao painel de afiliados.
3. **Cupons:** cruzar oferta e cupom mediante elegibilidade comprovada, valor mínimo, teto, validade, estoque e condições; caso contrário, sinalizar como não confirmado. Reavaliar ofertas quando aparecer novo cupom.
4. **Validade:** prazo operacional de revalidação de 10 min normal, 2 min com cupom, 1 min relâmpago, 30 s evento especial. Não confundir TTL com garantia do lojista. Antes de enviar, confirmar preço, variante, disponibilidade e aplicabilidade do cupom. Falhar fechado quando não for possível confirmar.
5. **Fila:** deduplicar pendentes e publicadas; permitir nova publicação apenas diante de melhoria material e validada. Preservar histórico e vínculos. Não transformar ausência de um item em uma lista parcial em confirmação de indisponibilidade.
6. **Links:** investigar geração automatizada autorizada pelo Mercado Livre; não presumir que inserir parâmetros de tag equivalha a link oficial. Mensagem com divulgação do vínculo de afiliado.
7. **Envio:** investigar automação autorizada de canais WhatsApp. Testar inicialmente sem enviar; publicar somente após validação e conforme regras oficiais. Intervalo mínimo pretendido de 2 min no modo normal (07–23h) e 20 s em eventos quando permitido. Não enviar só porque passou o intervalo. Limites, pausa, registro de envio e prevenção de duplicatas.
8. **Infraestrutura:** testar execução contínua de custo zero, persistência e recuperação; Actions para validações do código, não presumir hospedagem permanente.
9. **Métricas:** acompanhar cliques, vendas e comissões com dados de fontes autorizadas.

## Estado inicial

- Fila existente: importação de feed público, geração oficial de links em lote, compartilhamento manual.
- Commit 575fdac768055f42e5ef6fd30f83749120a3ad28: confirmação manual com vencimento, modo evento, aviso de dados antigos e bloqueio de compartilhamento sem confirmação recente.
- O clique em Atualizar apenas consulta o feed; não é nova pesquisa nem confirma estoque/preço.
- O prazo de conferência começa quando o operador declara ter acabado de conferir a oferta. Não representa auditoria independente. Não há envio automático habilitado.
- Próxima implementação: normalizar metadados de validade/cupom por oferta e inventariar coletores autorizados, mantendo a mesma fila.

Todas as mudanças ficam na branch de teste até aprovação explícita para integrar à main.
