# Plano do módulo PCA

**Minuta para discussão, 10/12/2026.** Plano de construção do módulo de Plano de Contratações Anual do ComprasSUSP, nas quatro fases combinadas: a) Elaboração (DFDs); b) Consolidação; c) Aprovação e Divulgação; d) Execução, Monitoramento e Alteração.

Regras de negócio: [manual-pca-senasp.md](manual-pca-senasp.md). Dados, prazos e regras do detector: [base-de-conhecimento.md](base-de-conhecimento.md).

---

## 1. Problema e objetivo

A responsável pelo Setor de Contratações da CGLIC analisa sozinha centenas de DFDs no PGC. As áreas registram itens genéricos (classe ou PDM, quantidade 1) e escrevem os itens reais na justificativa ou no objeto. Para montar as contratações, ela abre DFD por DFD.

No PCA 2027 da UASG 200331, 22% dos itens (168 de 758) estavam só na classe ou no PDM, e 37% dos DFDs (48 de 129) só tinham itens genéricos.

**Objetivo:** mostrar à responsável, sem abrir DFD por DFD,
- quais DFDs devolver e por quê, com o despacho pronto;
- o que é igual entre áreas, para agregar;
- o que já tem ata vigente;
- depois da aprovação, o andamento de cada contratação e o relatório de riscos do art. 19.

## 2. Princípios

1. **O PGC continua sendo o sistema oficial.** O DFD nasce, é devolvido, consolidado e aprovado no PGC. O módulo nunca grava no PGC: ele lê, aponta e prepara o texto. A responsável executa a ação no PGC.
2. **Só fontes públicas ou exportadas pela própria usuária.** Dados abertos do PGC, PNCP e o CSV que ela exporta logada. Nada de API interna do PGC, senha ou cookie.
3. **A justificativa não é lida automaticamente.** Nenhuma fonte a traz. O detector trabalha com os dados estruturados (nível do item, objeto, prioridade, datas, valores).
4. **Mesma arquitetura do sistema.** Leitura das fontes no servidor (`sincronizar-fontes`), gravação do usuário por RPC, tabelas com RLS de leitura para logados, auditoria, tela no padrão gov.br (CONTEXT.md, seções 1, 3 e 5).
5. **Histórico desde o primeiro dia.** Cada carga é guardada. Assim o módulo sabe o que mudou entre uma carga e outra, mesmo que o PGC não registre.

## 3. Fontes de dados

| Fonte | Como entra | Fase | Situação |
|---|---|---|---|
| CSV "exportar PCA" do PGC (25 colunas, Latin-1, `;`) | a responsável envia o arquivo pela tela; leitura no navegador, gravação por RPC | a, b | testado com o PCA 2027 aprovado |
| Dados abertos, `1_consultarPgcDetalhe` (CNPJ, ano, UASG) | servidor, uma vez por dia e pelo botão da gestora (entrega 4) | c, d | em uso; só o PCA publicado. Dois CNPJs: o do Ministério (`00394494000136`) e o da SENASP (`00394494000560`) |
| Dados abertos, `3_consultarPgcAgregacao` | não usado | – | a data dele não acompanha as mudanças dos itens (medição de 14/12/2026) |
| Dados abertos, `2_consultarPgcDetalheCatalogo` | servidor, a cada 2 horas, por classe (cada classe relida depois de 7 dias; recurso `pca_precos`, migration 348) | b (Q10) | em uso |
| Atas da SENASP já no sistema | banco | b (Q8) | código do item em `itens_ata.codigo_item` + `tipo_item` (entrega 1b, migration 334): o Compras.gov.br traz o código em todos os itens (medição de 10/12/2026: 69 de 69, CATSER nos serviços); o PNCP não traz (`catalogoCodigoItem` vazio), então ata só lida pelo PNCP fica sem código até o Compras.gov.br publicar. A Q8 compara o par tipo + código (CATMAT e CATSER repetem números) |
| Contratações no PNCP e dados abertos de compras | servidor | d (Q11, execução) | **a investigar** (base, lacuna 7) |

**Dúvida que decide a fase a.** Não sabemos se o CSV exportado *durante* o ciclo traz os DFDs enviados e ainda não aprovados. Teste proposto: pedir a uma área que envie um DFD de teste do PCA 2028 e exportar o CSV. A responsável já vê esse DFD no PGC.

- **Se trouxer:** a fase a funciona com cargas do CSV (uma por semana, ou quando ela quiser).
- **Se não trouxer:** o módulo continua útil nas fases b, c e d, e na fase a cobre o ciclo seguinte (DFDs devolvidos e reenviados aparecem depois da consolidação). Em paralelo, pedir à SEGES/MGI um relatório ou acesso aos DFDs enviados.

O módulo é montado para aceitar outra fonte de DFDs no lugar do CSV sem mudar as telas: a carga é um adaptador.

## 4. Modelo de dados

Tabelas novas, no esquema `public`, com o prefixo `pca_`. As da entrega 1 já existem (migration 333); as demais são
das entregas seguintes.

| Tabela | Uma linha por | Campos principais | Entrega |
|---|---|---|---|
| `pca_cargas` | carga (CSV ou servidor) | ano, UASG, origem, arquivo, quem, quando, contagens | 1 (feita) |
| `pca_itens` | item do DFD | **chave: UASG + ano do PCA + DFD + classificação + nº do item** (o mesmo DFD pode estar em dois PCAs); área, prioridade, data, classe, PDM, código, descrição, unidade, quantidade, valores, nível, contratação | 1 (feita) |
| `pca_contratacoes` | contratação do PCA | número, título, categoria, datas, situação no PGC e situação da execução (do CSV) | 1 (feita) |
| `pca_alteracoes` | item mudado por uma carga | tipo (incluído, alterado, excluído); em alterado, os campos com antes e depois; em incluído e excluído, a linha inteira | 1 (feita) |
| `pca_areas` | área do PGC | **de-para**: nome da área como vem no CSV → `sigla` de `internal_departments` (FK, `ON UPDATE CASCADE`). Não é cadastro de unidade; a unidade ligada fica "em uso" | 1 (feita) |
| `pca_devolucoes` | devolução feita no PGC | DFD, data da devolução, prazo de reenvio, despacho, achados incluídos, quem registrou. O reenvio é calculado em `v_pca_devolucoes` (primeira carga depois do registro que mudou item do DFD). **Não há `pca_dfd_situacao`**: a situação do DFD sai dos achados e das devoluções, como os avisos (migration 338) | 2 (feita) |
| `pca_publicado` | item do PCA publicado (dados abertos) | **tabela própria**: o publicado não entra em `pca_itens`, porque a carga troca o PCA inteiro e apagaria o consolidado | 4 |
| `pca_contratacao_vinculos` | contratação do PCA ligada a compra, ata ou contrato | só o vínculo; a situação é calculada (ver seção 7.1) | 5 |
| `pca_relatorios_riscos` | relatório do art. 19 entregue | data, período, conteúdo congelado (JSON gerado), quem | 5 |

**Achados não viram tabela.** O detector calcula os achados a cada leitura, como os avisos do sistema. "Resolvido" é a
regra parar de disparar; "devolução pedida" é haver devolução registrada; "aceito com motivo" é um registro em
`avisos_resolvidos` com o tipo novo `PCA` e a chave `PCA::<uasg>::<dfd>::<regra>[::<classificação>-<item>]::<assinatura>`
(a assinatura muda quando o achado muda: outro PDM, outra ata, outra data; aí o achado volta),
liberado em `resolver_aviso` por `pca.manage` (como o tipo EMPENHO, por `emendas.manage`).

Situações (base, seção 3.3):
- **DFD:** recebido → em triagem → devolver → devolvido → reenviado → apto → consolidado → publicado.
- **Contratação na execução:** planejada → em processo → contratada / adiada / cancelada / não realizada. Só adiada,
  cancelada e não realizada são marcadas à mão, com motivo; as outras saem do vínculo (seção 7.1).

## 5. Perfis e permissões

Seguir o modelo das emendas (migration 155):
- **Perfil novo "Gestor de PCA"** (`gestor_pca`) para a responsável.
- **Permissões** `pca.view` e `pca.manage`.
- **Quem tem o quê:** o Coordenador tem as duas; Consulta só lê; os demais perfis não veem o menu.
- **Início:** o gestor de PCA entra no Painel dele (`/pca/inicio`), como o gestor de fiscalização; o coordenador e a
  consulta veem o grupo PCA no Início deles.

As áreas requisitantes **não** usam o módulo na primeira versão. Elas continuam a receber a devolução pelo PGC, com o despacho que o módulo preparou. Uma visão de leitura por área (a qualidade dos próprios DFDs) fica para depois. Para o PCA 2028 está em protótipo a coleta de demandas, em que as Coordenações e os pontos focais passam a usar o sistema (seção 8.1).

## 6. Telas

Área **Planejamento** no menu (id `pca`, rotas `/pca/*`), logo depois do Início, com as abas DFDs · Contratações · Itens; Cargas e Áreas ficam em Ajustes, no grupo Planejamento (decisão de 14/12/2026). O Painel fica no Início:

| Aba | Rota | Para quê | Fase |
|---|---|---|---|
| Início › Painel | `/pca/inicio` | No padrão dos outros Inícios (faixa, 4 cartões, pendências): etapa do ciclo e próximo marco (manual, 5.2), idade da última carga, percentual de itens no PDM ou na classe, áreas sem unidade; trilho Só genéricos · Com genéricos · Sem contratação · Todos; a linha abre o DFD 360. Substitui a aba "Ciclo" | todas |
| Abrir DFD (em DFDs) | `/pca/dfds` (`/pca/consulta` leva para lá) | Desde 14/12/2026, um campo na tela DFDs: número/ano do DFD, procurado em todos os PCAs carregados, abre o DFD 360, que mostra em que contratação entrou cada item. Antes era a tela Consulta DFD: escolher a área requisitante, informar número e ano do DFD (a UASG vem por último, 200331 por padrão) e ver, item por item, em que contratação cada um entrou: número, título e situação da contratação; itens ainda sem contratação aparecem como tal. Avisa quando o DFD foi dividido em mais de uma contratação | b, c, d |
| DFDs | `/pca/dfds` | Fila de triagem. Trilho: Devolver · Atenção · Aptos · Todos. Filtros: área, regra, prioridade, valor. Linha abre o DFD 360 | a, b |
| DFD 360 | `/pca/dfds/:ano/:numero` | Itens com o nível marcado; achados; botão "Gerar despacho" (texto do modelo do manual, para copiar e colar no PGC); "Marcar como devolvido no PGC"; histórico de alterações | a, b |
| Itens | `/pca/itens` | Itens de todos os DFDs agrupados pelo código, pelo PDM ou pela classe, entre áreas: o mesmo item em mais de uma contratação (sugestão de agregação), ata vigente com o mesmo código (Q8); valor fora da referência (Q10, entrega 6c): a coluna Valor mostra a mediana do mesmo código no PCA de outros órgãos | b |
| Contratações | `/pca/contratacoes` | Contratações do PCA com as prioridades dos DFDs (como vêm do PGC), a complexidade e o prazo de ETP+TR (calendário de contratação) gravados pela gestora com sugestão; trilho A definir · Com aviso · Definidas · Todas · Por mês; quadro do calendário para copiar; conferência do consolidado com o publicado (entrega 4) | b, c, d |
| Execução | `/pca/execucao` | Andamento de cada contratação; risco de não conclusão; contratações fora do PCA (Q11); "Gerar relatório de riscos" (art. 19) para julho, setembro e novembro | d |
| Áreas (em Ajustes) | `/pca/areas` | Entrega 1: de-para da área do PGC para a unidade interna, com sugestão pelo nome. Entrega 6a: aba "Qualidade por ciclo" (percentual de itens genéricos, devoluções e aceitos por PCA) | a, d |

**Abrir DFD (antiga Consulta DFD).** A pessoa busca pela área requisitante e pelo número/ano do DFD. No banco, a chave é UASG + número/ano do DFD, que é como o PGC numera: o número é único na UASG, e a área só confirma. O ano do DFD pode ser diferente do ano do PCA (o DFD 102/2026 está no PCA 2027), então a tela procura em todos os PCAs carregados. A resposta vem do CSV, que traz o número da contratação de cada item. Os dados abertos só trazem o título da contratação; servem de reserva enquanto não houver carga. No PCA 2027, 10 dos 129 DFDs foram divididos em mais de uma contratação.

**Despacho.** É montado por função pura (`textoDoDespacho`, em `src/utils`) com os achados abertos do DFD, no texto do modelo do manual (seção 9.2), e é copiado com `copiar()` (`src/utils/copiarQuadro.ts`, o mesmo dos quadros das emendas) para o "Devolver" do PGC. O relatório do art. 19 sai pelo mesmo caminho, com Excel opcional (`excelSimples`). Quando a responsável marca o DFD como devolvido, o módulo espera o reenvio. O reenvio é reconhecido numa carga seguinte, pela mudança dos itens, e os achados resolvidos se fecham sozinhos.

## 7. Detector

As regras Q1 a Q11 da base de conhecimento (seção 5) rodam a cada leitura, em função pura (`src/utils/pcaDetector.ts`), com testes. O banco não grava os achados: grava só a devolução registrada e o achado aceito com motivo.

Situação do DFD na triagem (aba DFDs): **Devolvido** (há devolução sem reenvio; prazo vencido em vermelho) > **Devolver** (achado Q1, Q2 ou Q3 aberto) > **Atenção** (achado Q8 aberto: ata com o mesmo código) > **Apto**. A sugestão Q9 não muda a situação (entrega 2b).

**Atas e contratos (entrega 2b, migration 339).** A aba DFDs e a aba Itens do DFD 360 mostram, com o link, as atas e os contratos vigentes em algum dia do ano do PCA, de qualquer UASG (decisões de 11/12/2026). A ata com o mesmo código é a Q8; a do mesmo PDM aparece como "item parecido", sem achado; o contrato só informa, porque muitos DFDs são a nova contratação de um contrato que está acabando. O código do item do contrato (`itens_contrato.codigo_item`) vem do Compras.gov.br, que a sincronização lê junto com o Contratos.gov.br. A aba DFDs filtra por área requisitante.

| Regra | Primeira versão | Observação |
|---|---|---|
| Q1, Q2, Q3 (itens genéricos) | sim (entrega 2) | o núcleo do problema; são os motivos de devolução |
| Q4 (lista no objeto) | não | fora do plano (decisão de 14/12/2026): o objeto só sai no publicado, que não traz o número do DFD, e nenhum dos 89 objetos do PCA 2027 tem lista. O objeto aparece na janela da contratação, como informação |
| Q7 (datas concentradas) | entrega 3 | saiu da triagem na entrega 2b: no PCA 2027, 93 dos 129 DFDs disparavam, e 73 querem a contratação concluída na última quinzena de dezembro. É carga de trabalho da CGLIC, não defeito do DFD: vira a visão de contratações a concluir por mês na consolidação |
| Q9 (repetido entre áreas) | sim (entrega 2) | mesmo código (item) ou mesmo PDM (material sem código) em outra área; a classe não conta. Sugestão, não entra no despacho |
| Q8 (ata vigente) | sim (entrega 2; 2b) | `v_pca_itens_com_ata`: pelo código CATMAT/CATSER (migration 334) com o tipo certo, ou pelo PDM no item de material; ata vigente em algum dia do ano do PCA (migration 339; antes, vigente hoje), de qualquer UASG, não cancelada, com saldo (`v_arp_item_saldo_detalhado`). Só a do mesmo código vira achado e entra no despacho; a do mesmo PDM é item parecido |
| Q10 (valor fora da referência) | entrega 6c | alerta quando o valor unitário passa de 5 vezes acima ou abaixo da mediana do mesmo código no PCA de 3 ou mais outros órgãos (fora das UASGs da CGLIC); a chave do aceito leva o valor do item, para não voltar a cada semana |
| Q6 (prioridade alta sem justificativa) | não | o campo não sai no CSV nem nos dados abertos |
| Q5 (itens na justificativa) | não | a justificativa não sai em nenhuma fonte; ver seção 10 |
| Q11 (fora do PCA) | depois | depende da lacuna 7 da base |

O achado aceito com motivo (por exemplo, item no PDM com justificativa registrada no acompanhamento do PGC) não volta a aparecer nas cargas seguintes: fica em `avisos_resolvidos` (seção 4).

### 7.1 Execução sem situação paralela

A situação de cada contratação na execução é calculada do que o sistema já tem (entrega 5, migration 343): a fase que
o CSV do PGC traz (`situacao_execucao`) e as datas (`src/utils/pcaExecucao.ts`). Grava-se só o ajuste da gestora, com
motivo, e o vínculo contratação do PCA → ata ou contrato, feito à mão pela busca do número ou do objeto, porque os dados
públicos não trazem essa ligação (lacuna 7). O contrato ligado traz o valor e o faturado (`v_contrato_execucao`).

### 7.2 PCA publicado no servidor

O recurso `pca_publicado` segue o padrão de `server/sincronizar-fontes/` (lista de recursos, modo `dry`, serviço com
orçamento de tempo, `cron.schedule` na migration) e usa o caminho `/api-arp/` que já chega aos dados abertos. O CNPJ
sai de `cnpjDaUasg`. Grava em tabela própria e segue a regra já aprendida nas atas: item que some e volta não é
mudança (migrations 292 e 329).

## 8. Entregas

Cada entrega é uma PR para a `main`, com migration, RPC, telas e testes. As datas consideram o calendário interno do PCA 2028 e a execução do PCA 2027.

| # | Entrega | Inclui | Quando precisa estar pronta |
|---|---|---|---|
| 0 | Teste do CSV com DFD enviado | ação da responsável, sem código; feito no ciclo de 2027 (decisão 6) | quando houver DFDs enviados no ciclo do PCA 2028 |
| 1 | Base, importação e consulta | perfil Gestor de PCA e permissões; tabelas; importação do CSV com prévia do que muda; de-para de áreas; carga do PCA 2026 e 2027 como histórico; **Início do PCA**; **Consulta DFD** | fim de janeiro/2027 |
| 1b | Código do item nas atas | `itens_ata.codigo_item` e `tipo_item` gravados pela sincronização de atas (migration 334; corrige também o código falso no Item 360); pré-requisito da Q8 | antes da entrega 2 |
| 2 | Triagem e devolução | detector Q1–Q3, Q8 e Q9 (Q4 foi para a entrega 4; Q7 para a 3, na 2b); abas DFDs e DFD 360; despacho; controle de devolvidos e reenviados; aceito com motivo em `avisos_resolvidos` (migration 338) | antes de 1/3/2027 (início da análise) |
| 2b | Ajustes da triagem | Q7 fora da triagem; Q8 só pelo código e vigente no ano do PCA; contratos ao lado das atas, com link; filtro por área (migration 339) | antes da entrega 3 |
| 3 | Consolidação | aba Itens; aba Contratações com complexidade e calendário de contratação (prazo de ETP+TR), gravados com sugestão; contratações a concluir por mês (a antiga Q7), lado a lado com o pedido das áreas (migration 340). A prioridade da contratação terá método próprio, em outra entrega | antes de 2/4/2027 (início da consolidação) |
| 4 | Publicado e alterações | recurso `pca_publicado` na `sincronizar-fontes` (endpoint 1, dois CNPJs); conferência consolidado × publicado na aba Contratações; histórico de alterações do PCA em execução (migration 341). A Q4 saiu do plano | antes de 15/5/2027 (aprovação) |
| 5 | Execução e relatório de riscos | aba Execução para qualquer PCA carregado (o de 2026 já serve); situação pela fase do PGC e pelas datas, ajustável com motivo; vínculo manual com a ata ou o contrato; relatório do art. 19 em texto e Excel; não realizadas com o que já está no PCA seguinte (migration 343) | antes de julho/2027 (primeiro relatório) |
| 6 | Fora do PCA e áreas | 6a: qualidade por área em Ajustes › Áreas (% de genéricos, devoluções e aceitos por PCA). 6b: Q11 pela ligação manual das compras da UASG. 6c: Q10 como referência de preço, com alerta só extremo | segundo semestre/2027 |

Decidido em 10/12/2026: a consolidação (entrega 3) vem antes do PCA publicado (entrega 4).

**Andamento da entrega 1 (10/12/2026):** feitos o perfil Gestor de PCA, as tabelas, a importação do CSV com prévia, a Consulta DFD, o de-para de áreas e o Início do PCA (migration 333; área PCA com Consulta DFD, Cargas e Áreas; Painel no Início). O CSV do PCA 2027 da UASG 200331 (758 itens, 129 DFDs, 112 contratações) é a base de testes: uma amostra de 18 linhas está em `src/utils/__tests__/fixtures/`. Falta a carga do PCA 2026 como histórico, feita pela tela depois da migration aplicada. A migration ainda não foi aplicada no banco real.

**Andamento da entrega 1b (10/12/2026):** migration 334 (`itens_ata.codigo_item` e `tipo_item`), gravação na sincronização das atas e leitura nas telas; o Item 360 mostra o código como CATMAT ou CATSER, e não mais o número do item. As colunas se completam na releitura semanal dos itens (ou na releitura forçada da sincronização); a Edge Function `sincronizar-fontes` precisa ser publicada de novo.

**Andamento da entrega 3 (14/12/2026):** migration 340 (`pca_contratacao_planejamento` e `gravar_planejamento_pca`, por `pca.manage`, em lote), abas Contratações e Itens. Decisões de 14/12/2026:
- **Complexidade:** a gestora grava, com sugestão (`src/utils/pcaConsolidacao.ts`): obra ou engenharia é alta; até o limite da dispensa de pequeno valor (art. 75, II, `limitesLei14133.ts`) é baixa; serviço, TIC, locação e bens são média, com o motivo dizendo quando seria alta (dedicação exclusiva de mão de obra, TIC não padronizada). O PGC não traz esses dois dados.
- **Calendário:** a gestora grava o prazo para a área mandar o ETP e o TR à CGLIC (Decreto 10.947, art. 11, III). Sugestão: a data de início do processo no PGC; na alta complexidade, até 30/6 do ano do PCA (Portaria 405, art. 13). Avisos: alta com prazo depois de 30/6; prazo depois da conclusão no PGC; PGC com outra data de início (ajustar lá). "Aplicar sugestões" grava as que estão a definir, sem mexer no que já foi gravado. "Copiar calendário" gera a tabela para divulgar às áreas.
- **Prioridade da contratação:** não é calculada. A CGLIC vai apresentar um método próprio; até lá, a tela mostra a prioridade de cada DFD como vem do PGC e avisa quando os DFDs da contratação têm prioridades diferentes.
- **Por mês:** lado a lado, os DFDs pela data de conclusão pedida pelas áreas, as contratações pela conclusão no PGC (com o valor) e os prazos de ETP+TR gravados. Datas fora do ano do PCA vão para "Antes do ano" e "Depois do ano".
- O planejamento fica em tabela própria, sem chave estrangeira para `pca_contratacoes`: a carga do CSV não o apaga. A tela só mostra o das contratações presentes no PCA.

**Andamento da entrega 4 (14/12/2026):** migration 341 (`pca_publicado`, `pca_publicado_alteracoes`, `pca_publicado_leituras`; `gravar_pca_publicado` só pelo servidor; `pedir_leitura_pca_publicado` por `pca.manage`; agendamento diário às 03:17), recurso `pca_publicado` (`src/services/pcaPublicadoSyncService.ts`) e conferência em `src/utils/pcaPublicado.ts`. Medição de 14/12/2026:
- O PCA 2027 da UASG 200331 só sai pelo CNPJ da SENASP (`00394494000560`): 1.363 linhas, 681 itens, 80 das 112 contratações do CSV, publicado em 07/10/2026. Pelo CNPJ do Ministério, o PCA 2027 da SENASP vem vazio. O PCA 2026 saiu pelos dois: 11 contratações em 27/01/2026 (Ministério) e 10 em 15/09/2026 (SENASP), 8 em comum. A UASG 200330 não tem PCA publicado.
- A fonte repete cada item (às vezes com datas de atualização diferentes); fica a versão mais recente de cada `numeroItemPncp`.
- O publicado não traz o número do DFD (só a ordem do DFD) nem o nome da área (só o código). Prioridade: 0 Baixo, 1 Médio, 2 Alto (conferido contra o CSV).
- Das 80 contratações publicadas do PCA 2027, 79 batem com o CSV em itens e valor; a 81/2027 tem 3 itens no PGC e 2 publicados.
- O endpoint 3 dizia atualização em 08/10/2026 para itens atualizados em 09/11/2026: não serve de gatilho. A leitura inteira (2 CNPJs × 2 anos × 2 UASGs) leva cerca de 5 s.

Decisões de 14/12/2026:
- **Conferência dentro de Contratações**, sem aba nova: coluna e filtro "Publicado" (Igual, Diferente, Não publicada), resumo da última leitura, aviso das contratações que estão só no publicado. A comparação é pela quantidade de itens e pelo valor; contratação publicada pelos dois CNPJs vale pela publicação mais recente.
- **Histórico na janela da contratação:** itens incluídos e alterados (antes → depois) entre as leituras do sistema; itens que saíram do publicado; quantos itens o PGC atualizou depois da publicação (a fonte não diz o que mudou antes da primeira leitura). Item que some volta sem registro se reaparecer igual; só conta como saído depois de 7 dias.
- **Q4 fora do plano**; o objeto do DFD aparece na janela.
- **Leitura uma vez por dia**, e o botão "Ler o publicado agora" da gestora (a leitura feita há menos de 1 hora não se repete).
- Depois de aplicar a migration, publicar de novo a Edge Function `sincronizar-fontes`.

**Correções da auditoria de 10/12/2026** (antes de aplicar a migration):
- número da migration: 331 → 333 (a main já tinha 331 e 332);
- chave do item com o ano do PCA: a carga do PCA 2026 como histórico não toma mais os itens do 2027;
- o CSV com linha que não pôde ser lida não grava (a carga troca o PCA inteiro, e a linha sairia como excluída);
- o histórico guarda a linha inteira do item incluído e do excluído;
- a aba Ciclo virou o Início do PCA, no padrão dos Painéis; o "mapa de áreas" é um de-para para as unidades internas;
- o plano passou a reusar o que o sistema já tem: avisos resolvidos (achados), cópia para o SEI (despacho), sincronização no servidor (publicado) e vínculo calculado (execução).

**Andamento da entrega 5 (14/12/2026):** migration 343 (`pca_contratacao_execucao`: situação ajustada com motivo; `pca_contratacao_vinculos` e `v_pca_contratacao_vinculos`: ata ou contrato que executou a contratação; RPCs `ajustar_execucao_pca`, `vincular_contratacao_pca` e `desvincular_contratacao_pca`, com `pca.manage`), aba Planejamento › Execução (`/pca/execucao`) e regras em `src/utils/pcaExecucao.ts`. Decisões do usuário em 14/12/2026:
- A fase vem do CSV do PGC ("situação da execução"); a gestora liga a contratação à ata ou ao contrato quando quiser. Medição: no CSV de 2026 aparecem Edição, Preparação, Em Alteração, Em Intenção de Registro de Preços, Divulgada, Fase Externa e Encerrada (vazio = não iniciada). Ligar pelo código do item não funciona: as compras lidas não trazem o código, e só 11 de 1.200 itens de contrato da 200331 (2025 em diante) o têm. A lacuna 7 continua aberta.
- Situação calculada: **Concluída** (encerrada no PGC ou ligada a ata/contrato) · **Vencida** (passou da conclusão prevista) · **Em risco** (conclusão em até 60 dias e ainda na fase interna ou não iniciada) · **Em dia** · **Não realizada** (o ano terminou). A gestora pode ajustar para Concluída, Em dia, Em risco ou Não realizada, sempre com motivo, que vai para o relatório; "Voltar ao calculado" apaga o ajuste.
- Vale para qualquer PCA carregado. No PCA 2026, em 14/12/2026: 97 contratações aprovadas, 1 concluída, 4 em dia, 52 em risco e 40 vencidas.
- O relatório sai em texto para o SEI (resumo, em risco e vencidas com o motivo, não realizadas com as contratações do PCA seguinte que têm item do mesmo código) e em Excel com todas as contratações.

**Andamento da entrega 6 (14/12/2026):** dividida em três PRs, com as decisões do usuário de 14/12/2026:
- **6a, Áreas:** em Ajustes › Áreas, aba "Qualidade por ciclo": por área e PCA, DFDs, itens, valor, % de itens genéricos (Q1 a Q3), devoluções e achados aceitos com motivo, e a variação entre os dois últimos PCAs (`src/utils/pcaQualidadeAreas.ts`, sem migration). "Inclusões fora do prazo" ficou de fora: o CSV não traz a data de envio do DFD. Medição: a DSUSP tem de 96% a 99% de itens genéricos nos três PCAs; de 2026 para 2027 a DEP foi de 22% para 81% e a DGFNSP de 9% para 78%; a DFNSP caiu de 9% para 3%.
- **6b, Q11 (migration 347):** a fonte de compras (`1_consultarContratacoes_PNCP_14133`) não traz campo que ligue a compra ao PCA. Decisão: o servidor lê todo dia as compras da UASG (recurso `pca_compras`; ano corrente, e de janeiro a março também o anterior) e a gestora, em Execução › "Compras sem ligação", liga cada uma a uma contratação do PCA ou a marca como fora do PCA, com justificativa. A compra ligada com resultado no PNCP conclui a contratação; só publicada, tira a contratação da fase interna (sai do "em risco", mas não da vencida). O relatório de riscos ganha as seções "Contratações fora do PCA" (com a justificativa) e "Compras ainda não ligadas ao PCA". Medição: a consulta exige a modalidade (sem ela, 404), cada uma responde em menos de 1 s, e a fonte devolve 429 depois de umas 28 consultas seguidas; com pausa de 2 s, a leitura de um ano (14 modalidades × 2 UASGs) leva cerca de 55 s. Em 2026 a 200331 publicou 14 compras e a 200330 nenhuma.
- **6c, Q10 (migration 348):** pelo endpoint 2, só 201 dos 590 itens com código do PCA 2027 da 200331 têm o mesmo item em pelo menos 3 outros órgãos, e 116 deles estão a mais do dobro ou a menos da metade da mediana. Decisão: mostrar a referência (mediana e número de órgãos) no DFD 360 e em Itens, e virar achado (alerta) só acima de 5× ou abaixo de 1/5. O servidor (recurso `pca_precos`) lê as classes dos itens com código das UASGs da CGLIC no PCA do ano corrente e do seguinte, tira as linhas das UASGs da CGLIC e grava só os códigos que a CGLIC usa; cada execução lê o que cabe em 90 s, a cada 2 horas, e a classe é relida depois de 7 dias. Fila medida em 14/12/2026: 304 classes (159 no PCA 2026, 145 no 2027) e 1.012 códigos; o ciclo inteiro fecha em menos de um dia.

**Revisão do módulo (15/12/2026, pedida no lugar de uma entrega 7):**
- **Abas no padrão do sistema:** o trilho fica só com situações. O DFD 360 usa as abas das telas 360, como Ata, Contrato e Pedido. Contratações (Contratações · Por mês), Execução (Contratações · Compras) e Áreas (Unidades · Qualidade por ciclo) usam as abas da Previsão e dos Modelos, com `?aba=` no endereço.
- **Importação:** recusa a linha com número da contratação que não é nº/ano, como num arquivo salvo de novo numa planilha. Em 14/12/2026 uma carga entrou assim com 0 contratações, sem aviso. A prévia também avisa quando nenhum item está em contratação.
- **Dados:**
  - de janeiro a março, a leitura das compras alterna a ordem de UASG e ano a cada dia, para o ano anterior não ficar sempre pendente;
  - a chave do aceito da Q8 não depende mais do saldo das atas;
  - as leituras da tela leem todas as páginas, com ordem única, em vez de `limit` acima de 1.000;
  - as ligações das compras são lidas só para as compras da tela;
  - a última carga é lida pela UASG e pelo ano.
- **Falhas que a tela escondia:**
  - o Início mostra "Não carregou" no lugar de "Nenhuma";
  - a Execução avisa quando não carregou os itens, o PCA seguinte ou a data da carga, e o relatório só fala do PCA seguinte quando ele foi lido;
  - Itens avisa quando os preços de referência não carregaram;
  - a triagem espera atas, contratos e preços antes de chamar o DFD de "Apto".
- **Perfil Consulta:** não recebe "importe o CSV".
- **Fica para decisão:**
  - Contratações tem 9 colunas e a aba Itens do DFD 360 tem 8; a régua pede até 7;
  - devoluções e aceites não guardam o ano do PCA.

  A chave da contratação sem o ano não foi mudada: no PCA publicado, o número da contratação sempre termina no ano do próprio PCA (13 de 13 em 2026 e 80 de 80 em 2027).

### 8.1 Coleta de demandas (demandas e pedidos gravados; o resto em protótipo)

Situação em 29/12/2026: em Planejamento › Demandas (`/pca/demandas`, `src/components/pca/demandas/`), cada pessoa vê a parte dela. Quem é ligado a uma unidade, com qualquer perfil, vê Minhas demandas e, na unidade requisitante, também Demandas recebidas (decisão 47) e DFDs (decisão 48); o coordenador e o gestor de PCA veem Acompanhamento (com o período da coleta), Pedidos à CGLIC e os DFDs de todas as unidades, só para consulta. Os vínculos das pessoas ficam em Ajustes › Pontos focais. Tudo isso é gravado no banco (migrations 362, 363, 366 e 367), que confere as regras: as da demanda e dos pedidos estão nas funções SQL, com teste em `supabase/tests/coleta_de_demandas_regression.sql`.

**Finalidades (migration 364).** A tabela que orienta a Coordenação é gravada: finalidades, instituições, itens do catálogo, sugestão (indicado, alternativa, atenção, código em avaliação), observação, palavras de busca e complementos. A CGLIC inclui itens buscando no catálogo do Compras.gov, por palavra ou código, em material ou serviço. A Coordenação só recebe as finalidades confirmadas. No cadastro do item, a busca junta o que a CGLIC orientou com o restante do catálogo; se o catálogo não responder, ficam os códigos da tabela. A carga inicial (37 finalidades, 137 itens) entra toda "a revisar".

Ainda é protótipo, com dados fictícios só na memória da tela, e só a CGLIC vê: Contratações. As regras dela estão em funções puras (`demandasEstado.ts`). Falta também conferir os DFDs lançados com a carga do CSV do PGC. A coleta real começa no PCA 2028 (decisão 36). **O repositório é público:** demandas, valores e justificativas reais não entram no código.

**Fluxo:** a Coordenação cadastra a demanda → envia ao ponto focal da Diretoria → o ponto focal aceita ou devolve, agrupa os itens em DFDs, lança no PGC e registra o nº do DFD → a CGLIC consolida, forma as contratações e registra o nº do PGC → a carga do CSV confirma. O sistema continua sem gravar no PGC.

| Tela | Quem usa | Para quê |
|---|---|---|
| Minhas demandas (Demandas · Meus pedidos à CGLIC) | Coordenação | cadastrar a demanda por política ou por item, com uma justificativa por demanda; acompanhar a situação; ver a resposta da CGLIC a cada pedido |
| Demandas da Diretoria (Recebidas · Montar DFDs · DFDs · Conferência com o PGC) | Ponto focal | aceitar ou devolver; agrupar; copiar o pacote para o PGC; registrar o nº do DFD; ver as diferenças da carga |
| Unidades e pontos focais | CGLIC | cadastrar, alterar, inativar e reativar Diretorias, Coordenações-Gerais e Coordenações; vincular titular e substituto por Diretoria |
| Consolidação (Acompanhamento · Consolidar · Contratações · Pedidos à CGLIC) | CGLIC | ver todas as etapas; formar contratações; decidir os pedidos |

**Situações:**
- **Demanda:** Rascunho → Enviada ao ponto focal → Devolvida para ajuste (volta à Coordenação) ou aceita → Lançada no DFD → Em contratação.
- **DFD:** A lançar → Lançado no PGC → Confirmado pela carga ou Diferente na carga. Reaberto, até a publicação do PCA.
- **Contratação:** A registrar → Registrada no PGC → Confirmada pela carga.
- **Pedido à CGLIC:** Pendente → Aprovado ou Recusado (a recusa devolve a demanda à Coordenação). Cancelado, se a Coordenação remover o item antes da resposta.

**Item da demanda:** busca em linguagem comum → área (só aquelas em que o item é objeto) → finalidade → código indicado pela CGLIC → adaptações → quantidade e valor. Todos os CATMATs em uso do PDM aparecem, com selo (indicada, alternativa, atenção, não recomendada, sem avaliação). O catálogo foi lido na API do catálogo web (`cnbs.estaleiro.serpro.gov.br/cnbs-api`), que informa os itens suspensos; os dados abertos não informam. O servidor pode usar essa API (decisão 30).

**Em aberto:**
- modelos de mercado: levantados só para as pick-ups; os valores do protótipo são fictícios.

## 9. Testes

- **Funções puras:** leitura do CSV, nível do item, cada regra do detector, diferença entre cargas, texto do despacho. Usam o CSV real do PCA 2027 com os dados pessoais trocados.
- **SQL:** RLS e RBAC das tabelas novas em `supabase/tests/` (o gestor de PCA grava, a consulta só lê, os demais não veem).
- **Servidor:** recurso `pca_publicado` em modo `dry` (feito: `src/services/__tests__/pcaPublicadoSyncService.test.ts`).
- **Execução:** `src/utils/__tests__/pcaExecucao.test.ts`, `src/components/pca/__tests__/PcaExecucao.test.tsx` e `supabase/tests/pca_execucao_regression.sql`.
- **Tela:** layout no celular pelo `npm run e2e`.

## 10. Fora da primeira versão

- **Leitura da justificativa (Q5) e uso de IA.** Só seria possível se a responsável enviasse o PDF do DFD, um por vez. Com o PDF, o servidor extrairia a justificativa e uma IA sugeriria os itens do catálogo. A decisão sobre o uso de IA ficou para depois.
- **Visão das áreas requisitantes.** Retomada no protótipo da coleta de demandas (seção 8.1).
- **Q6**, enquanto o campo não estiver em nenhuma fonte.
- **Gravação no PGC:** nunca.

## 11. Riscos

| Risco | Efeito | Resposta |
|---|---|---|
| O CSV do ciclo não traz os DFDs enviados | fase a só no reenvio | entrega 0 cedo; pedido à SEGES/MGI; demais fases não dependem disso |
| O PGC muda as colunas do CSV | a importação falha | leitura pelo nome da coluna, com mensagem clara do que faltou |
| MP 1.405/2026: novo CNPJ ou UASG | consultas vazias | CNPJ e UASG em configuração, nunca fixos no código das regras; consultar os dois CNPJs na transição |
| A responsável deixa de importar | dados velhos | o Início do PCA mostra a idade da última carga (aviso depois de 30 dias) e o próximo marco do calendário |
| Áreas do PGC sem par interno | DFD sem sigla | aba Áreas (de-para com sugestão); o DFD aparece com o nome do PGC; o Início conta as áreas sem unidade |

## 12. Decisões

Tomadas em 10/12/2026:

1. Perfil próprio **Gestor de PCA** (`gestor_pca`).
2. Consolidação (entrega 3) antes do PCA publicado (entrega 4).
3. As áreas requisitantes não usam o módulo na primeira versão. (Revista em dezembro de 2026 para a coleta de demandas: decisão 15.)
4. Tela **Consulta DFD** na entrega 1: a pessoa escolhe a área requisitante (a "Unidade") e informa o número e o ano do DFD; a resposta mostra em que contratação entrou cada item. A UASG fica como terceiro campo (200331 por padrão). No PGC o número do DFD é único na UASG (no PCA 2027, nenhum dos 129 DFDs aparece em duas áreas); se o DFD for de outra área, a tela diz de qual.
5. O CSV do PCA 2027 é a base de testes.

6. A entrega 0 (saber se o CSV exportado durante o ciclo traz os DFDs enviados e ainda não aprovados) fica para o ciclo do PCA 2028, em 2027, quando houver DFDs enviados para testar. Até lá, a fase de elaboração não conta com esse CSV.
7. (Auditoria, 10/12/2026) A aba Ciclo vira o Início do gestor de PCA; o mapa de áreas é um de-para para `internal_departments`; achados sem tabela própria (aceito com motivo em `avisos_resolvidos`); publicado em tabela própria; execução calculada do vínculo; Q8 depois de gravar o código do item nas atas.

Tomadas em 14/12/2026 (entrega 3):

8. Complexidade e prazo de ETP+TR gravados pela gestora de PCA, com sugestão do sistema; o PGC continua oficial.
9. A prioridade da contratação terá método próprio da CGLIC, apresentado depois; até lá só a prioridade dos DFDs.
10. "Por mês" põe lado a lado o que as áreas pediram e o que o PGC e o calendário preveem.
11. Menu (14/12/2026): a área se chama **Planejamento** e vem logo depois do Início; abas DFDs · Contratações · Itens. A Consulta DFD virou o "Abrir DFD" dentro de DFDs (o DFD 360 já mostra a contratação de cada item); Cargas e Áreas foram para Ajustes, no grupo Planejamento.

Tomadas em 14/12/2026 (entrega 4):

12. A conferência com o PCA publicado fica na aba Contratações (coluna e filtro), e o histórico de alterações na janela da contratação.
13. A Q4 sai do plano: o objeto do DFD só aparece no publicado, depois da aprovação, e sem o número do DFD.
14. O servidor lê o publicado uma vez por dia; a gestora de PCA pode pedir a leitura na hora.

Tomadas em dezembro de 2026 (protótipo da coleta de demandas, seção 8.1):

15. As Coordenações e os pontos focais das Diretorias passam a usar o sistema para a coleta de demandas. Revê a decisão 3.
16. O ponto focal aceita ou devolve com motivo, mas não altera o pedido: quem ajusta é a Coordenação. Sem ponto focal vinculado, a demanda da unidade fica em rascunho.
17. A CGLIC cadastra os pontos focais, com titular e substituto por Diretoria.
18. O agrupamento em DFDs é livre; o sistema só sugere. No pacote para o PGC, material e serviço têm numeração própria, e o valor unitário é a média ponderada das estimativas, com a faixa de valores.
19. O DFD pode ser reaberto até a publicação do PCA, que o sistema detecta sozinho.
20. A CGLIC consolida por finalidade ou por PDM, e cada sugestão cria a sua contratação. Misturar PDMs pede confirmação. A divisão em lotes fica para o Termo de Referência. Itens lançados direto no PGC entram com aviso.
21. A CGLIC registra o nº da contratação dado pelo PGC, e a carga do CSV confirma.
22. Item sem orientação, sem código ou fora da lista não trava a demanda: gera um pedido à CGLIC. São cinco tipos: área, finalidade, item na tabela, código no catálogo e classificar item. Recusar exige resposta, e a Coordenação acompanha em "Meus pedidos à CGLIC".
23. Numeração: demanda no padrão do ComprasSUSP (AAAA + 5 dígitos + `-CGLIC-DGFNSP`) e pedido AAAA + 5 dígitos + `-PED`.
24. A lista de DFDs do ponto focal segue o padrão da lista de contratações da CGLIC: filtros, situação e ações em ícones; a linha abre o detalhe abaixo.

Tomadas em 28/12/2026 (coleta de demandas):

25. A CGLIC, como setor de contratações, cadastra as Diretorias, as Coordenações-Gerais e as Coordenações. O organograma de 2024 é só a carga inicial. O Gabinete é uma unidade como as outras: a CGLIC vincula o ponto focal dele quando houver.
26. Por enquanto, um usuário só pode ser ponto focal de uma unidade.
27. A Coordenação só edita a demanda que está com ela (Rascunho ou Devolvida para ajuste). Quando a situação muda, a demanda fica só para consulta, com os itens travados. Na construção, a trava é conferida no banco (RPC), não só na tela.
28. Remover da demanda, enquanto ela está com a Coordenação, um item com pedido pendente cancela o pedido, com registro no histórico.
29. Unidade extinta ou fundida é inativada, não excluída: deixa de cadastrar e enviar demandas novas e sai das listas de escolha; o histórico fica preservado e ela pode ser reativada. No protótipo, as demandas já enviadas seguem até o fim, e uma unidade com outras ativas abaixo dela só pode ser inativada depois delas.
30. O servidor pode usar a API do catálogo web para saber quais itens estão suspensos.
31. O cadastro Unidades Internas ganha o tipo e a unidade superior, no lugar de um cadastro novo só para a coleta (migration 361). A sigla continua obrigatória também nas Coordenações, porque é por ela que as alocações e as áreas do PGC se ligam à unidade. O Gestor de PCA passa a editar, com o coordenador e o gestor de saldos (escolha feita na construção, a confirmar).
32. A tabela que orienta a Coordenação (item, finalidade e instituições) é mantida pelo setor de contratações na própria tela: finalidades e instituições podem ser criadas a qualquer momento, sem depender de alteração no sistema.
33. Força Nacional não é instituição nessa tabela: é uma Diretoria (DFNSP) e fica no organograma, como quem pede.
34. Um código pode estar em mais de uma finalidade; no pacote do DFD ele é uma linha só, com a divisão por finalidade ao lado.
35. Pedido recusado pela CGLIC devolve a demanda à Coordenação, com a resposta como motivo, para trocar ou retirar o item. Ela não é reenviada com o item recusado. O item com pedido pendente espera fora do DFD, e o que já está em DFD não sai da demanda devolvida. O rascunho continua rascunho.
36. A coleta real começa no PCA 2028.
37. Quem é da Coordenação entra com o perfil Demandante, ligado a uma Coordenação só; a Coordenação pode ter várias pessoas (migration 362). O banco fecha a ele tudo o que não é da coleta: `usuario_ativo()` é falso para esse perfil, e o que é da coleta usa `conta_ativa()`.
38. Só o administrador (coordenador) dá o acesso e liga a pessoa à Coordenação. O ponto focal também é escolhido só por ele, entre pessoas já cadastradas, porque a escolha dá poder sobre as demandas da Diretoria (estendido na construção, a confirmar); o gestor de PCA consulta. Revê a decisão 25 nesse ponto.

Tomadas em 29/12/2026 (gravação das demandas):

39. Todas as pessoas da Coordenação veem e editam as mesmas demandas, com o registro de quem fez cada mudança. O ponto focal vê só as que a Coordenação já enviou, da Diretoria dele. A CGLIC vê todas.
40. O gestor de PCA (ou o coordenador) define o início e o fim da coleta. Fora do período, a Coordenação consulta, mas não cadastra nem envia. A exceção é a demanda devolvida, que ela corrige e reenvia. Sem período definido, a coleta fica fechada.
41. Para enviar, todo item precisa do valor estimado; no rascunho ele pode ficar em branco.
42. A Coordenação pode excluir o rascunho que nunca foi enviado; os pedidos dele sem resposta são cancelados.
43. A Coordenação só vê a finalidade confirmada pela CGLIC, e nela só o item com código e com instituição. Mudar os itens devolve a finalidade para "a revisar"; mudar nome, observação ou complementos, não.
44. A planilha recebida serviu só para criar as finalidades iniciais; daí em diante a CGLIC mantém a tabela pela tela.
45. Aprovar um pedido de área, finalidade ou item na tabela responde à Coordenação, mas não muda a tabela: a CGLIC faz a inclusão na aba Finalidades.
46. Nomes (29/12/2026): **ponto focal** é o nome geral de quem representa a unidade interna na coleta. O **Demandante** coloca as demandas da Coordenação; o **Requisitante** (titular e substituto), da Diretoria, junta as demandas da unidade e forma os DFDs. Nas seções e decisões anteriores, "ponto focal da Diretoria" é o Requisitante. Os vínculos ficam em Ajustes › Planejamento › Pontos focais, não mais numa aba de Demandas.
47. Demandante e Requisitante são papéis, não perfis de acesso (29/12/2026, migration 366). A pessoa é ligada a **uma unidade interna**, com qualquer perfil, e a unidade diz o papel: em todas ela coloca demandas; na **unidade requisitante** (caixa em Unidades Internas; as Diretorias já começam marcadas), também recebe as das unidades abaixo e forma o DFD. A demanda vai para a requisitante mais próxima, da própria unidade para cima. Não há mais titular e substituto: todos os ligados à unidade requisitante têm o mesmo poder, inclusive o de aceitar a própria demanda, e o histórico mostra quem fez. Revê as decisões 17, 26, 37, 38 (só o administrador continua ligando as pessoas) e 46.
48. Os DFDs são gravados (30/12/2026, migration 367). Só o Requisitante da unidade monta, com itens de demandas aceitas, e todos da unidade mexem nos mesmos DFDs. Ele copia o pacote, cria o DFD no PGC e registra aqui o nº, que não se repete; justificativa e nº de cada item ficam guardados como foram lançados. O item em DFD, lançado ou não, não muda nem sai da demanda: antes, o Requisitante o retira do DFD. O lançado só muda reaberto, até haver item do PCA daquele ano na leitura do PCA publicado. A demanda aparece como "Lançada no DFD" quando todos os itens dela estão em DFD com nº.
49. A CGLIC pode aprovar o pedido com ajuste (30/12/2026, migration 368): escolhe no catálogo o item e o código certos, ou outra finalidade da tabela, e o item da demanda troca na hora, sem voltar à unidade. Quantidade, valor, prazo e área continuam os da unidade. O pedido guarda o que foi pedido, e a resposta e o histórico dizem o que mudou e quem mudou.
50. Ao aprovar, a CGLIC também pode orientar o item (30/12/2026, migration 369): escolhe uma finalidade da tabela ou cadastra uma nova, já com o item e a área do pedido. A nova vale para todas as unidades na hora, salvo se a CGLIC desmarcar a caixa; a que já estava a revisar continua assim, salvo se marcar. Muda a decisão 45: só o pedido de área, e a aprovação sem escolher finalidade, continuam sem mexer na tabela. No pedido e no cadastro do item, "Para que usaria" passa a se chamar Finalidade; no pedido de área, Justificativa.
51. No item com finalidade orientada pela CGLIC, a unidade só vê os códigos Indicado e Alternativa (30/12/2026). Se nenhum serve, explica o que precisa: o item entra sem código e vira pedido à CGLIC. Sem orientação para o uso, a lista completa do catálogo continua.
52. O item é editado na mesma janela da inclusão (30/12/2026, migration 370), e dá para trocar tudo. Trocar item, código, área ou finalidade cancela o pedido pendente dele e, se preciso, cria outro; mudar só quantidade, valor, prazo ou prioridade mantém o pedido. O valor dos complementos é guardado à parte, dentro do valor unitário. A demanda mostra o valor total em destaque e avisa quando a soma é parcial.
53. Quem vai receber fica no item, não na política (30/12/2026, migration 371): cada linha tem o beneficiário e a quantidade dele. É opcional e pode ser parcial, porque a demanda é feita com dois anos de antecedência; o que falta aparece como "a definir". A demanda mostra o conjunto de cada beneficiário. O DFD não muda: continua somando por código. O campo da política passa a se chamar Público beneficiado e continua em texto.
54. Os beneficiários são os do cadastro de Emendas, e só a equipe de Emendas o mantém. Quem participa da coleta vê nome, sigla, município, UF, natureza jurídica e grupo, sem endereço nem contato; a área do item filtra a lista pelo grupo. O que falta entra pelo nome e aparece em Emendas › Beneficiários, para ser ligado ao cadastro.
