-- Cadastro de usuários do sistema (substitui auth.users do Supabase).
-- Autenticação: Keycloak do órgão (OIDC). LOGIN = preferred_username do token = APP_USER do APEX.
-- Perfis ficam em USER_ROLES (tabela gerada em 10_base_tabelas.sql). Usuário sem perfil não acessa nada.
CREATE TABLE tb_usuario (
  id               VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  login            VARCHAR2(255 CHAR) NOT NULL,
  email            VARCHAR2(255 CHAR),
  nome             VARCHAR2(250 CHAR),
  cpf              VARCHAR2(14 CHAR),
  ativo            NUMBER(1) DEFAULT 1 NOT NULL,
  bloqueado_ate    TIMESTAMP WITH TIME ZONE,
  id_legado        VARCHAR2(36 CHAR),
  criado_em        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  ultimo_acesso_em TIMESTAMP WITH TIME ZONE,
  CONSTRAINT pk_tb_usuario PRIMARY KEY (id),
  CONSTRAINT ck_tb_usuario_ativo CHECK (ativo IN (0, 1))
);
COMMENT ON COLUMN tb_usuario.id_legado IS 'UUID do usuário em auth.users (Supabase). Usado só na migração do histórico.';
-- Login sem diferenciar maiúsculas/minúsculas
CREATE UNIQUE INDEX uq_tb_usuario_login ON tb_usuario (LOWER(login));
CREATE UNIQUE INDEX uq_tb_usuario_email ON tb_usuario (LOWER(email));
