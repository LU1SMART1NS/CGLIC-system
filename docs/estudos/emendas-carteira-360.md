# Carteira de Emendas e telas 360 (27/10/2026)

Protótipo: https://claude.ai/artifact/6BMnKBfHaeA6zSht8HDyDh (arquivo `.claude/prototipos/emendas-carteira-360.html`).
Situação: **aguarda a decisão do dono do produto**. Nada implementado.

## Pergunta

As telas de Emendas foram construídas com outra dinâmica (Início com gavetas, uma página de Pedidos com
três visões por `?ver=`, pedido aberto em linha expandida e janelas grandes). Vale levar para o padrão da
Carteira (listas → telas 360) com Parlamentar 360, Emenda 360 e Pedido 360? E o menu entra em Carteira ou
é o menu Emendas reorganizado?

## Como está hoje (lido no código)

- `EmendasPedidosPage.tsx` (1.069 linhas) troca de corpo por `?ver=pedido|autor|emenda`. Parlamentar e
  emenda não têm endereço próprio. O pedido abre numa linha expandida (`DetalheDoPedido`) com
  `LinhasPorAta`, `EmpenhoDoPedido`, `CredorDoPedido`, `RodadasDoPedido`, `OndeEstaOPedido`, `OQueFalta`,
  `EtapasDoPedido`; as ações vão para `EtapaPedidoModal`, `PedidoModal`, `AnulacaoModal`.
- Já existe um "quase 360" por endereço: `?pedido=<uuid>` filtra a lista a um pedido (usado pelo Início,
  pelo Item 360 › Emendas e por Por emenda). Mas é filtro de lista, e o uuid não é colável.
- `useDetailOrigin.ts` (Voltar com origem) só reconhece `/atas/detalhe` e `/contratos`.
- Todos os hooks de `useEmendas.ts` carregam tudo de uma vez (cache `['emendas']`). No volume atual (98
  pedidos, 44 emendas, ~44 parlamentares com emenda) uma 360 pode ler o cache e filtrar no cliente.
- Chaves naturais: parlamentar = `emenda_autores.id` (código da fonte); emenda = `emendas_siop (ano, numero)`
  (o número se repete entre anos; a emenda pode existir só no pedido, sem linha em `emendas_siop`);
  pedido = `emenda_pedidos.numero` (inteiro, único).

## Pareceres dos três agentes

| | UX e navegação | Arquitetura e dados | Advogado do diabo |
|---|---|---|---|
| Carteira ou Emendas? | Menu Emendas vira a carteira; não entra em Carteira | idem | idem |
| Menu | Pedidos · Emendas · Parlamentares · Itens | Carteira (Parlamentares · Emendas · Pedidos) · Itens e kits | Manter Pedidos (3 visões) · Itens e kits |
| Pedido 360 | Sim, primeiro | Sim, primeiro (esforço médio, sem migration) | Sim, primeiro |
| Parlamentar 360 | Sim | Sim (pequeno/médio) | Sim, segundo |
| Emenda 360 | Sim, mais leve | Sim (médio) | **Não**: vira aba do Parlamentar 360 |
| Linha expandida | Sai; opcionalmente uma de leitura | Sai da lista; fica só no Item 360 › Emendas | Fica, encolhida (itens + O que falta + "Abrir pedido") |

## Decisões propostas (no protótipo, aba Decisões)

1. Emendas **não entram no menu Carteira** (unanimidade): Carteira é o mundo das atas; o gestor de atas
   não vê emendas; o gestor de emendas usa Carteira só para consultar ata e item.
2. Menu Emendas = **Pedidos · Parlamentares · Emendas · Itens** (4 abas, como Carteira = Atas · Contratos ·
   Itens). Beneficiários e ASPAR ficam em Ajustes. Redirecionamentos: `?ver=autor` → `/emendas/parlamentares`,
   `?ver=emenda` → `/emendas/emendas`, `?pedido=<uuid>` → `/emendas/pedidos/:numero`.
3. **Pedido 360 primeiro**, em `/emendas/pedidos/:numero`. Cartão: título = parlamentar; situação = etapa;
   selo = aviso mais grave; lateral = contato da assessoria + datas (reservado, ofício, empenhado, CCGA);
   indicadores = etapa, valor, empenhado × pedido, contratos; pé = SEI, emenda, GND, origem. Botão principal =
   próxima ação. Abas: Ações · Itens · Empenho · Histórico · Quadro do ofício. Reaproveita as peças e as três
   janelas de hoje. Sem migration.
4. A linha expandida da lista de Pedidos sai; a triagem fica nas colunas (fase, aviso, parlamentar, busca).
   Contraponto do advogado do diabo: perde abrir dois pedidos lado a lado e ganha um clique no fluxo
   "abrir, agir, voltar". Mitigação: Voltar com origem devolve a lista com os filtros.
5. **Parlamentar 360** em segundo (`/emendas/parlamentares/:id`): partido/UF, em exercício, último contato;
   indicadores do Por autor (emendas do ano, empenhado, em andamento, sobra); abas Emendas · Pedidos ·
   Contatos; ação principal "Nova reserva" com o parlamentar escolhido. "Parlamentar a definir" não ganha 360.
6. **Emenda 360** em terceiro (`/emendas/emendas/:ano/:numero`), mais leve: abas Pedidos · Notas · Contatos.
   Justificativa contra o advogado do diabo: a emenda existe sem pedido e sem parlamentar definido, recebe
   contatos, alimenta até 8 pedidos e a sobra de uma antiga completa um pedido novo; o Início já aponta para ela.
7. `useDetailOrigin.ts` passa a conhecer `/emendas/(pedidos|parlamentares|emendas)/`, com rótulos.
8. Celular: as três 360 usam o cartão resumido + barra azul do Item 360. `EtapaPedidoModal` ainda não tem
   versão para tela pequena (fica para depois).

## Entregas (cada uma um PR só de telas, sem migration)

1. Pedido 360 + lista plana + redirecionamento de `?pedido=` (testes de `EmendasPedidosPage.test.tsx` refeitos;
   `pendenciasDoMenu.test.ts`, `AreaTabsInicio.test.tsx`, `EmendasDoItemTab.test.tsx` e `useDetailOrigin.test.ts`
   dependem das rotas).
2. Parlamentares: aba + Parlamentar 360 (`PedidoModal` precisa aceitar `autorId` inicial).
3. Emendas: aba + Emenda 360 (exportar `DetalheDaEmenda`, `BarraDaEmenda`, `CartaoDeContato`).
4. Menu (`navigation.ts`), gavetas do Início (`EmendasInicioPage.tsx`, 7 `navigate`) e Item 360 › Emendas
   apontando para as 360.

Se o volume crescer: `fetchPedidoEmenda(numero)` e uma visão `v_emenda_360` no banco (migration).

## Aba Andamento no Pedido 360 (pedido do usuário, 27/10/2026)

O usuário perguntou se o pedido não deveria ter algo como o Plano de gestão das atas, trazendo para lá as ações
que o gestor registra. Sim; protótipo versão 2 (mesmo link). Na versão 3 a aba passou a se chamar **Andamento**
(decisão do usuário, 27/10/2026): é a palavra do SEI para onde o processo está; "Plano" faria esperar um plano
montado de modelo e ajustável; "Execução" já quer dizer empenhado, liquidado e pago das notas. "Em andamento"
continua como coluna de valor em Parlamentares; se confundir, vira "Antes do empenho".

- **Junta "O que falta" e "Etapas"** (`tarefasDoPedido` e `EtapasDoPedido`) numa lista: módulos = as 3 fases,
  tarefas = as etapas. Abas do pedido: Andamento · Itens · Empenho · Quadro do ofício.
- **Mesmo desenho do plano das atas** (`src/utils/modeloGestao.ts` na main): etiquetas de ação (Fazer, Orientar,
  Conferir, Disponibilizar para assinatura, Acompanhar), contadores (Comigo agora, Cobrar resposta, Aguardando
  resposta, Fecha sozinha), regra do prazo ao lado da data, número SEI ao concluir.
- **Mapa etapa → tarefa:** reservar (Fazer) · minuta e ofício (Orientar, 2 marcas: minuta enviada, ofício recebido)
  · conferir no SIOP (Conferir, pode devolver à minuta) · solicitação por ata (Fazer) · assinatura da DGFNSP
  (Disponibilizar para assinatura) · envio à CGOFI (Fazer) · nota de empenho (Acompanhar, fecha pelo Tesouro/Portal)
  · despacho por nota (Fazer) · contrato (Acompanhar, fecha pelo Contratos.gov.br).
- **Não editável como o das atas:** as tarefas saem das 9 etapas, porque a etapa alimenta avisos, Início, somas e a
  lista. Concluir chama a mesma gravação da janela da etapa (`EtapaPedidoModal`). Sem migration na 1ª entrega.
- **Prazos pelas regras existentes:** ofício em 30 dias da minuta (`AVISO_SEM_OFICIO_DIAS`, vira "Cobrar
  resposta"); solicitação até o corte da ata (35 dias antes do fim, `corteIndicacaoAntesDias`); contrato antes do
  fim da ata (aviso a 60 dias). Assinatura da DGFNSP e envio à CGOFI não têm prazo hoje.
- **Uma tarefa, várias atas/notas:** linhas por ata embaixo da tarefa ("8 de 9"); fecha quando todas fecham.
- Correção da v1: contrato não se registra no sistema (vem do Contratos.gov.br; `tarefasDoPedido` o trata como
  espera). Pedido 418 tem 9 linhas, 6 com contrato, 9 solicitações em 8 atas e 7 despachos.

Perguntas novas: prazo da assinatura da DGFNSP e do envio à CGOFI; tarefa avulsa do gestor; plano leve na Emenda
360 para a emenda sem pedido ("Contatar a assessoria", 7 dias).

## Execução: acompanhar o pagamento (pedido do usuário, 27/10/2026)

Protótipo versão 4 (mesmo link). O que já existe no sistema: por nota, o saldo contábil do Tesouro (STA, diário:
a liquidar, em liquidação, liquidado a pagar, pago; restos a pagar no ano seguinte; cobre as notas da UG 200330 sem
contrato no Contratos.gov.br); por fatura, as faturas do Contratos.gov.br e a OB que confirma o pagamento
(`fatura_pagamento`, só notas dentro de contrato); por emenda, o Portal da Transparência (`emenda_execucao_portal`).
Hoje o pedido só mostra a linha de resumo `ExecucaoDoPedidoResumo`.

- **Pedido 360 › Execução** (no lugar de Empenho): caminho do dinheiro (empenhado → a liquidar → em liquidação →
  liquidado a pagar → pago), uma linha por nota com contrato e situação, faturas/OB do contrato, conferência do
  empenho (empenhado × pedido, credor, anulações) e restos a pagar no ano seguinte.
- **Andamento ganha a 4ª fase, Execução:** Entrega ao beneficiário (sem fonte), Liquidação e Pagamento (Acompanhar,
  fecham pelo Tesouro). O pedido termina quando o pago chega ao empenhado. Trilho de Pedidos ganha a fase Execução.
- **Emenda 360 › Execução** (no lugar de Notas): Portal (emenda inteira) ao lado das notas ligadas aos pedidos;
  a diferença vira o aviso "notas da emenda fora dos pedidos".
- **Coluna Pago** em Pedidos, Parlamentares e Emendas e indicador Pago no Parlamentar 360 e no cartão do pedido.

**Caso real (STA, UG 200330, lido em 26/10/2026):** as 9 notas do pedido 418 somam R$ 888.285,90 empenhados,
R$ 1.398,22 liquidados a pagar (2026NE000103, nobreak) e nada pago. O Portal dá R$ 937.675,90 para a emenda
31660008: R$ 49.390,00 a mais que as 9 notas (a planilha de sobra de 26/10 conta 13 linhas com nota; o protótipo
tem as 9 lidas em 24/10). Correção: as versões anteriores diziam "9 de 9, valores iguais" e R$ 937.675,90 no pedido;
2026NE000094 (R$ 344.772,73) e 2026NE000098 (R$ 4.182,00) ficam abaixo do valor da linha usado no protótipo.

Em aberto: o pedido termina no pagamento total ou na entrega? Quem informa a entrega sem o módulo de Fiscalização?

## Ajustes do usuário no cartão e no número do pedido (27/10/2026)

Protótipo versão 5 (mesmo link).

1. **Rodapé do cartão sem "Origem" e "Atualizado por".** Ficam processo SEI, emenda e GND.
2. **O número do pedido é a ordem dele no parlamentar (1, 2, 3…).** O sequencial do banco (`emenda_pedidos.numero`,
   ex.: 418) é controle interno e sai de todas as telas. Lista: coluna Pedido com "1/2026" e "de 8 em 2026"; cartão:
   "Pedido 1/2026 do parlamentar"; fora do sistema, o processo SEI identifica.
   Regra: o número é gravado quando a emenda é informada e nunca muda (cancelado guarda o seu; pedido reaberto por
   anulação ganha o próximo do ano). Calcular na tela
   pela data da reserva mudaria os números quando uma reserva antiga recebe parlamentar, por isso a coluna nova no
   banco (migration). **Decisão do usuário (27/10/2026, versão 6): a contagem recomeça a cada ano da emenda**
   (1/2026, 2/2026, 1/2027…); endereço `/emendas/parlamentares/:autorId/pedidos/:ano/:ordem`. **Decisão do usuário (versão 7): o pedido só ganha número quando
   a emenda é informada** (nº e ano, no ofício ou na conferência no SIOP); antes disso aparece como "Reserva de
   02/09/2026 · emenda a informar". Vale o ano da emenda principal; a sobra de emenda antiga não muda o número; o
   pedido criado a partir de uma emenda já nasce numerado.
   Na implementação, revisar onde o número aparece hoje: `EmendasPedidosPage.tsx`, `PedidosPorAutor.tsx`,
   `PedidosPorEmenda.tsx`, `EmendasInicioPage.tsx`, `EmendasDoItemTab.tsx`, `AnulacaoModal.tsx`, `EtapaPedidoModal.tsx`,
   `PedidoModal.tsx`, `utils/emendasPedidos.ts` (pedido de origem e novo pedido da anulação), entre outros.

## Perguntas ao dono do produto

1. Quem cola o link do pedido? Só CAEP e coordenador, ou também o gabinete (sem login)?
2. Pedido pago por duas emendas: no Parlamentar 360 entra nos dois parlamentares com o valor repartido?
3. No celular, só conferir ou também registrar etapa?
4. "Emendas › Emendas" incomoda? Alternativa: "Emendas do SIOP".
5. Mantém a linha expandida de leitura na lista de Pedidos (como Carteira › Atas faz com os itens)?
