# Apex · Análise do aplicativo já implementado (versão 1.0 em homologação)

Fonte: exportação do aplicativo APEX "CGLIC - Gestão ComprasSusp" (alias `COMPRASSUSP`, id 720 na exportação, workspace `WS_CURSO6_AL_024`, compatibilidade 24.2, schema `WS_CURSO6_AL_024`). Analisados: definição da aplicação, componentes compartilhados, 9 páginas e os scripts de instalação. Comparado com [FUNCIONALIDADES.md](../FUNCIONALIDADES.md) e [PLANO-FASE-1-ATAS-E-CONTRATOS.md](PLANO-FASE-1-ATAS-E-CONTRATOS.md).

**Limite da análise:** a exportação não traz o DDL das tabelas `TB_ARP_*` nem o código dos packages `PKG_SYNC_INTEGRATION` e `PKG_SALDO_ARP` (chamados pelas páginas). O que se diz sobre eles vem só do uso nas páginas.

## 1. Veredito

O aplicativo é um **protótipo de consulta**, partindo do "App Modelo" do órgão: login SSO funcionando, uma home, uma consulta de atas, o detalhe de uma ata com itens e saldo, uma auditoria por item e um cadastro de unidades. Cobre, estimo, **menos de 10% do escopo da Fase 1** (estimativa minha, comparando 9 páginas com as telas do plano). Serve como **base de infraestrutura e de visual**. Não serve como base das regras de negócio: elas divergem das regras vigentes do sistema atual, e há três páginas e dois pontos de segurança que precisam ser refeitos antes de qualquer expansão.

## 2. Problema urgente de segurança (resolver antes de continuar)

1. **Segredos de autenticação em texto claro** no script de instalação `credenciais.sql` (que vai dentro da exportação): um segredo de cliente do Azure/Microsoft Entra e um do Keycloak, com os respectivos client ids. O arquivo já circulou em um `.zip`. **Recomendo rotacionar os dois segredos agora** e tirá-los do script: cadastrar a credencial pela interface (Shared Components › Credentials) em cada ambiente, nunca no código. Não reproduzi os valores aqui nem os copiei para o repositório.
2. **Nenhum controle de acesso efetivo.** O único Authorization Scheme ("Direitos de Administração") é uma função que devolve `true`. A tabela `TB_USUARIO` guarda nome, e-mail e CPF, mas não tem perfil. Hoje qualquer usuário autenticado pelo SSO lê e grava tudo. Isso contraria o modelo atual (6 perfis, escopo do gestor só sobre as próprias atas e contratos).
3. **Resíduos do modelo:** três esquemas de autenticação coexistem (Keycloak do MJ, Microsoft Entra e Contas do APEX) e a página de login ainda tem campos de usuário e senha. Deixar só o Keycloak.

## 3. Página por página

| Página | O que faz hoje | Aproveitar? | O que ajustar |
|---|---|---|---|
| 0 Global | Item `P0_ANO` sincronizado com `G_ANO` | Descartar | O ano global não é conceito do sistema atual; filtros ficam em cada tela. |
| 1 Início | 4 indicadores (total de atas, vigentes, itens homologados, valor registrado) e 4 atalhos | Aproveitar o desenho; refazer o conteúdo | Os números vêm de contagens simples sem escopo de gestor; "vigente" inclui ata sem data. Texto fixo "191 atas". Deve virar o Painel (avisos por categoria, faixas de prazo, gavetas). |
| 2 Consulta de Atas | Cards com filtros (ano, vigência, número, objeto), faixa de dias restantes, selo de adesão | Aproveitar a ideia e o layout de cards | Filtros por "lista de palavras mágicas" (`TODOS`, `NULL`, `%`...) devem virar filtros nativos (Faceted Search ou itens com LOV e valor nulo). Faixas de cor 90/60 dias diferem das réguas do sistema (crítico ≤30, atenção ≤90, parametrizáveis). Falta gestor, situação (vigentes/atenção/crítico/encerradas), papel da SENASP, GTI, consumo e alocação. |
| 3 Detalhes da Ata e Itens | Cabeçalho da ata e relatório de itens com saldo e selo de reconciliação | Aproveitar a estrutura (cabeçalho + relatório) | Veja problemas P1 e P2 abaixo. Cabeçalho tem órgão fixo `200331 - SENASP` no SQL. Faltam abas (Ações, Plano, Contratos, Reajuste). |
| 4 Auditoria do item | Cartões de reconciliação, notas de empenho, contratos e alocação por unidade do item | Aproveitar como esboço do Item 360 | Saldo é conta simplificada (ver P1). Faltam quantitativos por órgão, ata assinada, adesões, remanejamentos, limites de alocação. |
| 5 Unidades e Departamentos | Interactive Grid editável sobre `TB_ARP_DEPARTAMENTOS` | Aproveitar | Adicionar regras do atual: só desativa se em uso, mesclar unidades, edição só para coordenador/gestor de saldos, auditoria. |
| 10 Cadastrar empenho manual | Formulário que insere empenho à mão | **Descartar** | Sistema atual aboliu empenho manual: "erro da fonte se corrige na fonte" (retirado em 13/10/2026). Empenho vem do Contratos.gov.br e se vincula aos itens por regra. |
| 11 Cadastrar contrato | Formulário que insere contrato à mão ligado a empenhos manuais | **Descartar** | Contratos manuais foram removidos do sistema atual; contrato vem de Contratos.gov.br e se liga à ata por vínculo (automático ou da equipe). |
| 9999 Login | Página de login do modelo | Descartar | O SSO redireciona sem passar por ela; remover campos de senha. |

## 4. Problemas técnicos encontrados

| # | Problema | Efeito | Correção |
|---|---|---|---|
| P1 | **Saldo = homologado − soma dos empenhos do item**, e a "reconciliação" compara com o saldo da API do SIASG. | Diverge do sistema atual, em que a cota própria da SENASP, o limite de adesão, remanejamentos e a ata assinada definem o saldo; e só a nota **vinculada aos itens** conta como empenhado. O selo "Sincronizado/Divergente" pode mostrar o contrário da realidade. | Reimplementar em package PL/SQL (`pkg_saldo`) a partir das regras do sistema atual, com testes comparando amostra de atas com o sistema React. |
| P2 | A página 3 chama `pkg_sync_integration.sincronizar_itens_ata` **durante a abertura da página**, usa o item de outra página (`:P2_ID_ARP`) e engole qualquer erro (`WHEN OTHERS THEN NULL`). | Navegador dispara leitura da fonte; falhas silenciosas; página pode ficar lenta ou vazia sem aviso. Contraria "o navegador só lê" e "a tela diz o que não carregou". | Tirar a sincronização da página: job agendado (`DBMS_SCHEDULER`) grava o banco; a página só lê e mostra "não carregou" quando for o caso. |
| P3 | Regras e formatação dentro do SQL das páginas, com a mesma subconsulta repetida várias vezes (saldo calculado aparece 3-4 vezes por linha). | Difícil de manter, lento com volume e fácil de divergir. | Mover para views (`v_ata_resumo`, `v_item_saldo`) e packages; páginas só selecionam. |
| P4 | Gravação direta com `INSERT` nas páginas 10 e 11, sem checagem de perfil, sem versão para conflito de edição e sem auditoria. | Qualquer usuário grava; sem rastreio. | Páginas somem (ver acima); as gravações que ficarem passam por procedures com perfil, versão e auditoria. |
| P5 | CSS inline em cada página, mais um arquivo de tema de 86 KB. | Estilo duplicado e difícil de evoluir. | Consolidar no arquivo estático da aplicação e no Theme Roller. |
| P6 | Texto fixo com número de atas ("191 atas") e órgão fixo no cabeçalho. | Fica errado quando o dado muda. | Buscar do banco. |
| P7 | Vigência nula conta como vigente. | Atas sem data aparecem como em vigor. | Seguir a regra do sistema atual (sem data não conta como vigente). |

## 5. O que pode ser aproveitado

- **Autenticação por Keycloak do MJ** (OIDC, escopo `openid email profile`, usuário = `preferred_username`) e o processo pós-login. Já resolve a escolha de autenticação do plano. Falta ligar o e-mail do token ao cadastro de usuários/perfis.
- **Casca da aplicação:** tema Universal, navegação, breadcrumbs, PWA, proteção de sessão e de parâmetros por checksum (já habilitados), idioma pt-BR, `compatibility-mode 24.2`.
- **Visual:** cartões de indicadores e de atas, faixas de dias restantes, selos de situação e de adesão. Reaproveitar como componentes padronizados.
- **Estrutura Cabeçalho + Itens** (página 3) e a **grade de unidades** (página 5).
- **Tabelas e dados `TB_ARP_*`:** só depois de ver o DDL e comparar com o plano de dados. Se foram carregadas pela API, podem ser recarregadas pela nova sincronização em vez de migradas.

## 6. O que falta implementar (Fase 1, contra o plano)

| Etapa do plano | Já existe | Falta |
|---|---|---|
| 1.0 Fundação | SSO; tema; navegação básica | Perfis e permissões (6 perfis); tabela de usuários com perfil; escopo do gestor; auditoria; parâmetros de alerta; feriados; navegação por área e abas; ambientes e ACL de rede para as fontes; correção de segurança (§2) |
| 1.1 Carteira | Lista de atas (cards); itens da ata | Trilho de situação e contagens; filtros por gestor/GTI/papel/unidade; Carteira de Itens; **Carteira de Contratos (não existe)**; exportar; paginação e filtros na URL |
| 1.2 Telas 360 | Ata e item em versão básica | Ata 360 completa (abas, ações, contratos vinculados, prazo, fornecedor PNCP); Contrato 360 (inexistente); Item 360 com quantitativos por órgão, ata assinada, adesões, remanejamentos, registrado acima do homologado |
| 1.3 Gestão da carteira | Cadastro de unidades | Distribuição aos gestores, nível e complexidade, transferência temporária, vínculo contrato↔ata (automático e manual), Alocação com todas as travas |
| 1.4 Plano de gestão | — | Modelos, planos, tarefas, plano automático, avisos e Painel, "resolver aviso" com justificativa |
| 1.5 Reajuste e A montar | — | Reajuste da ata, A montar, prazo de entrega, importação do relatório |
| Sincronização | Chamada pontual na página (a retirar) | Jobs por recurso com validade, trava, limites e tratamento de erro; leitura de Contratos.gov.br, PNCP, Compras.gov.br |
| Migração do histórico | — | Tudo (ver plano, §6) |

## 7. Solução recomendada

Princípio: **aproveitar a casca e o visual, reconstruir o modelo de dados e as regras**, e só então abrir telas.

1. **Esta semana (segurança):** rotacionar os segredos; remover `credenciais.sql` dos scripts versionados; criar `TB_USUARIO_PERFIL` (e-mail, perfil, ativo) e Authorization Schemes por perfil; aplicar nas páginas, nos botões e nos processos; deixar só o Keycloak como autenticação.
2. **Congelar o escopo de modelo de dados:** fornecer o DDL atual. Decidir se `TB_ARP_*` evolui ou é substituído pelo modelo do plano (recomendo substituir, mantendo as chaves naturais do sistema atual: chave da ata `número/ano-UASG`, número do item da compra).
3. **Camada de negócio em packages:** `pkg_saldo`, `pkg_prazo` (réguas parametrizáveis), `pkg_vinculo`, `pkg_distribuicao`, `pkg_gestao_plano`, cada um validado contra o sistema React com um conjunto de atas de referência. Páginas passam a só chamar views e procedures.
4. **Sincronização fora das páginas:** `PKG_SYNC` (já existe um começo) rodando em `DBMS_SCHEDULER`; tabela de controle com validade, tentativa, trava e erro; tela de situação para o coordenador. Validar primeiro acesso a Compras.gov.br, PNCP e Contratos.gov.br a partir do banco do órgão (ACL e wallet).
5. **Ordem de entrega sugerida:** (a) perfis e segurança; (b) Carteira de Atas e Itens com saldo correto; (c) Ata 360 e Item 360; (d) Carteira e Contrato 360; (e) Distribuição e vínculos; (f) Painel e plano de gestão; (g) reajuste e A montar; (h) migração e corte. Cada passo termina com comparação de números contra o sistema atual.
6. **Remover do app:** páginas 0, 9999, 10 e 11, esquemas de autenticação não usados e CSS inline.

## 8. O que preciso para o próximo passo

1. **DDL** das tabelas `TB_ARP_*` e dos packages `PKG_SYNC_INTEGRATION` e `PKG_SALDO_ARP` (para avaliar o modelo e o que já está sincronizado).
2. Confirmar se o banco consegue acessar as APIs externas a partir do ambiente do órgão (hoje a sincronização usa essas chamadas, e nada nos arquivos mostra se funciona em homologação).
3. Informação de como o schema `TB_ARP_*` foi carregado (API, planilha, importação do sistema atual) e se há dados que **não** podem ser perdidos.
4. Se posso, nas próximas etapas, produzir os scripts SQL e PL/SQL (tabelas de perfil, packages, views) e os ajustes de páginas em formato de arquivos para vocês importarem no App Builder.
