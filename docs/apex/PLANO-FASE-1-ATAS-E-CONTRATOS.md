# Apex · Plano da Fase 1: Atas e Contratos

Alvo: **Oracle APEX 24.2.1**, instalado no ambiente do órgão. Base de partida: [docs/FUNCIONALIDADES.md](../FUNCIONALIDADES.md).
Decisões do solicitante: começar por Atas e Contratos; migrar também o histórico; ambiente do órgão (não é nuvem Oracle).

## 1. Escopo da Fase 1

**Dentro**
- Início › grupo *Atas e Contratos*: Painel (avisos, gavetas, faixas de prazo) e Distribuição aos gestores (atribuição, nível do gestor, complexidade, transferência temporária, divergências, vínculo automático).
- Carteira: Atas (Registradas e A montar), Contratos, Itens.
- Telas de detalhe: Ata 360, Contrato 360 (abas Ações, Plano, Itens, Histórico), Item 360.
- Plano de gestão e Modelos de Gestão (tarefas, módulos, plano automático).
- Reajuste da ata, quantitativo da ata assinada, prazo de entrega, fornecedor PNCP, importação do relatório do Contratos.gov.br.
- Ajustes necessários ao núcleo: Perfis e Usuários, Regras de Alertas, Feriados, Grupos das UASGs, Unidades Internas.
- Sincronização das fontes que alimentam esse núcleo.

**Fronteira (decidir no início da fase; recomendação entre parênteses)**
- Alocação e Vínculos de contrato à ata: o Item 360 e a Distribuição dependem deles. (Entram, por serem parte do ciclo de Atas e Contratos.)
- Abas Empenhos e Pagamentos do Contrato 360, Financeiro, Emendas, Fiscalização: (Fase 2 em diante. No Contrato 360 aparecem só como leitura dos dados sincronizados, sem ciclo de pagamento.)

## 2. Premissas técnicas a confirmar com a TI do órgão

| Item | Por quê |
|---|---|
| Versão do Oracle Database e edição | O APEX 24.2 tem requisito mínimo de banco (conferir nas notas de instalação); a versão decide o uso de tipo JSON nativo, BOOLEAN e outras funções. |
| ORDS (versão, servidor web) e HTTPS | Serve as páginas e eventuais endpoints REST. |
| Saída para a internet a partir do banco | Compras.gov.br, PNCP, Contratos.gov.br, STA, Portal da Transparência e Banco Central precisam de ACL de rede (`DBMS_NETWORK_ACL_ADMIN`) e Oracle Wallet com a cadeia de certificados. É o maior risco de infraestrutura. |
| Autenticação | Usuários do APEX, LDAP/SSO do órgão ou gov.br. Define como migrar os usuários atuais (hoje Supabase Auth, por e-mail). |
| Ambientes | Desenvolvimento, homologação e produção, e quem exporta/importa as aplicações. |
| Backup e janela de manutenção | Necessários para o corte. |
| Tamanho dos dados | Volume atual do Postgres, para dimensionar a carga. |

## 3. Arquitetura-alvo

- **Schemas:** `CGLIC_DATA` (tabelas, views, packages de negócio), `CGLIC_SYNC` (leitura das fontes, com privilégio de rede) e o workspace APEX apontando para `CGLIC_DATA`.
- **Aplicação:** uma app APEX com Authorization Schemes por perfil, navegação em dois níveis (menu de áreas + abas), em Universal Theme com estilo gov.br personalizado.
- **Regra de negócio fora das páginas:** toda gravação passa por procedures de packages PL/SQL (equivalente às RPCs de hoje, que já conferem perfil e versão). As páginas só chamam essas procedures.
- **Escopo do gestor** (hoje RLS "ASSIGNED"): VPD ou views filtradas pelo usuário logado sobre `ata_managers` e `contract_managers`.
- **Auditoria:** gatilhos equivalentes ao `trg_audit_log_capture`, mais retenção de 30 dias para o que o servidor grava.

## 4. Mapa de telas (React → APEX)

| Tela atual | Componente APEX | Observações |
|---|---|---|
| Painel (cartões, faixas, gavetas) | Região de Cards + Charts + Interactive Report de avisos | Funil de avisos vira view única; "Resolver aviso" é modal com justificativa obrigatória. |
| Distribuição (filas) | Páginas com Interactive Grid e modais; abas por região | Seleção em lote, sugestão de gestor e barra de ocupação exigem JS dinâmico. |
| Carteira de Atas, Itens, Contratos | Interactive Report com filtros salvos em URL e trilho de situação | Contagens independentes dos filtros: regiões de resumo próprias. Exportar Excel nativo. |
| Ata 360, Contrato 360, Item 360 | Página com cabeçalho fixo (Hero), abas e regiões | Abas na URL; "Voltar" pela origem. |
| Plano de gestão e Modelos | Interactive Grid mestre-detalhe (modelo › macrotarefa › tarefa) | Editor de regra de tarefa em modal. |
| Reajuste, ata assinada, prazo, fornecedor PNCP | Modais com validação em PL/SQL | |
| Importar relatório / A montar | Upload de arquivo + processamento | Leitura de PDF: ver risco R2. |
| Usuários, Perfis, Regras, Feriados, Unidades | Formulários e Interactive Grids | |

## 5. Regras de negócio que viram PL/SQL

Todas hoje em TypeScript e/ou em RPC do Postgres. Prioridade por criticidade:

1. **Saldos e quantitativos:** cota própria da SENASP, limite de adesão (2× o registrado), remanejado a menos (cessão), ata assinada provisória x definitiva, registrado acima do homologado.
2. **Vínculos:** contrato↔ata automático (mesma compra + fornecedor + itens), efeito no gestor, descartes, "não pertence a nenhuma ata".
3. **Distribuição:** complexidade (Baixa/Média/Alta por itens e categoria), nível do gestor e capacidade, subida sugerida, transferência temporária.
4. **Motor de prazos e avisos:** réguas de `alertRules`, gatilhos de vigência, escopo cumprido do contrato.
5. **Reajuste das atas:** data-base, ciclos, IPCA/Focus (ON AGU 100/2025).
6. **Plano de gestão:** aplicação de modelos, prazo efetivo, plano automático diário.
7. **Princípio transversal:** automação nunca apaga trabalho humano; marca "a conferir" e o coordenador decide com justificativa.

## 6. Modelo de dados e migração do histórico

### 6.1 Classificação das tabelas da Fase 1

| Classe | Tratamento | Tabelas (de `docs/migrations.md`) |
|---|---|---|
| **A. Trabalho humano: migrar sem perda** | Extrair e carregar com reconciliação | `ata_managers`, `contract_managers`, `gestor_niveis(_historico)`, `instrument_complexity_overrides`, transferências temporárias, `ata_item_quantidade_assinada`, `ata_item_assinada_registros`, `ata_item_remanejamentos`, `ata_item_continua_orgao`, `adesao_quantidade_informada`, `atas_fornecedor_pncp`, `arp_item_contract_links` (+ dismissals), `contract_ata_descartes`, `contract_sem_ata_confirmacoes`, `vinculo_automatico_a_conferir/decisoes`, `contrato_item_quantidade_ajustes`, `contrato_item_divisoes(_unidades)`, `arp_allocations` e `item_allocation_state`, `internal_departments`, `ata_task_*` e `contract_task_*` (modelos, planos, tarefas), `plano_automatico_*`, `avisos_resolvidos`, `distribuicao_avisos`, `ata_reajustes` e parâmetros, `ata_prazo_entrega`, `atas_a_montar_rascunhos`, `ata_divisao_unidades`, usuários e perfis, `audit_logs`, `alert_settings`, `holidays`, grupos GTI. |
| **B. Espelho das fontes: recarregar pela sincronização** | Não migrar; a primeira sincronização reconstrói. Exceção: o que só existe no sistema como histórico (ex.: `itens_ata_unidades_historico`, o histórico de registrado só começa quando o sistema passou a gravá-lo). | `atas_registro_preco`, `itens_ata`, `contratos_oficiais`, `itens_contrato`, `atas_participacao`, `uasgs_cadastro`, `atas_a_montar_compras`, `indices_precos_mensais`, cópias de detalhes. |
| **C. Derivadas: recriar** | Views e funções reescritas | `v_arp_item_saldo_detalhado`, `v_item_quantitativos_orgaos`, `v_ata_reajuste_resumo`, `v_atas_a_montar`, `v_contrato_execucao` etc. |

A classificação exata, tabela a tabela, é o primeiro entregável da Etapa 1.0 (inventário do esquema a partir de `supabase/migrations`, 329 arquivos).

### 6.2 Conversão de tipos (Postgres → Oracle)

| Postgres | Oracle (ajustar à versão do banco) |
|---|---|
| `uuid` | `RAW(16)` ou `VARCHAR2(36)`; manter os mesmos valores para preservar vínculos e links já gravados |
| `text` | `VARCHAR2(4000)` ou `CLOB` |
| `numeric`, `integer` | `NUMBER` com escala explícita (valores monetários e quantidades) |
| `boolean` | `NUMBER(1)` com check, ou `BOOLEAN` se a versão permitir |
| `timestamptz`, `date` | `TIMESTAMP WITH TIME ZONE`, `DATE` |
| `jsonb` | `JSON` (se disponível) ou `CLOB` com `IS JSON` |
| enums/`check` | `VARCHAR2` com `CHECK` ou tabela de domínio |
| RLS e `SECURITY DEFINER` | Authorization Schemes, VPD e packages com `AUTHID DEFINER` |

### 6.3 Processo de carga

1. Exportar do Postgres tabela a tabela (CSV com `COPY`), sem passar pelo navegador.
2. Carregar em tabelas de preparação (`STG_*`) por SQLcl `LOAD` ou SQL*Loader/external tables.
3. Transformar e inserir nas tabelas finais por script PL/SQL idempotente, preservando chaves.
4. **Usuários:** reconciliar por e-mail; mapear os 6 perfis para as roles do APEX; ex-usuários permanecem como histórico (autoria preservada), sem acesso.
5. **Reconciliação automática:** contagem por tabela, somas de quantidades e valores, amostras por ata/contrato e comparação de totais por gestor. Relatório assinado antes do corte.
6. **Ensaios:** pelo menos dois ensaios completos em homologação, com medição de tempo; só então agendar o corte.
7. **Corte:** congelar gravações no sistema atual, extrair o delta final, carregar, validar, liberar. Sistema atual fica em somente leitura por um período de retorno.

## 7. Sincronização com as fontes

Recursos da Fase 1: `contratos`, `atas`, `saldos_itens`, `itens_contratos`, `unidades_itens`, `atas_participacao`, `contratos_participantes`, `cadastro_uasgs`, `atas_a_montar`, `reajuste_atas` (inclui índices do Banco Central).

- Implementação em `DBMS_SCHEDULER` + `APEX_WEB_SERVICE` (ou `UTL_HTTP`), com a mesma lógica de hoje: validade por recurso, trava em `sincronizacao_fontes`, orçamento de tempo por execução, prazo de 30 s por chamada, cache de 1 dia e sem insistir quando o PNCP responde 429.
- Atenção aos comportamentos conhecidos: PNCP sem `tamanhoPagina` devolve só 10 registros; numeração diferente entre PNCP e Compras.gov.br; fornecedor estrangeiro sem CNPJ; Contratos.gov.br sem consulta de atas.
- Botão "Atualizar" do coordenador continua forçando a sincronização.
- Cada recurso é conferido contra o resultado do sistema atual (as duas bases lado a lado) antes do corte.

## 8. Etapas e entregas

| Etapa | Entrega | Critério de pronto |
|---|---|---|
| 1.0 Fundação | Inventário do esquema e classificação das tabelas; ambiente de desenvolvimento; ACL e wallet validados; schemas; usuários e perfis; tema gov.br; navegação | Uma chamada real a cada fonte funcionando a partir do banco |
| 1.1 Leitura da Carteira | Atas, Itens, Contratos (listas, filtros, trilhos, exportar), sincronização dos recursos base | Totais iguais aos do sistema atual |
| 1.2 Telas 360 | Ata 360, Contrato 360, Item 360 (quantitativos, ata assinada, adesões, remanejamentos) | Saldos e quantitativos iguais em amostra de atas |
| 1.3 Gestão da carteira | Distribuição, nível/complexidade, transferência, vínculo automático e em massa, Alocação | Ciclo completo de atribuir e vincular |
| 1.4 Plano de gestão | Modelos, planos, tarefas, plano automático, avisos e Painel | Avisos iguais aos do sistema atual |
| 1.5 Reajuste e A montar | Reajuste da ata, A montar, prazo de entrega, importação de relatório | Leituras de PDF resolvidas (R2) |
| 1.6 Migração e homologação | Ensaios de carga, reconciliação, testes com usuários, treinamento | Relatório de reconciliação aprovado |
| 1.7 Corte | Congelamento, carga final, liberação | Aceite da coordenação |

## 9. Riscos

| # | Risco | Mitigação |
|---|---|---|
| R1 | Banco sem acesso externo ou sem certificados | Validar na Etapa 1.0; plano B: serviço intermediário do órgão que busca as fontes e entrega ao banco. |
| R2 | Leitura de PDF (minuta da ata, TR, relatório do Contratos.gov.br) é difícil em PL/SQL | Serviço auxiliar externo que devolve JSON; ou manter entrada manual na primeira versão. |
| R3 | Perda de trabalho humano na migração | Classe A com reconciliação obrigatória; dois ensaios; sistema antigo em leitura após o corte. |
| R4 | Telas muito interativas fora do padrão do APEX (seleção em lote, mesa de trabalho, barras de ocupação) | Prototipar cedo na Etapa 1.3; aceitar desenho APEX nativo onde o ganho de fidelidade for pequeno. |
| R5 | Regras de negócio em dois lugares durante a convivência | Congelar mudanças de regra no sistema atual durante a Fase 1; mudanças só com decisão da coordenação. |
| R6 | Documentação existente desatualizada (126 vs 329 migrations; perfil `gestor_fiscalizacao` ausente) | Etapa 1.0 parte do código e das migrations, não dos documentos. |
| R7 | Código de aditivo/rescisão/encerramento sem tela hoje | Não migrar na Fase 1; decidir com a coordenação se entra depois. |

## 10. Decisões pendentes (preciso de resposta para começar a Etapa 1.0)

1. Alocação e Vínculos entram na Fase 1, como recomendado?
2. Versão e edição do Oracle Database, e se há acesso do banco à internet (item mais crítico).
3. Autenticação: usuários do APEX, LDAP/SSO do órgão ou gov.br?
4. Posso receber, ou alguém do órgão pode gerar, um dump do Postgres/Supabase (ou acesso de leitura) para a classificação e os ensaios de carga?
5. Há prazo desejado para o corte?
