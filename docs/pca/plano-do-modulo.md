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
| Dados abertos, `1_consultarPgcDetalhe` (CNPJ `00394494000136`, ano, UASG) | servidor, de hora em hora | c, d | testado; só o PCA publicado |
| Dados abertos, `3_consultarPgcAgregacao` | servidor; só a data de atualização, como gatilho | c, d | testado |
| Dados abertos, `2_consultarPgcDetalheCatalogo` | servidor, sob demanda, por classe | b (Q10) | testado |
| Atas da SENASP já no sistema | banco | b (Q8) | pronto |
| Contratações no PNCP e dados abertos de compras | servidor | d (Q11, execução) | **a investigar** (base, lacuna 7) |

**Dúvida que decide a fase a.** Não sabemos se o CSV exportado *durante* o ciclo traz os DFDs enviados e ainda não aprovados. Teste proposto: pedir a uma área que envie um DFD de teste do PCA 2028 e exportar o CSV. A responsável já vê esse DFD no PGC.

- **Se trouxer:** a fase a funciona com cargas do CSV (uma por semana, ou quando ela quiser).
- **Se não trouxer:** o módulo continua útil nas fases b, c e d, e na fase a cobre o ciclo seguinte (DFDs devolvidos e reenviados aparecem depois da consolidação). Em paralelo, pedir à SEGES/MGI um relatório ou acesso aos DFDs enviados.

O módulo é montado para aceitar outra fonte de DFDs no lugar do CSV sem mudar as telas: a carga é um adaptador.

## 4. Modelo de dados

Tabelas novas, no esquema `public`, com o prefixo `pca_`.

| Tabela | Uma linha por | Campos principais |
|---|---|---|
| `pca_cargas` | carga (CSV ou servidor) | ano, UASG, origem, arquivo, quem, quando, contagens, resumo do que mudou |
| `pca_dfds` | DFD (ano, UASG, número) | área (código do PGC e sigla interna), objeto, prioridade, data pretendida, valor total, situação no módulo, primeira e última carga em que apareceu |
| `pca_itens` | item do DFD | número, classe, PDM, código, descrição, unidade, quantidade, valor unitário e total, nível (classe, PDM, item), número da contratação |
| `pca_alteracoes` | campo alterado entre duas cargas | DFD, item, campo, antes, depois, carga |
| `pca_achados` | regra disparada (Q1 a Q11) | regra, DFD, item, gravidade, situação (aberto, devolução pedida, resolvido, aceito com motivo), motivo, quem |
| `pca_devolucoes` | devolução feita no PGC | DFD, achados incluídos, despacho gerado, data registrada pela responsável, reenvio detectado |
| `pca_contratacoes` | contratação do PCA | número, título, categoria, datas, valor, situação no PGC, situação de execução no módulo, risco |
| `pca_areas` | área requisitante do PGC | código do PGC e sigla em `internal_departments` |
| `pca_relatorios_riscos` | relatório do art. 19 entregue | data, período, conteúdo congelado, quem |

Situações (base, seção 3.3):
- **DFD:** recebido → em triagem → devolver → devolvido → reenviado → apto → consolidado → publicado.
- **Contratação na execução:** planejada → em processo → contratada / adiada / cancelada / não realizada.

## 5. Perfis e permissões

Seguir o modelo das emendas (migration 155):
- **Perfil novo "Gestor de PCA"** (`gestor_pca`) para a responsável.
- **Permissões** `pca.view` e `pca.manage`.
- **Quem tem o quê:** o Coordenador tem as duas; Consulta só lê; os demais perfis não veem o menu.

As áreas requisitantes **não** usam o módulo na primeira versão. Elas continuam a receber a devolução pelo PGC, com o despacho que o módulo preparou. Uma visão de leitura por área (a qualidade dos próprios DFDs) fica para depois.

## 6. Telas

Área nova **PCA** no menu, com abas (`src/config/navigation.ts`):

| Aba | Rota | Para quê | Fase |
|---|---|---|---|
| Consulta DFD | `/pca/consulta` | Escolher a área requisitante, informar número e ano do DFD (a UASG vem por último, 200331 por padrão) e ver, item por item, em que contratação cada um entrou: número, título e situação da contratação; itens ainda sem contratação aparecem como tal. Avisa quando o DFD foi dividido em mais de uma contratação | b, c, d |
| Ciclo | `/pca` | Calendário interno (manual, 5.2), etapa atual, prazos, contagens por situação, última carga, botão "Importar CSV" | todas |
| DFDs | `/pca/dfds` | Fila de triagem. Trilho: Devolver · Atenção · Aptos · Todos. Filtros: área, regra, prioridade, valor. Linha abre o DFD 360 | a, b |
| DFD 360 | `/pca/dfds/:ano/:numero` | Itens com o nível marcado; achados; botão "Gerar despacho" (texto do modelo do manual, para copiar e colar no PGC); "Marcar como devolvido no PGC"; histórico de alterações | a, b |
| Itens | `/pca/itens` | Itens de todos os DFDs agrupados por item, PDM e classe, entre áreas: sugestão de agregação (Q9), ata vigente (Q8), valor fora da referência (Q10) | b |
| Contratações | `/pca/contratacoes` | Contratações do PCA, com prioridade, complexidade, data pretendida e calendário de contratação; conferência do consolidado com o publicado | b, c, d |
| Execução | `/pca/execucao` | Andamento de cada contratação; risco de não conclusão; contratações fora do PCA (Q11); "Gerar relatório de riscos" (art. 19) para julho, setembro e novembro | d |
| Áreas | `/pca/areas` | Qualidade por área ao longo dos ciclos (percentual de itens genéricos, devoluções, inclusões fora do prazo) | a, d |

**Consulta DFD.** A pessoa busca pela área requisitante e pelo número/ano do DFD. No banco, a chave é UASG + número/ano do DFD, que é como o PGC numera: o número é único na UASG, e a área só confirma. O ano do DFD pode ser diferente do ano do PCA (o DFD 102/2026 está no PCA 2027), então a tela procura em todos os PCAs carregados. A resposta vem do CSV, que traz o número da contratação de cada item. Os dados abertos só trazem o título da contratação; servem de reserva enquanto não houver carga. No PCA 2027, 10 dos 129 DFDs foram divididos em mais de uma contratação.

**Despacho.** É montado com os achados abertos do DFD, no texto do modelo do manual (seção 9.2), e é copiado para o "Devolver" do PGC. Quando a responsável marca o DFD como devolvido, o módulo espera o reenvio. O reenvio é reconhecido numa carga seguinte, pela mudança dos itens, e os achados resolvidos se fecham sozinhos.

## 7. Detector

As regras Q1 a Q11 da base de conhecimento (seção 5) rodam a cada carga, em função pura de `src/utils`, com testes. O banco recebe os achados pela RPC da carga.

| Regra | Primeira versão | Observação |
|---|---|---|
| Q1, Q2, Q3 (itens genéricos) | sim | o núcleo do problema |
| Q4 (lista no objeto) | sim | expressão regular no objeto (até 200 caracteres) |
| Q7 (datas concentradas) | sim | |
| Q9 (repetido entre áreas) | sim | |
| Q8 (ata vigente) | sim | cruza com as atas do sistema |
| Q10 (valor fora da referência) | depois | depende de consulta por classe ao endpoint 2 |
| Q6 (prioridade alta sem justificativa) | não | o campo não sai no CSV nem nos dados abertos |
| Q5 (itens na justificativa) | não | a justificativa não sai em nenhuma fonte; ver seção 10 |
| Q11 (fora do PCA) | depois | depende da lacuna 7 da base |

O achado aceito com motivo (por exemplo, item no PDM com justificativa registrada no acompanhamento do PGC) não volta a aparecer nas cargas seguintes.

## 8. Entregas

Cada entrega é uma PR para a `main`, com migration, RPC, telas e testes. As datas consideram o calendário interno do PCA 2028 e a execução do PCA 2027.

| # | Entrega | Inclui | Quando precisa estar pronta |
|---|---|---|---|
| 0 | Teste do CSV com DFD enviado | ação da responsável, sem código; feito no ciclo de 2027 (decisão 6) | quando houver DFDs enviados no ciclo do PCA 2028 |
| 1 | Base, importação e consulta | perfil Gestor de PCA e permissões; tabelas; importação do CSV com prévia do que muda; mapa de áreas; carga do PCA 2026 e 2027 como histórico; aba Ciclo; **Consulta DFD** | fim de janeiro/2027 |
| 2 | Triagem e devolução | detector Q1–Q4, Q7–Q9; abas DFDs e DFD 360; despacho; controle de devolvidos e reenviados | antes de 1/3/2027 (início da análise) |
| 3 | Consolidação | aba Itens; aba Contratações com prioridade, complexidade e calendário de contratação | antes de 2/4/2027 (início da consolidação) |
| 4 | Publicado e alterações | recurso `pca_publicado` na `sincronizar-fontes` (endpoints 1 e 3); conferência consolidado × publicado; histórico de alterações do PCA em execução | antes de 15/5/2027 (aprovação) |
| 5 | Execução e relatório de riscos | aba Execução; situação de cada contratação do PCA 2027; relatório do art. 19; não realizadas para o PCA seguinte | antes de julho/2027 (primeiro relatório) |
| 6 | Fora do PCA e áreas | Q10, Q11 (se a lacuna 7 for resolvida); aba Áreas | segundo semestre/2027 |

Decidido em 10/12/2026: a consolidação (entrega 3) vem antes do PCA publicado (entrega 4).

**Andamento da entrega 1 (10/12/2026):** feitos o perfil Gestor de PCA, as tabelas, a importação do CSV com prévia e a Consulta DFD (migration 331, área PCA com Consulta DFD e Cargas). O CSV do PCA 2027 da UASG 200331 (758 itens, 129 DFDs, 112 contratações) é a base de testes: uma amostra de 18 linhas está em `src/utils/__tests__/fixtures/`, e o arquivo inteiro passou no ensaio da migration em banco local. Faltam o mapa de áreas, a carga do PCA 2026 como histórico e a aba Ciclo. A migration ainda não foi aplicada no banco real.

## 9. Testes

- **Funções puras:** leitura do CSV, nível do item, cada regra do detector, diferença entre cargas, texto do despacho. Usam o CSV real do PCA 2027 com os dados pessoais trocados.
- **SQL:** RLS e RBAC das tabelas novas em `supabase/tests/` (o gestor de PCA grava, a consulta só lê, os demais não veem).
- **Servidor:** recurso `pca_publicado` em modo `dry`.
- **Tela:** layout no celular pelo `npm run e2e`.

## 10. Fora da primeira versão

- **Leitura da justificativa (Q5) e uso de IA.** Só seria possível se a responsável enviasse o PDF do DFD, um por vez. Com o PDF, o servidor extrairia a justificativa e uma IA sugeriria os itens do catálogo. A decisão sobre o uso de IA ficou para depois.
- **Visão das áreas requisitantes.**
- **Q6**, enquanto o campo não estiver em nenhuma fonte.
- **Gravação no PGC:** nunca.

## 11. Riscos

| Risco | Efeito | Resposta |
|---|---|---|
| O CSV do ciclo não traz os DFDs enviados | fase a só no reenvio | entrega 0 cedo; pedido à SEGES/MGI; demais fases não dependem disso |
| O PGC muda as colunas do CSV | a importação falha | leitura pelo nome da coluna, com mensagem clara do que faltou |
| MP 1.405/2026: novo CNPJ ou UASG | consultas vazias | CNPJ e UASG em configuração, nunca fixos no código das regras; consultar os dois CNPJs na transição |
| A responsável deixa de importar | dados velhos | a aba Ciclo mostra a idade da última carga e avisa antes de cada etapa do calendário |
| Códigos de área do PGC sem par interno | DFD sem área | tela de mapa de áreas; DFD aparece como "área não mapeada" |

## 12. Decisões

Tomadas em 10/12/2026:

1. Perfil próprio **Gestor de PCA** (`gestor_pca`).
2. Consolidação (entrega 3) antes do PCA publicado (entrega 4).
3. As áreas requisitantes não usam o módulo na primeira versão.
4. Tela **Consulta DFD** na entrega 1: a pessoa escolhe a área requisitante (a "Unidade") e informa o número e o ano do DFD; a resposta mostra em que contratação entrou cada item. A UASG fica como terceiro campo (200331 por padrão). No PGC o número do DFD é único na UASG (no PCA 2027, nenhum dos 129 DFDs aparece em duas áreas); se o DFD for de outra área, a tela diz de qual.
5. O CSV do PCA 2027 é a base de testes.

6. A entrega 0 (saber se o CSV exportado durante o ciclo traz os DFDs enviados e ainda não aprovados) fica para o ciclo do PCA 2028, em 2027, quando houver DFDs enviados para testar. Até lá, a fase de elaboração não conta com esse CSV.
