# ATAS no APEX — pacote para o app existente (COMPRASSUSP)

Acrescenta ao app atual a parte de Atas do sistema do git, sem alterar as tabelas TB_ARP_*.

## Ordem de execução (SQL Workshop > SQL Scripts, no schema do app)
1. `01_tabelas.sql`  — perfis, parâmetros de prazo, gestor da ata e histórico
2. `02_pkg_atas.sql` — segurança e regras (PKG_ATAS)
3. `03_views.sql`    — V_ATA_CARTEIRA, V_ATA_ITEM, V_ATA_RESUMO
4. No SQL Commands, uma única vez, cadastrar o primeiro Coordenador:
   `BEGIN pkg_atas.criar_primeiro_coordenador('seu.login.keycloak','Seu Nome','seu@email'); END;`
   (o login é o valor de APP_USER, em minúsculas)

## Páginas (criar no App Builder)
**Carteira de Atas** (adaptar a página 2): fonte `V_ATA_CARTEIRA`.
Trilho (botões/Radio Group, item P2_TRILHO) com a regra do git:
- Vigentes: `status_vigencia = 'VIGENTE'`
- Atenção: `faixa_prazo = 'ATENCAO'`
- Crítico: `faixa_prazo = 'CRITICO'`
- Encerradas: `status_vigencia = 'EXPIRADA'`
- Todas: sem filtro (inclui SEM_DATA)
Colunas: numero_ata, codigo_uasg, objeto, vigência fim, dias (classe_kpi_dias), gestor_nome (vazio = "Sem gestor"), total_itens, valor_total_fmt.
Link na linha → Ata 360 passando `ata_key`.

**Ata 360** (adaptar a página 3): cabeçalho de `V_ATA_CARTEIRA where ata_key = :P3_ATA_KEY`; itens de `V_ATA_ITEM` (Interactive Report). Saldo é provisório (ver aviso na view).

**Gestor da ata** (modal, só Coordenador): select de `tb_perfil_usuario` (perfil gestor/admin, ativo) + botão que chama `pkg_atas.atribuir_gestor(:P_ATA_KEY, :P_GESTOR)`. Histórico em `tb_arp_ata_gestor_hist`.

**Usuários** (só Coordenador): IG sobre `tb_perfil_usuario`; salvar via `pkg_atas.cadastrar_usuario`.

## Segurança (Shared Components > Authorization Schemes)
- `acesso`: função PL/SQL `RETURN pkg_atas.tem_acesso = 1;` — aplicar em todas as páginas (e trocar o esquema que hoje retorna true).
- `coordenador`: `RETURN pkg_atas.tem_perfil('admin');` — páginas Gestor e Usuários.

## Observações
- Validado só por parser (sqlglot) para tabelas e views; o package não foi compilado em Oracle. Rodar e me devolver erros, se houver.
- `ata_key` = NUMERO_ATA || '-' || CODIGO_UASG. Se NUMERO_ATA no seu banco não vier como `00059/2025`, o `ano` da view precisa de ajuste.
- Saldo "real" (cota SENASP, limite de adesão 2×, nota vinculada aos itens) é a próxima etapa.
