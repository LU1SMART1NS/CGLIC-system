-- Instalação do esquema do CGLIC no Oracle (executar com SQLcl ou SQL*Plus, a partir desta pasta,
-- conectado ao schema NOVO e vazio que será o dono das tabelas: @instalar.sql)
-- Requisitos: Oracle Database com APEX 24.2 instalado; schema com privilégios CREATE TABLE/VIEW/PROCEDURE/TRIGGER/SEQUENCE.
-- Não rode no schema do protótipo (já existe TB_USUARIO e TB_ARP_*): use um schema novo.
SET DEFINE OFF
SET SQLBLANKLINES ON
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

PROMPT == Usuários
@ddl/00_tb_usuario.sql

PROMPT == Tabelas
@ddl/10_base_tabelas.sql
@ddl/11_atas_itens_tabelas.sql
@ddl/12_contratos_tabelas.sql
@ddl/13_gestao_tabelas.sql
@ddl/14_alocacao_tabelas.sql
@ddl/15_plano_tabelas.sql
@ddl/19_outros_tabelas.sql
@ddl/20_financeiro_tabelas.sql
@ddl/30_emendas_tabelas.sql
@ddl/40_fiscalizacao_tabelas.sql

PROMPT == Índices
@ddl/10_base_indices.sql
@ddl/11_atas_itens_indices.sql
@ddl/12_contratos_indices.sql
@ddl/13_gestao_indices.sql
@ddl/14_alocacao_indices.sql
@ddl/15_plano_indices.sql
@ddl/20_financeiro_indices.sql
@ddl/30_emendas_indices.sql
@ddl/40_fiscalizacao_indices.sql

PROMPT == Chaves estrangeiras
@ddl/80_chaves_estrangeiras.sql

PROMPT == Segurança
@packages/pkg_seguranca.pks
@packages/pkg_seguranca.pkb
@packages/prc_pos_login.sql

PROMPT == Gatilhos de usuário (dependem do pkg_seguranca)
@ddl/99_gatilhos_usuario.sql

PROMPT == Dados de configuração (perfis, permissões, limites)
@seed/10_dados_base.sql

PROMPT == Conferência de objetos inválidos (deve listar zero linhas)
SELECT object_type, object_name FROM user_objects WHERE status <> 'VALID';

PROMPT == Pronto. Crie o primeiro Coordenador (troque pelos dados reais):
PROMPT    EXEC pkg_seguranca.criar_primeiro_coordenador('login.keycloak', 'email@mj.gov.br', 'Nome Completo');
