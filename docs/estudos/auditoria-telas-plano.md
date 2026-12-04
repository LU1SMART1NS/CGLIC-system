# Auditoria das telas de ponta a ponta: plano

Plano de 03/12/2026. Objetivo: passar por todas as telas do sistema e deixá-las mais simples, sem a infinidade de informações de hoje, e apontar no caminho dado errado, lento ou que falha calado.

Decisões do usuário (03/12/2026):

- **Alcance:** o que é pequeno e óbvio já vira PR; mudança maior só depois de aprovada tela por tela.
- **Perfis:** todos — Coordenador (A), Gestor de atas e contratos (G), Gestor de saldos (GS), Emendas da CAEP (GE) e Consulta (L).
- **Foco:** simplificação visual **e** dados (leitura cortada em 1.000, falha sem aviso, tela lenta), no molde de `telas-leituras-auditoria.md`.

## 1. Régua: o que é "tela carregada"

Escrita antes de olhar as telas, para todos os agentes julgarem igual. Os números são o ponto de partida e podem ser calibrados depois da 1ª área.

| Critério | Limite | Por quê |
|---|---|---|
| Cartões/indicadores no topo | até 4 | mais que isso ninguém lê |
| Linhas do cartão (Início, 360) | até 3 | já decidido (`inicio-padrao-paineis`, `cartao-360-celular`) |
| Colunas visíveis na tabela (computador) | até 7; no celular, até 3 | o resto vai para a gaveta ou "escolher colunas" |
| Ação principal por tela | 1 botão primário (#0c326f) | padrão gov.br do sistema |
| Filtros visíveis | trilho de situações + até 3; o resto em "Mais filtros" | padrão `trilho-filtros-secoes` |
| Mesmo dado repetido | nunca (cartão × tabela × faixa) | repetição é o maior gerador de ruído |
| Avisos | só do perfil que age sobre eles | `avisos-saldo-so-gestor-saldo`, `visibilidade-perfis` |
| Texto de ajuda fixo na tela | até 1 linha; o resto em "?" | |
| Dados | toda leitura com paginação e ordem única; falha mostra "não carregou", nunca "0" ou "nenhum" | `painel-fontes-nao-mascaram-falha` |
| Tempo | tela útil em até 3 s; nenhuma leitura acima de 8 s | `supabase-sobrecarga-2026-10-14` |

**O que nunca entra como "simplificação":** inventar dado, esconder dado da fonte que o gestor precisa para decidir, ou desfazer decisão já aprovada (ver etapa 4).

## 2. Inventário automático

- Script do Playwright (reaproveita `e2e/`) que abre as 51 rotas, cada aba e as gavetas principais, para cada perfil, em 1440px e 375px.
- Para cada tela grava: foto, nº de cartões, colunas, botões, filtros, caracteres de texto, pedidos ao banco, linhas por pedido (marca quem volta com 1.000 exatas), tempo até a tela útil e erros no console.
- Saída: `.claude/relatorios/auditoria-telas-2026-12/` (fotos + `inventario.json`) e uma nota de 0 a 10 de "carga" por tela, que ordena a fila.
- **Nada grava no banco:** só abre e lê.

## 3. Auditoria por área (agentes em paralelo)

Um agente por área, com o código, as fotos, o inventário e esta régua. Cada um aplica crítica de design, textos da tela e acessibilidade, e a leitura rota → componente → hook → serviço → tabela.

| Área | Telas |
|---|---|
| Início e Distribuição | `/instrumentos`, `/atas/distribuicao`, `/emendas/inicio`, `/prazos` |
| Carteira e 360 | `/atas`, `/contratos`, `/itens`, Ata 360, Item 360, Contrato 360 |
| Alocação e Vínculos | `/alocacao`, `/atas/saldos-unidade`, `/atas/orgaos-participantes`, `/vinculacao/*` |
| Financeiro | `/empenhos`, `/pagamentos`, `/pagamentos/previsao`, `/previsao` |
| Emendas | `/emendas/*` (pedidos, parlamentares, kits, beneficiários, itens) |
| Fiscalização, Administração e acesso | Fiscalização, `/admin/*`, modelos, login e senhas |

Ficha por tela: **tirar**, **juntar**, **mandar para gaveta/aba**, **texto a encurtar**, **dado errado/lento**, e para cada proposta: tamanho (pequeno / maior), perfis afetados e arquivo:linha.

## 4. Conferência contra as decisões já tomadas

Um agente separado confere cada proposta contra as decisões registradas (memórias do projeto, `docs/estudos/`, `docs/regras-de-dados.md`). Toda proposta recebe uma de três marcas:

- **livre** — não contraria nada;
- **contraria decisão** — cita qual; só sai com nova aprovação;
- **muda regra de dado** — sai da fila de simplificação e vira item de dados.

## 5. Relatório e protótipos

- Relatório publicado como página, em ordem de prioridade (carga × uso × perfis afetados).
- Mudanças maiores ganham protótipo com os componentes reais num worktree descartável (padrão `design-padrao-do-sistema`).
- Aprovação tela por tela.

## 6. Execução

- **Pequeno e livre** (dado repetido, rótulo longo, coluna sobrando, aviso no perfil errado): PR direto, um por área.
- **Maior ou que contraria decisão:** só após aprovação.
- Todo PR: `tsc -p tsconfig.app.json`, `npm run e2e` (celular) e conferência no navegador com o perfil afetado.
- Ao fim de cada área, o inventário roda de novo e mostra a nota de carga antes × depois.

## Pré-requisito em aberto

O sistema não tem "ver como perfil". Para fotografar as telas de cada perfil é preciso uma sessão salva por perfil (`npm run e2e:login`, com a senha digitada pelo próprio usuário no navegador). A sessão salva atual é de 14/10/2026 e cobre um usuário só.
