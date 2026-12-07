-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 10_base. Tabelas: 14.

CREATE TABLE alert_settings (
  key                            VARCHAR2(100 CHAR) NOT NULL,
  value                          NUMBER NOT NULL,
  updated_by                     VARCHAR2(36 CHAR),
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT alert_settings_pkey PRIMARY KEY (key),
  CONSTRAINT alert_settings_value_check CHECK ((((value >= 0) AND (value <= 3650))))
);

CREATE TABLE audit_logs (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  entity_type                    VARCHAR2(50 CHAR) NOT NULL,
  entity_id                      VARCHAR2(100 CHAR) NOT NULL,
  action                         VARCHAR2(20 CHAR) NOT NULL,
  old_data                       CLOB,
  new_data                       CLOB,
  user_id                        VARCHAR2(36 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT ck_audit_logs_old_data_json CHECK (old_data IS JSON),
  CONSTRAINT ck_audit_logs_new_data_json CHECK (new_data IS JSON),
  CONSTRAINT audit_logs_action_check CHECK (((action IN ('INSERT', 'UPDATE', 'DELETE')))),
  CONSTRAINT audit_logs_pkey PRIMARY KEY (id)
);

CREATE TABLE holidays (
  data                           DATE NOT NULL,
  nome                           VARCHAR2(150 CHAR) NOT NULL,
  tipo                           VARCHAR2(20 CHAR) NOT NULL,
  origem                         VARCHAR2(10 CHAR) NOT NULL,
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  meio_expediente                NUMBER(1) DEFAULT 0 NOT NULL,
  updated_by                     VARCHAR2(36 CHAR),
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_holidays_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT ck_holidays_meio_expediente_bool CHECK (meio_expediente IN (0, 1)),
  CONSTRAINT holidays_nome_check CHECK (((LENGTH(TRIM(nome)) > 0))),
  CONSTRAINT holidays_origem_check CHECK (((origem IN ('API', 'CALCULADO', 'MANUAL')))),
  CONSTRAINT holidays_pkey PRIMARY KEY (data),
  CONSTRAINT holidays_tipo_check CHECK (((tipo IN ('NACIONAL', 'DISTRITAL', 'PONTO_FACULTATIVO'))))
);

CREATE TABLE limites_lei_14133_art75 (
  ano                            NUMBER(10) NOT NULL,
  valor                          NUMBER(14,2) NOT NULL,
  decreto                        VARCHAR2(4000 CHAR) NOT NULL,
  updated_by                     VARCHAR2(36 CHAR),
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT limites_lei_14133_art75_ano_check CHECK ((((ano >= 2021) AND (ano <= 2100)))),
  CONSTRAINT limites_lei_14133_art75_decreto_check CHECK (((LENGTH(TRIM(decreto)) > 0))),
  CONSTRAINT limites_lei_14133_art75_pkey PRIMARY KEY (ano),
  CONSTRAINT limites_lei_14133_art75_valor_check CHECK (((valor > 0)))
);

CREATE TABLE permissions (
  key                            VARCHAR2(80 CHAR) NOT NULL,
  domain                         VARCHAR2(30 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT permissions_domain_check CHECK (((domain IN ('contracts', 'financial', 'allocations', 'departments', 'governance', 'reports', 'emendas', 'fiscalizacao')))),
  CONSTRAINT permissions_key_check CHECK (((REGEXP_LIKE(key, '^[a-z_]+\.[a-z_]+$')))),
  CONSTRAINT permissions_pkey PRIMARY KEY (key)
);

CREATE TABLE prazos_emendas (
  ano                            NUMBER(10) NOT NULL,
  mes                            NUMBER(10) NOT NULL,
  data_limite                    DATE NOT NULL,
  portaria                       VARCHAR2(4000 CHAR) NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT prazos_emendas_ano_check CHECK ((((ano >= 2021) AND (ano <= 2100)))),
  CONSTRAINT prazos_emendas_mes_check CHECK ((((mes >= 1) AND (mes <= 12)))),
  CONSTRAINT prazos_emendas_pkey PRIMARY KEY (ano, mes),
  CONSTRAINT prazos_emendas_portaria_check CHECK (((LENGTH(TRIM(portaria)) > 0)))
);

CREATE TABLE role_domain_scopes (
  role_id                        VARCHAR2(50 CHAR) NOT NULL,
  domain                         VARCHAR2(30 CHAR) NOT NULL,
  scope_type                     VARCHAR2(20 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT chk_role_domain_scope_valid CHECK (((((domain = 'contracts') AND (scope_type IN ('GLOBAL', 'ASSIGNED', 'UNIT'))) OR ((domain = 'allocations') AND (scope_type IN ('GLOBAL', 'UNIT', 'ARP')))))),
  CONSTRAINT role_domain_scopes_pkey PRIMARY KEY (role_id, domain, scope_type)
);

CREATE TABLE role_permissions (
  role_id                        VARCHAR2(50 CHAR) NOT NULL,
  permission_key                 VARCHAR2(80 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_key)
);

CREATE TABLE roles (
  id                             VARCHAR2(50 CHAR) NOT NULL,
  label                          VARCHAR2(100 CHAR) NOT NULL,
  is_system                      NUMBER(1) DEFAULT 0 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT ck_roles_is_system_bool CHECK (is_system IN (0, 1)),
  CONSTRAINT roles_pkey PRIMARY KEY (id)
);

CREATE TABLE sincronizacao_fontes (
  recurso                        VARCHAR2(40 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  em_andamento_desde             TIMESTAMP WITH TIME ZONE,
  em_andamento_por               VARCHAR2(36 CHAR),
  ultima_tentativa_em            TIMESTAMP WITH TIME ZONE,
  ultimo_sucesso_em              TIMESTAMP WITH TIME ZONE,
  ultimo_status                  VARCHAR2(10 CHAR),
  fontes_com_falha               VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  total_registros                NUMBER(10),
  mensagem                       VARCHAR2(4000 CHAR),
  CONSTRAINT ck_sincronizacao_fontes_fontes_com_falha_json CHECK (fontes_com_falha IS JSON),
  CONSTRAINT sincronizacao_fontes_pkey PRIMARY KEY (recurso, uasg),
  CONSTRAINT sincronizacao_fontes_recurso_formato CHECK (((REGEXP_LIKE(recurso, '^[a-z_]+$')))),
  CONSTRAINT sincronizacao_fontes_status CHECK ((((ultimo_status IS NULL) OR (ultimo_status IN ('SUCESSO', 'PARCIAL', 'ERRO'))))),
  CONSTRAINT sincronizacao_fontes_uasg_formato CHECK (((REGEXP_LIKE(uasg, '^\d{6}$'))))
);

CREATE TABLE uasgs_cadastro (
  codigo_uasg                    VARCHAR2(6 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR),
  municipio                      VARCHAR2(120 CHAR),
  sigla_uf                       VARCHAR2(2 CHAR),
  ativa                          NUMBER(1),
  encontrada                     NUMBER(1) DEFAULT 0 NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  codigo_orgao                   NUMBER(10),
  sigla_orgao                    VARCHAR2(80 CHAR),
  esfera_orgao                   VARCHAR2(1 CHAR),
  orgao_lido_em                  TIMESTAMP WITH TIME ZONE,
  CONSTRAINT ck_uasgs_cadastro_ativa_bool CHECK (ativa IN (0, 1)),
  CONSTRAINT ck_uasgs_cadastro_encontrada_bool CHECK (encontrada IN (0, 1)),
  CONSTRAINT uasgs_cadastro_codigo CHECK (((REGEXP_LIKE(codigo_uasg, '^[0-9]{6}$')))),
  CONSTRAINT uasgs_cadastro_coerente CHECK (((encontrada = (nome IS NOT NULL)))),
  CONSTRAINT uasgs_cadastro_esfera CHECK ((((esfera_orgao IS NULL) OR (esfera_orgao IN ('F', 'E', 'M'))))),
  CONSTRAINT uasgs_cadastro_pkey PRIMARY KEY (codigo_uasg),
  CONSTRAINT uasgs_cadastro_uf CHECK ((((sigla_uf IS NULL) OR (REGEXP_LIKE(sigla_uf, '^[A-Z]{2}$')))))
);

CREATE TABLE uasgs_grupo_gti (
  codigo_uasg                    VARCHAR2(6 CHAR) NOT NULL,
  grupo                          VARCHAR2(10 CHAR) NOT NULL,
  confirmado_por                 VARCHAR2(36 CHAR),
  confirmado_por_nome            VARCHAR2(200 CHAR),
  confirmado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uasgs_grupo_gti_codigo CHECK (((REGEXP_LIKE(codigo_uasg, '^[0-9]{6}$')))),
  CONSTRAINT uasgs_grupo_gti_grupo CHECK (((grupo IN ('LIGABOM', 'CNCG', 'CNPC', 'CONDPCI', 'CONSESP', 'OUTROS')))),
  CONSTRAINT uasgs_grupo_gti_pkey PRIMARY KEY (codigo_uasg)
);

CREATE TABLE user_roles (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  user_id                        VARCHAR2(36 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  role_id                        VARCHAR2(50 CHAR) NOT NULL,
  CONSTRAINT uq_user_roles_user_role UNIQUE (user_id, role_id),
  CONSTRAINT user_roles_pkey PRIMARY KEY (id)
);

CREATE TABLE user_scope_assignments (
  user_id                        VARCHAR2(36 CHAR) NOT NULL,
  domain                         VARCHAR2(30 CHAR) NOT NULL,
  scope_type                     VARCHAR2(20 CHAR) NOT NULL,
  scope_value                    VARCHAR2(100 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT chk_user_scope_assignment_valid CHECK (((((domain = 'contracts') AND (scope_type IN ('GLOBAL', 'ASSIGNED', 'UNIT'))) OR ((domain = 'allocations') AND (scope_type IN ('GLOBAL', 'UNIT', 'ARP')))))),
  CONSTRAINT user_scope_assignments_pkey PRIMARY KEY (user_id, domain, scope_type, scope_value)
);
