# Oferta na Mão — preparação do MVP

Data: 20/12/2026. Base: Pega Oferta v1.4.1, licença MIT. Orçamento de software: R$ 0. Manter créditos e licença originais. Não modificar a main antes dos testes.

## Estado atual
- Canal WhatsApp criado e cadastrado no perfil de afiliado; prévia de link testada manualmente.
- Radar de ofertas externo já configurado. Importação futura pela API local, sem expor a porta 3000 à internet.
- Código original disponível no fork.

## Revisão estática inicial
- `instalar.bat` instala dependências npm e inicia painel, coletor e serviço WhatsApp. Não executado nem auditado integralmente.
- `package.json`: Node >=22.5; testes exigem >=22.6 conforme README. Preferir versão LTS compatível.
- `servicos/whatsapp/package.json`: Baileys 7.0.0-rc.2, biblioteca não oficial; risco de restrição da conta conforme TERMOS.md.
- `servicos/whatsapp/src/index.ts`: descoberta de destinos via groupFetchAllParticipating; suporte ao canal WhatsApp não demonstrado. Não assumir que grupo e canal são equivalentes.
- README descreve conversão por matt_word/matt_tool. Não há garantia de atribuição ou autorização do programa. Preferir links oficiais gerados pelo usuário até confirmação.
- Fontes de terceiros devem permanecer desligadas até verificar autorização. Não espelhar conteúdo sem permissão.

## Primeiro teste no Windows
1. Clonar o fork pelo GitHub Desktop. Instalar Node LTS compatível.
2. Revisar lockfiles, dependências e scripts de instalação antes de executá-los; não conectar contas reais.
3. Executar instalação local e testes (npm test e npm run typecheck) após revisão. Não expor o painel à internet.
4. Pular conexão WhatsApp e afiliados no assistente, manter modo teste ativo e piloto automático desligado.
5. Usar uma oferta fictícia ou dados públicos verificados e link oficial já gerado, sem cookies ou segredos no GitHub. Validar texto, preço, duplicidade e expiração.
6. Confirmar regras e elegibilidade antes de testar conversão de links e envio real. Se publicação automatizada em canal não for autorizada ou suportada, manter fila com texto pronto e publicação manual; avaliar integração oficial alternativa somente se disponível e sem custo.

## Critérios de aceite
- Nenhuma publicação real durante a simulação.
- Nenhuma credencial armazenada no repositório.
- Preço, voltagem, condições e link revisáveis.
- Identificação de publicidade no texto.
- Sem dependência de serviço pago.

Pendente: auditoria completa, testes executáveis, validação de comissões e suporte/autorização de envio a canais. Nenhuma dessas etapas está comprovada ainda.

## Integração do assistente
- A rota `/oferta-na-mao` usa o layout autenticado original e aparece no menu Operação. Seleciona ofertas do catálogo Mercado Livre com URL direta, preenche título e preço no assistente de links, exige revisão humana e mantém a fila local por navegador. Não publica automaticamente nem sincroniza a fila com a esteira original.
- Verificação: sintaxe JavaScript do assistente compilada; falta build TypeScript e teste de navegação, banco e clipboard em ambiente real. Não conectar WhatsApp ou Mercado Livre antes da revisão e dos testes.
