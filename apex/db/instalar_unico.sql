-- ===== ddl/00_tb_usuario.sql =====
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

-- ===== ddl/10_base_tabelas.sql =====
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

-- ===== ddl/11_atas_itens_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 11_atas_itens. Tabelas: 31.

CREATE TABLE adesao_quantidade_informada (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  aprovada_em                    TIMESTAMP NOT NULL,
  quantidade                     NUMBER(18,4) NOT NULL,
  documento_sei                  VARCHAR2(8 CHAR) NOT NULL,
  justificativa                  VARCHAR2(4000 CHAR),
  informado_por_user_id          VARCHAR2(36 CHAR),
  informado_por_nome             VARCHAR2(150 CHAR) NOT NULL,
  informado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT adesao_quantidade_informada_documento_sei_check CHECK (((REGEXP_LIKE(documento_sei, '^[0-9]{8}$')))),
  CONSTRAINT adesao_quantidade_informada_justificativa_check CHECK ((((justificativa IS NULL) OR ((LENGTH(TRIM(justificativa)) >= 15) AND (LENGTH(TRIM(justificativa)) <= 500))))),
  CONSTRAINT adesao_quantidade_informada_pkey PRIMARY KEY (item_key, uasg, aprovada_em),
  CONSTRAINT adesao_quantidade_informada_quantidade_check CHECK ((((quantidade > 0) AND (quantidade = trunc(quantidade))))),
  CONSTRAINT adesao_quantidade_informada_uasg_check CHECK (((uasg IN ('200330', '200331'))))
);

CREATE TABLE ata_item_adesao_conferida (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  aprovada_em                    VARCHAR2(19 CHAR) NOT NULL,
  remanejamento_id               VARCHAR2(36 CHAR) NOT NULL,
  decisao                        VARCHAR2(10 CHAR) NOT NULL,
  decidido_por_user_id           VARCHAR2(36 CHAR),
  decidido_por_nome              VARCHAR2(150 CHAR) NOT NULL,
  decidido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ata_item_adesao_conferida_decisao_check CHECK (((decisao IN ('MESMO', 'DIFERENTES')))),
  CONSTRAINT ata_item_adesao_conferida_pkey PRIMARY KEY (item_key, uasg, aprovada_em),
  CONSTRAINT ata_item_adesao_conferida_uasg_check CHECK (((REGEXP_LIKE(uasg, '^[0-9]{6}$'))))
);

CREATE TABLE ata_item_assinada_registros (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  documento_sei                  VARCHAR2(8 CHAR) NOT NULL,
  justificativa                  VARCHAR2(4000 CHAR),
  quantidades                    CLOB NOT NULL,
  total                          NUMBER(18,4) NOT NULL,
  informado_por_user_id          VARCHAR2(36 CHAR),
  informado_por_nome             VARCHAR2(150 CHAR) NOT NULL,
  informado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_ata_item_assinada_registros_quantidades_json CHECK (quantidades IS JSON),
  CONSTRAINT ata_item_assinada_registros_documento_sei_check CHECK (((REGEXP_LIKE(documento_sei, '^[0-9]{8}$')))),
  CONSTRAINT ata_item_assinada_registros_justificativa_check CHECK ((((justificativa IS NULL) OR ((LENGTH(TRIM(justificativa)) >= 15) AND (LENGTH(TRIM(justificativa)) <= 500))))),
  CONSTRAINT ata_item_assinada_registros_pkey PRIMARY KEY (id)
);

CREATE TABLE ata_item_continua_orgao (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  quantidade                     NUMBER(18,4) NOT NULL,
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  marcado_por_user_id            VARCHAR2(36 CHAR),
  marcado_por_nome               VARCHAR2(150 CHAR) NOT NULL,
  marcado_em                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ata_item_continua_orgao_justificativa_check CHECK ((((LENGTH(TRIM(justificativa)) >= 15) AND (LENGTH(TRIM(justificativa)) <= 500)))),
  CONSTRAINT ata_item_continua_orgao_pkey PRIMARY KEY (item_key, uasg),
  CONSTRAINT ata_item_continua_orgao_quantidade_check CHECK ((((quantidade > 0) AND (quantidade = trunc(quantidade))))),
  CONSTRAINT ata_item_continua_orgao_uasg_check CHECK (((REGEXP_LIKE(uasg, '^[0-9]{6}$'))))
);

CREATE TABLE ata_item_quantidade_assinada (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  nome_orgao                     VARCHAR2(200 CHAR),
  quantidade                     NUMBER(18,4) NOT NULL,
  CONSTRAINT ata_item_quantidade_assinada_pkey PRIMARY KEY (item_key, uasg),
  CONSTRAINT ata_item_quantidade_assinada_quantidade_check CHECK ((((quantidade >= 0) AND (quantidade = trunc(quantidade))))),
  CONSTRAINT ata_item_quantidade_assinada_uasg_check CHECK (((REGEXP_LIKE(uasg, '^[0-9]{6}$'))))
);

CREATE TABLE ata_item_remanejamentos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg_origem                    VARCHAR2(6 CHAR) NOT NULL,
  quantidade                     NUMBER(18,4) NOT NULL,
  uasg_destino                   VARCHAR2(6 CHAR),
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  confirmado_por_user_id         VARCHAR2(36 CHAR),
  confirmado_por_nome            VARCHAR2(150 CHAR) NOT NULL,
  confirmado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeito_em                    TIMESTAMP WITH TIME ZONE,
  desfeito_por_nome              VARCHAR2(150 CHAR),
  CONSTRAINT ata_item_remanejamentos_check CHECK ((((uasg_destino IS NULL) OR (uasg_destino <> uasg_origem)))),
  CONSTRAINT ata_item_remanejamentos_justificativa_check CHECK ((((LENGTH(TRIM(justificativa)) >= 15) AND (LENGTH(TRIM(justificativa)) <= 500)))),
  CONSTRAINT ata_item_remanejamentos_pkey PRIMARY KEY (id),
  CONSTRAINT ata_item_remanejamentos_quantidade_check CHECK ((((quantidade > 0) AND (quantidade = trunc(quantidade))))),
  CONSTRAINT ata_item_remanejamentos_uasg_destino_check CHECK ((((uasg_destino IS NULL) OR (REGEXP_LIKE(uasg_destino, '^[0-9]{6}$'))))),
  CONSTRAINT ata_item_remanejamentos_uasg_origem_check CHECK (((REGEXP_LIKE(uasg_origem, '^[0-9]{6}$'))))
);

CREATE TABLE ata_item_remanejamentos_nao_participante (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg_origem                    VARCHAR2(6 CHAR) NOT NULL,
  uasg_destino                   VARCHAR2(6 CHAR) NOT NULL,
  nome_destino                   VARCHAR2(200 CHAR) NOT NULL,
  quantidade                     NUMBER(18,4) NOT NULL,
  documento_sei                  VARCHAR2(8 CHAR) NOT NULL,
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  registrado_origem              NUMBER(18,4),
  adesoes_conhecidas             VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  registrado_por_user_id         VARCHAR2(36 CHAR),
  registrado_por_nome            VARCHAR2(150 CHAR) NOT NULL,
  registrado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeito_em                    TIMESTAMP WITH TIME ZONE,
  desfeito_por_nome              VARCHAR2(150 CHAR),
  desfeito_justificativa         VARCHAR2(4000 CHAR),
  CONSTRAINT ck_ata_item_remanejamentos_nao_participante_adesoes_conhecidas_json CHECK (adesoes_conhecidas IS JSON),
  CONSTRAINT ata_item_remanejamentos_nao_participante_check CHECK (((uasg_destino <> uasg_origem))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_check1 CHECK ((((desfeito_em IS NULL) = (desfeito_justificativa IS NULL)))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_documento_sei_check CHECK (((REGEXP_LIKE(documento_sei, '^[0-9]{8}$')))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_justificativa_check CHECK ((((LENGTH(TRIM(justificativa)) >= 15) AND (LENGTH(TRIM(justificativa)) <= 500)))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_nome_destino_check CHECK (((LENGTH(TRIM(nome_destino)) > 0))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_pkey PRIMARY KEY (id),
  CONSTRAINT ata_item_remanejamentos_nao_participante_quantidade_check CHECK ((((quantidade > 0) AND (quantidade = trunc(quantidade))))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_uasg_destino_check CHECK (((REGEXP_LIKE(uasg_destino, '^[0-9]{6}$')))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_uasg_destino_check1 CHECK (((uasg_destino NOT IN ('200330', '200331')))),
  CONSTRAINT ata_item_remanejamentos_nao_participante_uasg_origem_check CHECK (((REGEXP_LIKE(uasg_origem, '^[0-9]{6}$'))))
);

CREATE TABLE ata_prazo_entrega (
  ata_key                        VARCHAR2(50 CHAR) NOT NULL,
  numero_ata                     VARCHAR2(20 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR),
  leitura                        VARCHAR2(12 CHAR),
  leitura_motivo                 VARCHAR2(4000 CHAR),
  sugerido_dias                  NUMBER(10),
  sugerido_contagem              VARCHAR2(8 CHAR),
  contagem_dita                  NUMBER(1) DEFAULT 0 NOT NULL,
  sugerido_inicio                VARCHAR2(15 CHAR),
  trechos                        VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  documento                      VARCHAR2(4000 CHAR),
  url                            VARCHAR2(4000 CHAR),
  lido_em                        TIMESTAMP WITH TIME ZONE,
  sem_prazo                      NUMBER(1) DEFAULT 0 NOT NULL,
  dias                           NUMBER(10),
  contagem                       VARCHAR2(8 CHAR),
  inicio                         VARCHAR2(15 CHAR),
  por_item                       CLOB DEFAULT '{}' NOT NULL,
  motivo                         VARCHAR2(4000 CHAR),
  confirmado_por                 VARCHAR2(36 CHAR),
  confirmado_por_nome            VARCHAR2(200 CHAR),
  confirmado_em                  TIMESTAMP WITH TIME ZONE,
  recebimento_sugerido           CLOB,
  recebimento_trechos            VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  recebimento                    CLOB,
  recebimento_motivo             VARCHAR2(4000 CHAR),
  recebimento_confirmado_por_nome VARCHAR2(200 CHAR),
  recebimento_confirmado_em      TIMESTAMP WITH TIME ZONE,
  confirmado_automatico          NUMBER(1) DEFAULT 0 NOT NULL,
  recebimento_automatico         NUMBER(1) DEFAULT 0 NOT NULL,
  substituicao_sugerida          CLOB,
  substituicao_trecho            VARCHAR2(4000 CHAR),
  substituicao                   CLOB,
  substituicao_confirmada_em     TIMESTAMP WITH TIME ZONE,
  substituicao_automatico        NUMBER(1) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_ata_prazo_entrega_contagem_dita_bool CHECK (contagem_dita IN (0, 1)),
  CONSTRAINT ck_ata_prazo_entrega_trechos_json CHECK (trechos IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_sem_prazo_bool CHECK (sem_prazo IN (0, 1)),
  CONSTRAINT ck_ata_prazo_entrega_por_item_json CHECK (por_item IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_recebimento_sugerido_json CHECK (recebimento_sugerido IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_recebimento_trechos_json CHECK (recebimento_trechos IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_recebimento_json CHECK (recebimento IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_confirmado_automatico_bool CHECK (confirmado_automatico IN (0, 1)),
  CONSTRAINT ck_ata_prazo_entrega_recebimento_automatico_bool CHECK (recebimento_automatico IN (0, 1)),
  CONSTRAINT ck_ata_prazo_entrega_substituicao_sugerida_json CHECK (substituicao_sugerida IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_substituicao_json CHECK (substituicao IS JSON),
  CONSTRAINT ck_ata_prazo_entrega_substituicao_automatico_bool CHECK (substituicao_automatico IN (0, 1)),
  CONSTRAINT ata_prazo_entrega_leitura_check CHECK ((((leitura IS NULL) OR (leitura IN ('CLARO', 'CONFERIR', 'SEM_CLAUSULA'))))),
  CONSTRAINT ata_prazo_entrega_pkey PRIMARY KEY (ata_key),
  CONSTRAINT ata_prazo_entrega_regra CHECK ((((confirmado_em IS NULL) OR sem_prazo = 1 OR (((dias >= 1) AND (dias <= 730)) AND (contagem IN ('CORRIDOS', 'UTEIS')) AND (inicio IN ('OF_RECEBIMENTO', 'OF_EMISSAO', 'ASSINATURA', 'EXERCITO'))))))
);

CREATE TABLE ata_prazo_leituras_tr (
  numero_controle_compra         VARCHAR2(40 CHAR) NOT NULL,
  tentativas                     NUMBER(10) DEFAULT 0 NOT NULL,
  ultima_tentativa               TIMESTAMP WITH TIME ZONE,
  lida_em                        TIMESTAMP WITH TIME ZONE,
  CONSTRAINT ata_prazo_leituras_tr_numero_controle_compra_check CHECK (((REGEXP_LIKE(numero_controle_compra, '^[0-9]{14}-1-[0-9]{6}/[0-9]{4}$')))),
  CONSTRAINT ata_prazo_leituras_tr_pkey PRIMARY KEY (numero_controle_compra)
);

CREATE TABLE ata_reajuste_parametros (
  ata_id                         VARCHAR2(36 CHAR) NOT NULL,
  indice                         VARCHAR2(10 CHAR),
  clausula                       VARCHAR2(12 CHAR) DEFAULT 'A_CONFERIR' NOT NULL,
  data_orcamento_edital          DATE,
  edital_lido_em                 TIMESTAMP WITH TIME ZONE,
  termo_mes_apostilamento        DATE,
  termo_sei_apostilamento        VARCHAR2(10 CHAR),
  termo_data                     DATE,
  termo_sei                      VARCHAR2(10 CHAR),
  termo_informado_por            VARCHAR2(36 CHAR),
  termo_informado_em             TIMESTAMP WITH TIME ZONE,
  versao                         NUMBER(10) DEFAULT 1 NOT NULL,
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  documentos_pncp_lidos          VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  documentos_lidos_em            TIMESTAMP WITH TIME ZONE,
  homologados_lidos_em           TIMESTAMP WITH TIME ZONE,
  edital_tentativas              NUMBER(10) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_ata_reajuste_parametros_documentos_pncp_lidos_json CHECK (documentos_pncp_lidos IS JSON),
  CONSTRAINT ata_reajuste_parametros_clausula_check CHECK (((clausula IN ('COM_REAJUSTE', 'SEM_REAJUSTE', 'A_CONFERIR')))),
  CONSTRAINT ata_reajuste_parametros_indice_check CHECK (((indice IN ('IPCA', 'ICTI', 'INPC', 'IST', 'IGPM', 'INCC')))),
  CONSTRAINT ata_reajuste_parametros_pkey PRIMARY KEY (ata_id),
  CONSTRAINT ata_reajuste_parametros_termo_mes_apostilamento_check CHECK ((((termo_mes_apostilamento IS NULL) OR (EXTRACT(day FROM termo_mes_apostilamento) = 1)))),
  CONSTRAINT ata_reajuste_parametros_termo_sei_apostilamento_check CHECK (((REGEXP_LIKE(termo_sei_apostilamento, '^\d{7,10}$')))),
  CONSTRAINT ata_reajuste_parametros_termo_sei_check CHECK (((REGEXP_LIKE(termo_sei, '^\d{7,10}$')))),
  CONSTRAINT ata_reajuste_termo_completo CHECK ((((termo_data IS NULL) = (termo_sei IS NULL))))
);

CREATE TABLE ata_reajustes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  ata_id                         VARCHAR2(36 CHAR) NOT NULL,
  origem                         VARCHAR2(10 CHAR) NOT NULL,
  efeito_inicio                  DATE NOT NULL,
  percentual                     NUMBER(9,5),
  periodo_inicio                 DATE,
  periodo_fim                    DATE,
  indice                         VARCHAR2(10 CHAR),
  documento_pncp_sequencial      NUMBER(10),
  documento_titulo               VARCHAR2(4000 CHAR),
  documento_publicado_em         DATE,
  sei_citado                     VARCHAR2(10 CHAR),
  informado_por                  VARCHAR2(36 CHAR),
  informado_em                   TIMESTAMP WITH TIME ZONE,
  sei_apostilamento              VARCHAR2(10 CHAR),
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  sei_citado_conformidade        NUMBER(1) DEFAULT 0 NOT NULL,
  sei_documento                  VARCHAR2(10 CHAR),
  valores_documento              VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  CONSTRAINT ck_ata_reajustes_sei_citado_conformidade_bool CHECK (sei_citado_conformidade IN (0, 1)),
  CONSTRAINT ck_ata_reajustes_valores_documento_json CHECK (valores_documento IS JSON),
  CONSTRAINT ata_reajustes_origem_check CHECK (((origem IN ('PNCP', 'INFORMADO')))),
  CONSTRAINT ata_reajustes_percentual_check CHECK ((((percentual IS NULL) OR ((percentual > ('-50')) AND (percentual < 100))))),
  CONSTRAINT ata_reajustes_periodo CHECK ((((periodo_fim IS NULL) OR (periodo_inicio IS NULL) OR (periodo_fim >= periodo_inicio)))),
  CONSTRAINT ata_reajustes_periodo_fim_check CHECK ((((periodo_fim IS NULL) OR (EXTRACT(day FROM periodo_fim) = 1)))),
  CONSTRAINT ata_reajustes_periodo_inicio_check CHECK ((((periodo_inicio IS NULL) OR (EXTRACT(day FROM periodo_inicio) = 1)))),
  CONSTRAINT ata_reajustes_pkey PRIMARY KEY (id),
  CONSTRAINT ata_reajustes_pncp_tem_documento CHECK ((((origem <> 'PNCP') OR (documento_pncp_sequencial IS NOT NULL)))),
  CONSTRAINT ata_reajustes_sei_apostilamento_check CHECK (((REGEXP_LIKE(sei_apostilamento, '^\d{7,10}$')))),
  CONSTRAINT ata_reajustes_sei_citado_check CHECK (((REGEXP_LIKE(sei_citado, '^\d{7,10}$')))),
  CONSTRAINT ata_reajustes_sei_documento_check CHECK (((REGEXP_LIKE(sei_documento, '^\d{7,10}$'))))
);

CREATE TABLE ata_termos_prorrogacao (
  ata_id                         VARCHAR2(36 CHAR) NOT NULL,
  documento_pncp_sequencial      NUMBER(10) NOT NULL,
  documento_titulo               VARCHAR2(300 CHAR),
  documento_publicado_em         DATE,
  cobertura                      VARCHAR2(10 CHAR) NOT NULL,
  trecho                         VARCHAR2(300 CHAR),
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ata_termos_prorrogacao_cobertura_check CHECK (((cobertura IN ('SALDO', 'RENOVA', 'A_CONFERIR')))),
  CONSTRAINT ata_termos_prorrogacao_pkey PRIMARY KEY (ata_id, documento_pncp_sequencial)
);

CREATE TABLE atas_a_montar_compras (
  numero_controle_compra         VARCHAR2(40 CHAR) NOT NULL,
  codigo_uasg                    VARCHAR2(6 CHAR) NOT NULL,
  ano_compra                     NUMBER(10) NOT NULL,
  sequencial_compra              NUMBER(10) NOT NULL,
  numero_compra                  VARCHAR2(20 CHAR),
  processo                       VARCHAR2(40 CHAR),
  objeto                         VARCHAR2(4000 CHAR),
  itens                          CLOB DEFAULT '[]' NOT NULL,
  itens_lidos_em                 TIMESTAMP WITH TIME ZONE,
  minuta_estado                  VARCHAR2(12 CHAR) DEFAULT 'PENDENTE' NOT NULL,
  minuta                         CLOB,
  minuta_tentativas              NUMBER(10) DEFAULT 0 NOT NULL,
  minuta_lida_em                 TIMESTAMP WITH TIME ZONE,
  detectada_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_atas_a_montar_compras_itens_json CHECK (itens IS JSON),
  CONSTRAINT ck_atas_a_montar_compras_minuta_json CHECK (minuta IS JSON),
  CONSTRAINT atas_a_montar_compras_itens_check CHECK (((itens IS JSON))),
  CONSTRAINT atas_a_montar_compras_minuta_estado_check CHECK (((minuta_estado IN ('PENDENTE', 'LIDA', 'A_CONFERIR', 'SEM_MINUTA', 'ERRO')))),
  CONSTRAINT atas_a_montar_compras_numero_controle_compra_check CHECK (((REGEXP_LIKE(numero_controle_compra, '^[0-9]{14}-1-[0-9]{6}/[0-9]{4}$')))),
  CONSTRAINT atas_a_montar_compras_pkey PRIMARY KEY (numero_controle_compra)
);

CREATE TABLE atas_a_montar_rascunhos (
  numero_controle_compra         VARCHAR2(40 CHAR) NOT NULL,
  fornecedor_ni                  VARCHAR2(30 CHAR) NOT NULL,
  dados                          CLOB DEFAULT '{}' NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(4000 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_atas_a_montar_rascunhos_dados_json CHECK (dados IS JSON),
  CONSTRAINT atas_a_montar_rascunhos_dados_check CHECK (((dados IS JSON))),
  CONSTRAINT atas_a_montar_rascunhos_pkey PRIMARY KEY (numero_controle_compra, fornecedor_ni)
);

CREATE TABLE atas_fornecedor_pncp (
  numero_controle_pncp           VARCHAR2(100 CHAR) NOT NULL,
  numero_ata                     VARCHAR2(20 CHAR) NOT NULL,
  codigo_uasg                    VARCHAR2(10 CHAR) NOT NULL,
  numero_controle_pncp_compra    VARCHAR2(100 CHAR),
  numero_compra                  VARCHAR2(20 CHAR),
  ano_compra                     VARCHAR2(4 CHAR),
  atas_na_compra                 NUMBER(10),
  estado                         VARCHAR2(4000 CHAR) DEFAULT 'PENDENTE' NOT NULL,
  candidatos                     CLOB DEFAULT '[]' NOT NULL,
  itens_sem_resultado            CLOB DEFAULT '[]' NOT NULL,
  fornecedor_identificador       VARCHAR2(30 CHAR),
  fornecedor_nome                VARCHAR2(4000 CHAR),
  como_confirmou                 VARCHAR2(4000 CHAR),
  indicado_por                   VARCHAR2(36 CHAR),
  indicado_por_nome              VARCHAR2(4000 CHAR),
  indicado_em                    TIMESTAMP WITH TIME ZONE,
  fonte_fornecedor_identificador VARCHAR2(30 CHAR),
  fonte_fornecedor_nome          VARCHAR2(4000 CHAR),
  conferido_em                   TIMESTAMP WITH TIME ZONE,
  detectado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_atas_fornecedor_pncp_candidatos_json CHECK (candidatos IS JSON),
  CONSTRAINT ck_atas_fornecedor_pncp_itens_sem_resultado_json CHECK (itens_sem_resultado IS JSON),
  CONSTRAINT atas_fornecedor_pncp_candidatos_check CHECK (((candidatos IS JSON))),
  CONSTRAINT atas_fornecedor_pncp_check CHECK ((((estado = 'PENDENTE') OR ((fornecedor_identificador IS NOT NULL) AND (como_confirmou IS NOT NULL) AND (indicado_em IS NOT NULL))))),
  CONSTRAINT atas_fornecedor_pncp_check1 CHECK ((((estado NOT IN ('CONFERIDO', 'DIVERGENTE')) OR (conferido_em IS NOT NULL)))),
  CONSTRAINT atas_fornecedor_pncp_como_confirmou_check CHECK ((((como_confirmou IS NULL) OR ((LENGTH(TRIM(como_confirmou)) >= 10) AND (LENGTH(TRIM(como_confirmou)) <= 500))))),
  CONSTRAINT atas_fornecedor_pncp_estado_check CHECK (((estado IN ('PENDENTE', 'INDICADO', 'CONFERIDO', 'DIVERGENTE')))),
  CONSTRAINT atas_fornecedor_pncp_itens_sem_resultado_check CHECK (((itens_sem_resultado IS JSON))),
  CONSTRAINT atas_fornecedor_pncp_pkey PRIMARY KEY (numero_controle_pncp)
);

CREATE TABLE atas_participacao (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  numero_ata                     VARCHAR2(20 CHAR) NOT NULL,
  uasg_gerenciadora              VARCHAR2(6 CHAR) NOT NULL,
  nome_gerenciadora              VARCHAR2(4000 CHAR),
  uasg_senasp                    VARCHAR2(6 CHAR) NOT NULL,
  papel                          VARCHAR2(12 CHAR) NOT NULL,
  id_compra                      VARCHAR2(17 CHAR) NOT NULL,
  numero_compra                  VARCHAR2(10 CHAR),
  ano_compra                     VARCHAR2(4 CHAR),
  modalidade                     VARCHAR2(4000 CHAR),
  objeto                         VARCHAR2(4000 CHAR),
  data_vigencia_inicial          DATE,
  data_vigencia_final            DATE,
  status_ata                     VARCHAR2(4000 CHAR),
  numero_controle_pncp           VARCHAR2(4000 CHAR),
  quantidade_itens_ata           NUMBER(10) DEFAULT 0 NOT NULL,
  descoberta_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT atas_participacao_chave UNIQUE (numero_ata, uasg_gerenciadora, uasg_senasp),
  CONSTRAINT atas_participacao_id_compra CHECK (((REGEXP_LIKE(id_compra, '^\d{17}$')))),
  CONSTRAINT atas_participacao_itens CHECK (((quantidade_itens_ata >= 0))),
  CONSTRAINT atas_participacao_papel CHECK (((papel IN ('PARTICIPANTE', 'ADESAO')))),
  CONSTRAINT atas_participacao_pkey PRIMARY KEY (id),
  CONSTRAINT atas_participacao_uasgs CHECK ((((REGEXP_LIKE(uasg_gerenciadora, '^\d{6}$')) AND (REGEXP_LIKE(uasg_senasp, '^\d{6}$')))))
);

CREATE TABLE atas_registro_preco (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  numero_ata                     VARCHAR2(30 CHAR) NOT NULL,
  codigo_uasg                    VARCHAR2(10 CHAR) NOT NULL,
  nome_uasg                      VARCHAR2(255 CHAR),
  ano_compra                     VARCHAR2(4 CHAR),
  numero_compra                  VARCHAR2(20 CHAR),
  modalidade                     VARCHAR2(100 CHAR) DEFAULT 'Pregão',
  objeto                         VARCHAR2(4000 CHAR),
  valor_total                    NUMBER(18,4) DEFAULT 0,
  data_vigencia_inicial          DATE,
  data_vigencia_final            DATE,
  status_ata                     VARCHAR2(50 CHAR) DEFAULT 'Ata de Registro de Preços',
  numero_controle_pncp           VARCHAR2(100 CHAR),
  data_hora_atualizacao_api      TIMESTAMP WITH TIME ZONE,
  ultimo_sync_em                 TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  processo_compra                VARCHAR2(40 CHAR),
  uasg_carteira                  VARCHAR2(6 CHAR) NOT NULL,
  papel_senasp                   VARCHAR2(12 CHAR) DEFAULT 'GERENCIADORA' NOT NULL,
  CONSTRAINT atas_registro_preco_papel_senasp CHECK (((papel_senasp IN ('GERENCIADORA', 'PARTICIPANTE', 'ADESAO')))),
  CONSTRAINT atas_registro_preco_pkey PRIMARY KEY (id),
  CONSTRAINT atas_registro_preco_valor_total_check CHECK (((valor_total >= 0))),
  CONSTRAINT uq_ata_controle_pncp UNIQUE (numero_controle_pncp),
  CONSTRAINT uq_ata_uasg UNIQUE (numero_ata, codigo_uasg)
);

CREATE TABLE indices_precos_mensais (
  indice                         VARCHAR2(10 CHAR) NOT NULL,
  mes                            DATE NOT NULL,
  tipo                           VARCHAR2(10 CHAR) NOT NULL,
  variacao                       NUMBER(9,4) NOT NULL,
  fonte                          VARCHAR2(40 CHAR) NOT NULL,
  referencia                     DATE,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT indices_precos_mensais_indice_check CHECK (((indice IN ('IPCA', 'ICTI', 'INPC', 'IST', 'IGPM', 'INCC')))),
  CONSTRAINT indices_precos_mensais_mes_check CHECK (((EXTRACT(day FROM mes) = 1))),
  CONSTRAINT indices_precos_mensais_pkey PRIMARY KEY (indice, mes, tipo),
  CONSTRAINT indices_precos_mensais_tipo_check CHECK (((tipo IN ('OFICIAL', 'PROJETADO')))),
  CONSTRAINT indices_precos_mensais_variacao_check CHECK ((((variacao > ('-50')) AND (variacao < 50))))
);

CREATE TABLE itens_ata (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  ata_id                         VARCHAR2(36 CHAR) NOT NULL,
  numero_item                    VARCHAR2(10 CHAR) NOT NULL,
  codigo_pdm                     NUMBER(10),
  descricao_item                 VARCHAR2(4000 CHAR) NOT NULL,
  fornecedor_cnpj_cpf            VARCHAR2(255 CHAR),
  fornecedor_razao_social        VARCHAR2(255 CHAR),
  quantidade_homologada          NUMBER(18,4) DEFAULT 0 NOT NULL,
  valor_unitario                 NUMBER(18,4) DEFAULT 0 NOT NULL,
  valor_total                    NUMBER(18,4) DEFAULT 0 NOT NULL,
  maximo_adesao                  NUMBER(18,4) DEFAULT 0,
  ultimo_sync_em                 TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  quantidade_senasp              NUMBER(18,4),
  quantidade_senasp_lida_em      TIMESTAMP WITH TIME ZONE,
  CONSTRAINT itens_ata_maximo_adesao_check CHECK (((maximo_adesao >= 0))),
  CONSTRAINT itens_ata_pkey PRIMARY KEY (id),
  CONSTRAINT itens_ata_quantidade_homologada_check CHECK (((quantidade_homologada >= 0))),
  CONSTRAINT itens_ata_quantidade_senasp_check CHECK ((((quantidade_senasp IS NULL) OR (quantidade_senasp >= 0)))),
  CONSTRAINT itens_ata_valor_total_check CHECK (((valor_total >= 0))),
  CONSTRAINT itens_ata_valor_unitario_check CHECK (((valor_unitario >= 0))),
  CONSTRAINT uq_item_por_ata UNIQUE (ata_id, numero_item)
);

CREATE TABLE itens_ata_participacao (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  participacao_id                NUMBER(19) NOT NULL,
  numero_item                    VARCHAR2(5 CHAR) NOT NULL,
  descricao                      VARCHAR2(4000 CHAR) NOT NULL,
  fornecedor_cnpj_cpf            VARCHAR2(255 CHAR),
  fornecedor_razao_social        VARCHAR2(4000 CHAR),
  quantidade_homologada          NUMBER,
  valor_unitario                 NUMBER,
  maximo_adesao                  NUMBER,
  papel                          VARCHAR2(12 CHAR) NOT NULL,
  quantidade_senasp              NUMBER,
  unidade                        CLOB,
  adesoes                        CLOB DEFAULT '[]' NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_itens_ata_participacao_unidade_json CHECK (unidade IS JSON),
  CONSTRAINT ck_itens_ata_participacao_adesoes_json CHECK (adesoes IS JSON),
  CONSTRAINT itens_ata_participacao_adesoes CHECK (((adesoes IS JSON))),
  CONSTRAINT itens_ata_participacao_chave UNIQUE (participacao_id, numero_item),
  CONSTRAINT itens_ata_participacao_numero CHECK (((REGEXP_LIKE(numero_item, '^\d{5}$')))),
  CONSTRAINT itens_ata_participacao_papel CHECK (((papel IN ('PARTICIPANTE', 'ADESAO')))),
  CONSTRAINT itens_ata_participacao_pkey PRIMARY KEY (id),
  CONSTRAINT itens_ata_participacao_unidade CHECK ((((unidade IS NULL) OR (unidade IS JSON))))
);

CREATE TABLE itens_ata_preco_apostilado (
  ata_id                         VARCHAR2(36 CHAR) NOT NULL,
  numero_item                    VARCHAR2(10 CHAR) NOT NULL,
  preco                          NUMBER(18,2) NOT NULL,
  preco_antes                    NUMBER(18,4),
  fonte_valor                    NUMBER(18,4),
  ata_reajuste_id                VARCHAR2(36 CHAR),
  sei_apostilamento              VARCHAR2(4000 CHAR) NOT NULL,
  informado_por                  VARCHAR2(36 CHAR),
  informado_por_nome             VARCHAR2(4000 CHAR),
  informado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  origem                         VARCHAR2(10 CHAR) DEFAULT 'GESTOR' NOT NULL,
  CONSTRAINT itens_ata_preco_apostilado_origem_check CHECK (((origem IN ('GESTOR', 'PNCP')))),
  CONSTRAINT itens_ata_preco_apostilado_pkey PRIMARY KEY (ata_id, numero_item),
  CONSTRAINT itens_ata_preco_apostilado_preco_check CHECK (((preco > 0))),
  CONSTRAINT itens_ata_preco_apostilado_sei_apostilamento_check CHECK (((REGEXP_LIKE(sei_apostilamento, '^\d{7,10}$'))))
);

CREATE TABLE itens_ata_preco_homologado (
  ata_id                         VARCHAR2(36 CHAR) NOT NULL,
  numero_item                    VARCHAR2(10 CHAR) NOT NULL,
  valor                          NUMBER(18,4) NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT itens_ata_preco_homologado_pkey PRIMARY KEY (ata_id, numero_item),
  CONSTRAINT itens_ata_preco_homologado_valor_check CHECK (((valor >= 0)))
);

CREATE TABLE itens_ata_relatorio_unidades (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  nome_orgao                     VARCHAR2(4000 CHAR),
  tipo_unidade                   VARCHAR2(4000 CHAR),
  quantidade                     NUMBER NOT NULL,
  saldo                          NUMBER,
  gerado_em                      TIMESTAMP NOT NULL,
  importado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  importado_por                  VARCHAR2(36 CHAR),
  importado_por_nome             VARCHAR2(4000 CHAR),
  CONSTRAINT itens_ata_relatorio_unidades_pkey PRIMARY KEY (item_key, uasg),
  CONSTRAINT itens_ata_relatorio_unidades_quantidade_check CHECK (((quantidade >= 0))),
  CONSTRAINT itens_ata_relatorio_unidades_uasg_check CHECK (((REGEXP_LIKE(uasg, '^[0-9]{6}$'))))
);

CREATE TABLE itens_ata_unidades_copia (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  unidades                       CLOB,
  total_unidades                 NUMBER(10) DEFAULT 0 NOT NULL,
  copiado_em                     TIMESTAMP WITH TIME ZONE,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  ultima_leitura_vazia           NUMBER(1) DEFAULT 0 NOT NULL,
  adesoes                        CLOB,
  total_adesoes                  NUMBER(10) DEFAULT 0 NOT NULL,
  adesoes_copiado_em             TIMESTAMP WITH TIME ZONE,
  historico_desde                TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  registrado                     CLOB DEFAULT '[]' NOT NULL,
  CONSTRAINT ck_itens_ata_unidades_copia_unidades_json CHECK (unidades IS JSON),
  CONSTRAINT ck_itens_ata_unidades_copia_ultima_leitura_vazia_bool CHECK (ultima_leitura_vazia IN (0, 1)),
  CONSTRAINT ck_itens_ata_unidades_copia_adesoes_json CHECK (adesoes IS JSON),
  CONSTRAINT ck_itens_ata_unidades_copia_registrado_json CHECK (registrado IS JSON),
  CONSTRAINT itens_ata_unidades_copia_adesoes_coerente CHECK ((((adesoes IS NULL) = (adesoes_copiado_em IS NULL)))),
  CONSTRAINT itens_ata_unidades_copia_adesoes_lista CHECK ((((adesoes IS NULL) OR (adesoes IS JSON)))),
  CONSTRAINT itens_ata_unidades_copia_adesoes_total CHECK (((total_adesoes >= 0))),
  CONSTRAINT itens_ata_unidades_copia_coerente CHECK ((((unidades IS NULL) = (copiado_em IS NULL)))),
  CONSTRAINT itens_ata_unidades_copia_pkey PRIMARY KEY (item_key),
  CONSTRAINT itens_ata_unidades_copia_total CHECK (((total_unidades >= 0)))
);

CREATE TABLE itens_ata_unidades_historico (
  id                             NUMBER(19) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  quantidade_anterior            NUMBER(18,4),
  quantidade_nova                NUMBER(18,4),
  atualizado_na_fonte            TIMESTAMP,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT itens_ata_unidades_historico_pkey PRIMARY KEY (id)
);

CREATE TABLE itens_nome_leituras (
  numero_controle_pncp           VARCHAR2(40 CHAR) NOT NULL,
  tentativas                     NUMBER(10) DEFAULT 0 NOT NULL,
  ultima_tentativa               TIMESTAMP WITH TIME ZONE,
  lida_em                        TIMESTAMP WITH TIME ZONE,
  motivo                         VARCHAR2(200 CHAR),
  nomes_gravados                 NUMBER(10) DEFAULT 0 NOT NULL,
  sem_nome                       CLOB DEFAULT '[]' NOT NULL,
  CONSTRAINT ck_itens_nome_leituras_sem_nome_json CHECK (sem_nome IS JSON),
  CONSTRAINT itens_nome_leituras_numero_controle_pncp_check CHECK (((REGEXP_LIKE(numero_controle_pncp, '^[0-9]{14}-1-[0-9]{6}/[0-9]{4}-[0-9]{6}$')))),
  CONSTRAINT itens_nome_leituras_pkey PRIMARY KEY (numero_controle_pncp),
  CONSTRAINT itens_nome_leituras_sem_nome_check CHECK (((sem_nome IS JSON)))
);

CREATE TABLE itens_nome_na_ata (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  lido_de                        VARCHAR2(10 CHAR) DEFAULT 'TABELA' NOT NULL,
  documento_pncp                 VARCHAR2(4000 CHAR),
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT itens_nome_na_ata_lido_de CHECK (((lido_de IN ('TABELA', 'TEXTO')))),
  CONSTRAINT itens_nome_na_ata_nome CHECK (((TRIM(nome) <> ''))),
  CONSTRAINT itens_nome_na_ata_pkey PRIMARY KEY (item_key)
);

CREATE TABLE participacao_compras_lidas (
  uasg_carteira                  VARCHAR2(6 CHAR) NOT NULL,
  id_compra                      VARCHAR2(17 CHAR) NOT NULL,
  uasg_compra                    VARCHAR2(6 CHAR) NOT NULL,
  contratos                      NUMBER(10) DEFAULT 0 NOT NULL,
  atas_encontradas               NUMBER(10) DEFAULT 0 NOT NULL,
  leitura_completa               NUMBER(1) DEFAULT 0 NOT NULL,
  tem_ata_vigente                NUMBER(1) DEFAULT 0 NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_participacao_compras_lidas_leitura_completa_bool CHECK (leitura_completa IN (0, 1)),
  CONSTRAINT ck_participacao_compras_lidas_tem_ata_vigente_bool CHECK (tem_ata_vigente IN (0, 1)),
  CONSTRAINT participacao_compras_lidas_contagens CHECK ((((contratos >= 0) AND (atas_encontradas >= 0)))),
  CONSTRAINT participacao_compras_lidas_id CHECK (((REGEXP_LIKE(id_compra, '^\d{17}$')))),
  CONSTRAINT participacao_compras_lidas_pkey PRIMARY KEY (uasg_carteira, id_compra),
  CONSTRAINT participacao_compras_lidas_uasg CHECK ((((REGEXP_LIKE(uasg_carteira, '^\d{6}$')) AND (REGEXP_LIKE(uasg_compra, '^\d{6}$')))))
);

CREATE TABLE participantes_contratos_itens (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  contrato_id                    VARCHAR2(30 CHAR) NOT NULL,
  numero                         VARCHAR2(40 CHAR),
  tipo                           VARCHAR2(40 CHAR),
  situacao                       VARCHAR2(40 CHAR),
  quantidade                     NUMBER(18,4),
  valor_unitario                 NUMBER(18,4),
  valor_global                   NUMBER(18,2),
  vigencia_fim                   DATE,
  visto_em                       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT participantes_contratos_itens_pkey PRIMARY KEY (item_key, uasg, contrato_id),
  CONSTRAINT participantes_contratos_itens_quantidade_check CHECK ((((quantidade IS NULL) OR (quantidade >= 0)))),
  CONSTRAINT participantes_contratos_itens_uasg_check CHECK (((REGEXP_LIKE(uasg, '^[0-9]{6}$'))))
);

CREATE TABLE participantes_contratos_leituras (
  uasg_gerenciadora              VARCHAR2(6 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  contratos_na_ug                NUMBER(10) NOT NULL,
  contratos_nos_itens            NUMBER(10) NOT NULL,
  CONSTRAINT participantes_contratos_leituras_contratos_na_ug_check CHECK (((contratos_na_ug >= 0))),
  CONSTRAINT participantes_contratos_leituras_contratos_nos_itens_check CHECK (((contratos_nos_itens >= 0))),
  CONSTRAINT participantes_contratos_leituras_pkey PRIMARY KEY (uasg_gerenciadora, uasg),
  CONSTRAINT participantes_contratos_leituras_uasg_check CHECK (((REGEXP_LIKE(uasg, '^[0-9]{6}$')))),
  CONSTRAINT participantes_contratos_leituras_uasg_gerenciadora_check CHECK (((REGEXP_LIKE(uasg_gerenciadora, '^[0-9]{6}$'))))
);

CREATE TABLE registrado_acima_decisoes (
  chave                          VARCHAR2(300 CHAR) NOT NULL,
  item_key                       VARCHAR2(60 CHAR) NOT NULL,
  decisao                        VARCHAR2(8 CHAR) NOT NULL,
  documento_sei                  VARCHAR2(8 CHAR),
  protocolo_mgi                  VARCHAR2(40 CHAR),
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  condicoes_parecer              NUMBER(1) DEFAULT 0 NOT NULL,
  decidido_por                   VARCHAR2(36 CHAR),
  decidido_por_nome              VARCHAR2(4000 CHAR),
  decidido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_registrado_acima_decisoes_condicoes_parecer_bool CHECK (condicoes_parecer IN (0, 1)),
  CONSTRAINT registrado_acima_decisoes_check CHECK ((((decisao <> 'ACEITAR') OR ((documento_sei IS NOT NULL) AND condicoes_parecer = 1)))),
  CONSTRAINT registrado_acima_decisoes_decisao_check CHECK (((decisao IN ('MANTER', 'ACEITAR')))),
  CONSTRAINT registrado_acima_decisoes_documento_sei_check CHECK ((((documento_sei IS NULL) OR (REGEXP_LIKE(documento_sei, '^[0-9]{8}$'))))),
  CONSTRAINT registrado_acima_decisoes_pkey PRIMARY KEY (chave)
);

-- ===== ddl/12_contratos_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 12_contratos. Tabelas: 12.

CREATE TABLE contract_ata_descartes (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  ata_key                        VARCHAR2(60 CHAR) NOT NULL,
  descartado_por_user_id         VARCHAR2(36 CHAR),
  descartado_por_nome            VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contract_ata_descartes_pkey PRIMARY KEY (contract_key, ata_key)
);

CREATE TABLE contract_sem_ata_confirmacoes (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  confirmado_por_user_id         VARCHAR2(36 CHAR),
  confirmado_por_nome            VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contract_sem_ata_confirmacoes_pkey PRIMARY KEY (contract_key)
);

CREATE TABLE contract_sem_ata_desfeitos (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  desfeito_por_user_id           VARCHAR2(36 CHAR),
  desfeito_por_nome              VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contract_sem_ata_desfeitos_pkey PRIMARY KEY (contract_key)
);

CREATE TABLE contrato_execucao_decisoes (
  contract_key                   VARCHAR2(80 CHAR) NOT NULL,
  decisao                        VARCHAR2(15 CHAR) NOT NULL,
  documento_sei                  VARCHAR2(20 CHAR),
  data_recebimento               DATE,
  observacao                     VARCHAR2(4000 CHAR),
  marca_dos_fatos                VARCHAR2(4000 CHAR) NOT NULL,
  decidido_por                   VARCHAR2(36 CHAR),
  decidido_por_nome              VARCHAR2(4000 CHAR),
  decidido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_execucao_decisoes_decisao_check CHECK (((decisao IN ('EXECUTADO', 'NAO_TERMINOU')))),
  CONSTRAINT contrato_execucao_decisoes_observacao_check CHECK ((((observacao IS NULL) OR (LENGTH(observacao) <= 500)))),
  CONSTRAINT contrato_execucao_decisoes_pkey PRIMARY KEY (contract_key)
);

CREATE TABLE contrato_expectativa_pagamento (
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  tipo                           VARCHAR2(10 CHAR) NOT NULL,
  valor_mensal                   NUMBER(18,2),
  observacao                     VARCHAR2(4000 CHAR),
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(150 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_expectativa_pagamento_pkey PRIMARY KEY (contract_key),
  CONSTRAINT contrato_expectativa_pagamento_tipo_check CHECK (((tipo IN ('MENSAL', 'ENTREGA', 'EVENTUAL')))),
  CONSTRAINT contrato_expectativa_pagamento_valor_mensal_check CHECK ((((valor_mensal IS NULL) OR (valor_mensal > 0)))),
  CONSTRAINT contrato_expectativa_valor_so_mensal CHECK ((((valor_mensal IS NULL) OR (tipo = 'MENSAL'))))
);

CREATE TABLE contrato_item_divisao_unidades (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  unit_name                      VARCHAR2(50 CHAR) NOT NULL,
  quantidade                     NUMBER(18,4) NOT NULL,
  CONSTRAINT contrato_item_divisao_unidades_pkey PRIMARY KEY (item_key, contract_key, unit_name),
  CONSTRAINT contrato_item_divisao_unidades_qtd CHECK (((quantidade > 0)))
);

CREATE TABLE contrato_item_divisoes (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  origem                         VARCHAR2(10 CHAR) NOT NULL,
  quantidade_contrato            NUMBER(18,4) NOT NULL,
  dividido_por_user_id           VARCHAR2(36 CHAR),
  dividido_por_nome              VARCHAR2(150 CHAR),
  dividido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  CONSTRAINT contrato_item_divisoes_autor CHECK ((((origem = 'AUTO') OR (dividido_por_nome IS NOT NULL)))),
  CONSTRAINT contrato_item_divisoes_obs CHECK ((((observacao IS NULL) OR (LENGTH(observacao) <= 500)))),
  CONSTRAINT contrato_item_divisoes_origem CHECK (((origem IN ('AUTO', 'USUARIO')))),
  CONSTRAINT contrato_item_divisoes_pkey PRIMARY KEY (item_key, contract_key),
  CONSTRAINT contrato_item_divisoes_qtd CHECK (((quantidade_contrato >= 0)))
);

CREATE TABLE contrato_item_quantidade_ajustes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  acao                           VARCHAR2(10 CHAR) NOT NULL,
  quantidade_anterior            NUMBER(18,4),
  quantidade_ajustada            NUMBER(18,4),
  quantidade_fonte               NUMBER(18,4),
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  feito_por_user_id              VARCHAR2(36 CHAR),
  feito_por_nome                 VARCHAR2(150 CHAR) NOT NULL,
  feito_em                       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_item_quantidade_ajustes_acao CHECK (((acao IN ('AJUSTE', 'DESFAZER')))),
  CONSTRAINT contrato_item_quantidade_ajustes_just CHECK ((((LENGTH(TRIM(justificativa)) >= 15) AND (LENGTH(TRIM(justificativa)) <= 500)))),
  CONSTRAINT contrato_item_quantidade_ajustes_pkey PRIMARY KEY (id)
);

CREATE TABLE contratos_detalhes_copia (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  contrato_id_gov                VARCHAR2(4000 CHAR),
  historico                      CLOB,
  historico_copiado_em           TIMESTAMP WITH TIME ZONE,
  responsaveis                   CLOB,
  responsaveis_copiado_em        TIMESTAMP WITH TIME ZONE,
  garantias                      CLOB,
  garantias_copiado_em           TIMESTAMP WITH TIME ZONE,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_contratos_detalhes_copia_historico_json CHECK (historico IS JSON),
  CONSTRAINT ck_contratos_detalhes_copia_responsaveis_json CHECK (responsaveis IS JSON),
  CONSTRAINT ck_contratos_detalhes_copia_garantias_json CHECK (garantias IS JSON),
  CONSTRAINT contratos_detalhes_copia_garantias CHECK (((((garantias IS NULL) = (garantias_copiado_em IS NULL)) AND ((garantias IS NULL) OR (garantias IS JSON))))),
  CONSTRAINT contratos_detalhes_copia_historico CHECK (((((historico IS NULL) = (historico_copiado_em IS NULL)) AND ((historico IS NULL) OR (historico IS JSON))))),
  CONSTRAINT contratos_detalhes_copia_pkey PRIMARY KEY (contract_key),
  CONSTRAINT contratos_detalhes_copia_responsaveis CHECK (((((responsaveis IS NULL) = (responsaveis_copiado_em IS NULL)) AND ((responsaveis IS NULL) OR (responsaveis IS JSON)))))
);

CREATE TABLE contratos_oficiais (
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  numero                         VARCHAR2(4000 CHAR),
  ano                            VARCHAR2(4000 CHAR),
  data_vigencia_fim              DATE,
  fornecedor_cnpj_cpf            VARCHAR2(4000 CHAR),
  id_compra                      VARCHAR2(4000 CHAR),
  numero_controle_pncp           VARCHAR2(4000 CHAR),
  contrato_id_gov                VARCHAR2(4000 CHAR),
  fonte_dados                    VARCHAR2(4000 CHAR),
  registro                       CLOB NOT NULL,
  sincronizado_em                TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  registro_tela                  CLOB,
  CONSTRAINT ck_contratos_oficiais_registro_json CHECK (registro IS JSON),
  CONSTRAINT ck_contratos_oficiais_registro_tela_json CHECK (registro_tela IS JSON),
  CONSTRAINT contratos_oficiais_pkey PRIMARY KEY (uasg, contract_key),
  CONSTRAINT contratos_oficiais_registro_objeto CHECK (((registro IS JSON))),
  CONSTRAINT contratos_oficiais_uasg_formato CHECK (((REGEXP_LIKE(uasg, '^\d{6}$'))))
);

CREATE TABLE itens_contrato (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  posicao                        NUMBER(10) NOT NULL,
  numero_item                    NUMBER(10),
  descricao                      VARCHAR2(4000 CHAR),
  tipo                           VARCHAR2(4000 CHAR),
  quantidade                     NUMBER(18,4),
  valor_unitario                 NUMBER(18,4),
  valor_total                    NUMBER(18,4),
  fonte                          VARCHAR2(20 CHAR) NOT NULL,
  sincronizado_em                TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT itens_contrato_fonte_valida CHECK (((fonte IN ('CONTRATOS_GOV', 'COMPRAS_GOV')))),
  CONSTRAINT itens_contrato_pkey PRIMARY KEY (contract_key, posicao),
  CONSTRAINT itens_contrato_posicao_positiva CHECK (((posicao > 0)))
);

CREATE TABLE itens_contrato_leituras (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  total_itens                    NUMBER(10) NOT NULL,
  fonte                          VARCHAR2(20 CHAR),
  CONSTRAINT itens_contrato_leituras_fonte CHECK ((((fonte IS NULL) OR (fonte IN ('CONTRATOS_GOV', 'COMPRAS_GOV'))))),
  CONSTRAINT itens_contrato_leituras_pkey PRIMARY KEY (contract_key),
  CONSTRAINT itens_contrato_leituras_total CHECK (((total_itens >= 0)))
);

-- ===== ddl/13_gestao_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 13_gestao. Tabelas: 14.

CREATE TABLE arp_item_contract_dismissals (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  dismissed_by                   VARCHAR2(36 CHAR),
  dismissed_at                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT arp_item_contract_dismissals_pkey PRIMARY KEY (item_key, contract_key)
);

CREATE TABLE arp_item_contract_links (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  observacoes                    VARCHAR2(4000 CHAR),
  criado_por                     VARCHAR2(36 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  quantidade_contratada_api      NUMBER(18,4),
  valor_unitario_api             NUMBER(18,4),
  quantidade_lida_em             TIMESTAMP WITH TIME ZONE,
  origem                         VARCHAR2(12 CHAR) DEFAULT 'MANUAL' NOT NULL,
  quantidade_ajustada            NUMBER(18,4),
  ajuste_justificativa           VARCHAR2(4000 CHAR),
  ajuste_quantidade_fonte        NUMBER(18,4),
  ajustado_por_user_id           VARCHAR2(36 CHAR),
  ajustado_por_nome              VARCHAR2(150 CHAR),
  ajustado_em                    TIMESTAMP WITH TIME ZONE,
  criado_por_nome                VARCHAR2(150 CHAR),
  CONSTRAINT arp_item_contract_links_ajuste_check CHECK ((((quantidade_ajustada IS NULL) OR ((quantidade_ajustada >= 0) AND (quantidade_ajustada = trunc(quantidade_ajustada)) AND ((LENGTH(TRIM(ajuste_justificativa)) >= 15) AND (LENGTH(TRIM(ajuste_justificativa)) <= 500)) AND (ajustado_por_nome IS NOT NULL) AND (ajustado_em IS NOT NULL))))),
  CONSTRAINT arp_item_contract_links_origem_check CHECK (((origem IN ('AUTOMATICO', 'MANUAL')))),
  CONSTRAINT arp_item_contract_links_pkey PRIMARY KEY (id),
  CONSTRAINT arp_item_contract_links_quantidade_contratada_api_check CHECK ((((quantidade_contratada_api IS NULL) OR (quantidade_contratada_api >= 0)))),
  CONSTRAINT arp_item_contract_links_valor_unitario_api_check CHECK ((((valor_unitario_api IS NULL) OR (valor_unitario_api >= 0)))),
  CONSTRAINT uq_arp_item_contract_link UNIQUE (item_key, contract_key)
);

CREATE TABLE ata_managers (
  ata_key                        VARCHAR2(50 CHAR) NOT NULL,
  gestor_nome                    VARCHAR2(150 CHAR) NOT NULL,
  gestor_user_id                 VARCHAR2(36 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT ata_managers_pkey PRIMARY KEY (ata_key)
);

CREATE TABLE avisos_resolvidos (
  chave                          VARCHAR2(300 CHAR) NOT NULL,
  tipo                           VARCHAR2(10 CHAR) NOT NULL,
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  resolvido_por                  VARCHAR2(36 CHAR),
  resolvido_por_nome             VARCHAR2(4000 CHAR),
  resolvido_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT avisos_resolvidos_check CHECK (((chave  LIKE  (tipo || '::%')))),
  CONSTRAINT avisos_resolvidos_justificativa_check CHECK ((((LENGTH(TRIM(justificativa)) >= 1) AND (LENGTH(TRIM(justificativa)) <= 500)))),
  CONSTRAINT avisos_resolvidos_pkey PRIMARY KEY (chave),
  CONSTRAINT avisos_resolvidos_tipo_check CHECK (((tipo IN ('SALDO', 'REAJUSTE', 'LEMBRETE', 'FONTE', 'EMPENHO'))))
);

CREATE TABLE contract_managers (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(10 CHAR) NOT NULL,
  numero                         VARCHAR2(50 CHAR) NOT NULL,
  ano                            NUMBER(10) NOT NULL,
  gestor_nome                    VARCHAR2(150 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  gestor_user_id                 VARCHAR2(36 CHAR),
  CONSTRAINT contract_managers_ano_check CHECK ((((ano >= 2000) AND (ano <= 2100)))),
  CONSTRAINT contract_managers_pkey PRIMARY KEY (contract_key)
);

CREATE TABLE distribuicao_avisos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  tipo                           VARCHAR2(30 CHAR) NOT NULL,
  ata_key                        VARCHAR2(50 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR),
  gestor_anterior                VARCHAR2(150 CHAR),
  gestor_novo                    VARCHAR2(150 CHAR) NOT NULL,
  feito_por_user_id              VARCHAR2(36 CHAR),
  feito_por_nome                 VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE,
  lido_por_user_id               VARCHAR2(36 CHAR),
  CONSTRAINT distribuicao_avisos_pkey PRIMARY KEY (id),
  CONSTRAINT distribuicao_avisos_tipo_check CHECK (((tipo IN ('CONTRATO_REALINHADO', 'ATA_ASSUMIU_GESTOR', 'GESTORES_DIFERENTES'))))
);

CREATE TABLE gestor_niveis (
  user_id                        VARCHAR2(36 CHAR) NOT NULL,
  nivel                          VARCHAR2(15 CHAR) NOT NULL,
  desde                          TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  motivo                         VARCHAR2(300 CHAR) NOT NULL,
  definido_por_user_id           VARCHAR2(36 CHAR),
  definido_por_nome              VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT gestor_niveis_motivo_check CHECK (((LENGTH(TRIM(motivo)) > 0))),
  CONSTRAINT gestor_niveis_nivel_check CHECK (((nivel IN ('INICIANTE', 'INTERMEDIARIO', 'AVANCADO')))),
  CONSTRAINT gestor_niveis_pkey PRIMARY KEY (user_id)
);

CREATE TABLE gestor_niveis_historico (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  user_id                        VARCHAR2(36 CHAR) NOT NULL,
  nivel_anterior                 VARCHAR2(15 CHAR),
  nivel                          VARCHAR2(15 CHAR) NOT NULL,
  motivo                         VARCHAR2(300 CHAR) NOT NULL,
  definido_por_user_id           VARCHAR2(36 CHAR),
  definido_por_nome              VARCHAR2(150 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT gestor_niveis_historico_nivel_anterior_check CHECK (((nivel_anterior IN ('INICIANTE', 'INTERMEDIARIO', 'AVANCADO')))),
  CONSTRAINT gestor_niveis_historico_nivel_check CHECK (((nivel IN ('INICIANTE', 'INTERMEDIARIO', 'AVANCADO')))),
  CONSTRAINT gestor_niveis_historico_pkey PRIMARY KEY (id)
);

CREATE TABLE instrument_complexity_overrides (
  tipo                           VARCHAR2(10 CHAR) NOT NULL,
  chave                          VARCHAR2(80 CHAR) NOT NULL,
  nivel                          VARCHAR2(10 CHAR) NOT NULL,
  motivo                         VARCHAR2(300 CHAR) NOT NULL,
  ajustado_por_user_id           VARCHAR2(36 CHAR),
  ajustado_por_nome              VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT instrument_complexity_overrides_motivo_check CHECK (((LENGTH(TRIM(motivo)) > 0))),
  CONSTRAINT instrument_complexity_overrides_nivel_check CHECK (((nivel IN ('ALTA', 'MEDIA', 'BAIXA')))),
  CONSTRAINT instrument_complexity_overrides_pkey PRIMARY KEY (tipo, chave),
  CONSTRAINT instrument_complexity_overrides_tipo_check CHECK (((tipo IN ('ATA', 'CONTRATO'))))
);

CREATE TABLE transferencias_temporarias (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  ausente_user_id                VARCHAR2(36 CHAR) NOT NULL,
  ausente_nome                   VARCHAR2(150 CHAR) NOT NULL,
  motivo                         VARCHAR2(15 CHAR) NOT NULL,
  inicio                         DATE NOT NULL,
  retorno_previsto               DATE NOT NULL,
  sei_numero                     VARCHAR2(40 CHAR),
  criado_por_user_id             VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(150 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeita_em                    TIMESTAMP WITH TIME ZONE,
  desfeita_por_user_id           VARCHAR2(36 CHAR),
  desfeita_por_nome              VARCHAR2(150 CHAR),
  CONSTRAINT transferencias_temporarias_check CHECK (((retorno_previsto >= inicio))),
  CONSTRAINT transferencias_temporarias_motivo_check CHECK (((motivo IN ('FERIAS', 'LICENCA', 'AFASTAMENTO', 'OUTRO')))),
  CONSTRAINT transferencias_temporarias_pkey PRIMARY KEY (id)
);

CREATE TABLE transferencias_temporarias_itens (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  transferencia_id               VARCHAR2(36 CHAR) NOT NULL,
  tipo                           VARCHAR2(10 CHAR) NOT NULL,
  chave                          VARCHAR2(150 CHAR) NOT NULL,
  origem_nome                    VARCHAR2(150 CHAR) NOT NULL,
  origem_user_id                 VARCHAR2(36 CHAR),
  destino_nome                   VARCHAR2(150 CHAR) NOT NULL,
  destino_user_id                VARCHAR2(36 CHAR) NOT NULL,
  devolvido                      NUMBER(1),
  CONSTRAINT ck_transferencias_temporarias_itens_devolvido_bool CHECK (devolvido IN (0, 1)),
  CONSTRAINT transferencias_temporarias_iten_transferencia_id_tipo_chave_key UNIQUE (transferencia_id, tipo, chave),
  CONSTRAINT transferencias_temporarias_itens_pkey PRIMARY KEY (id),
  CONSTRAINT transferencias_temporarias_itens_tipo_check CHECK (((tipo IN ('ATA', 'CONTRATO'))))
);

CREATE TABLE vinculo_automatico_a_conferir (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  motivo                         VARCHAR2(40 CHAR) NOT NULL,
  detectado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  visto_em                       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT vinculo_automatico_a_conferir_pkey PRIMARY KEY (item_key, contract_key)
);

CREATE TABLE vinculo_automatico_decisoes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  decisao                        VARCHAR2(10 CHAR) NOT NULL,
  motivo                         VARCHAR2(40 CHAR),
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  perdido                        CLOB,
  decidido_por                   VARCHAR2(36 CHAR),
  decidido_por_nome              VARCHAR2(150 CHAR),
  decidido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_vinculo_automatico_decisoes_perdido_json CHECK (perdido IS JSON),
  CONSTRAINT vinculo_automatico_decisoes_decisao_check CHECK (((decisao IN ('MANTIDO', 'RETIRADO')))),
  CONSTRAINT vinculo_automatico_decisoes_justificativa_check CHECK ((((LENGTH(justificativa) >= 10) AND (LENGTH(justificativa) <= 500)))),
  CONSTRAINT vinculo_automatico_decisoes_pkey PRIMARY KEY (id)
);

CREATE TABLE vinculo_automatico_execucoes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  executado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  origem                         VARCHAR2(12 CHAR) NOT NULL,
  executado_por_nome             VARCHAR2(150 CHAR),
  simulacao                      NUMBER(1) NOT NULL,
  resumo                         CLOB NOT NULL,
  CONSTRAINT ck_vinculo_automatico_execucoes_simulacao_bool CHECK (simulacao IN (0, 1)),
  CONSTRAINT ck_vinculo_automatico_execucoes_resumo_json CHECK (resumo IS JSON),
  CONSTRAINT vinculo_automatico_execucoes_origem CHECK (((origem IN ('CRON', 'COORDENADOR', 'SERVIDOR')))),
  CONSTRAINT vinculo_automatico_execucoes_pkey PRIMARY KEY (id)
);

-- ===== ddl/14_alocacao_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 14_alocacao. Tabelas: 3.

CREATE TABLE arp_allocations (
  id                             VARCHAR2(100 CHAR) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  unit_name                      VARCHAR2(50 CHAR) NOT NULL,
  allocated_qty                  NUMBER(18,4) NOT NULL,
  empenhada_qty                  NUMBER(18,4) DEFAULT 0 NOT NULL,
  processo_sei_id                VARCHAR2(50 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT arp_allocations_allocated_qty_check CHECK (((allocated_qty >= 0))),
  CONSTRAINT arp_allocations_empenhada_qty_check CHECK (((empenhada_qty >= 0))),
  CONSTRAINT arp_allocations_pkey PRIMARY KEY (id),
  CONSTRAINT uq_alloc_item_unit UNIQUE (item_key, unit_name)
);

CREATE TABLE internal_departments (
  id                             VARCHAR2(50 CHAR) NOT NULL,
  sigla                          VARCHAR2(30 CHAR) NOT NULL,
  nome_completo                  VARCHAR2(255 CHAR) NOT NULL,
  descricao                      VARCHAR2(4000 CHAR),
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT ck_internal_departments_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT internal_departments_pkey PRIMARY KEY (id),
  CONSTRAINT internal_departments_sigla_key UNIQUE (sigla)
);

CREATE TABLE item_allocation_state (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  version                        NUMBER(10) DEFAULT 1 NOT NULL,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT item_allocation_state_pkey PRIMARY KEY (item_key),
  CONSTRAINT item_allocation_state_version_check CHECK (((version >= 1)))
);

-- ===== ddl/15_plano_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 15_plano. Tabelas: 17.

CREATE TABLE ata_task_macrotasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  plan_id                        VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  origem                         VARCHAR2(20 CHAR) DEFAULT 'MODELO' NOT NULL,
  modulo_id                      VARCHAR2(60 CHAR),
  modulo_template_id             VARCHAR2(60 CHAR),
  modulo_nome                    VARCHAR2(200 CHAR),
  modulo_applied_at              TIMESTAMP WITH TIME ZONE,
  CONSTRAINT ata_task_macrotasks_origem_check CHECK (((origem IN ('MODELO', 'PERSONALIZADA')))),
  CONSTRAINT ata_task_macrotasks_pkey PRIMARY KEY (id)
);

CREATE TABLE ata_task_modulos (
  modulo_id                      VARCHAR2(60 CHAR) NOT NULL,
  plan_id                        VARCHAR2(60 CHAR) NOT NULL,
  template_id                    VARCHAR2(60 CHAR),
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  processo_tipo                  VARCHAR2(60 CHAR),
  processo_sei                   VARCHAR2(25 CHAR),
  variante                       VARCHAR2(4000 CHAR),
  ancora_data                    DATE DEFAULT TRUNC(SYSDATE) NOT NULL,
  aplicado_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  aplicado_por_user_id           VARCHAR2(36 CHAR),
  origem                         VARCHAR2(10 CHAR) DEFAULT 'MANUAL' NOT NULL,
  motivo_auto                    VARCHAR2(4000 CHAR),
  ciclo                          VARCHAR2(20 CHAR),
  dispensado_em                  TIMESTAMP WITH TIME ZONE,
  dispensado_por_user_id         VARCHAR2(36 CHAR),
  dispensado_por_nome            VARCHAR2(150 CHAR),
  dispensa_justificativa         VARCHAR2(4000 CHAR),
  CONSTRAINT ata_task_modulos_origem_check CHECK (((origem IN ('MANUAL', 'AUTO')))),
  CONSTRAINT ata_task_modulos_pkey PRIMARY KEY (modulo_id),
  CONSTRAINT ata_task_modulos_processo_sei_check CHECK (((REGEXP_LIKE(processo_sei, '^\d{5}\.\d{6}/\d{4}-\d{2}$'))))
);

CREATE TABLE ata_task_plans (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  ata_key                        VARCHAR2(50 CHAR) NOT NULL,
  template_id                    VARCHAR2(60 CHAR),
  template_nome                  VARCHAR2(200 CHAR) NOT NULL,
  applied_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT ata_task_plans_ata_key_key UNIQUE (ata_key),
  CONSTRAINT ata_task_plans_pkey PRIMARY KEY (id)
);

CREATE TABLE ata_task_template_macrotasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  template_id                    VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT ata_task_template_macrotasks_pkey PRIMARY KEY (id)
);

CREATE TABLE ata_task_template_tasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  macrotask_id                   VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(300 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  execution_mode                 VARCHAR2(20 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  acao                           VARCHAR2(12 CHAR),
  com_quem                       VARCHAR2(200 CHAR),
  lista                          VARCHAR2(4000 CHAR),
  nota                           VARCHAR2(4000 CHAR),
  modelo_sei                     VARCHAR2(300 CHAR),
  prazo_texto                    VARCHAR2(120 CHAR),
  prazo_ancora                   VARCHAR2(20 CHAR),
  prazo_dias                     NUMBER(10),
  prazo_uteis                    NUMBER(1),
  resposta_texto                 VARCHAR2(120 CHAR),
  resposta_dias                  NUMBER(10),
  resposta_uteis                 NUMBER(1),
  esforco_min                    NUMBER(10),
  do_pregao                      NUMBER(1) DEFAULT 0 NOT NULL,
  pergunta_etapa                 NUMBER(1) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_ata_task_template_tasks_lista_json CHECK (lista IS JSON),
  CONSTRAINT ck_ata_task_template_tasks_prazo_uteis_bool CHECK (prazo_uteis IN (0, 1)),
  CONSTRAINT ck_ata_task_template_tasks_resposta_uteis_bool CHECK (resposta_uteis IN (0, 1)),
  CONSTRAINT ck_ata_task_template_tasks_do_pregao_bool CHECK (do_pregao IN (0, 1)),
  CONSTRAINT ck_ata_task_template_tasks_pergunta_etapa_bool CHECK (pergunta_etapa IN (0, 1)),
  CONSTRAINT ata_task_template_tasks_acao_check CHECK (((acao IN ('FAZER', 'ORIENTAR', 'CONFERIR', 'ASSINAR', 'LANCAR', 'ACOMPANHAR')))),
  CONSTRAINT ata_task_template_tasks_execution_mode_check CHECK (((execution_mode IN ('INTERNA', 'EXTERNA', 'AUTOMATICA', 'CONFIRMACAO')))),
  CONSTRAINT ata_task_template_tasks_pkey PRIMARY KEY (id),
  CONSTRAINT ata_task_template_tasks_prazo_ancora_check CHECK (((prazo_ancora IN ('VIGENCIA_FIM', 'INICIO', 'APLICACAO', 'ANTERIOR', 'FIXO'))))
);

CREATE TABLE ata_task_templates (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  descricao                      VARCHAR2(4000 CHAR),
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  gatilho                        VARCHAR2(30 CHAR),
  gatilho_dias                   NUMBER(10),
  quando                         VARCHAR2(4000 CHAR),
  base                           VARCHAR2(4000 CHAR),
  processo_tipo                  VARCHAR2(60 CHAR),
  variantes                      VARCHAR2(4000 CHAR),
  origem_modelo                  VARCHAR2(20 CHAR),
  CONSTRAINT ck_ata_task_templates_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT ck_ata_task_templates_variantes_json CHECK (variantes IS JSON),
  CONSTRAINT ata_task_templates_nome_key UNIQUE (nome),
  CONSTRAINT ata_task_templates_pkey PRIMARY KEY (id)
);

CREATE TABLE ata_tasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  macrotask_id                   VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(300 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  status                         VARCHAR2(20 CHAR) DEFAULT 'PENDENTE' NOT NULL,
  execution_mode                 VARCHAR2(20 CHAR),
  responsavel_nome               VARCHAR2(150 CHAR),
  responsavel_user_id            VARCHAR2(36 CHAR),
  prazo                          DATE,
  observacao                     VARCHAR2(4000 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  concluido_em                   TIMESTAMP WITH TIME ZONE,
  concluido_por                  VARCHAR2(150 CHAR),
  origem                         VARCHAR2(20 CHAR) DEFAULT 'MODELO' NOT NULL,
  sei_numero                     VARCHAR2(25 CHAR),
  acao                           VARCHAR2(12 CHAR),
  com_quem                       VARCHAR2(200 CHAR),
  lista                          VARCHAR2(4000 CHAR),
  nota                           VARCHAR2(4000 CHAR),
  modelo_sei                     VARCHAR2(300 CHAR),
  prazo_texto                    VARCHAR2(120 CHAR),
  prazo_ancora                   VARCHAR2(20 CHAR),
  prazo_dias                     NUMBER(10),
  prazo_uteis                    NUMBER(1),
  resposta_texto                 VARCHAR2(120 CHAR),
  resposta_dias                  NUMBER(10),
  resposta_uteis                 NUMBER(1),
  esforco_min                    NUMBER(10),
  do_pregao                      NUMBER(1) DEFAULT 0 NOT NULL,
  template_task_id               VARCHAR2(60 CHAR),
  prazo_ajustado                 NUMBER(1) DEFAULT 0 NOT NULL,
  prazo_minimo                   DATE,
  prazo_resposta                 DATE,
  pedido_enviado_em              DATE,
  pedido_sei                     VARCHAR2(25 CHAR),
  resposta_em                    DATE,
  resposta_sei                   VARCHAR2(25 CHAR),
  pergunta_etapa                 NUMBER(1) DEFAULT 0 NOT NULL,
  fechada_pela_fonte             VARCHAR2(4000 CHAR),
  fonte_bloqueada                NUMBER(1) DEFAULT 0 NOT NULL,
  concluido_por_user_id          VARCHAR2(36 CHAR),
  CONSTRAINT ck_ata_tasks_lista_json CHECK (lista IS JSON),
  CONSTRAINT ck_ata_tasks_prazo_uteis_bool CHECK (prazo_uteis IN (0, 1)),
  CONSTRAINT ck_ata_tasks_resposta_uteis_bool CHECK (resposta_uteis IN (0, 1)),
  CONSTRAINT ck_ata_tasks_do_pregao_bool CHECK (do_pregao IN (0, 1)),
  CONSTRAINT ck_ata_tasks_prazo_ajustado_bool CHECK (prazo_ajustado IN (0, 1)),
  CONSTRAINT ck_ata_tasks_pergunta_etapa_bool CHECK (pergunta_etapa IN (0, 1)),
  CONSTRAINT ck_ata_tasks_fonte_bloqueada_bool CHECK (fonte_bloqueada IN (0, 1)),
  CONSTRAINT ata_tasks_acao_check CHECK (((acao IN ('FAZER', 'ORIENTAR', 'CONFERIR', 'ASSINAR', 'LANCAR', 'ACOMPANHAR')))),
  CONSTRAINT ata_tasks_execution_mode_check CHECK (((execution_mode IN ('INTERNA', 'EXTERNA', 'AUTOMATICA', 'CONFIRMACAO')))),
  CONSTRAINT ata_tasks_origem_check CHECK (((origem IN ('MODELO', 'PERSONALIZADA')))),
  CONSTRAINT ata_tasks_pedido_sei_formato CHECK (((REGEXP_LIKE(pedido_sei, '^(\d{7,10}|\d{5}\.\d{6}/\d{4}-\d{2})$')))),
  CONSTRAINT ata_tasks_pkey PRIMARY KEY (id),
  CONSTRAINT ata_tasks_prazo_ancora_check CHECK (((prazo_ancora IN ('VIGENCIA_FIM', 'INICIO', 'APLICACAO', 'ANTERIOR', 'FIXO')))),
  CONSTRAINT ata_tasks_resposta_sei_formato CHECK (((REGEXP_LIKE(resposta_sei, '^(\d{7,10}|\d{5}\.\d{6}/\d{4}-\d{2})$')))),
  CONSTRAINT ata_tasks_sei_numero_formato CHECK (((REGEXP_LIKE(sei_numero, '^(\d{7,10}|\d{5}\.\d{6}/\d{4}-\d{2})$')))),
  CONSTRAINT ata_tasks_status_check CHECK (((status IN ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA', 'NAO_APLICAVEL'))))
);

CREATE TABLE contract_task_macrotasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  plan_id                        VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  origem                         VARCHAR2(20 CHAR) DEFAULT 'MODELO' NOT NULL,
  modulo_id                      VARCHAR2(60 CHAR),
  modulo_template_id             VARCHAR2(60 CHAR),
  modulo_nome                    VARCHAR2(200 CHAR),
  modulo_applied_at              TIMESTAMP WITH TIME ZONE,
  CONSTRAINT contract_task_macrotasks_origem_check CHECK (((origem IN ('MODELO', 'PERSONALIZADA')))),
  CONSTRAINT contract_task_macrotasks_pkey PRIMARY KEY (id)
);

CREATE TABLE contract_task_modulos (
  modulo_id                      VARCHAR2(60 CHAR) NOT NULL,
  plan_id                        VARCHAR2(60 CHAR) NOT NULL,
  template_id                    VARCHAR2(60 CHAR),
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  processo_tipo                  VARCHAR2(60 CHAR),
  processo_sei                   VARCHAR2(25 CHAR),
  variante                       VARCHAR2(4000 CHAR),
  ancora_data                    DATE DEFAULT TRUNC(SYSDATE) NOT NULL,
  aplicado_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  aplicado_por_user_id           VARCHAR2(36 CHAR),
  origem                         VARCHAR2(10 CHAR) DEFAULT 'MANUAL' NOT NULL,
  motivo_auto                    VARCHAR2(4000 CHAR),
  ciclo                          VARCHAR2(20 CHAR),
  dispensado_em                  TIMESTAMP WITH TIME ZONE,
  dispensado_por_user_id         VARCHAR2(36 CHAR),
  dispensado_por_nome            VARCHAR2(150 CHAR),
  dispensa_justificativa         VARCHAR2(4000 CHAR),
  CONSTRAINT contract_task_modulos_origem_check CHECK (((origem IN ('MANUAL', 'AUTO')))),
  CONSTRAINT contract_task_modulos_pkey PRIMARY KEY (modulo_id),
  CONSTRAINT contract_task_modulos_processo_sei_check CHECK (((REGEXP_LIKE(processo_sei, '^\d{5}\.\d{6}/\d{4}-\d{2}$'))))
);

CREATE TABLE contract_task_plans (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(10 CHAR) NOT NULL,
  numero                         VARCHAR2(50 CHAR) NOT NULL,
  ano                            NUMBER(10) NOT NULL,
  template_id                    VARCHAR2(60 CHAR),
  template_nome                  VARCHAR2(200 CHAR) NOT NULL,
  applied_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT contract_task_plans_ano_check CHECK ((((ano >= 2000) AND (ano <= 2100)))),
  CONSTRAINT contract_task_plans_contract_key_key UNIQUE (contract_key),
  CONSTRAINT contract_task_plans_pkey PRIMARY KEY (id)
);

CREATE TABLE contract_task_template_macrotasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  template_id                    VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT contract_task_template_macrotasks_pkey PRIMARY KEY (id)
);

CREATE TABLE contract_task_template_tasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  macrotask_id                   VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(300 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  execution_mode                 VARCHAR2(20 CHAR),
  acao                           VARCHAR2(12 CHAR),
  com_quem                       VARCHAR2(200 CHAR),
  lista                          VARCHAR2(4000 CHAR),
  nota                           VARCHAR2(4000 CHAR),
  modelo_sei                     VARCHAR2(300 CHAR),
  prazo_texto                    VARCHAR2(120 CHAR),
  prazo_ancora                   VARCHAR2(20 CHAR),
  prazo_dias                     NUMBER(10),
  prazo_uteis                    NUMBER(1),
  resposta_texto                 VARCHAR2(120 CHAR),
  resposta_dias                  NUMBER(10),
  resposta_uteis                 NUMBER(1),
  esforco_min                    NUMBER(10),
  do_pregao                      NUMBER(1) DEFAULT 0 NOT NULL,
  pergunta_etapa                 NUMBER(1) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_contract_task_template_tasks_lista_json CHECK (lista IS JSON),
  CONSTRAINT ck_contract_task_template_tasks_prazo_uteis_bool CHECK (prazo_uteis IN (0, 1)),
  CONSTRAINT ck_contract_task_template_tasks_resposta_uteis_bool CHECK (resposta_uteis IN (0, 1)),
  CONSTRAINT ck_contract_task_template_tasks_do_pregao_bool CHECK (do_pregao IN (0, 1)),
  CONSTRAINT ck_contract_task_template_tasks_pergunta_etapa_bool CHECK (pergunta_etapa IN (0, 1)),
  CONSTRAINT contract_task_template_tasks_acao_check CHECK (((acao IN ('FAZER', 'ORIENTAR', 'CONFERIR', 'ASSINAR', 'LANCAR', 'ACOMPANHAR')))),
  CONSTRAINT contract_task_template_tasks_execution_mode_check CHECK (((execution_mode IN ('INTERNA', 'EXTERNA', 'AUTOMATICA', 'CONFIRMACAO')))),
  CONSTRAINT contract_task_template_tasks_pkey PRIMARY KEY (id),
  CONSTRAINT contract_task_template_tasks_prazo_ancora_check CHECK (((prazo_ancora IN ('VIGENCIA_FIM', 'INICIO', 'APLICACAO', 'ANTERIOR', 'FIXO'))))
);

CREATE TABLE contract_task_templates (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  descricao                      VARCHAR2(4000 CHAR),
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  gatilho                        VARCHAR2(30 CHAR),
  gatilho_dias                   NUMBER(10),
  quando                         VARCHAR2(4000 CHAR),
  base                           VARCHAR2(4000 CHAR),
  processo_tipo                  VARCHAR2(60 CHAR),
  variantes                      VARCHAR2(4000 CHAR),
  origem_modelo                  VARCHAR2(20 CHAR),
  CONSTRAINT ck_contract_task_templates_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT ck_contract_task_templates_variantes_json CHECK (variantes IS JSON),
  CONSTRAINT contract_task_templates_nome_key UNIQUE (nome),
  CONSTRAINT contract_task_templates_pkey PRIMARY KEY (id)
);

CREATE TABLE contract_tasks (
  id                             VARCHAR2(60 CHAR) NOT NULL,
  macrotask_id                   VARCHAR2(60 CHAR) NOT NULL,
  nome                           VARCHAR2(300 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 0 NOT NULL,
  status                         VARCHAR2(20 CHAR) DEFAULT 'PENDENTE' NOT NULL,
  responsavel_nome               VARCHAR2(150 CHAR),
  prazo                          DATE,
  observacao                     VARCHAR2(4000 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  concluido_em                   TIMESTAMP WITH TIME ZONE,
  concluido_por                  VARCHAR2(150 CHAR),
  execution_mode                 VARCHAR2(20 CHAR),
  responsavel_user_id            VARCHAR2(36 CHAR),
  origem                         VARCHAR2(20 CHAR) DEFAULT 'MODELO' NOT NULL,
  sei_numero                     VARCHAR2(25 CHAR),
  acao                           VARCHAR2(12 CHAR),
  com_quem                       VARCHAR2(200 CHAR),
  lista                          VARCHAR2(4000 CHAR),
  nota                           VARCHAR2(4000 CHAR),
  modelo_sei                     VARCHAR2(300 CHAR),
  prazo_texto                    VARCHAR2(120 CHAR),
  prazo_ancora                   VARCHAR2(20 CHAR),
  prazo_dias                     NUMBER(10),
  prazo_uteis                    NUMBER(1),
  resposta_texto                 VARCHAR2(120 CHAR),
  resposta_dias                  NUMBER(10),
  resposta_uteis                 NUMBER(1),
  esforco_min                    NUMBER(10),
  do_pregao                      NUMBER(1) DEFAULT 0 NOT NULL,
  template_task_id               VARCHAR2(60 CHAR),
  prazo_ajustado                 NUMBER(1) DEFAULT 0 NOT NULL,
  prazo_minimo                   DATE,
  prazo_resposta                 DATE,
  pedido_enviado_em              DATE,
  pedido_sei                     VARCHAR2(25 CHAR),
  resposta_em                    DATE,
  resposta_sei                   VARCHAR2(25 CHAR),
  pergunta_etapa                 NUMBER(1) DEFAULT 0 NOT NULL,
  fechada_pela_fonte             VARCHAR2(4000 CHAR),
  fonte_bloqueada                NUMBER(1) DEFAULT 0 NOT NULL,
  concluido_por_user_id          VARCHAR2(36 CHAR),
  CONSTRAINT ck_contract_tasks_lista_json CHECK (lista IS JSON),
  CONSTRAINT ck_contract_tasks_prazo_uteis_bool CHECK (prazo_uteis IN (0, 1)),
  CONSTRAINT ck_contract_tasks_resposta_uteis_bool CHECK (resposta_uteis IN (0, 1)),
  CONSTRAINT ck_contract_tasks_do_pregao_bool CHECK (do_pregao IN (0, 1)),
  CONSTRAINT ck_contract_tasks_prazo_ajustado_bool CHECK (prazo_ajustado IN (0, 1)),
  CONSTRAINT ck_contract_tasks_pergunta_etapa_bool CHECK (pergunta_etapa IN (0, 1)),
  CONSTRAINT ck_contract_tasks_fonte_bloqueada_bool CHECK (fonte_bloqueada IN (0, 1)),
  CONSTRAINT contract_tasks_acao_check CHECK (((acao IN ('FAZER', 'ORIENTAR', 'CONFERIR', 'ASSINAR', 'LANCAR', 'ACOMPANHAR')))),
  CONSTRAINT contract_tasks_execution_mode_check CHECK (((execution_mode IN ('INTERNA', 'EXTERNA', 'AUTOMATICA', 'CONFIRMACAO')))),
  CONSTRAINT contract_tasks_origem_check CHECK (((origem IN ('MODELO', 'PERSONALIZADA')))),
  CONSTRAINT contract_tasks_pedido_sei_formato CHECK (((REGEXP_LIKE(pedido_sei, '^(\d{7,10}|\d{5}\.\d{6}/\d{4}-\d{2})$')))),
  CONSTRAINT contract_tasks_pkey PRIMARY KEY (id),
  CONSTRAINT contract_tasks_prazo_ancora_check CHECK (((prazo_ancora IN ('VIGENCIA_FIM', 'INICIO', 'APLICACAO', 'ANTERIOR', 'FIXO')))),
  CONSTRAINT contract_tasks_resposta_sei_formato CHECK (((REGEXP_LIKE(resposta_sei, '^(\d{7,10}|\d{5}\.\d{6}/\d{4}-\d{2})$')))),
  CONSTRAINT contract_tasks_sei_numero_formato CHECK (((REGEXP_LIKE(sei_numero, '^(\d{7,10}|\d{5}\.\d{6}/\d{4}-\d{2})$')))),
  CONSTRAINT contract_tasks_status_check CHECK (((status IN ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDA', 'NAO_APLICAVEL'))))
);

CREATE TABLE plano_automatico_config (
  id                             NUMBER(1) DEFAULT 1 NOT NULL,
  implantado_em                  DATE NOT NULL,
  CONSTRAINT ck_plano_automatico_config_id_bool CHECK (id IN (0, 1)),
  CONSTRAINT plano_automatico_config_id_check CHECK (id = 1),
  CONSTRAINT plano_automatico_config_pkey PRIMARY KEY (id)
);

CREATE TABLE plano_automatico_execucoes (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  rodou_em                       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  modulos_aplicados              NUMBER(10) DEFAULT 0 NOT NULL,
  tarefas_fechadas               NUMBER(10) DEFAULT 0 NOT NULL,
  erros                          CLOB DEFAULT '[]' NOT NULL,
  CONSTRAINT ck_plano_automatico_execucoes_erros_json CHECK (erros IS JSON),
  CONSTRAINT plano_automatico_execucoes_pkey PRIMARY KEY (id)
);

CREATE TABLE plano_automatico_registros (
  tipo                           VARCHAR2(8 CHAR) NOT NULL,
  chave                          VARCHAR2(4000 CHAR) NOT NULL,
  template_id                    VARCHAR2(60 CHAR) NOT NULL,
  ciclo                          VARCHAR2(20 CHAR),
  modulo_id                      VARCHAR2(60 CHAR),
  motivo                         VARCHAR2(4000 CHAR),
  aplicado_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT plano_automatico_registros_pkey PRIMARY KEY (tipo, chave, template_id, ciclo),
  CONSTRAINT plano_automatico_registros_tipo_check CHECK (((tipo IN ('CONTRATO', 'ATA'))))
);

-- ===== ddl/19_outros_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 19_outros. Tabelas: 2.

CREATE TABLE item_empenho_link_state (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  version                        NUMBER(10) DEFAULT 1 NOT NULL,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT item_empenho_link_state_pkey PRIMARY KEY (item_key),
  CONSTRAINT item_empenho_link_state_version_check CHECK (((version >= 1)))
);

CREATE TABLE processos_sei (
  id                             VARCHAR2(50 CHAR) NOT NULL,
  numero_processo_sei            VARCHAR2(50 CHAR) NOT NULL,
  descricao_objeto               VARCHAR2(4000 CHAR),
  unidade_requisitante           VARCHAR2(100 CHAR),
  responsavel_nome               VARCHAR2(150 CHAR),
  status_processo                VARCHAR2(50 CHAR) DEFAULT 'Em Instrução',
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT processos_sei_numero_processo_sei_key UNIQUE (numero_processo_sei),
  CONSTRAINT processos_sei_pkey PRIMARY KEY (id),
  CONSTRAINT processos_sei_status_processo_check CHECK (((status_processo IN ('Em Instrução', 'Aprovado', 'Empenhado', 'Concluído'))))
);

-- ===== ddl/20_financeiro_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 20_financeiro. Tabelas: 33.

CREATE TABLE ausente_da_fonte_decisoes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  tipo                           VARCHAR2(6 CHAR) NOT NULL,
  chave                          VARCHAR2(4000 CHAR) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  numero                         VARCHAR2(4000 CHAR),
  decisao                        VARCHAR2(10 CHAR) NOT NULL,
  justificativa                  VARCHAR2(4000 CHAR) NOT NULL,
  perdido                        CLOB,
  decidido_por                   VARCHAR2(36 CHAR),
  decidido_por_nome              VARCHAR2(150 CHAR),
  decidido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_ausente_da_fonte_decisoes_perdido_json CHECK (perdido IS JSON),
  CONSTRAINT ausente_da_fonte_decisoes_decisao_check CHECK (((decisao IN ('MANTIDO', 'RETIRADO')))),
  CONSTRAINT ausente_da_fonte_decisoes_justificativa_check CHECK ((((LENGTH(justificativa) >= 10) AND (LENGTH(justificativa) <= 500)))),
  CONSTRAINT ausente_da_fonte_decisoes_pkey PRIMARY KEY (id),
  CONSTRAINT ausente_da_fonte_decisoes_tipo_check CHECK (((tipo IN ('NOTA', 'FATURA'))))
);

CREATE TABLE contract_payment_cycle_checklist (
  cycle_id                       VARCHAR2(36 CHAR) NOT NULL,
  item                           VARCHAR2(40 CHAR) NOT NULL,
  resposta                       VARCHAR2(3 CHAR) NOT NULL,
  sei                            VARCHAR2(100 CHAR),
  conferido_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  conferido_por                  VARCHAR2(36 CHAR),
  conferido_por_nome             VARCHAR2(150 CHAR),
  CONSTRAINT contract_payment_cycle_checklist_pkey PRIMARY KEY (cycle_id, item),
  CONSTRAINT contract_payment_cycle_checklist_resposta_check CHECK (((resposta IN ('SIM', 'NAO', 'NA'))))
);

CREATE TABLE contract_payment_cycle_documents (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  cycle_id                       VARCHAR2(36 CHAR) NOT NULL,
  tipo                           VARCHAR2(60 CHAR) NOT NULL,
  numero                         VARCHAR2(60 CHAR),
  sei                            VARCHAR2(100 CHAR) NOT NULL,
  valor                          NUMBER(18,4),
  data_recebimento               DATE,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by                     VARCHAR2(36 CHAR),
  CONSTRAINT contract_payment_cycle_documents_cycle_id_sei_key UNIQUE (cycle_id, sei),
  CONSTRAINT contract_payment_cycle_documents_pkey PRIMARY KEY (id),
  CONSTRAINT contract_payment_cycle_documents_valor_check CHECK ((((valor IS NULL) OR (valor >= 0))))
);

CREATE TABLE contract_payment_cycle_events (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  cycle_id                       VARCHAR2(36 CHAR) NOT NULL,
  tipo                           VARCHAR2(30 CHAR) NOT NULL,
  data_evento                    DATE NOT NULL,
  sei                            VARCHAR2(100 CHAR),
  numero_ob                      VARCHAR2(60 CHAR),
  motivo                         VARCHAR2(4000 CHAR),
  origem_pendencia               VARCHAR2(12 CHAR),
  prazo_anterior                 DATE,
  prazo_novo                     DATE,
  justificativa                  VARCHAR2(4000 CHAR),
  registrado_por                 VARCHAR2(36 CHAR),
  registrado_por_nome            VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  regularidade_verificada        NUMBER(1),
  automatico                     NUMBER(1) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_contract_payment_cycle_events_regularidade_verificada_bool CHECK (regularidade_verificada IN (0, 1)),
  CONSTRAINT ck_contract_payment_cycle_events_automatico_bool CHECK (automatico IN (0, 1)),
  CONSTRAINT contract_payment_cycle_events_origem_pendencia_check CHECK ((((origem_pendencia IS NULL) OR (origem_pendencia IN ('FORNECEDOR', 'FISCAL'))))),
  CONSTRAINT contract_payment_cycle_events_pkey PRIMARY KEY (id),
  CONSTRAINT contract_payment_cycle_events_tipo_check CHECK (((tipo IN ('RECEBIDO', 'CONFERIDO', 'PENDENCIA', 'RETORNO', 'ENVIADO_CGOFI', 'DEVOLVIDO', 'LIQUIDADO', 'PAGO', 'OB_CANCELADA', 'CANCELADO', 'PRAZO_ALONGADO', 'PRORROGACAO_LIQUIDACAO', 'ENVIADO_COLOG', 'FATURA_VINCULADA'))))
);

CREATE TABLE contract_payment_cycle_faturas (
  cycle_id                       VARCHAR2(36 CHAR) NOT NULL,
  id_fatura                      NUMBER(19) NOT NULL,
  vinculado_por                  VARCHAR2(10 CHAR) DEFAULT 'USUARIO' NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contract_payment_cycle_faturas_pkey PRIMARY KEY (cycle_id, id_fatura),
  CONSTRAINT contract_payment_cycle_faturas_vinculado_por_check CHECK (((vinculado_por IN ('USUARIO', 'SISTEMA'))))
);

CREATE TABLE contract_payment_cycle_itens (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  cycle_id                       VARCHAR2(36 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 1 NOT NULL,
  nota_fiscal                    VARCHAR2(60 CHAR) NOT NULL,
  nota_fiscal_sei                VARCHAR2(100 CHAR),
  atesto_sei                     VARCHAR2(100 CHAR) NOT NULL,
  empenho_canonical_key          VARCHAR2(150 CHAR) NOT NULL,
  subelemento                    VARCHAR2(8 CHAR),
  valor_bruto                    NUMBER(18,2) NOT NULL,
  juros_multa                    NUMBER(18,2) DEFAULT 0 NOT NULL,
  glosa                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  desconto                       NUMBER(18,2) DEFAULT 0 NOT NULL,
  valor_a_pagar                  NUMBER(18,2),
  justificativa_juros            VARCHAR2(4000 CHAR),
  CONSTRAINT contract_payment_cycle_itens_a_pagar_positivo CHECK ((((((valor_bruto + juros_multa) - glosa) - desconto) >= 0))),
  CONSTRAINT contract_payment_cycle_itens_desconto_check CHECK (((desconto >= 0))),
  CONSTRAINT contract_payment_cycle_itens_glosa_check CHECK (((glosa >= 0))),
  CONSTRAINT contract_payment_cycle_itens_juros_justificados CHECK ((((juros_multa = 0) OR (NULLIF(TRIM(COALESCE(justificativa_juros, '')), '') IS NOT NULL)))),
  CONSTRAINT contract_payment_cycle_itens_juros_multa_check CHECK (((juros_multa >= 0))),
  CONSTRAINT contract_payment_cycle_itens_pkey PRIMARY KEY (id),
  CONSTRAINT contract_payment_cycle_itens_subelemento_formato CHECK ((((subelemento IS NULL) OR (REGEXP_LIKE(subelemento, '^\d{2}$')) OR (REGEXP_LIKE(subelemento, '^\d{8}$'))))),
  CONSTRAINT contract_payment_cycle_itens_valor_bruto_check CHECK (((valor_bruto >= 0)))
);

CREATE TABLE contract_payment_cycles (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  cycle_key                      VARCHAR2(180 CHAR) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  competencia                    VARCHAR2(7 CHAR) NOT NULL,
  empenho_canonical_key          VARCHAR2(150 CHAR),
  numero_processo_pagamento_sei  VARCHAR2(50 CHAR),
  numero_processo_contrato_sei   VARCHAR2(50 CHAR),
  documento_atesto_sei           VARCHAR2(100 CHAR) NOT NULL,
  documento_despacho_sei         VARCHAR2(100 CHAR),
  numero_ordem_bancaria          VARCHAR2(60 CHAR),
  numero_notas_fiscais           NUMBER(10),
  valor_atesto                   NUMBER(18,4) NOT NULL,
  data_assinatura_atesto         DATE NOT NULL,
  data_vencimento_fatura         DATE NOT NULL,
  data_envio_cgofi               DATE,
  data_ordem_bancaria            DATE,
  status                         VARCHAR2(30 CHAR) DEFAULT 'RECEBIDO' NOT NULL,
  titular_nome                   VARCHAR2(150 CHAR),
  responsavel_nome               VARCHAR2(150 CHAR),
  responsavel_user_id            VARCHAR2(36 CHAR),
  observacoes                    VARCHAR2(4000 CHAR),
  origem_dado                    VARCHAR2(20 CHAR) DEFAULT 'MANUAL' NOT NULL,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  concluido_em                   TIMESTAMP WITH TIME ZONE,
  concluido_por                  VARCHAR2(150 CHAR),
  data_recebimento               DATE NOT NULL,
  data_conferencia               DATE,
  prazo_conferencia_ate          DATE,
  prazo_envio_ate                DATE,
  cobrar_cgofi_ate               DATE,
  data_liquidacao                DATE,
  numero_np                      VARCHAR2(60 CHAR),
  colog_enviado_em               DATE,
  colog_sei                      VARCHAR2(100 CHAR),
  liquidacao_prorrogada          NUMBER(1) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_contract_payment_cycles_liquidacao_prorrogada_bool CHECK (liquidacao_prorrogada IN (0, 1)),
  CONSTRAINT contract_payment_cycles_cycle_key_key UNIQUE (cycle_key),
  CONSTRAINT contract_payment_cycles_numero_notas_fiscais_check CHECK ((((numero_notas_fiscais IS NULL) OR (numero_notas_fiscais >= 0)))),
  CONSTRAINT contract_payment_cycles_origem_dado_check CHECK (((origem_dado IN ('MANUAL', 'OFICIAL')))),
  CONSTRAINT contract_payment_cycles_pkey PRIMARY KEY (id),
  CONSTRAINT contract_payment_cycles_status_check CHECK (((status IN ('RECEBIDO', 'COM_PENDENCIA', 'CONFERIDO', 'ENVIADO_CGOFI', 'DEVOLVIDO', 'LIQUIDADO', 'PAGO', 'CANCELADO')))),
  CONSTRAINT contract_payment_cycles_valor_atesto_check CHECK (((valor_atesto >= 0)))
);

CREATE TABLE contrato_empenho_ausente_da_fonte (
  contrato_empenho_id            VARCHAR2(36 CHAR) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  detectado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  visto_em                       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_empenho_ausente_da_fonte_pkey PRIMARY KEY (contrato_empenho_id)
);

CREATE TABLE contrato_empenho_descartes (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  motivo                         VARCHAR2(4000 CHAR) NOT NULL,
  descartado_por_user_id         VARCHAR2(36 CHAR),
  descartado_por_nome            VARCHAR2(150 CHAR),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_empenho_descartes_contract_key_formato CHECK (((REGEXP_LIKE(contract_key, '^[0-9]{6}-NE?[0-9]{5}-[0-9]{4}$')))),
  CONSTRAINT contrato_empenho_descartes_motivo_tamanho CHECK ((((LENGTH(TRIM(motivo)) >= 5) AND (LENGTH(TRIM(motivo)) <= 500)))),
  CONSTRAINT contrato_empenho_descartes_pkey PRIMARY KEY (contract_key, empenho_id)
);

CREATE TABLE contrato_empenho_distribuicoes (
  contrato_empenho_id            VARCHAR2(36 CHAR) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  origem                         VARCHAR2(10 CHAR) NOT NULL,
  valor_nota                     NUMBER(18,4) NOT NULL,
  distribuido_por_user_id        VARCHAR2(36 CHAR),
  distribuido_por_nome           VARCHAR2(150 CHAR),
  distribuido_em                 TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  CONSTRAINT contrato_empenho_distribuicoes_autor CHECK ((((origem IN ('AUTO', 'VALOR', 'SIAFI')) OR (distribuido_por_nome IS NOT NULL)))),
  CONSTRAINT contrato_empenho_distribuicoes_obs CHECK ((((observacao IS NULL) OR (LENGTH(observacao) <= 500)))),
  CONSTRAINT contrato_empenho_distribuicoes_origem CHECK (((origem IN ('AUTO', 'VALOR', 'SIAFI', 'USUARIO')))),
  CONSTRAINT contrato_empenho_distribuicoes_pkey PRIMARY KEY (contrato_empenho_id),
  CONSTRAINT contrato_empenho_distribuicoes_valor CHECK (((valor_nota > 0)))
);

CREATE TABLE contrato_empenho_itens (
  contrato_empenho_id            VARCHAR2(36 CHAR) NOT NULL,
  numero_item                    NUMBER(10) NOT NULL,
  valor                          NUMBER(18,4),
  quantidade_informada           NUMBER(18,4),
  informada_por_user_id          VARCHAR2(36 CHAR),
  informada_por_nome             VARCHAR2(150 CHAR),
  informada_em                   TIMESTAMP WITH TIME ZONE,
  quantidade_nota                NUMBER(18,4),
  CONSTRAINT contrato_empenho_itens_pkey PRIMARY KEY (contrato_empenho_id, numero_item),
  CONSTRAINT contrato_empenho_itens_quantidade CHECK ((((quantidade_informada IS NULL) OR ((quantidade_informada > 0) AND (quantidade_informada = trunc(quantidade_informada)) AND (informada_por_nome IS NOT NULL) AND (informada_em IS NOT NULL))))),
  CONSTRAINT contrato_empenho_itens_quantidade_nota CHECK ((((quantidade_nota IS NULL) OR (quantidade_nota > 0)))),
  CONSTRAINT contrato_empenho_itens_valor CHECK ((((valor IS NULL) OR (valor > 0)))),
  CONSTRAINT contrato_empenho_itens_valor_ou_quantidade CHECK ((((valor IS NOT NULL) OR (quantidade_informada IS NOT NULL) OR (quantidade_nota IS NOT NULL))))
);

CREATE TABLE contrato_empenho_vinculo_recusado (
  contrato_empenho_id            VARCHAR2(36 CHAR) NOT NULL,
  recusado_por_user_id           VARCHAR2(36 CHAR),
  recusado_por_nome              VARCHAR2(150 CHAR),
  recusado_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_empenho_vinculo_recusado_pkey PRIMARY KEY (contrato_empenho_id)
);

CREATE TABLE contrato_empenhos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  valor_vinculado                NUMBER(18,4),
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  origem                         VARCHAR2(10 CHAR) DEFAULT 'FONTE' NOT NULL,
  vinculado_por_user_id          VARCHAR2(36 CHAR),
  vinculado_por_nome             VARCHAR2(150 CHAR),
  motivo_manual                  VARCHAR2(4000 CHAR),
  CONSTRAINT contrato_empenhos_contract_key_formato CHECK (((REGEXP_LIKE(contract_key, '^[0-9]{6}-NE?[0-9]{5}-[0-9]{4}$')))),
  CONSTRAINT contrato_empenhos_origem_check CHECK (((origem IN ('FONTE', 'MANUAL', 'EMENDA')))),
  CONSTRAINT contrato_empenhos_pkey PRIMARY KEY (id),
  CONSTRAINT contrato_empenhos_valor_vinculado_check CHECK (((valor_vinculado >= 0))),
  CONSTRAINT uq_contrato_empenho_soberano UNIQUE (contract_key, empenho_id)
);

CREATE TABLE contrato_empenhos_sincronizacao (
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  situacao                       VARCHAR2(20 CHAR) NOT NULL,
  mensagem                       VARCHAR2(4000 CHAR),
  empenhos_lidos                 NUMBER(10) DEFAULT 0 NOT NULL,
  empenhos_gravados              NUMBER(10) DEFAULT 0 NOT NULL,
  vinculos_gravados              NUMBER(10) DEFAULT 0 NOT NULL,
  tentativa_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  tentativa_por                  VARCHAR2(36 CHAR),
  ultimo_sucesso_em              TIMESTAMP WITH TIME ZONE,
  CONSTRAINT contrato_empenhos_sincronizacao_contagens CHECK ((((empenhos_lidos >= 0) AND (empenhos_gravados >= 0) AND (vinculos_gravados >= 0)))),
  CONSTRAINT contrato_empenhos_sincronizacao_pkey PRIMARY KEY (contract_key),
  CONSTRAINT contrato_empenhos_sincronizacao_situacao CHECK (((situacao IN ('OK', 'SEM_EMPENHOS', 'PARCIAL', 'ERRO'))))
);

CREATE TABLE contrato_faturas (
  id_fatura                      NUMBER(19) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  contrato_id_gov                VARCHAR2(4000 CHAR),
  numero                         VARCHAR2(4000 CHAR),
  tipo                           VARCHAR2(4000 CHAR),
  emissao                        DATE,
  vencimento                     DATE,
  valor                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  glosa                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  valor_liquido                  NUMBER(18,2) DEFAULT 0 NOT NULL,
  data_liquidacao                DATE,
  situacao                       VARCHAR2(4000 CHAR),
  cancelada                      NUMBER(1) DEFAULT 0 NOT NULL,
  np                             VARCHAR2(20 CHAR),
  ug_np                          VARCHAR2(6 CHAR),
  referencia                     VARCHAR2(4000 CHAR),
  processo                       VARCHAR2(4000 CHAR),
  sincronizado_em                TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_contrato_faturas_cancelada_bool CHECK (cancelada IN (0, 1)),
  CONSTRAINT contrato_faturas_contract_key_formato CHECK (((REGEXP_LIKE(contract_key, '^[0-9]{6}-NE?[0-9]{5}-[0-9]{4}$')))),
  CONSTRAINT contrato_faturas_pkey PRIMARY KEY (id_fatura),
  CONSTRAINT contrato_faturas_ug_np_formato CHECK ((((ug_np IS NULL) OR (REGEXP_LIKE(ug_np, '^[0-9]{6}$')))))
);

CREATE TABLE contrato_faturas_sincronizacao (
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  faturas                        NUMBER(10) DEFAULT 0 NOT NULL,
  sincronizado_em                TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT contrato_faturas_sincronizacao_pkey PRIMARY KEY (contract_key)
);

CREATE TABLE correcoes_empenho_na_fonte (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  id_fatura                      NUMBER(19) NOT NULL,
  id_empenho_gov                 VARCHAR2(4000 CHAR) NOT NULL,
  numero_empenho                 VARCHAR2(4000 CHAR),
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  tipo                           VARCHAR2(4000 CHAR) NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  marcado_por                    VARCHAR2(36 CHAR),
  marcado_por_nome               VARCHAR2(4000 CHAR),
  marcado_em                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeito_por                   VARCHAR2(36 CHAR),
  desfeito_por_nome              VARCHAR2(4000 CHAR),
  desfeito_em                    TIMESTAMP WITH TIME ZONE,
  CONSTRAINT correcoes_empenho_na_fonte_contract_key_formato CHECK (((REGEXP_LIKE(contract_key, '^[0-9]{6}-NE?[0-9]{5}-[0-9]{4}$')))),
  CONSTRAINT correcoes_empenho_na_fonte_observacao_check CHECK ((((observacao IS NULL) OR ((LENGTH(observacao) >= 1) AND (LENGTH(observacao) <= 500))))),
  CONSTRAINT correcoes_empenho_na_fonte_pkey PRIMARY KEY (id),
  CONSTRAINT correcoes_empenho_na_fonte_tipo_check CHECK (((tipo IN ('MUDAR_FATURA_DE_CONTRATO', 'TROCAR_REGISTRO_DA_NOTA', 'CORRIGIR_NUMERO_NA_FATURA', 'INCLUIR_NOTA_NO_CONTRATO', 'OUTRO'))))
);

CREATE TABLE correcoes_nota_no_contrato (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  contrato_empenho_id            VARCHAR2(36 CHAR) NOT NULL,
  tipo                           VARCHAR2(4000 CHAR) NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  marcado_por                    VARCHAR2(36 CHAR),
  marcado_por_nome               VARCHAR2(4000 CHAR),
  marcado_em                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeito_por                   VARCHAR2(36 CHAR),
  desfeito_por_nome              VARCHAR2(4000 CHAR),
  desfeito_em                    TIMESTAMP WITH TIME ZONE,
  CONSTRAINT correcoes_nota_no_contrato_observacao_check CHECK ((((observacao IS NULL) OR ((LENGTH(observacao) >= 1) AND (LENGTH(observacao) <= 500))))),
  CONSTRAINT correcoes_nota_no_contrato_pkey PRIMARY KEY (id),
  CONSTRAINT correcoes_nota_no_contrato_tipo_check CHECK (((tipo IN ('INCLUIR_ITEM_NO_CONTRATO', 'CORRIGIR_ITENS_DO_CONTRATO', 'CADASTRAR_ITENS_DO_CONTRATO', 'INCLUIR_NOTA_EM_OUTRO_CONTRATO', 'AVISAR_QUEM_EMITIU_A_NOTA', 'REVER_MEU_VINCULO', 'OUTRO'))))
);

CREATE TABLE empenho_eventos_historico (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  item_key                       VARCHAR2(100 CHAR),
  contract_key                   VARCHAR2(150 CHAR),
  data_evento                    DATE NOT NULL,
  tipo_evento                    VARCHAR2(30 CHAR) NOT NULL,
  delta_quantidade               NUMBER(18,4) DEFAULT 0 NOT NULL,
  delta_valor                    NUMBER(18,4) DEFAULT 0 NOT NULL,
  metadados                      CLOB,
  registrado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_empenho_eventos_historico_metadados_json CHECK (metadados IS JSON),
  CONSTRAINT empenho_eventos_historico_pkey PRIMARY KEY (id),
  CONSTRAINT empenho_eventos_historico_tipo_evento_check CHECK (((tipo_evento IN ('EMISSAO_INICIAL', 'REFORCO', 'ANULACAO_PARCIAL', 'CANCELAMENTO_TOTAL', 'LIQUIDACAO_SNAPSHOT', 'PAGAMENTO_SNAPSHOT', 'AJUSTE_AUDITORIA'))))
);

CREATE TABLE empenho_itens_siafi (
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  sequencial                     NUMBER(10) NOT NULL,
  numero_item                    NUMBER(10),
  descricao                      VARCHAR2(4000 CHAR),
  quantidade                     NUMBER(18,4),
  valor_unitario                 NUMBER(18,4),
  valor_total                    NUMBER(18,2),
  CONSTRAINT empenho_itens_siafi_pkey PRIMARY KEY (empenho_id, sequencial)
);

CREATE TABLE empenho_leituras_siafi (
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  codigo_documento               VARCHAR2(30 CHAR) NOT NULL,
  situacao                       VARCHAR2(12 CHAR) NOT NULL,
  linhas                         NUMBER(10) DEFAULT 0 NOT NULL,
  total_siafi                    NUMBER(18,2),
  valor_no_sistema               NUMBER(18,4),
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT empenho_leituras_siafi_linhas CHECK (((linhas >= 0))),
  CONSTRAINT empenho_leituras_siafi_pkey PRIMARY KEY (empenho_id),
  CONSTRAINT empenho_leituras_siafi_situacao CHECK (((situacao IN ('LIDA', 'SEM_LINHAS'))))
);

CREATE TABLE empenho_links (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  empenho_numero                 VARCHAR2(50 CHAR) NOT NULL,
  allocation_id                  VARCHAR2(100 CHAR) NOT NULL,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP,
  CONSTRAINT empenho_links_pkey PRIMARY KEY (id),
  CONSTRAINT uq_link_item_empenho UNIQUE (item_key, empenho_numero)
);

CREATE TABLE empenho_saldo_contabil (
  ug                             VARCHAR2(6 CHAR) NOT NULL,
  ano                            NUMBER(5) NOT NULL,
  conta                          VARCHAR2(9 CHAR) NOT NULL,
  conta_corrente                 VARCHAR2(20 CHAR) NOT NULL,
  numero_empenho                 VARCHAR2(12 CHAR),
  subitem                        VARCHAR2(2 CHAR),
  saldo                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  debito_mensal                  NUMBER(18,2) DEFAULT 0 NOT NULL,
  credito_mensal                 NUMBER(18,2) DEFAULT 0 NOT NULL,
  atualizado_tesouro             TIMESTAMP,
  sincronizado_em                TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT empenho_saldo_contabil_cc_formato CHECK (((REGEXP_LIKE(conta_corrente, '^[0-9]{4}NE[0-9]{8}$')))),
  CONSTRAINT empenho_saldo_contabil_conta_formato CHECK (((REGEXP_LIKE(conta, '^[0-9]{9}$')))),
  CONSTRAINT empenho_saldo_contabil_pkey PRIMARY KEY (ug, ano, conta, conta_corrente),
  CONSTRAINT empenho_saldo_contabil_ug_formato CHECK (((REGEXP_LIKE(ug, '^[0-9]{6}$'))))
);

CREATE TABLE empenhos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  canonical_key                  VARCHAR2(100 CHAR) NOT NULL,
  numero_oficial                 VARCHAR2(50 CHAR) NOT NULL,
  ano_exercicio                  NUMBER(10) NOT NULL,
  uasg_emitente                  VARCHAR2(10 CHAR) NOT NULL,
  numero_normalizado             VARCHAR2(50 CHAR) NOT NULL,
  data_emissao                   DATE NOT NULL,
  valor_empenhado                NUMBER(18,4) DEFAULT 0 NOT NULL,
  valor_liquidado                NUMBER(18,4) DEFAULT 0 NOT NULL,
  valor_pago                     NUMBER(18,4) DEFAULT 0 NOT NULL,
  valor_rpinscrito               NUMBER(18,4) DEFAULT 0 NOT NULL,
  credor_nome                    VARCHAR2(255 CHAR),
  credor_cnpj_cpf                VARCHAR2(20 CHAR),
  situacao                       VARCHAR2(50 CHAR),
  fonte_origem                   VARCHAR2(20 CHAR) NOT NULL,
  informado_manualmente_inicialmente NUMBER(1) DEFAULT 0 NOT NULL,
  identificador_fonte            VARCHAR2(100 CHAR),
  url_oficial                    VARCHAR2(4000 CHAR),
  last_synced_at                 TIMESTAMP WITH TIME ZONE,
  created_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  natureza_despesa               VARCHAR2(6 CHAR),
  natureza_despesa_descricao     VARCHAR2(4000 CHAR),
  plano_interno                  VARCHAR2(4000 CHAR),
  valor_empenhado_fonte          NUMBER(18,4),
  valor_liquidado_fonte          NUMBER(18,4),
  valor_pago_fonte               NUMBER(18,4),
  CONSTRAINT ck_empenhos_informado_manualmente_inicialmente_bool CHECK (informado_manualmente_inicialmente IN (0, 1)),
  CONSTRAINT empenhos_ano_exercicio_check CHECK ((((ano_exercicio >= 2000) AND (ano_exercicio <= 2100)))),
  CONSTRAINT empenhos_fonte_origem_check CHECK (((fonte_origem IN ('COMPRASNET', 'CONTRATOSNET', 'PNCP', 'MANUAL', 'SINCRONIZADO', 'TESOURO', 'PORTAL')))),
  CONSTRAINT empenhos_pkey PRIMARY KEY (id),
  CONSTRAINT empenhos_valor_empenhado_check CHECK (((valor_empenhado >= 0))),
  CONSTRAINT empenhos_valor_liquidado_check CHECK (((valor_liquidado >= 0))),
  CONSTRAINT empenhos_valor_pago_check CHECK (((valor_pago >= 0))),
  CONSTRAINT empenhos_valor_rpinscrito_check CHECK (((valor_rpinscrito >= 0))),
  CONSTRAINT uq_empenho_canonical_key UNIQUE (canonical_key)
);

CREATE TABLE fatura_ausente_da_fonte (
  id_fatura                      NUMBER(19) NOT NULL,
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  detectado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  visto_em                       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  mantida_em                     TIMESTAMP WITH TIME ZONE,
  mantida_por_user_id            VARCHAR2(36 CHAR),
  mantida_por_nome               VARCHAR2(150 CHAR),
  mantida_justificativa          VARCHAR2(4000 CHAR),
  CONSTRAINT fatura_ausente_da_fonte_mantida CHECK ((((mantida_em IS NULL) OR (mantida_justificativa IS NOT NULL)))),
  CONSTRAINT fatura_ausente_da_fonte_pkey PRIMARY KEY (id_fatura)
);

CREATE TABLE fatura_empenhos (
  id_fatura                      NUMBER(19) NOT NULL,
  id_empenho_gov                 VARCHAR2(4000 CHAR) NOT NULL,
  numero_empenho                 VARCHAR2(4000 CHAR),
  valor                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  CONSTRAINT fatura_empenhos_pkey PRIMARY KEY (id_fatura, id_empenho_gov)
);

CREATE TABLE fatura_pagamento (
  id_fatura                      NUMBER(19) NOT NULL,
  ordens_bancarias               VARCHAR2(4000 CHAR),
  ob_emissao                     DATE,
  ob_valor                       NUMBER,
  obs_a_conferir                 VARCHAR2(4000 CHAR),
  calculado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT fatura_pagamento_pkey PRIMARY KEY (id_fatura)
);

CREATE TABLE notas_inclusao_na_fonte (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR) NOT NULL,
  numero_empenho                 VARCHAR2(4000 CHAR),
  contract_key                   VARCHAR2(150 CHAR) NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  marcado_por                    VARCHAR2(36 CHAR),
  marcado_por_nome               VARCHAR2(4000 CHAR),
  marcado_em                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeito_por                   VARCHAR2(36 CHAR),
  desfeito_por_nome              VARCHAR2(4000 CHAR),
  desfeito_em                    TIMESTAMP WITH TIME ZONE,
  CONSTRAINT notas_inclusao_na_fonte_contract_key_formato CHECK (((REGEXP_LIKE(contract_key, '^[0-9]{6}-NE?[0-9]{5}-[0-9]{4}$')))),
  CONSTRAINT notas_inclusao_na_fonte_observacao_check CHECK ((((observacao IS NULL) OR ((LENGTH(observacao) >= 1) AND (LENGTH(observacao) <= 500))))),
  CONSTRAINT notas_inclusao_na_fonte_pkey PRIMARY KEY (id)
);

CREATE TABLE np_consultas (
  ug                             VARCHAR2(6 CHAR) NOT NULL,
  np                             VARCHAR2(20 CHAR) NOT NULL,
  obs                            NUMBER(10) DEFAULT 0 NOT NULL,
  consultado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT np_consultas_pkey PRIMARY KEY (ug, np)
);

CREATE TABLE ordens_bancarias (
  ug                             VARCHAR2(6 CHAR) NOT NULL,
  gestao                         VARCHAR2(5 CHAR) NOT NULL,
  numero                         VARCHAR2(20 CHAR) NOT NULL,
  np                             VARCHAR2(20 CHAR) NOT NULL,
  emissao                        DATE,
  valor                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  cancelada                      NUMBER(1) DEFAULT 0 NOT NULL,
  ob_cancelamento                VARCHAR2(4000 CHAR),
  tipo_ob                        VARCHAR2(4000 CHAR),
  favorecido_documento           VARCHAR2(4000 CHAR),
  favorecido_nome                VARCHAR2(4000 CHAR),
  banco                          VARCHAR2(4000 CHAR),
  agencia                        VARCHAR2(4000 CHAR),
  conta                          VARCHAR2(4000 CHAR),
  processo                       VARCHAR2(4000 CHAR),
  observacao                     VARCHAR2(4000 CHAR),
  empenhos                       VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  consultado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_ordens_bancarias_cancelada_bool CHECK (cancelada IN (0, 1)),
  CONSTRAINT ck_ordens_bancarias_empenhos_json CHECK (empenhos IS JSON),
  CONSTRAINT ordens_bancarias_pkey PRIMARY KEY (ug, gestao, numero),
  CONSTRAINT ordens_bancarias_ug_formato CHECK (((REGEXP_LIKE(ug, '^[0-9]{6}$'))))
);

CREATE TABLE previsao_pagamentos (
  mes                            DATE NOT NULL,
  situacao                       VARCHAR2(10 CHAR) DEFAULT 'ENVIADA' NOT NULL,
  sei                            VARCHAR2(100 CHAR) NOT NULL,
  enviado_em                     DATE NOT NULL,
  linhas                         CLOB DEFAULT '[]' NOT NULL,
  total                          NUMBER(18,2) DEFAULT 0 NOT NULL,
  enviado_por                    VARCHAR2(36 CHAR),
  enviado_por_nome               VARCHAR2(150 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_previsao_pagamentos_linhas_json CHECK (linhas IS JSON),
  CONSTRAINT previsao_pagamentos_mes_check CHECK (((EXTRACT(day FROM mes) = 1))),
  CONSTRAINT previsao_pagamentos_pkey PRIMARY KEY (mes),
  CONSTRAINT previsao_pagamentos_situacao_check CHECK (((situacao = 'ENVIADA')))
);

CREATE TABLE previsao_pagamentos_ajustes (
  mes                            DATE NOT NULL,
  chave_linha                    VARCHAR2(200 CHAR) NOT NULL,
  retirada                       NUMBER(1) DEFAULT 0 NOT NULL,
  valor                          NUMBER(18,2),
  subitem                        VARCHAR2(8 CHAR),
  emenda                         NUMBER(1),
  contract_key                   VARCHAR2(150 CHAR),
  empenho_canonical_key          VARCHAR2(150 CHAR),
  descricao                      VARCHAR2(4000 CHAR),
  ajustado_por                   VARCHAR2(36 CHAR),
  ajustado_por_nome              VARCHAR2(150 CHAR),
  ajustado_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_previsao_pagamentos_ajustes_retirada_bool CHECK (retirada IN (0, 1)),
  CONSTRAINT ck_previsao_pagamentos_ajustes_emenda_bool CHECK (emenda IN (0, 1)),
  CONSTRAINT previsao_ajuste_manual_completo CHECK ((((chave_linha  NOT LIKE  'manual-%') OR ((contract_key IS NOT NULL) AND (valor IS NOT NULL))))),
  CONSTRAINT previsao_pagamentos_ajustes_mes_check CHECK (((EXTRACT(day FROM mes) = 1))),
  CONSTRAINT previsao_pagamentos_ajustes_pkey PRIMARY KEY (mes, chave_linha),
  CONSTRAINT previsao_pagamentos_ajustes_valor_check CHECK ((((valor IS NULL) OR (valor > 0))))
);

CREATE TABLE saldo_contabil_cargas (
  ug                             VARCHAR2(6 CHAR) NOT NULL,
  ano                            NUMBER(5) NOT NULL,
  conta                          VARCHAR2(9 CHAR) NOT NULL,
  linhas                         NUMBER(10) DEFAULT 0 NOT NULL,
  carregado_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT saldo_contabil_cargas_pkey PRIMARY KEY (ug, ano, conta)
);

-- ===== ddl/30_emendas_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 30_emendas. Tabelas: 28.

CREATE TABLE emenda_aspar (
  uf                             VARCHAR2(2 CHAR) NOT NULL,
  orgao                          VARCHAR2(4 CHAR) NOT NULL,
  nome                           VARCHAR2(150 CHAR) NOT NULL,
  cargo                          VARCHAR2(100 CHAR),
  telefone                       VARCHAR2(11 CHAR),
  whatsapp                       NUMBER(1) DEFAULT 0 NOT NULL,
  email                          VARCHAR2(150 CHAR),
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_emenda_aspar_whatsapp_bool CHECK (whatsapp IN (0, 1)),
  CONSTRAINT emenda_aspar_email_check CHECK ((((email IS NULL) OR (REGEXP_LIKE(email, '^[^@\s]+@[^@\s]+\.[^@\s]+$', 'i'))))),
  CONSTRAINT emenda_aspar_nome_check CHECK (((TRIM(nome) <> ''))),
  CONSTRAINT emenda_aspar_orgao_check CHECK (((orgao IN ('PM', 'BM', 'PC', 'PCI', 'SSP')))),
  CONSTRAINT emenda_aspar_pkey PRIMARY KEY (uf, orgao),
  CONSTRAINT emenda_aspar_telefone_check CHECK ((((telefone IS NULL) OR (REGEXP_LIKE(telefone, '^[0-9]{10,11}$'))))),
  CONSTRAINT emenda_aspar_uf_check CHECK (((REGEXP_LIKE(uf, '^[A-Z]{2}$'))))
);

CREATE TABLE emenda_autor_codigos (
  codigo                         VARCHAR2(4 CHAR) NOT NULL,
  autor_id                       VARCHAR2(20 CHAR) NOT NULL,
  origem                         VARCHAR2(10 CHAR) NOT NULL,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_autor_codigos_codigo_check CHECK (((REGEXP_LIKE(codigo, '^[0-9]{4}$')))),
  CONSTRAINT emenda_autor_codigos_origem_check CHECK (((origem IN ('EMENDA', 'PAINEL')))),
  CONSTRAINT emenda_autor_codigos_pkey PRIMARY KEY (codigo)
);

CREATE TABLE emenda_autores (
  id                             VARCHAR2(20 CHAR) NOT NULL,
  tipo                           VARCHAR2(10 CHAR) NOT NULL,
  codigo_fonte                   VARCHAR2(20 CHAR) NOT NULL,
  nome                           VARCHAR2(200 CHAR) NOT NULL,
  nome_civil                     VARCHAR2(200 CHAR),
  partido                        VARCHAR2(30 CHAR),
  uf                             VARCHAR2(2 CHAR),
  em_exercicio                   NUMBER(1),
  legislatura                    NUMBER(10),
  url_foto                       VARCHAR2(4000 CHAR),
  email                          VARCHAR2(150 CHAR),
  lido_em                        TIMESTAMP WITH TIME ZONE,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  sexo                           VARCHAR2(1 CHAR),
  CONSTRAINT ck_emenda_autores_em_exercicio_bool CHECK (em_exercicio IN (0, 1)),
  CONSTRAINT emenda_autores_id CHECK (((REGEXP_LIKE(id, '^(C|S|B):[A-Z0-9]+$')))),
  CONSTRAINT emenda_autores_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_autores_sexo CHECK ((((sexo IS NULL) OR (sexo IN ('M', 'F'))))),
  CONSTRAINT emenda_autores_tipo CHECK (((tipo IN ('DEPUTADO', 'SENADOR', 'BANCADA')))),
  CONSTRAINT emenda_autores_uf CHECK ((((uf IS NULL) OR (REGEXP_LIKE(uf, '^[A-Z]{2}$')))))
);

CREATE TABLE emenda_avancos_pela_fonte (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  de_etapa                       VARCHAR2(20 CHAR) NOT NULL,
  para_etapa                     VARCHAR2(20 CHAR) NOT NULL,
  notas                          VARCHAR2(4000 CHAR) NOT NULL,
  data                           DATE,
  avancado_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_emenda_avancos_pela_fonte_notas_json CHECK (notas IS JSON),
  CONSTRAINT emenda_avancos_pela_fonte_pkey PRIMARY KEY (id)
);

CREATE TABLE emenda_beneficiario_grupo (
  beneficiario_id                VARCHAR2(36 CHAR) NOT NULL,
  grupo                          VARCHAR2(10 CHAR) NOT NULL,
  confirmado_por                 VARCHAR2(36 CHAR),
  confirmado_por_nome            VARCHAR2(200 CHAR),
  confirmado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_beneficiario_grupo_grupo CHECK (((grupo IN ('LIGABOM', 'CNCG', 'CNPC', 'CONDPCI', 'CONSESP', 'CNGM', 'OUTROS')))),
  CONSTRAINT emenda_beneficiario_grupo_pkey PRIMARY KEY (beneficiario_id)
);

CREATE TABLE emenda_beneficiarios (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  cnpj                           VARCHAR2(14 CHAR),
  razao_social                   VARCHAR2(255 CHAR),
  natureza_juridica              VARCHAR2(150 CHAR),
  ente_federativo                VARCHAR2(100 CHAR),
  situacao_cadastral             VARCHAR2(40 CHAR),
  sede_endereco                  VARCHAR2(4000 CHAR),
  sede_municipio                 VARCHAR2(100 CHAR),
  sede_uf                        VARCHAR2(2 CHAR),
  sede_cep                       VARCHAR2(8 CHAR),
  sede_telefone                  VARCHAR2(40 CHAR),
  sede_email                     VARCHAR2(150 CHAR),
  receita_lida_em                TIMESTAMP WITH TIME ZONE,
  nome_curto                     VARCHAR2(80 CHAR),
  entrega_cep                    VARCHAR2(8 CHAR),
  entrega_logradouro             VARCHAR2(200 CHAR),
  entrega_numero                 VARCHAR2(20 CHAR),
  entrega_complemento            VARCHAR2(120 CHAR),
  entrega_bairro                 VARCHAR2(100 CHAR),
  entrega_municipio              VARCHAR2(100 CHAR),
  entrega_uf                     VARCHAR2(2 CHAR) NOT NULL,
  responsavel_nome               VARCHAR2(150 CHAR),
  responsavel_cargo              VARCHAR2(100 CHAR),
  responsavel_telefone           VARCHAR2(20 CHAR),
  responsavel_whatsapp           NUMBER(1) DEFAULT 0 NOT NULL,
  responsavel_email              VARCHAR2(150 CHAR),
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  versao                         NUMBER(10) DEFAULT 1 NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  nome                           VARCHAR2(300 CHAR) NOT NULL,
  outros_nomes                   VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  origem                         VARCHAR2(10 CHAR) DEFAULT 'CADASTRO' NOT NULL,
  chave_identidade               VARCHAR2(4000 CHAR),
  sigla                          VARCHAR2(40 CHAR),
  CONSTRAINT ck_emenda_beneficiarios_responsavel_whatsapp_bool CHECK (responsavel_whatsapp IN (0, 1)),
  CONSTRAINT ck_emenda_beneficiarios_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT ck_emenda_beneficiarios_outros_nomes_json CHECK (outros_nomes IS JSON),
  CONSTRAINT emenda_beneficiarios_ceps CHECK (((((entrega_cep IS NULL) OR (REGEXP_LIKE(entrega_cep, '^[0-9]{8}$'))) AND ((sede_cep IS NULL) OR (REGEXP_LIKE(sede_cep, '^[0-9]{8}$')))))),
  CONSTRAINT emenda_beneficiarios_email CHECK ((((responsavel_email IS NULL) OR (REGEXP_LIKE(responsavel_email, '^[^@\s]+@[^@\s]+\.[^@\s]+$', 'i'))))),
  CONSTRAINT emenda_beneficiarios_entrega_uf_valida CHECK (((entrega_uf IN ('AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO')))),
  CONSTRAINT emenda_beneficiarios_nome_curto CHECK (((TRIM(nome_curto) <> ''))),
  CONSTRAINT emenda_beneficiarios_origem CHECK (((origem IN ('CADASTRO', 'PLANILHA')))),
  CONSTRAINT emenda_beneficiarios_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_beneficiarios_telefone CHECK ((((responsavel_telefone IS NULL) OR (REGEXP_LIKE(responsavel_telefone, '^[0-9]{10,11}$'))))),
  CONSTRAINT emenda_beneficiarios_ufs CHECK (((((entrega_uf IS NULL) OR (REGEXP_LIKE(entrega_uf, '^[A-Z]{2}$'))) AND ((sede_uf IS NULL) OR (REGEXP_LIKE(sede_uf, '^[A-Z]{2}$'))))))
);

CREATE TABLE emenda_beneficiarios_diferentes (
  a_id                           VARCHAR2(36 CHAR) NOT NULL,
  b_id                           VARCHAR2(36 CHAR) NOT NULL,
  decidido_por                   VARCHAR2(36 CHAR),
  decidido_por_nome              VARCHAR2(200 CHAR),
  decidido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_beneficiarios_diferentes_ordem CHECK (((a_id < b_id))),
  CONSTRAINT emenda_beneficiarios_diferentes_pkey PRIMARY KEY (a_id, b_id)
);

CREATE TABLE emenda_beneficiarios_juntados (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  ficou_id                       VARCHAR2(36 CHAR),
  ficou_nome                     VARCHAR2(300 CHAR) NOT NULL,
  saiu_id                        VARCHAR2(36 CHAR) NOT NULL,
  saiu_nome                      VARCHAR2(300 CHAR) NOT NULL,
  saiu_cnpj                      VARCHAR2(14 CHAR),
  linhas                         NUMBER(10) NOT NULL,
  motivo                         VARCHAR2(4000 CHAR) NOT NULL,
  juntado_por                    VARCHAR2(36 CHAR),
  juntado_por_nome               VARCHAR2(200 CHAR),
  juntado_em                     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_beneficiarios_juntados_pkey PRIMARY KEY (id)
);

CREATE TABLE emenda_cgofi_solicitacoes (
  cgofi_id                       VARCHAR2(36 CHAR) NOT NULL,
  solicitacao_id                 VARCHAR2(36 CHAR) NOT NULL,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  CONSTRAINT emenda_cgofi_solicitacoes_pkey PRIMARY KEY (cgofi_id, solicitacao_id)
);

CREATE TABLE emenda_execucao_portal (
  codigo                         VARCHAR2(12 CHAR) NOT NULL,
  ano                            NUMBER(5) NOT NULL,
  emenda                         VARCHAR2(8 CHAR) NOT NULL,
  encontrada                     NUMBER(1) NOT NULL,
  valor_empenhado                NUMBER(18,2),
  valor_liquidado                NUMBER(18,2),
  valor_pago                     NUMBER(18,2),
  autor                          VARCHAR2(200 CHAR),
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  notas_senasp                   VARCHAR2(4000 CHAR),
  empenhado_senasp               NUMBER(18,2),
  notas_sem_valor                NUMBER(10),
  CONSTRAINT ck_emenda_execucao_portal_encontrada_bool CHECK (encontrada IN (0, 1)),
  CONSTRAINT ck_emenda_execucao_portal_notas_senasp_json CHECK (notas_senasp IS JSON),
  CONSTRAINT emenda_execucao_portal_codigo_check CHECK (((REGEXP_LIKE(codigo, '^20[0-9]{10}$')))),
  CONSTRAINT emenda_execucao_portal_pkey PRIMARY KEY (codigo)
);

CREATE TABLE emenda_itens_dados (
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  nome_curto                     VARCHAR2(4000 CHAR),
  gnd                            VARCHAR2(10 CHAR),
  versao                         NUMBER(10) DEFAULT 1 NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_itens_dados_gnd CHECK ((((gnd IS NULL) OR (gnd IN ('GND-3', 'GND-4'))))),
  CONSTRAINT emenda_itens_dados_nome CHECK ((((nome_curto IS NULL) OR (TRIM(nome_curto) <> '')))),
  CONSTRAINT emenda_itens_dados_pkey PRIMARY KEY (item_key)
);

CREATE TABLE emenda_kit_itens (
  kit_id                         VARCHAR2(36 CHAR) NOT NULL,
  item_key                       VARCHAR2(100 CHAR) NOT NULL,
  quantidade                     NUMBER(10) NOT NULL,
  CONSTRAINT emenda_kit_itens_pkey PRIMARY KEY (kit_id, item_key),
  CONSTRAINT emenda_kit_itens_quantidade_check CHECK (((quantidade > 0)))
);

CREATE TABLE emenda_kits (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  nome                           VARCHAR2(120 CHAR) NOT NULL,
  descricao                      VARCHAR2(4000 CHAR),
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  versao                         NUMBER(10) DEFAULT 1 NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_emenda_kits_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT emenda_kits_nome CHECK (((TRIM(nome) <> ''))),
  CONSTRAINT emenda_kits_pkey PRIMARY KEY (id)
);

CREATE TABLE emenda_linha_notas (
  linha_id                       VARCHAR2(36 CHAR) NOT NULL,
  empenho_id                     VARCHAR2(36 CHAR),
  nota                           VARCHAR2(50 CHAR),
  regra                          VARCHAR2(10 CHAR),
  motivo                         VARCHAR2(20 CHAR),
  contract_key                   VARCHAR2(100 CHAR),
  valor_empenhado                NUMBER(18,2),
  valor_liquidado                NUMBER(18,2),
  valor_pago                     NUMBER(18,2),
  entrega_prevista               DATE,
  entrega_prevista_valor         NUMBER(18,2),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  emitida_em                     DATE,
  contrato_assinado_em           DATE,
  faturas                        NUMBER(10) DEFAULT 0 NOT NULL,
  faturado_em                    DATE,
  liquidado_em                   DATE,
  pago_em                        DATE,
  CONSTRAINT emenda_linha_notas_motivo CHECK ((((motivo IS NULL) OR (motivo IN ('SEM_CONTRATO', 'CONTRATO_FORA', 'CONTRATO_SEM_NOTA', 'OUTRAS_EMENDAS', 'VARIAS', 'SEM_EMENDA', 'FORA_DA_NOTA', 'COMPLEMENTAR'))))),
  CONSTRAINT emenda_linha_notas_nota_ou_motivo CHECK (((((empenho_id IS NOT NULL) AND (regra IS NOT NULL) AND (motivo IS NULL)) OR ((empenho_id IS NULL) AND (motivo IS NOT NULL))))),
  CONSTRAINT emenda_linha_notas_pkey PRIMARY KEY (linha_id),
  CONSTRAINT emenda_linha_notas_regra CHECK ((((regra IS NULL) OR (regra IN ('SEI', 'CONTRATO', 'ITEM', 'FORNECEDOR', 'AUTOR')))))
);

CREATE TABLE emenda_notas_tesouro_tentativas (
  numero_oficial                 VARCHAR2(12 CHAR) NOT NULL,
  situacao                       VARCHAR2(30 CHAR) NOT NULL,
  ug                             VARCHAR2(6 CHAR),
  detalhe                        VARCHAR2(4000 CHAR),
  tentativa_em                   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  plano_interno                  VARCHAR2(4000 CHAR),
  portal_em                      TIMESTAMP WITH TIME ZONE,
  CONSTRAINT emenda_notas_tesouro_tentativas_pkey PRIMARY KEY (numero_oficial),
  CONSTRAINT emenda_notas_tesouro_tentativas_situacao CHECK (((situacao IN ('GRAVADA', 'JA_EXISTIA', 'TESOURO_SEM_A_NOTA', 'SEM_PLANO_DA_EMENDA', 'AS_DUAS_UGS', 'SEM_SALDO_CONTABIL', 'FORA_DO_ESCOPO'))))
);

CREATE TABLE emenda_pedido_anulacoes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  novo_pedido_id                 VARCHAR2(36 CHAR),
  total                          NUMBER(1) NOT NULL,
  notas                          VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  linhas                         CLOB NOT NULL,
  documento_sei                  VARCHAR2(10 CHAR) NOT NULL,
  anulado_em                     DATE NOT NULL,
  motivo                         VARCHAR2(4000 CHAR) NOT NULL,
  etapas_anteriores              CLOB,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  destino                        VARCHAR2(12 CHAR) DEFAULT 'INTERLOCUCAO' NOT NULL,
  CONSTRAINT ck_emenda_pedido_anulacoes_total_bool CHECK (total IN (0, 1)),
  CONSTRAINT ck_emenda_pedido_anulacoes_notas_json CHECK (notas IS JSON),
  CONSTRAINT ck_emenda_pedido_anulacoes_linhas_json CHECK (linhas IS JSON),
  CONSTRAINT ck_emenda_pedido_anulacoes_etapas_anteriores_json CHECK (etapas_anteriores IS JSON),
  CONSTRAINT emenda_pedido_anulacoes_destino CHECK (((destino IN ('INTERLOCUCAO', 'CANCELAR')))),
  CONSTRAINT emenda_pedido_anulacoes_documento_sei_check CHECK (((REGEXP_LIKE(documento_sei, '^[0-9]{7,10}$')))),
  CONSTRAINT emenda_pedido_anulacoes_motivo_check CHECK (((TRIM(motivo) <> ''))),
  CONSTRAINT emenda_pedido_anulacoes_pkey PRIMARY KEY (id)
);

CREATE TABLE emenda_pedido_devolucoes (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  rodada                         NUMBER(10) NOT NULL,
  minuta_em                      DATE,
  oficio_em                      DATE,
  oficio_documento_sei           VARCHAR2(40 CHAR),
  oficio_processo_sei            VARCHAR2(40 CHAR),
  oficio_numero                  VARCHAR2(80 CHAR),
  motivo                         VARCHAR2(4000 CHAR) NOT NULL,
  devolvido_em                   DATE NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_pedido_devolucoes_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_pedido_devolucoes_rodada UNIQUE (pedido_id, rodada),
  CONSTRAINT emenda_pedido_devolucoes_rodada_check CHECK (((rodada > 0)))
);

CREATE TABLE emenda_pedido_documentos_sei (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  etapa                          VARCHAR2(12 CHAR) NOT NULL,
  documento_sei                  VARCHAR2(10 CHAR) NOT NULL,
  processo_sei                   VARCHAR2(25 CHAR),
  data_documento                 DATE,
  assinado_em                    TIMESTAMP WITH TIME ZONE,
  assinante_nome                 VARCHAR2(150 CHAR),
  assinante_cargo                VARCHAR2(200 CHAR),
  nota_empenho                   VARCHAR2(12 CHAR),
  origem                         VARCHAR2(8 CHAR) DEFAULT 'SISTEMA' NOT NULL,
  lido_em                        TIMESTAMP WITH TIME ZONE,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  ata_key                        VARCHAR2(30 CHAR),
  CONSTRAINT emenda_pedido_documentos_sei_ata CHECK ((((ata_key IS NULL) OR ((etapa = 'AUTORIZACAO') AND (REGEXP_LIKE(ata_key, '^[^-]+-[0-9]+$')))))),
  CONSTRAINT emenda_pedido_documentos_sei_etapa CHECK (((etapa IN ('OFICIO', 'AUTORIZACAO', 'CGOFI', 'EMPENHO', 'CONTRATACAO')))),
  CONSTRAINT emenda_pedido_documentos_sei_nota CHECK ((((nota_empenho IS NULL) OR ((etapa = 'EMPENHO') AND (REGEXP_LIKE(nota_empenho, '^[0-9]{4}NE[0-9]{6}$')))))),
  CONSTRAINT emenda_pedido_documentos_sei_numero CHECK (((REGEXP_LIKE(documento_sei, '^[0-9]{7,10}$')))),
  CONSTRAINT emenda_pedido_documentos_sei_origem CHECK (((origem IN ('SEI', 'SISTEMA')))),
  CONSTRAINT emenda_pedido_documentos_sei_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_pedido_documentos_sei_unico UNIQUE (pedido_id, etapa, documento_sei)
);

CREATE TABLE emenda_pedido_emendas (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  ano                            NUMBER(5) NOT NULL,
  numero                         VARCHAR2(8 CHAR) NOT NULL,
  documento_sei                  VARCHAR2(10 CHAR),
  observacao                     VARCHAR2(4000 CHAR),
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_pedido_emendas_ano_check CHECK ((((ano >= 2015) AND (ano <= 2100)))),
  CONSTRAINT emenda_pedido_emendas_documento_sei_check CHECK ((((documento_sei IS NULL) OR (REGEXP_LIKE(documento_sei, '^[0-9]{7,10}$'))))),
  CONSTRAINT emenda_pedido_emendas_numero_check CHECK (((REGEXP_LIKE(numero, '^[0-9]{8}$')))),
  CONSTRAINT emenda_pedido_emendas_observacao_check CHECK ((((observacao IS NULL) OR (LENGTH(observacao) <= 500)))),
  CONSTRAINT emenda_pedido_emendas_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_pedido_emendas_unica UNIQUE (pedido_id, ano, numero)
);

CREATE TABLE emenda_pedido_linhas (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  ordem                          NUMBER(10) DEFAULT 1 NOT NULL,
  tipo                           VARCHAR2(4 CHAR) NOT NULL,
  item_key                       VARCHAR2(100 CHAR),
  kit_id                         VARCHAR2(36 CHAR),
  kit_nome                       VARCHAR2(120 CHAR),
  kit_versao                     NUMBER(10),
  kit_composicao                 CLOB,
  quantidade                     NUMBER(10) NOT NULL,
  beneficiario_id                VARCHAR2(36 CHAR),
  cancelada                      NUMBER(1) DEFAULT 0 NOT NULL,
  cancelada_motivo               VARCHAR2(4000 CHAR),
  beneficiario_nome              VARCHAR2(300 CHAR),
  empenho_documento_sei          VARCHAR2(40 CHAR),
  contrato_numero                VARCHAR2(20 CHAR),
  despacho_documento_sei         VARCHAR2(40 CHAR),
  ccga_situacao                  VARCHAR2(9 CHAR),
  ccga_em                        DATE,
  ccga_motivo                    VARCHAR2(60 CHAR),
  ccga_explicacao                VARCHAR2(4000 CHAR),
  ccga_por_nome                  VARCHAR2(200 CHAR),
  complementar                   NUMBER(1) DEFAULT 0 NOT NULL,
  CONSTRAINT ck_emenda_pedido_linhas_kit_composicao_json CHECK (kit_composicao IS JSON),
  CONSTRAINT ck_emenda_pedido_linhas_cancelada_bool CHECK (cancelada IN (0, 1)),
  CONSTRAINT ck_emenda_pedido_linhas_complementar_bool CHECK (complementar IN (0, 1)),
  CONSTRAINT emenda_pedido_linhas_ccga_situacao CHECK ((((ccga_situacao IS NULL) OR (ccga_situacao IN ('ENVIADA', 'DEVOLVIDA'))))),
  CONSTRAINT emenda_pedido_linhas_contrato_numero CHECK ((((contrato_numero IS NULL) OR (REGEXP_LIKE(contrato_numero, '^[0-9]{5}/[0-9]{4}$'))))),
  CONSTRAINT emenda_pedido_linhas_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_pedido_linhas_quantidade_check CHECK (((quantidade > 0))),
  CONSTRAINT emenda_pedido_linhas_tipo CHECK (((((tipo = 'ITEM') AND (item_key IS NOT NULL) AND (kit_id IS NULL) AND (kit_composicao IS NULL)) OR ((tipo = 'KIT') AND (item_key IS NULL) AND (kit_id IS NOT NULL) AND (kit_composicao IS JSON)))))
);

CREATE TABLE emenda_pedido_movimentos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  acao                           VARCHAR2(14 CHAR) NOT NULL,
  ata_key                        VARCHAR2(30 CHAR),
  linha_ids                      VARCHAR2(4000 CHAR) DEFAULT '[]' NOT NULL,
  etapa_de                       VARCHAR2(12 CHAR),
  etapa_para                     VARCHAR2(12 CHAR),
  documento_sei                  VARCHAR2(10 CHAR),
  motivo                         VARCHAR2(200 CHAR),
  explicacao                     VARCHAR2(4000 CHAR),
  apagado                        CLOB,
  data                           DATE NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_emenda_pedido_movimentos_linha_ids_json CHECK (linha_ids IS JSON),
  CONSTRAINT ck_emenda_pedido_movimentos_apagado_json CHECK (apagado IS JSON),
  CONSTRAINT emenda_pedido_movimentos_acao CHECK (((acao IN ('ENVIO_CCGA', 'DEVOLUCAO_CCGA', 'DESFEITO_CCGA', 'VOLTOU_ETAPA', 'RETIFICADOR')))),
  CONSTRAINT emenda_pedido_movimentos_pkey PRIMARY KEY (id)
);

CREATE TABLE emenda_pedido_ordens (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  informacao_em                  DATE,
  informacao_documento_sei       VARCHAR2(10 CHAR),
  ordem_em                       DATE,
  ordem_documento_sei            VARCHAR2(10 CHAR),
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_pedido_ordens_algum_momento CHECK ((((informacao_em IS NOT NULL) OR (ordem_em IS NOT NULL)))),
  CONSTRAINT emenda_pedido_ordens_informacao CHECK ((((informacao_em IS NULL) = (informacao_documento_sei IS NULL)))),
  CONSTRAINT emenda_pedido_ordens_ordem CHECK ((((ordem_em IS NULL) = (ordem_documento_sei IS NULL)))),
  CONSTRAINT emenda_pedido_ordens_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_pedido_ordens_sei CHECK (((((informacao_documento_sei IS NULL) OR (REGEXP_LIKE(informacao_documento_sei, '^[0-9]{7,10}$'))) AND ((ordem_documento_sei IS NULL) OR (REGEXP_LIKE(ordem_documento_sei, '^[0-9]{7,10}$')))))),
  CONSTRAINT emenda_pedido_ordens_unica UNIQUE (pedido_id, contract_key)
);

CREATE TABLE emenda_pedido_trocas_emenda (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  pedido_id                      VARCHAR2(36 CHAR) NOT NULL,
  de_numero                      VARCHAR2(8 CHAR) NOT NULL,
  de_ano                         NUMBER(5) NOT NULL,
  para_numero                    VARCHAR2(8 CHAR) NOT NULL,
  para_ano                       NUMBER(5) NOT NULL,
  motivo                         VARCHAR2(4000 CHAR) NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_pedido_trocas_emenda_motivo_check CHECK (((TRIM(motivo) <> ''))),
  CONSTRAINT emenda_pedido_trocas_emenda_pkey PRIMARY KEY (id)
);

CREATE TABLE emenda_pedidos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  numero                         NUMBER(10) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  autor_id                       VARCHAR2(20 CHAR),
  etapa                          VARCHAR2(12 CHAR) DEFAULT 'RESERVADO' NOT NULL,
  origem                         VARCHAR2(10 CHAR) DEFAULT 'SISTEMA' NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  contato_nome                   VARCHAR2(150 CHAR),
  contato_telefone               VARCHAR2(11 CHAR),
  contato_email                  VARCHAR2(150 CHAR),
  reservado_em                   DATE NOT NULL,
  minuta_em                      DATE,
  minuta_documento_sei           VARCHAR2(40 CHAR),
  oficio_numero                  VARCHAR2(80 CHAR),
  oficio_processo_sei            VARCHAR2(40 CHAR),
  oficio_em                      DATE,
  divergencia                    VARCHAR2(4000 CHAR),
  siop_emenda                    VARCHAR2(40 CHAR),
  siop_valor                     NUMBER(18,2),
  siop_gnd                       VARCHAR2(10 CHAR),
  siop_conferencia               CLOB,
  conferido_em                   DATE,
  autorizado_em                  DATE,
  autorizado_documento_sei       VARCHAR2(40 CHAR),
  empenhado_em                   DATE,
  cancelado_em                   DATE,
  cancelado_motivo               VARCHAR2(4000 CHAR),
  versao                         NUMBER(10) DEFAULT 1 NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  oficio_documento_sei           VARCHAR2(40 CHAR),
  devolvido_em                   DATE,
  solicitado_em                  DATE,
  solicitado_documento_sei       VARCHAR2(40 CHAR),
  cgofi_em                       DATE,
  cgofi_documento_sei            VARCHAR2(40 CHAR),
  empenhado_documentos_sei       VARCHAR2(4000 CHAR),
  contratacao_em                 DATE,
  contratacao_documentos_sei     VARCHAR2(4000 CHAR),
  siop_emenda_ano                NUMBER(5),
  pedido_origem_id               VARCHAR2(36 CHAR),
  emenda_id                      VARCHAR2(36 CHAR),
  numero_no_ano                  NUMBER(5),
  ano_do_numero                  NUMBER(5),
  empenhado_pela_fonte           NUMBER(1) DEFAULT 0 NOT NULL,
  contratacao_pela_fonte         NUMBER(1) DEFAULT 0 NOT NULL,
  oficio_valor                   NUMBER(18,2),
  oficio_valor_documento_sei     VARCHAR2(10 CHAR),
  oficio_valor_retificador       NUMBER(1) DEFAULT 0 NOT NULL,
  minuta_precos                  CLOB,
  minuta_valida_ate              DATE,
  CONSTRAINT ck_emenda_pedidos_siop_conferencia_json CHECK (siop_conferencia IS JSON),
  CONSTRAINT ck_emenda_pedidos_empenhado_documentos_sei_json CHECK (empenhado_documentos_sei IS JSON),
  CONSTRAINT ck_emenda_pedidos_contratacao_documentos_sei_json CHECK (contratacao_documentos_sei IS JSON),
  CONSTRAINT ck_emenda_pedidos_empenhado_pela_fonte_bool CHECK (empenhado_pela_fonte IN (0, 1)),
  CONSTRAINT ck_emenda_pedidos_contratacao_pela_fonte_bool CHECK (contratacao_pela_fonte IN (0, 1)),
  CONSTRAINT ck_emenda_pedidos_oficio_valor_retificador_bool CHECK (oficio_valor_retificador IN (0, 1)),
  CONSTRAINT ck_emenda_pedidos_minuta_precos_json CHECK (minuta_precos IS JSON),
  CONSTRAINT emenda_pedidos_autor_a_definir CHECK ((((autor_id IS NOT NULL) OR (etapa IN ('RESERVADO', 'CANCELADO'))))),
  CONSTRAINT emenda_pedidos_contato_email CHECK ((((contato_email IS NULL) OR (REGEXP_LIKE(contato_email, '^[^@\s]+@[^@\s]+\.[^@\s]+$', 'i'))))),
  CONSTRAINT emenda_pedidos_contato_telefone CHECK ((((contato_telefone IS NULL) OR (REGEXP_LIKE(contato_telefone, '^[0-9]{10,11}$'))))),
  CONSTRAINT emenda_pedidos_etapa CHECK (((etapa IN ('RESERVADO', 'MINUTA', 'OFICIO', 'CONFERIDO', 'SOLICITADO', 'AUTORIZADO', 'CGOFI', 'EMPENHADO', 'CONTRATACAO', 'CANCELADO')))),
  CONSTRAINT emenda_pedidos_gnd CHECK ((((siop_gnd IS NULL) OR (siop_gnd IN ('GND-3', 'GND-4'))))),
  CONSTRAINT emenda_pedidos_minuta_precos_check CHECK ((((minuta_precos IS NULL) OR (minuta_precos IS JSON)))),
  CONSTRAINT emenda_pedidos_numero_key UNIQUE (numero),
  CONSTRAINT emenda_pedidos_numero_no_ano_par CHECK (((((numero_no_ano IS NULL) = (ano_do_numero IS NULL)) AND ((numero_no_ano IS NULL) OR (numero_no_ano > 0))))),
  CONSTRAINT emenda_pedidos_oficio_valor_check CHECK ((((oficio_valor IS NULL) OR (oficio_valor > 0)))),
  CONSTRAINT emenda_pedidos_oficio_valor_documento_sei_check CHECK ((((oficio_valor_documento_sei IS NULL) OR (REGEXP_LIKE(oficio_valor_documento_sei, '^[0-9]{7,10}$'))))),
  CONSTRAINT emenda_pedidos_origem CHECK (((origem IN ('SISTEMA', 'PLANILHA')))),
  CONSTRAINT emenda_pedidos_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_pedidos_siop_emenda CHECK ((((siop_emenda IS NULL) OR (REGEXP_LIKE(siop_emenda, '^[0-9]{8}$'))))),
  CONSTRAINT emenda_pedidos_siop_emenda_ano CHECK ((((siop_emenda_ano IS NULL) OR (((siop_emenda_ano >= 2015) AND (siop_emenda_ano <= 2100)) AND (siop_emenda IS NOT NULL)))))
);

CREATE TABLE emenda_siop_contatos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  emenda_id                      VARCHAR2(36 CHAR) NOT NULL,
  contato_em                     DATE NOT NULL,
  com_quem                       VARCHAR2(150 CHAR) NOT NULL,
  meio                           VARCHAR2(10 CHAR) NOT NULL,
  resumo                         VARCHAR2(4000 CHAR) NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT emenda_siop_contatos_com_quem_check CHECK (((TRIM(com_quem) <> ''))),
  CONSTRAINT emenda_siop_contatos_meio_check CHECK (((meio IN ('TELEFONE', 'WHATSAPP', 'EMAIL', 'REUNIAO')))),
  CONSTRAINT emenda_siop_contatos_pkey PRIMARY KEY (id),
  CONSTRAINT emenda_siop_contatos_resumo_check CHECK (((TRIM(resumo) <> '')))
);

CREATE TABLE emenda_solicitacao_linhas (
  documento_id                   VARCHAR2(36 CHAR) NOT NULL,
  linha_id                       VARCHAR2(36 CHAR) NOT NULL,
  quantidade                     NUMBER(14,3) NOT NULL,
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  CONSTRAINT emenda_solicitacao_linhas_pkey PRIMARY KEY (documento_id, linha_id),
  CONSTRAINT emenda_solicitacao_linhas_quantidade_check CHECK (((quantidade > 0))),
  CONSTRAINT emenda_solicitacao_linhas_uma_por_linha UNIQUE (linha_id)
);

CREATE TABLE emendas_siop (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  ano                            NUMBER(5) NOT NULL,
  numero                         VARCHAR2(8 CHAR) NOT NULL,
  autor_id                       VARCHAR2(20 CHAR) NOT NULL,
  valor                          NUMBER(18,2),
  gnd                            VARCHAR2(10 CHAR),
  beneficiario_id                VARCHAR2(36 CHAR),
  objeto                         VARCHAR2(4000 CHAR),
  vista_em                       DATE NOT NULL,
  observacao                     VARCHAR2(4000 CHAR),
  versao                         NUMBER(10) DEFAULT 1 NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por                 VARCHAR2(36 CHAR),
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  bloqueado_controle             NUMBER(18,2),
  bloqueado_programacao          NUMBER(18,2),
  fora_compra_direta             CLOB,
  siop_lido_em                   DATE,
  origem                         VARCHAR2(10 CHAR) DEFAULT 'CAEP' NOT NULL,
  CONSTRAINT ck_emendas_siop_fora_compra_direta_json CHECK (fora_compra_direta IS JSON),
  CONSTRAINT emendas_siop_ano_check CHECK ((((ano >= 2015) AND (ano <= 2100)))),
  CONSTRAINT emendas_siop_bloqueado_controle_check CHECK ((((bloqueado_controle IS NULL) OR (bloqueado_controle >= 0)))),
  CONSTRAINT emendas_siop_bloqueado_programacao_check CHECK ((((bloqueado_programacao IS NULL) OR (bloqueado_programacao >= 0)))),
  CONSTRAINT emendas_siop_fora_compra_direta_check CHECK ((((fora_compra_direta IS NULL) OR (fora_compra_direta IS JSON)))),
  CONSTRAINT emendas_siop_gnd_check CHECK (((gnd IN ('GND-3', 'GND-4')))),
  CONSTRAINT emendas_siop_numero_check CHECK (((REGEXP_LIKE(numero, '^[0-9]{8}$')))),
  CONSTRAINT emendas_siop_numero_unico UNIQUE (ano, numero),
  CONSTRAINT emendas_siop_origem CHECK (((origem IN ('CAEP', 'PAINEL')))),
  CONSTRAINT emendas_siop_pkey PRIMARY KEY (id),
  CONSTRAINT emendas_siop_valor_check CHECK (((valor > 0)))
);

CREATE TABLE siop_painel_emendas (
  ano                            NUMBER(5) NOT NULL,
  chave                          VARCHAR2(4000 CHAR) NOT NULL,
  chave_md5                      VARCHAR2(4000 CHAR) NOT NULL,
  emenda                         VARCHAR2(8 CHAR) NOT NULL,
  codigo                         VARCHAR2(12 CHAR),
  rp                             VARCHAR2(4000 CHAR),
  autor                          VARCHAR2(4000 CHAR),
  tipo_autor                     VARCHAR2(4000 CHAR),
  partido                        VARCHAR2(4000 CHAR),
  uf                             VARCHAR2(4000 CHAR),
  orgao                          VARCHAR2(4000 CHAR),
  unidade_orcamentaria           VARCHAR2(4000 CHAR),
  acao                           VARCHAR2(4000 CHAR),
  localizador                    VARCHAR2(4000 CHAR),
  gnd                            VARCHAR2(4000 CHAR),
  modalidade                     VARCHAR2(4000 CHAR),
  natureza_despesa               VARCHAR2(4000 CHAR),
  dotacao_inicial                NUMBER(18,2),
  dotacao_atual                  NUMBER(18,2),
  empenhado                      NUMBER(18,2),
  liquidado                      NUMBER(18,2),
  pago                           NUMBER(18,2),
  base_siafi_em                  DATE,
  lido_em                        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT siop_painel_emendas_ano_check CHECK ((((ano >= 2000) AND (ano <= 2099)))),
  CONSTRAINT siop_painel_emendas_chave_check CHECK ((((LENGTH(chave) >= 9) AND (LENGTH(chave) <= 4000)))),
  CONSTRAINT siop_painel_emendas_emenda_check CHECK (((REGEXP_LIKE(emenda, '^[0-9]{8}$')))),
  CONSTRAINT siop_painel_emendas_pkey PRIMARY KEY (ano, chave_md5)
);

-- ===== ddl/40_fiscalizacao_tabelas.sql =====
-- Gerado por apex/tools/gerar_ddl_oracle.py. NÃO editar à mão: regenerar.
-- Grupo: 40_fiscalizacao. Tabelas: 6.

CREATE TABLE fisc_contratos (
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  uasg                           VARCHAR2(6 CHAR) NOT NULL,
  fiscalizacao                   VARCHAR2(5 CHAR) NOT NULL,
  motivo                         VARCHAR2(4000 CHAR),
  fiscal_user_id                 VARCHAR2(36 CHAR),
  fiscal_nome                    VARCHAR2(150 CHAR),
  portaria_sei                   VARCHAR2(10 CHAR),
  processo_sei                   VARCHAR2(20 CHAR),
  autuado_em                     DATE,
  definido_por                   VARCHAR2(36 CHAR),
  definido_por_nome              VARCHAR2(200 CHAR),
  definido_em                    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  unidade_area                   VARCHAR2(30 CHAR),
  processo_nup                   VARCHAR2(4000 CHAR),
  processo_autuado_em            DATE,
  prazo_dias                     NUMBER(10),
  prazo_contagem                 VARCHAR2(8 CHAR),
  prazo_inicio                   VARCHAR2(15 CHAR),
  prazo_origem                   VARCHAR2(8 CHAR),
  prazo_ata                      VARCHAR2(20 CHAR),
  prazo_trecho                   VARCHAR2(4000 CHAR),
  prazo_documento                VARCHAR2(4000 CHAR),
  prazo_motivo                   VARCHAR2(4000 CHAR),
  prazo_definido_por_nome        VARCHAR2(200 CHAR),
  prazo_definido_em              TIMESTAMP WITH TIME ZONE,
  prazo_recebimento              CLOB,
  CONSTRAINT ck_fisc_contratos_prazo_recebimento_json CHECK (prazo_recebimento IS JSON),
  CONSTRAINT fisc_contratos_fiscalizacao CHECK (((fiscalizacao IN ('SFC', 'MISTA', 'AREA')))),
  CONSTRAINT fisc_contratos_pkey PRIMARY KEY (contract_key),
  CONSTRAINT fisc_contratos_prazo_regra CHECK (((((prazo_dias IS NULL) AND (prazo_contagem IS NULL) AND (prazo_inicio IS NULL)) OR (((prazo_dias >= 1) AND (prazo_dias <= 730)) AND (prazo_contagem IN ('CORRIDOS', 'UTEIS')) AND (prazo_inicio IN ('OF_RECEBIMENTO', 'OF_EMISSAO', 'ASSINATURA', 'EXERCITO')) AND (prazo_origem IN ('TR', 'CONTRATO')))))),
  CONSTRAINT fisc_contratos_processo CHECK ((((processo_sei IS NULL) = (autuado_em IS NULL)))),
  CONSTRAINT fisc_contratos_processo_nup CHECK (((((processo_nup IS NULL) OR (REGEXP_LIKE(processo_nup, '^[0-9]{5}\.[0-9]{6}/[0-9]{4}-[0-9]{2}$'))) AND ((processo_nup IS NULL) = (processo_autuado_em IS NULL))))),
  CONSTRAINT fisc_contratos_sei CHECK (((((portaria_sei IS NULL) OR (REGEXP_LIKE(portaria_sei, '^[0-9]{7,10}$'))) AND ((processo_sei IS NULL) OR (REGEXP_LIKE(processo_sei, '^[0-9]{7,10}$')) OR (REGEXP_LIKE(processo_sei, '^[0-9]{5}\.[0-9]{6}/[0-9]{4}-[0-9]{2}$')))))),
  CONSTRAINT fisc_contratos_unidade_area CHECK ((((fiscalizacao <> 'SFC') OR (unidade_area IS NULL))))
);

CREATE TABLE fisc_entrega_movimentos (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  entrega_id                     VARCHAR2(36 CHAR) NOT NULL,
  tipo                           VARCHAR2(12 CHAR) NOT NULL,
  etapa                          VARCHAR2(15 CHAR),
  data                           DATE,
  documento_sei                  VARCHAR2(10 CHAR),
  observacao                     VARCHAR2(4000 CHAR),
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT fisc_entrega_movimentos_pkey PRIMARY KEY (id),
  CONSTRAINT fisc_entrega_movimentos_sei CHECK ((((documento_sei IS NULL) OR (REGEXP_LIKE(documento_sei, '^[0-9]{7,10}$'))))),
  CONSTRAINT fisc_entrega_movimentos_tipo CHECK (((tipo IN ('CRIADA', 'ETAPA', 'DIVISAO', 'PREVISTA', 'RESPONSAVEL', 'AUTOMATICA', 'CARGA', 'PROGRAMA', 'ITEM', 'BENEFICIARIO', 'VOLTA', 'DESFEITO', 'CORRECAO', 'ENCERRADA', 'REABERTA', 'RECEBIMENTO', 'PRORROGACAO', 'SUSPENSAO', 'PRAZO', 'COMISSAO', 'COBRANCA', 'OCORRENCIA'))))
);

CREATE TABLE fisc_entregas (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  emenda_linha_id                VARCHAR2(36 CHAR),
  item_key                       VARCHAR2(100 CHAR),
  beneficiario_id                VARCHAR2(36 CHAR),
  quantidade                     NUMBER(10) NOT NULL,
  origem                         VARCHAR2(8 CHAR) DEFAULT 'EMENDA' NOT NULL,
  responsavel                    VARCHAR2(4 CHAR) DEFAULT 'SFC' NOT NULL,
  etapa                          VARCHAR2(15 CHAR) DEFAULT 'INFO_PEDIDA' NOT NULL,
  etapa_em                       DATE,
  prevista                       DATE,
  entregue_em                    DATE,
  dividida_de                    VARCHAR2(36 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por_nome            VARCHAR2(200 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  item_texto                     VARCHAR2(4000 CHAR),
  beneficiario_texto             VARCHAR2(4000 CHAR),
  municipio_texto                VARCHAR2(100 CHAR),
  uf_texto                       VARCHAR2(2 CHAR),
  emenda_texto                   VARCHAR2(40 CHAR),
  programa_texto                 VARCHAR2(80 CHAR),
  carga_linha                    NUMBER(10),
  programa_id                    VARCHAR2(36 CHAR),
  encerrada_em                   DATE,
  encerrada_motivo               VARCHAR2(20 CHAR),
  encerrada_documento_sei        VARCHAR2(10 CHAR),
  encerrada_observacao           VARCHAR2(4000 CHAR),
  encerrada_por                  VARCHAR2(36 CHAR),
  encerrada_por_nome             VARCHAR2(200 CHAR),
  prevista_origem                VARCHAR2(12 CHAR),
  ordem_recebida_em              DATE,
  prazo_dias                     NUMBER(10),
  prevista_anterior              DATE,
  prevista_original              DATE,
  dias_suspensos                 NUMBER(10) DEFAULT 0 NOT NULL,
  ultima_suspensao               NUMBER(10) DEFAULT 0 NOT NULL,
  comissao_enviada_em            DATE,
  comissao_cobrada_em            DATE,
  comissao_cobrancas             NUMBER(10) DEFAULT 0 NOT NULL,
  ultima_cobranca_em             DATE,
  cobrancas                      NUMBER(10) DEFAULT 0 NOT NULL,
  notificacao_em                 DATE,
  notificacao_ate                DATE,
  notificacao_sei                VARCHAR2(10 CHAR),
  pedido_em                      DATE,
  pedido_sei                     VARCHAR2(10 CHAR),
  pedido_nova_data               DATE,
  recusa_em                      DATE,
  recusa_notificado_em           DATE,
  substituir_ate                 DATE,
  recusa_motivo                  VARCHAR2(4000 CHAR),
  CONSTRAINT fisc_entregas_carga CHECK ((((origem <> 'CARGA') OR ((item_texto IS NOT NULL) AND (beneficiario_texto IS NOT NULL))))),
  CONSTRAINT fisc_entregas_emenda CHECK ((((origem <> 'EMENDA') OR (emenda_linha_id IS NOT NULL)))),
  CONSTRAINT fisc_entregas_encerrada CHECK (((((encerrada_em IS NULL) AND (encerrada_motivo IS NULL) AND (encerrada_documento_sei IS NULL)) OR ((encerrada_em IS NOT NULL) AND (encerrada_motivo IN ('ITEM_CANCELADO', 'OUTRO_CONTRATO', 'OUTRO')) AND ((encerrada_documento_sei IS NULL) OR (REGEXP_LIKE(encerrada_documento_sei, '^[0-9]{7,10}$'))))))),
  CONSTRAINT fisc_entregas_etapa CHECK (((etapa IN ('INFO_PEDIDA', 'INFO_ENVIADA', 'ORDEM', 'PRODUCAO', 'CONTROLADO', 'TRANSITO', 'RETIRADA', 'ENTREGUE', 'TRP', 'TRD', 'PAGAMENTO', 'SAL', 'FINALIZADO')))),
  CONSTRAINT fisc_entregas_origem CHECK (((origem IN ('EMENDA', 'CARGA', 'MANUAL')))),
  CONSTRAINT fisc_entregas_pkey PRIMARY KEY (id),
  CONSTRAINT fisc_entregas_prevista_origem CHECK ((((prevista_origem IS NULL) OR (prevista_origem IN ('ORDEM', 'ASSINATURA', 'EXERCITO', 'PRORROGACAO', 'PLANILHA', 'MANUAL'))))),
  CONSTRAINT fisc_entregas_quantidade_check CHECK (((quantidade > 0))),
  CONSTRAINT fisc_entregas_responsavel CHECK (((responsavel IN ('SFC', 'AREA'))))
);

CREATE TABLE fisc_programas (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  nome                           VARCHAR2(120 CHAR) NOT NULL,
  unidade_id                     VARCHAR2(50 CHAR),
  origem_recurso                 VARCHAR2(8 CHAR),
  ativo                          NUMBER(1) DEFAULT 1 NOT NULL,
  criado_por                     VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(4000 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  atualizado_por_nome            VARCHAR2(4000 CHAR),
  atualizado_em                  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_fisc_programas_ativo_bool CHECK (ativo IN (0, 1)),
  CONSTRAINT fisc_programas_nome CHECK (((LENGTH(TRIM(nome)) >= 3))),
  CONSTRAINT fisc_programas_origem CHECK ((((origem_recurso IS NULL) OR (origem_recurso IN ('EMENDA', 'FNSP', 'FUNDO', 'OUTRO'))))),
  CONSTRAINT fisc_programas_pkey PRIMARY KEY (id)
);

CREATE TABLE fisc_transferencias_temporarias (
  id                             VARCHAR2(36 CHAR) DEFAULT LOWER(REGEXP_REPLACE(RAWTOHEX(SYS_GUID()),'(.{8})(.{4})(.{4})(.{4})(.{12})','\1-\2-\3-\4-\5')) NOT NULL,
  ausente_user_id                VARCHAR2(36 CHAR) NOT NULL,
  ausente_nome                   VARCHAR2(150 CHAR) NOT NULL,
  destino_user_id                VARCHAR2(36 CHAR) NOT NULL,
  destino_nome                   VARCHAR2(150 CHAR) NOT NULL,
  motivo                         VARCHAR2(15 CHAR) NOT NULL,
  inicio                         DATE NOT NULL,
  retorno_previsto               DATE NOT NULL,
  sei_numero                     VARCHAR2(40 CHAR),
  criado_por_user_id             VARCHAR2(36 CHAR),
  criado_por_nome                VARCHAR2(200 CHAR),
  criado_em                      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  desfeita_em                    TIMESTAMP WITH TIME ZONE,
  desfeita_por_user_id           VARCHAR2(36 CHAR),
  desfeita_por_nome              VARCHAR2(200 CHAR),
  CONSTRAINT fisc_transferencias_temporarias_check CHECK (((retorno_previsto >= inicio))),
  CONSTRAINT fisc_transferencias_temporarias_check1 CHECK (((destino_user_id <> ausente_user_id))),
  CONSTRAINT fisc_transferencias_temporarias_motivo_check CHECK (((motivo IN ('FERIAS', 'LICENCA', 'AFASTAMENTO', 'OUTRO')))),
  CONSTRAINT fisc_transferencias_temporarias_pkey PRIMARY KEY (id)
);

CREATE TABLE fisc_transferencias_temporarias_itens (
  id                             NUMBER(19) GENERATED BY DEFAULT ON NULL AS IDENTITY NOT NULL,
  transferencia_id               VARCHAR2(36 CHAR) NOT NULL,
  contract_key                   VARCHAR2(100 CHAR) NOT NULL,
  devolvido                      NUMBER(1),
  CONSTRAINT ck_fisc_transferencias_temporarias_itens_devolvido_bool CHECK (devolvido IN (0, 1)),
  CONSTRAINT fisc_transferencias_temporari_transferencia_id_contract_key_key UNIQUE (transferencia_id, contract_key),
  CONSTRAINT fisc_transferencias_temporarias_itens_pkey PRIMARY KEY (id)
);

-- ===== ddl/10_base_indices.sql =====
-- Índices (gerado)
CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_role_permissions_permission_key ON role_permissions (permission_key);
CREATE INDEX idx_sincronizacao_fontes_em_andamento_por ON sincronizacao_fontes (em_andamento_por);
CREATE INDEX idx_user_roles_role_id ON user_roles (role_id);

-- ===== ddl/11_atas_itens_indices.sql =====
-- Índices (gerado)
CREATE INDEX adesao_quantidade_informada_user_idx ON adesao_quantidade_informada (informado_por_user_id);
CREATE INDEX ata_item_adesao_conferida_rem_idx ON ata_item_adesao_conferida (remanejamento_id);
CREATE INDEX ata_item_adesao_conferida_user_idx ON ata_item_adesao_conferida (decidido_por_user_id);
CREATE INDEX ata_item_assinada_registros_item_idx ON ata_item_assinada_registros (item_key, informado_em DESC);
CREATE INDEX ata_item_assinada_registros_user_idx ON ata_item_assinada_registros (informado_por_user_id);
CREATE INDEX ata_item_continua_orgao_user_idx ON ata_item_continua_orgao (marcado_por_user_id);
CREATE INDEX ata_item_remanejamentos_ativos_idx ON ata_item_remanejamentos (item_key, uasg_origem);
CREATE INDEX ata_item_remanejamentos_user_idx ON ata_item_remanejamentos (confirmado_por_user_id);
CREATE INDEX ata_item_rem_np_ativos_idx ON ata_item_remanejamentos_nao_participante (item_key, uasg_origem);
CREATE INDEX ata_item_rem_np_destino_idx ON ata_item_remanejamentos_nao_participante (item_key, uasg_destino);
CREATE INDEX ata_item_rem_np_user_idx ON ata_item_remanejamentos_nao_participante (registrado_por_user_id);
CREATE INDEX ix_ata_reajustes_ata ON ata_reajustes (ata_id, efeito_inicio);
CREATE UNIQUE INDEX uq_ata_reajustes_documento ON ata_reajustes (CASE WHEN ((documento_pncp_sequencial IS NOT NULL)) THEN ata_id END, CASE WHEN ((documento_pncp_sequencial IS NOT NULL)) THEN documento_pncp_sequencial END);
CREATE INDEX idx_atas_fornecedor_pncp_ata ON atas_fornecedor_pncp (numero_ata, codigo_uasg);
CREATE INDEX idx_atas_participacao_compra ON atas_participacao (id_compra);
CREATE INDEX idx_atas_participacao_senasp ON atas_participacao (uasg_senasp, data_vigencia_final);
CREATE INDEX idx_atas_registro_preco_carteira ON atas_registro_preco (uasg_carteira);
CREATE INDEX idx_itens_ata_ata_id ON itens_ata (ata_id);
CREATE INDEX itens_ata_unidades_historico_item_idx ON itens_ata_unidades_historico (item_key, uasg, lido_em DESC);
CREATE INDEX registrado_acima_decisoes_item ON registrado_acima_decisoes (item_key);

-- ===== ddl/12_contratos_indices.sql =====
-- Índices (gerado)
CREATE INDEX idx_contract_ata_descartes_descartado_por_user_id ON contract_ata_descartes (descartado_por_user_id);
CREATE INDEX idx_contract_sem_ata_confirmacoes_confirmado_por_user_id ON contract_sem_ata_confirmacoes (confirmado_por_user_id);
CREATE INDEX idx_contract_sem_ata_desfeitos_desfeito_por_user_id ON contract_sem_ata_desfeitos (desfeito_por_user_id);
CREATE INDEX contrato_item_divisao_unidades_item_unit_idx ON contrato_item_divisao_unidades (item_key, unit_name);
CREATE INDEX contrato_item_divisao_unidades_unit_idx ON contrato_item_divisao_unidades (unit_name);
CREATE INDEX contrato_item_divisoes_autor_idx ON contrato_item_divisoes (dividido_por_user_id);
CREATE INDEX contrato_item_divisoes_contract_idx ON contrato_item_divisoes (contract_key);
CREATE INDEX contrato_item_quantidade_ajustes_autor_idx ON contrato_item_quantidade_ajustes (feito_por_user_id);
CREATE INDEX contrato_item_quantidade_ajustes_contrato_idx ON contrato_item_quantidade_ajustes (contract_key);
CREATE INDEX contrato_item_quantidade_ajustes_vinculo_idx ON contrato_item_quantidade_ajustes (item_key, contract_key, feito_em DESC);
CREATE INDEX contratos_oficiais_contract_key_idx ON contratos_oficiais (contract_key);
CREATE INDEX contratos_oficiais_id_compra_idx ON contratos_oficiais (id_compra);

-- ===== ddl/13_gestao_indices.sql =====
-- Índices (gerado)
CREATE INDEX idx_arp_item_contract_dismissals_dismissed_by ON arp_item_contract_dismissals (dismissed_by);
CREATE INDEX idx_arp_item_contract_dismissals_item_key ON arp_item_contract_dismissals (item_key);
CREATE INDEX arp_item_contract_links_ajustado_por_idx ON arp_item_contract_links (ajustado_por_user_id);
CREATE INDEX arp_item_contract_links_contract_idx ON arp_item_contract_links (contract_key);
CREATE INDEX idx_arp_item_contract_links_contract_key ON arp_item_contract_links (contract_key);
CREATE INDEX idx_arp_item_contract_links_criado_por ON arp_item_contract_links (criado_por);
CREATE INDEX idx_arp_item_contract_links_item_key ON arp_item_contract_links (item_key);
CREATE INDEX idx_ata_managers_gestor_user_id ON ata_managers (gestor_user_id);
CREATE INDEX idx_contract_managers_gestor_user_id ON contract_managers (gestor_user_id);
CREATE INDEX idx_distribuicao_avisos_feito_por_user_id ON distribuicao_avisos (feito_por_user_id);
CREATE INDEX idx_distribuicao_avisos_lido_por_user_id ON distribuicao_avisos (lido_por_user_id);
CREATE INDEX idx_distribuicao_avisos_nao_lidos ON distribuicao_avisos (created_at DESC);
CREATE INDEX idx_gestor_niveis_historico_user ON gestor_niveis_historico (user_id, criado_em DESC);
CREATE INDEX idx_instrument_complexity_overrides_ajustado_por_user_id ON instrument_complexity_overrides (ajustado_por_user_id);
CREATE INDEX idx_transferencias_temporarias_criado_por ON transferencias_temporarias (criado_por_user_id);
CREATE INDEX idx_transferencias_temporarias_desfeita_por ON transferencias_temporarias (desfeita_por_user_id);
CREATE UNIQUE INDEX uq_transferencia_temporaria_em_curso ON transferencias_temporarias (CASE WHEN ((desfeita_em IS NULL)) THEN ausente_user_id END);
CREATE INDEX idx_transferencias_temporarias_itens_destino ON transferencias_temporarias_itens (destino_user_id);
CREATE INDEX idx_transferencias_temporarias_itens_origem ON transferencias_temporarias_itens (origem_user_id);
CREATE INDEX vinculo_automatico_decisoes_autor_idx ON vinculo_automatico_decisoes (decidido_por);
CREATE INDEX vinculo_automatico_decisoes_par_idx ON vinculo_automatico_decisoes (item_key, contract_key, decidido_em DESC);
CREATE INDEX vinculo_automatico_execucoes_quando_idx ON vinculo_automatico_execucoes (executado_em DESC);

-- ===== ddl/14_alocacao_indices.sql =====
-- Índices (gerado)
CREATE INDEX idx_alloc_item_key ON arp_allocations (item_key);
CREATE INDEX idx_arp_allocations_processo_sei_id ON arp_allocations (processo_sei_id);
CREATE INDEX idx_arp_allocations_unit_name ON arp_allocations (unit_name);

-- ===== ddl/15_plano_indices.sql =====
-- Índices (gerado)
CREATE INDEX idx_ata_task_macrotasks_modulo ON ata_task_macrotasks (plan_id, modulo_id);
CREATE INDEX idx_ata_task_macrotasks_plan_id ON ata_task_macrotasks (plan_id);
CREATE INDEX idx_ata_task_modulos_plan ON ata_task_modulos (plan_id);
CREATE INDEX idx_ata_task_plans_template_id ON ata_task_plans (template_id);
CREATE INDEX idx_att_macrotasks_template_id ON ata_task_template_macrotasks (template_id);
CREATE INDEX idx_att_tasks_macrotask_id ON ata_task_template_tasks (macrotask_id);
CREATE INDEX idx_ata_tasks_concluido_por_user ON ata_tasks (concluido_por_user_id, concluido_em);
CREATE INDEX idx_ata_tasks_macrotask_id ON ata_tasks (macrotask_id);
CREATE INDEX idx_ata_tasks_responsavel_user_id ON ata_tasks (responsavel_user_id);
CREATE INDEX idx_ata_tasks_status ON ata_tasks (status);
CREATE INDEX idx_contract_task_macrotasks_modulo ON contract_task_macrotasks (plan_id, modulo_id);
CREATE INDEX idx_contract_task_macrotasks_plan_id ON contract_task_macrotasks (plan_id);
CREATE INDEX idx_contract_task_modulos_plan ON contract_task_modulos (plan_id);
CREATE INDEX idx_contract_task_plans_template_id ON contract_task_plans (template_id);
CREATE INDEX idx_ctt_macrotasks_template_id ON contract_task_template_macrotasks (template_id);
CREATE INDEX idx_ctt_tasks_macrotask_id ON contract_task_template_tasks (macrotask_id);
CREATE INDEX idx_contract_tasks_concluido_por_user ON contract_tasks (concluido_por_user_id, concluido_em);
CREATE INDEX idx_contract_tasks_macrotask_id ON contract_tasks (macrotask_id);
CREATE INDEX idx_contract_tasks_responsavel_user_id ON contract_tasks (responsavel_user_id);
CREATE INDEX idx_contract_tasks_status ON contract_tasks (status);

-- ===== ddl/20_financeiro_indices.sql =====
-- Índices (gerado)
CREATE INDEX ausente_da_fonte_decisoes_autor_idx ON ausente_da_fonte_decisoes (decidido_por);
CREATE INDEX ausente_da_fonte_decisoes_contract_idx ON ausente_da_fonte_decisoes (contract_key, decidido_em DESC);
CREATE INDEX idx_payment_cycle_documents_cycle ON contract_payment_cycle_documents (cycle_id);
CREATE INDEX idx_payment_cycle_events_cycle ON contract_payment_cycle_events (cycle_id, created_at);
CREATE UNIQUE INDEX uq_payment_cycle_faturas_fatura ON contract_payment_cycle_faturas (id_fatura);
CREATE INDEX idx_payment_cycle_itens_cycle ON contract_payment_cycle_itens (cycle_id, ordem);
CREATE INDEX idx_contract_payment_cycles_competencia ON contract_payment_cycles (competencia);
CREATE INDEX idx_contract_payment_cycles_contract_key ON contract_payment_cycles (contract_key);
CREATE INDEX idx_contract_payment_cycles_numero_processo_contrato_sei ON contract_payment_cycles (numero_processo_contrato_sei);
CREATE INDEX idx_contract_payment_cycles_numero_processo_pagamento_sei ON contract_payment_cycles (numero_processo_pagamento_sei);
CREATE INDEX idx_contract_payment_cycles_responsavel_user_id ON contract_payment_cycles (responsavel_user_id);
CREATE INDEX idx_contract_payment_cycles_status ON contract_payment_cycles (status);
CREATE INDEX contrato_empenho_ausente_da_fonte_contract_idx ON contrato_empenho_ausente_da_fonte (contract_key);
CREATE INDEX contrato_empenho_descartes_empenho_idx ON contrato_empenho_descartes (empenho_id);
CREATE INDEX contrato_empenho_descartes_user_idx ON contrato_empenho_descartes (descartado_por_user_id);
CREATE INDEX contrato_empenho_distribuicoes_autor_idx ON contrato_empenho_distribuicoes (distribuido_por_user_id);
CREATE INDEX contrato_empenho_distribuicoes_contract_idx ON contrato_empenho_distribuicoes (contract_key);
CREATE INDEX contrato_empenho_distribuicoes_empenho_idx ON contrato_empenho_distribuicoes (empenho_id);
CREATE INDEX contrato_empenho_itens_informada_por_idx ON contrato_empenho_itens (informada_por_user_id);
CREATE INDEX contrato_empenho_vinculo_recusado_autor_idx ON contrato_empenho_vinculo_recusado (recusado_por_user_id);
CREATE INDEX contrato_empenhos_vinculado_por_idx ON contrato_empenhos (vinculado_por_user_id);
CREATE INDEX idx_contrato_empenhos_contract_key ON contrato_empenhos (contract_key);
CREATE INDEX idx_contrato_empenhos_empenho_id ON contrato_empenhos (empenho_id);
CREATE INDEX contrato_empenhos_sincronizacao_tentativa_por_idx ON contrato_empenhos_sincronizacao (tentativa_por);
CREATE INDEX contrato_faturas_contract_key_idx ON contrato_faturas (contract_key);
CREATE INDEX contrato_faturas_np_idx ON contrato_faturas (ug_np, np);
CREATE UNIQUE INDEX correcoes_empenho_na_fonte_ativa_uidx ON correcoes_empenho_na_fonte (CASE WHEN ((desfeito_em IS NULL)) THEN id_fatura END, CASE WHEN ((desfeito_em IS NULL)) THEN id_empenho_gov END);
CREATE UNIQUE INDEX correcoes_nota_no_contrato_ativa_uidx ON correcoes_nota_no_contrato (CASE WHEN ((desfeito_em IS NULL)) THEN contrato_empenho_id END);
CREATE INDEX correcoes_nota_no_contrato_desfeito_por_idx ON correcoes_nota_no_contrato (desfeito_por);
CREATE INDEX correcoes_nota_no_contrato_marcado_por_idx ON correcoes_nota_no_contrato (marcado_por);
CREATE INDEX idx_emp_evt_hist_contract_data ON empenho_eventos_historico (contract_key, data_evento);
CREATE INDEX idx_emp_evt_hist_data_evento ON empenho_eventos_historico (data_evento);
CREATE INDEX idx_emp_evt_hist_empenho_id ON empenho_eventos_historico (empenho_id);
CREATE INDEX idx_emp_evt_hist_item_data ON empenho_eventos_historico (item_key, data_evento);
CREATE INDEX idx_empenho_links_allocation_id ON empenho_links (allocation_id);
CREATE INDEX idx_empenho_links_item_key ON empenho_links (item_key);
CREATE INDEX empenho_saldo_contabil_ne_idx ON empenho_saldo_contabil (ug, numero_empenho);
CREATE INDEX empenhos_identificador_fonte_idx ON empenhos (identificador_fonte);
CREATE INDEX idx_empenhos_canonical_key ON empenhos (canonical_key);
CREATE INDEX idx_empenhos_credor_cnpj ON empenhos (credor_cnpj_cpf);
CREATE INDEX idx_empenhos_data_emissao ON empenhos (data_emissao);
CREATE INDEX idx_empenhos_numero_normalizado ON empenhos (numero_normalizado);
CREATE INDEX idx_empenhos_uasg_ano ON empenhos (uasg_emitente, ano_exercicio);
CREATE INDEX fatura_ausente_da_fonte_autor_idx ON fatura_ausente_da_fonte (mantida_por_user_id);
CREATE INDEX fatura_ausente_da_fonte_contract_idx ON fatura_ausente_da_fonte (contract_key);
CREATE INDEX fatura_empenhos_id_empenho_gov_idx ON fatura_empenhos (id_empenho_gov);
CREATE UNIQUE INDEX notas_inclusao_na_fonte_ativa_uidx ON notas_inclusao_na_fonte (CASE WHEN ((desfeito_em IS NULL)) THEN empenho_id END);
CREATE INDEX ordens_bancarias_np_idx ON ordens_bancarias (ug, np);
CREATE INDEX ordens_bancarias_np_so_idx ON ordens_bancarias (np);

-- ===== ddl/30_emendas_indices.sql =====
-- Índices (gerado)
CREATE INDEX emenda_autor_codigos_autor_idx ON emenda_autor_codigos (autor_id);
CREATE UNIQUE INDEX emenda_avancos_pela_fonte_unico ON emenda_avancos_pela_fonte (pedido_id, para_etapa, notas);
CREATE INDEX ix_emenda_beneficiarios_cnpj ON emenda_beneficiarios (cnpj);
CREATE UNIQUE INDEX ux_emenda_beneficiarios_identidade ON emenda_beneficiarios (chave_identidade);
CREATE INDEX ix_emenda_cgofi_solicitacoes_solicitacao ON emenda_cgofi_solicitacoes (solicitacao_id);
CREATE UNIQUE INDEX uq_emenda_kits_nome ON emenda_kits (LOWER(TRIM(nome)));
CREATE INDEX ix_emenda_linha_notas_empenho ON emenda_linha_notas (empenho_id);
CREATE INDEX emenda_pedido_anulacoes_pedido ON emenda_pedido_anulacoes (pedido_id);
CREATE INDEX ix_emenda_pedido_documentos_sei_ata ON emenda_pedido_documentos_sei (pedido_id, ata_key);
CREATE INDEX ix_emenda_pedido_documentos_sei_nota ON emenda_pedido_documentos_sei (nota_empenho);
CREATE INDEX ix_emenda_pedido_documentos_sei_pedido ON emenda_pedido_documentos_sei (pedido_id, etapa);
CREATE INDEX ix_emenda_pedido_emendas_numero ON emenda_pedido_emendas (numero);
CREATE INDEX ix_emenda_pedido_linhas_beneficiario ON emenda_pedido_linhas (beneficiario_id);
CREATE INDEX ix_emenda_pedido_linhas_ccga ON emenda_pedido_linhas (ccga_situacao);
CREATE INDEX ix_emenda_pedido_linhas_contrato ON emenda_pedido_linhas (contrato_numero);
CREATE INDEX ix_emenda_pedido_linhas_item ON emenda_pedido_linhas (item_key);
CREATE INDEX ix_emenda_pedido_linhas_pedido ON emenda_pedido_linhas (pedido_id);
CREATE INDEX ix_emenda_pedido_movimentos_desfeito ON emenda_pedido_movimentos (data);
CREATE INDEX ix_emenda_pedido_movimentos_pedido ON emenda_pedido_movimentos (pedido_id);
CREATE INDEX ix_emenda_pedido_ordens_pedido ON emenda_pedido_ordens (pedido_id);
CREATE INDEX ix_emenda_pedido_trocas_emenda_pedido ON emenda_pedido_trocas_emenda (pedido_id);
CREATE INDEX ix_emenda_pedidos_autor ON emenda_pedidos (autor_id);
CREATE INDEX ix_emenda_pedidos_emenda ON emenda_pedidos (emenda_id);
CREATE INDEX ix_emenda_pedidos_etapa ON emenda_pedidos (etapa);
CREATE UNIQUE INDEX ux_emenda_pedidos_numero_no_ano ON emenda_pedidos (CASE WHEN ((numero_no_ano IS NOT NULL)) THEN autor_id END, CASE WHEN ((numero_no_ano IS NOT NULL)) THEN ano_do_numero END, CASE WHEN ((numero_no_ano IS NOT NULL)) THEN numero_no_ano END);
CREATE INDEX ix_emenda_siop_contatos_emenda ON emenda_siop_contatos (emenda_id);
CREATE INDEX ix_emenda_solicitacao_linhas_linha ON emenda_solicitacao_linhas (linha_id);
CREATE INDEX ix_emendas_siop_autor ON emendas_siop (autor_id);
CREATE INDEX siop_painel_emendas_codigo_idx ON siop_painel_emendas (codigo);

-- ===== ddl/40_fiscalizacao_indices.sql =====
-- Índices (gerado)
CREATE INDEX ix_fisc_contratos_fiscal ON fisc_contratos (fiscal_user_id);
CREATE INDEX ix_fisc_contratos_unidade_area ON fisc_contratos (unidade_area);
CREATE INDEX ix_fisc_entrega_movimentos_entrega ON fisc_entrega_movimentos (entrega_id, criado_em);
CREATE INDEX fisc_entregas_programa ON fisc_entregas (programa_id);
CREATE INDEX ix_fisc_entregas_contrato ON fisc_entregas (contract_key);
CREATE INDEX ix_fisc_entregas_linha ON fisc_entregas (emenda_linha_id);
CREATE UNIQUE INDEX uq_fisc_entregas_carga_linha ON fisc_entregas (CASE WHEN (((origem = 'CARGA') AND (dividida_de IS NULL))) THEN carga_linha END);
CREATE UNIQUE INDEX fisc_programas_nome_unico ON fisc_programas (LOWER(TRIM(nome)));
CREATE INDEX ix_fisc_transferencias_criado_por ON fisc_transferencias_temporarias (criado_por_user_id);
CREATE INDEX ix_fisc_transferencias_desfeita_por ON fisc_transferencias_temporarias (desfeita_por_user_id);
CREATE INDEX ix_fisc_transferencias_destino ON fisc_transferencias_temporarias (destino_user_id);
CREATE UNIQUE INDEX uq_fisc_transferencia_em_curso ON fisc_transferencias_temporarias (CASE WHEN ((desfeita_em IS NULL)) THEN ausente_user_id END);

-- ===== ddl/80_chaves_estrangeiras.sql =====
-- Chaves estrangeiras (gerado). Rodar depois de criar todas as tabelas.

-- 10_base
ALTER TABLE role_domain_scopes ADD CONSTRAINT role_domain_scopes_role_id_fkey FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE;
ALTER TABLE role_permissions ADD CONSTRAINT role_permissions_permission_key_fkey FOREIGN KEY (permission_key) REFERENCES permissions (key) ON DELETE CASCADE;
ALTER TABLE role_permissions ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE;
ALTER TABLE sincronizacao_fontes ADD CONSTRAINT sincronizacao_fontes_em_andamento_por_fkey FOREIGN KEY (em_andamento_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE user_roles ADD CONSTRAINT fk_user_roles_role_id FOREIGN KEY (role_id) REFERENCES roles (id);
ALTER TABLE user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES tb_usuario (id) ON DELETE CASCADE;
ALTER TABLE user_scope_assignments ADD CONSTRAINT user_scope_assignments_user_id_fkey FOREIGN KEY (user_id) REFERENCES tb_usuario (id) ON DELETE CASCADE;
-- 11_atas_itens
ALTER TABLE adesao_quantidade_informada ADD CONSTRAINT adesao_quantidade_informada_informado_por_user_id_fkey FOREIGN KEY (informado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_item_adesao_conferida ADD CONSTRAINT ata_item_adesao_conferida_decidido_por_user_id_fkey FOREIGN KEY (decidido_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_item_adesao_conferida ADD CONSTRAINT ata_item_adesao_conferida_remanejamento_id_fkey FOREIGN KEY (remanejamento_id) REFERENCES ata_item_remanejamentos_nao_participante (id) ON DELETE CASCADE;
ALTER TABLE ata_item_assinada_registros ADD CONSTRAINT ata_item_assinada_registros_informado_por_user_id_fkey FOREIGN KEY (informado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_item_continua_orgao ADD CONSTRAINT ata_item_continua_orgao_marcado_por_user_id_fkey FOREIGN KEY (marcado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_item_remanejamentos ADD CONSTRAINT ata_item_remanejamentos_confirmado_por_user_id_fkey FOREIGN KEY (confirmado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_item_remanejamentos_nao_participante ADD CONSTRAINT ata_item_remanejamentos_nao_partici_registrado_por_user_id_fkey FOREIGN KEY (registrado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_reajuste_parametros ADD CONSTRAINT ata_reajuste_parametros_ata_id_fkey FOREIGN KEY (ata_id) REFERENCES atas_registro_preco (id) ON DELETE CASCADE;
ALTER TABLE ata_reajustes ADD CONSTRAINT ata_reajustes_ata_id_fkey FOREIGN KEY (ata_id) REFERENCES atas_registro_preco (id) ON DELETE CASCADE;
ALTER TABLE ata_termos_prorrogacao ADD CONSTRAINT ata_termos_prorrogacao_ata_id_fkey FOREIGN KEY (ata_id) REFERENCES atas_registro_preco (id) ON DELETE CASCADE;
ALTER TABLE atas_a_montar_rascunhos ADD CONSTRAINT atas_a_montar_rascunhos_numero_controle_compra_fkey FOREIGN KEY (numero_controle_compra) REFERENCES atas_a_montar_compras (numero_controle_compra) ON DELETE CASCADE;
ALTER TABLE itens_ata ADD CONSTRAINT itens_ata_ata_id_fkey FOREIGN KEY (ata_id) REFERENCES atas_registro_preco (id) ON DELETE CASCADE;
ALTER TABLE itens_ata_participacao ADD CONSTRAINT itens_ata_participacao_participacao_id_fkey FOREIGN KEY (participacao_id) REFERENCES atas_participacao (id) ON DELETE CASCADE;
ALTER TABLE itens_ata_preco_apostilado ADD CONSTRAINT itens_ata_preco_apostilado_ata_id_fkey FOREIGN KEY (ata_id) REFERENCES atas_registro_preco (id) ON DELETE CASCADE;
ALTER TABLE itens_ata_preco_apostilado ADD CONSTRAINT itens_ata_preco_apostilado_ata_reajuste_id_fkey FOREIGN KEY (ata_reajuste_id) REFERENCES ata_reajustes (id) ON DELETE SET NULL;
ALTER TABLE itens_ata_preco_homologado ADD CONSTRAINT itens_ata_preco_homologado_ata_id_fkey FOREIGN KEY (ata_id) REFERENCES atas_registro_preco (id) ON DELETE CASCADE;
-- 12_contratos
ALTER TABLE contract_ata_descartes ADD CONSTRAINT contract_ata_descartes_descartado_por_user_id_fkey FOREIGN KEY (descartado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contract_sem_ata_confirmacoes ADD CONSTRAINT contract_sem_ata_confirmacoes_confirmado_por_user_id_fkey FOREIGN KEY (confirmado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contract_sem_ata_desfeitos ADD CONSTRAINT contract_sem_ata_desfeitos_desfeito_por_user_id_fkey FOREIGN KEY (desfeito_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_item_divisao_unidades ADD CONSTRAINT contrato_item_divisao_unidades_divisao FOREIGN KEY (item_key, contract_key) REFERENCES contrato_item_divisoes (item_key, contract_key) ON DELETE CASCADE;
ALTER TABLE contrato_item_divisao_unidades ADD CONSTRAINT contrato_item_divisao_unidades_unit_name_fkey FOREIGN KEY (unit_name) REFERENCES internal_departments (sigla);
ALTER TABLE contrato_item_divisoes ADD CONSTRAINT contrato_item_divisoes_dividido_por_user_id_fkey FOREIGN KEY (dividido_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_item_divisoes ADD CONSTRAINT contrato_item_divisoes_vinculo FOREIGN KEY (item_key, contract_key) REFERENCES arp_item_contract_links (item_key, contract_key) ON DELETE CASCADE;
ALTER TABLE contrato_item_quantidade_ajustes ADD CONSTRAINT contrato_item_quantidade_ajustes_feito_por_user_id_fkey FOREIGN KEY (feito_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
-- 13_gestao
ALTER TABLE arp_item_contract_dismissals ADD CONSTRAINT arp_item_contract_dismissals_dismissed_by_fkey FOREIGN KEY (dismissed_by) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE arp_item_contract_links ADD CONSTRAINT arp_item_contract_links_ajustado_por_user_id_fkey FOREIGN KEY (ajustado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE arp_item_contract_links ADD CONSTRAINT arp_item_contract_links_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_managers ADD CONSTRAINT ata_managers_gestor_user_id_fkey FOREIGN KEY (gestor_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contract_managers ADD CONSTRAINT contract_managers_gestor_user_id_fkey FOREIGN KEY (gestor_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE distribuicao_avisos ADD CONSTRAINT distribuicao_avisos_feito_por_user_id_fkey FOREIGN KEY (feito_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE distribuicao_avisos ADD CONSTRAINT distribuicao_avisos_lido_por_user_id_fkey FOREIGN KEY (lido_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE gestor_niveis ADD CONSTRAINT gestor_niveis_definido_por_user_id_fkey FOREIGN KEY (definido_por_user_id) REFERENCES tb_usuario (id);
ALTER TABLE gestor_niveis ADD CONSTRAINT gestor_niveis_user_id_fkey FOREIGN KEY (user_id) REFERENCES tb_usuario (id) ON DELETE CASCADE;
ALTER TABLE gestor_niveis_historico ADD CONSTRAINT gestor_niveis_historico_definido_por_user_id_fkey FOREIGN KEY (definido_por_user_id) REFERENCES tb_usuario (id);
ALTER TABLE gestor_niveis_historico ADD CONSTRAINT gestor_niveis_historico_user_id_fkey FOREIGN KEY (user_id) REFERENCES tb_usuario (id) ON DELETE CASCADE;
ALTER TABLE instrument_complexity_overrides ADD CONSTRAINT instrument_complexity_overrides_ajustado_por_user_id_fkey FOREIGN KEY (ajustado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE transferencias_temporarias ADD CONSTRAINT transferencias_temporarias_ausente_user_id_fkey FOREIGN KEY (ausente_user_id) REFERENCES tb_usuario (id);
ALTER TABLE transferencias_temporarias ADD CONSTRAINT transferencias_temporarias_criado_por_user_id_fkey FOREIGN KEY (criado_por_user_id) REFERENCES tb_usuario (id);
ALTER TABLE transferencias_temporarias ADD CONSTRAINT transferencias_temporarias_desfeita_por_user_id_fkey FOREIGN KEY (desfeita_por_user_id) REFERENCES tb_usuario (id);
ALTER TABLE transferencias_temporarias_itens ADD CONSTRAINT transferencias_temporarias_itens_destino_user_id_fkey FOREIGN KEY (destino_user_id) REFERENCES tb_usuario (id);
ALTER TABLE transferencias_temporarias_itens ADD CONSTRAINT transferencias_temporarias_itens_origem_user_id_fkey FOREIGN KEY (origem_user_id) REFERENCES tb_usuario (id);
ALTER TABLE transferencias_temporarias_itens ADD CONSTRAINT transferencias_temporarias_itens_transferencia_id_fkey FOREIGN KEY (transferencia_id) REFERENCES transferencias_temporarias (id) ON DELETE CASCADE;
ALTER TABLE vinculo_automatico_a_conferir ADD CONSTRAINT vinculo_automatico_a_conferir_vinculo FOREIGN KEY (item_key, contract_key) REFERENCES arp_item_contract_links (item_key, contract_key) ON DELETE CASCADE;
ALTER TABLE vinculo_automatico_decisoes ADD CONSTRAINT vinculo_automatico_decisoes_decidido_por_fkey FOREIGN KEY (decidido_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
-- 14_alocacao
ALTER TABLE arp_allocations ADD CONSTRAINT arp_allocations_processo_sei_id_fkey FOREIGN KEY (processo_sei_id) REFERENCES processos_sei (id) ON DELETE SET NULL;
ALTER TABLE arp_allocations ADD CONSTRAINT arp_allocations_unit_name_fkey FOREIGN KEY (unit_name) REFERENCES internal_departments (sigla);
-- 15_plano
ALTER TABLE ata_task_macrotasks ADD CONSTRAINT ata_task_macrotasks_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES ata_task_plans (id) ON DELETE CASCADE;
ALTER TABLE ata_task_modulos ADD CONSTRAINT ata_task_modulos_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES ata_task_plans (id) ON DELETE CASCADE;
ALTER TABLE ata_task_plans ADD CONSTRAINT ata_task_plans_template_id_fkey FOREIGN KEY (template_id) REFERENCES ata_task_templates (id) ON DELETE SET NULL;
ALTER TABLE ata_task_template_macrotasks ADD CONSTRAINT ata_task_template_macrotasks_template_id_fkey FOREIGN KEY (template_id) REFERENCES ata_task_templates (id) ON DELETE CASCADE;
ALTER TABLE ata_task_template_tasks ADD CONSTRAINT ata_task_template_tasks_macrotask_id_fkey FOREIGN KEY (macrotask_id) REFERENCES ata_task_template_macrotasks (id) ON DELETE CASCADE;
ALTER TABLE ata_tasks ADD CONSTRAINT ata_tasks_concluido_por_user_id_fkey FOREIGN KEY (concluido_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE ata_tasks ADD CONSTRAINT ata_tasks_macrotask_id_fkey FOREIGN KEY (macrotask_id) REFERENCES ata_task_macrotasks (id) ON DELETE CASCADE;
ALTER TABLE ata_tasks ADD CONSTRAINT ata_tasks_responsavel_user_id_fkey FOREIGN KEY (responsavel_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contract_task_macrotasks ADD CONSTRAINT contract_task_macrotasks_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES contract_task_plans (id) ON DELETE CASCADE;
ALTER TABLE contract_task_modulos ADD CONSTRAINT contract_task_modulos_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES contract_task_plans (id) ON DELETE CASCADE;
ALTER TABLE contract_task_plans ADD CONSTRAINT contract_task_plans_template_id_fkey FOREIGN KEY (template_id) REFERENCES contract_task_templates (id) ON DELETE SET NULL;
ALTER TABLE contract_task_template_macrotasks ADD CONSTRAINT contract_task_template_macrotasks_template_id_fkey FOREIGN KEY (template_id) REFERENCES contract_task_templates (id) ON DELETE CASCADE;
ALTER TABLE contract_task_template_tasks ADD CONSTRAINT contract_task_template_tasks_macrotask_id_fkey FOREIGN KEY (macrotask_id) REFERENCES contract_task_template_macrotasks (id) ON DELETE CASCADE;
ALTER TABLE contract_tasks ADD CONSTRAINT contract_tasks_concluido_por_user_id_fkey FOREIGN KEY (concluido_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contract_tasks ADD CONSTRAINT contract_tasks_macrotask_id_fkey FOREIGN KEY (macrotask_id) REFERENCES contract_task_macrotasks (id) ON DELETE CASCADE;
ALTER TABLE contract_tasks ADD CONSTRAINT contract_tasks_responsavel_user_id_fkey FOREIGN KEY (responsavel_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
-- 20_financeiro
ALTER TABLE ausente_da_fonte_decisoes ADD CONSTRAINT ausente_da_fonte_decisoes_decidido_por_fkey FOREIGN KEY (decidido_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contract_payment_cycle_checklist ADD CONSTRAINT contract_payment_cycle_checklist_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES contract_payment_cycles (id) ON DELETE CASCADE;
ALTER TABLE contract_payment_cycle_documents ADD CONSTRAINT contract_payment_cycle_documents_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES contract_payment_cycles (id) ON DELETE CASCADE;
ALTER TABLE contract_payment_cycle_events ADD CONSTRAINT contract_payment_cycle_events_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES contract_payment_cycles (id) ON DELETE CASCADE;
ALTER TABLE contract_payment_cycle_faturas ADD CONSTRAINT contract_payment_cycle_faturas_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES contract_payment_cycles (id) ON DELETE CASCADE;
ALTER TABLE contract_payment_cycle_faturas ADD CONSTRAINT contract_payment_cycle_faturas_id_fatura_fkey FOREIGN KEY (id_fatura) REFERENCES contrato_faturas (id_fatura) ON DELETE CASCADE;
ALTER TABLE contract_payment_cycle_itens ADD CONSTRAINT contract_payment_cycle_itens_cycle_id_fkey FOREIGN KEY (cycle_id) REFERENCES contract_payment_cycles (id) ON DELETE CASCADE;
ALTER TABLE contract_payment_cycles ADD CONSTRAINT contract_payment_cycles_numero_processo_contrato_sei_fkey FOREIGN KEY (numero_processo_contrato_sei) REFERENCES processos_sei (numero_processo_sei);
ALTER TABLE contract_payment_cycles ADD CONSTRAINT contract_payment_cycles_numero_processo_pagamento_sei_fkey FOREIGN KEY (numero_processo_pagamento_sei) REFERENCES processos_sei (numero_processo_sei);
ALTER TABLE contract_payment_cycles ADD CONSTRAINT contract_payment_cycles_responsavel_user_id_fkey FOREIGN KEY (responsavel_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_empenho_ausente_da_fonte ADD CONSTRAINT contrato_empenho_ausente_da_fonte_contrato_empenho_id_fkey FOREIGN KEY (contrato_empenho_id) REFERENCES contrato_empenhos (id) ON DELETE CASCADE;
ALTER TABLE contrato_empenho_descartes ADD CONSTRAINT contrato_empenho_descartes_descartado_por_user_id_fkey FOREIGN KEY (descartado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_empenho_descartes ADD CONSTRAINT contrato_empenho_descartes_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE CASCADE;
ALTER TABLE contrato_empenho_distribuicoes ADD CONSTRAINT contrato_empenho_distribuicoes_contrato_empenho_id_fkey FOREIGN KEY (contrato_empenho_id) REFERENCES contrato_empenhos (id) ON DELETE CASCADE;
ALTER TABLE contrato_empenho_distribuicoes ADD CONSTRAINT contrato_empenho_distribuicoes_distribuido_por_user_id_fkey FOREIGN KEY (distribuido_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_empenho_distribuicoes ADD CONSTRAINT contrato_empenho_distribuicoes_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE CASCADE;
ALTER TABLE contrato_empenho_itens ADD CONSTRAINT contrato_empenho_itens_contrato_empenho_id_fkey FOREIGN KEY (contrato_empenho_id) REFERENCES contrato_empenho_distribuicoes (contrato_empenho_id) ON DELETE CASCADE;
ALTER TABLE contrato_empenho_itens ADD CONSTRAINT contrato_empenho_itens_informada_por_user_id_fkey FOREIGN KEY (informada_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_empenho_vinculo_recusado ADD CONSTRAINT contrato_empenho_vinculo_recusado_contrato_empenho_id_fkey FOREIGN KEY (contrato_empenho_id) REFERENCES contrato_empenhos (id) ON DELETE CASCADE;
ALTER TABLE contrato_empenho_vinculo_recusado ADD CONSTRAINT contrato_empenho_vinculo_recusado_recusado_por_user_id_fkey FOREIGN KEY (recusado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_empenhos ADD CONSTRAINT contrato_empenhos_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE CASCADE;
ALTER TABLE contrato_empenhos ADD CONSTRAINT contrato_empenhos_vinculado_por_user_id_fkey FOREIGN KEY (vinculado_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE contrato_empenhos_sincronizacao ADD CONSTRAINT contrato_empenhos_sincronizacao_tentativa_por_fkey FOREIGN KEY (tentativa_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE correcoes_empenho_na_fonte ADD CONSTRAINT correcoes_empenho_na_fonte_desfeito_por_fkey FOREIGN KEY (desfeito_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE correcoes_empenho_na_fonte ADD CONSTRAINT correcoes_empenho_na_fonte_marcado_por_fkey FOREIGN KEY (marcado_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE correcoes_nota_no_contrato ADD CONSTRAINT correcoes_nota_no_contrato_contrato_empenho_id_fkey FOREIGN KEY (contrato_empenho_id) REFERENCES contrato_empenhos (id) ON DELETE CASCADE;
ALTER TABLE correcoes_nota_no_contrato ADD CONSTRAINT correcoes_nota_no_contrato_desfeito_por_fkey FOREIGN KEY (desfeito_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE correcoes_nota_no_contrato ADD CONSTRAINT correcoes_nota_no_contrato_marcado_por_fkey FOREIGN KEY (marcado_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE empenho_eventos_historico ADD CONSTRAINT empenho_eventos_historico_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE CASCADE;
ALTER TABLE empenho_itens_siafi ADD CONSTRAINT empenho_itens_siafi_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenho_leituras_siafi (empenho_id) ON DELETE CASCADE;
ALTER TABLE empenho_leituras_siafi ADD CONSTRAINT empenho_leituras_siafi_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE CASCADE;
ALTER TABLE empenho_links ADD CONSTRAINT empenho_links_allocation_id_fkey FOREIGN KEY (allocation_id) REFERENCES arp_allocations (id) ON DELETE CASCADE;
ALTER TABLE fatura_ausente_da_fonte ADD CONSTRAINT fatura_ausente_da_fonte_id_fatura_fkey FOREIGN KEY (id_fatura) REFERENCES contrato_faturas (id_fatura) ON DELETE CASCADE;
ALTER TABLE fatura_ausente_da_fonte ADD CONSTRAINT fatura_ausente_da_fonte_mantida_por_user_id_fkey FOREIGN KEY (mantida_por_user_id) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE fatura_empenhos ADD CONSTRAINT fatura_empenhos_id_fatura_fkey FOREIGN KEY (id_fatura) REFERENCES contrato_faturas (id_fatura) ON DELETE CASCADE;
ALTER TABLE fatura_pagamento ADD CONSTRAINT fatura_pagamento_id_fatura_fkey FOREIGN KEY (id_fatura) REFERENCES contrato_faturas (id_fatura) ON DELETE CASCADE;
ALTER TABLE notas_inclusao_na_fonte ADD CONSTRAINT notas_inclusao_na_fonte_desfeito_por_fkey FOREIGN KEY (desfeito_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
ALTER TABLE notas_inclusao_na_fonte ADD CONSTRAINT notas_inclusao_na_fonte_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE CASCADE;
ALTER TABLE notas_inclusao_na_fonte ADD CONSTRAINT notas_inclusao_na_fonte_marcado_por_fkey FOREIGN KEY (marcado_por) REFERENCES tb_usuario (id) ON DELETE SET NULL;
-- 30_emendas
ALTER TABLE emenda_autor_codigos ADD CONSTRAINT emenda_autor_codigos_autor_id_fkey FOREIGN KEY (autor_id) REFERENCES emenda_autores (id);
ALTER TABLE emenda_avancos_pela_fonte ADD CONSTRAINT emenda_avancos_pela_fonte_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_beneficiario_grupo ADD CONSTRAINT emenda_beneficiario_grupo_beneficiario_id_fkey FOREIGN KEY (beneficiario_id) REFERENCES emenda_beneficiarios (id) ON DELETE CASCADE;
ALTER TABLE emenda_beneficiarios_diferentes ADD CONSTRAINT emenda_beneficiarios_diferentes_a_id_fkey FOREIGN KEY (a_id) REFERENCES emenda_beneficiarios (id) ON DELETE CASCADE;
ALTER TABLE emenda_beneficiarios_diferentes ADD CONSTRAINT emenda_beneficiarios_diferentes_b_id_fkey FOREIGN KEY (b_id) REFERENCES emenda_beneficiarios (id) ON DELETE CASCADE;
ALTER TABLE emenda_beneficiarios_juntados ADD CONSTRAINT emenda_beneficiarios_juntados_ficou_id_fkey FOREIGN KEY (ficou_id) REFERENCES emenda_beneficiarios (id) ON DELETE SET NULL;
ALTER TABLE emenda_cgofi_solicitacoes ADD CONSTRAINT emenda_cgofi_solicitacoes_cgofi_id_fkey FOREIGN KEY (cgofi_id) REFERENCES emenda_pedido_documentos_sei (id) ON DELETE CASCADE;
ALTER TABLE emenda_cgofi_solicitacoes ADD CONSTRAINT emenda_cgofi_solicitacoes_solicitacao_id_fkey FOREIGN KEY (solicitacao_id) REFERENCES emenda_pedido_documentos_sei (id) ON DELETE CASCADE;
ALTER TABLE emenda_kit_itens ADD CONSTRAINT emenda_kit_itens_kit_id_fkey FOREIGN KEY (kit_id) REFERENCES emenda_kits (id) ON DELETE CASCADE;
ALTER TABLE emenda_linha_notas ADD CONSTRAINT emenda_linha_notas_empenho_id_fkey FOREIGN KEY (empenho_id) REFERENCES empenhos (id) ON DELETE SET NULL;
ALTER TABLE emenda_linha_notas ADD CONSTRAINT emenda_linha_notas_linha_id_fkey FOREIGN KEY (linha_id) REFERENCES emenda_pedido_linhas (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_anulacoes ADD CONSTRAINT emenda_pedido_anulacoes_novo_pedido_id_fkey FOREIGN KEY (novo_pedido_id) REFERENCES emenda_pedidos (id) ON DELETE SET NULL;
ALTER TABLE emenda_pedido_anulacoes ADD CONSTRAINT emenda_pedido_anulacoes_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_devolucoes ADD CONSTRAINT emenda_pedido_devolucoes_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_documentos_sei ADD CONSTRAINT emenda_pedido_documentos_sei_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_emendas ADD CONSTRAINT emenda_pedido_emendas_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_linhas ADD CONSTRAINT emenda_pedido_linhas_beneficiario_id_fkey FOREIGN KEY (beneficiario_id) REFERENCES emenda_beneficiarios (id);
ALTER TABLE emenda_pedido_linhas ADD CONSTRAINT emenda_pedido_linhas_kit_id_fkey FOREIGN KEY (kit_id) REFERENCES emenda_kits (id);
ALTER TABLE emenda_pedido_linhas ADD CONSTRAINT emenda_pedido_linhas_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_movimentos ADD CONSTRAINT emenda_pedido_movimentos_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_ordens ADD CONSTRAINT emenda_pedido_ordens_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedido_trocas_emenda ADD CONSTRAINT emenda_pedido_trocas_emenda_pedido_id_fkey FOREIGN KEY (pedido_id) REFERENCES emenda_pedidos (id) ON DELETE CASCADE;
ALTER TABLE emenda_pedidos ADD CONSTRAINT emenda_pedidos_autor_id_fkey FOREIGN KEY (autor_id) REFERENCES emenda_autores (id);
ALTER TABLE emenda_pedidos ADD CONSTRAINT emenda_pedidos_emenda_id_fkey FOREIGN KEY (emenda_id) REFERENCES emendas_siop (id) ON DELETE SET NULL;
ALTER TABLE emenda_pedidos ADD CONSTRAINT emenda_pedidos_pedido_origem_id_fkey FOREIGN KEY (pedido_origem_id) REFERENCES emenda_pedidos (id);
ALTER TABLE emenda_siop_contatos ADD CONSTRAINT emenda_siop_contatos_emenda_id_fkey FOREIGN KEY (emenda_id) REFERENCES emendas_siop (id) ON DELETE CASCADE;
ALTER TABLE emenda_solicitacao_linhas ADD CONSTRAINT emenda_solicitacao_linhas_documento_id_fkey FOREIGN KEY (documento_id) REFERENCES emenda_pedido_documentos_sei (id) ON DELETE CASCADE;
ALTER TABLE emenda_solicitacao_linhas ADD CONSTRAINT emenda_solicitacao_linhas_linha_id_fkey FOREIGN KEY (linha_id) REFERENCES emenda_pedido_linhas (id) ON DELETE CASCADE;
ALTER TABLE emendas_siop ADD CONSTRAINT emendas_siop_autor_id_fkey FOREIGN KEY (autor_id) REFERENCES emenda_autores (id);
ALTER TABLE emendas_siop ADD CONSTRAINT emendas_siop_beneficiario_id_fkey FOREIGN KEY (beneficiario_id) REFERENCES emenda_beneficiarios (id);
-- 40_fiscalizacao
ALTER TABLE fisc_contratos ADD CONSTRAINT fisc_contratos_fiscal_user_id_fkey FOREIGN KEY (fiscal_user_id) REFERENCES tb_usuario (id);
ALTER TABLE fisc_contratos ADD CONSTRAINT fisc_contratos_unidade_area_fkey FOREIGN KEY (unidade_area) REFERENCES internal_departments (sigla);
ALTER TABLE fisc_entrega_movimentos ADD CONSTRAINT fisc_entrega_movimentos_entrega_id_fkey FOREIGN KEY (entrega_id) REFERENCES fisc_entregas (id) ON DELETE CASCADE;
ALTER TABLE fisc_entregas ADD CONSTRAINT fisc_entregas_beneficiario_id_fkey FOREIGN KEY (beneficiario_id) REFERENCES emenda_beneficiarios (id);
ALTER TABLE fisc_entregas ADD CONSTRAINT fisc_entregas_contract_key_fkey FOREIGN KEY (contract_key) REFERENCES fisc_contratos (contract_key);
ALTER TABLE fisc_entregas ADD CONSTRAINT fisc_entregas_dividida_de_fkey FOREIGN KEY (dividida_de) REFERENCES fisc_entregas (id);
ALTER TABLE fisc_entregas ADD CONSTRAINT fisc_entregas_emenda_linha_id_fkey FOREIGN KEY (emenda_linha_id) REFERENCES emenda_pedido_linhas (id);
ALTER TABLE fisc_entregas ADD CONSTRAINT fisc_entregas_programa_id_fkey FOREIGN KEY (programa_id) REFERENCES fisc_programas (id);
ALTER TABLE fisc_programas ADD CONSTRAINT fisc_programas_unidade_id_fkey FOREIGN KEY (unidade_id) REFERENCES internal_departments (id);
ALTER TABLE fisc_transferencias_temporarias ADD CONSTRAINT fisc_transferencias_temporarias_ausente_user_id_fkey FOREIGN KEY (ausente_user_id) REFERENCES tb_usuario (id);
ALTER TABLE fisc_transferencias_temporarias ADD CONSTRAINT fisc_transferencias_temporarias_criado_por_user_id_fkey FOREIGN KEY (criado_por_user_id) REFERENCES tb_usuario (id);
ALTER TABLE fisc_transferencias_temporarias ADD CONSTRAINT fisc_transferencias_temporarias_desfeita_por_user_id_fkey FOREIGN KEY (desfeita_por_user_id) REFERENCES tb_usuario (id);
ALTER TABLE fisc_transferencias_temporarias ADD CONSTRAINT fisc_transferencias_temporarias_destino_user_id_fkey FOREIGN KEY (destino_user_id) REFERENCES tb_usuario (id);
ALTER TABLE fisc_transferencias_temporarias_itens ADD CONSTRAINT fisc_transferencias_temporarias_itens_transferencia_id_fkey FOREIGN KEY (transferencia_id) REFERENCES fisc_transferencias_temporarias (id) ON DELETE CASCADE;

-- ===== packages/pkg_seguranca.pks =====
CREATE OR REPLACE PACKAGE pkg_seguranca AUTHID DEFINER AS
  /*
    Segurança do CGLIC: usuário da sessão, perfis (roles), permissões e escopo.
    Equivalente às funções has_role, has_permission, has_scope e usuario_ativo do Postgres.
    Regras: usuário sem perfil, desativado ou bloqueado não tem acesso a nada; o perfil
    'admin' (Coordenador) vale para qualquer verificação de perfil.
    Uso em Authorization Scheme do APEX (tipo "Função PL/SQL que retorna booleano"):
        RETURN pkg_seguranca.tem_algum_perfil('admin:gestor');
  */
  c_sistema CONSTANT VARCHAR2(30) := 'SISTEMA';

  FUNCTION login_atual RETURN VARCHAR2;
  FUNCTION usuario_id RETURN VARCHAR2;
  FUNCTION usuario_ativo RETURN BOOLEAN;
  FUNCTION perfil_atual RETURN VARCHAR2;
  FUNCTION tem_perfil(p_perfil IN VARCHAR2) RETURN BOOLEAN;
  FUNCTION tem_algum_perfil(p_lista IN VARCHAR2) RETURN BOOLEAN;   -- perfis separados por ':'
  FUNCTION tem_permissao(p_chave IN VARCHAR2) RETURN BOOLEAN;
  FUNCTION tem_escopo(p_dominio IN VARCHAR2, p_tipo IN VARCHAR2, p_valor IN VARCHAR2) RETURN BOOLEAN;

  PROCEDURE exigir_perfil(p_lista IN VARCHAR2);
  PROCEDURE exigir_permissao(p_chave IN VARCHAR2);

  -- Chamada depois do login (Post-Authentication). Cria/atualiza o usuário; NUNCA concede perfil.
  PROCEDURE pos_login(p_email IN VARCHAR2 DEFAULT NULL, p_nome IN VARCHAR2 DEFAULT NULL);

  -- Gestão de usuários (só Coordenador)
  PROCEDURE cadastrar_usuario(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2, p_perfil IN VARCHAR2);
  PROCEDURE alterar_perfil(p_usuario_id IN VARCHAR2, p_perfil IN VARCHAR2);
  PROCEDURE definir_ativo(p_usuario_id IN VARCHAR2, p_ativo IN NUMBER);

  -- Primeiro Coordenador: só funciona enquanto não existe nenhum (executar na instalação, como dono do schema)
  PROCEDURE criar_primeiro_coordenador(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2);
END pkg_seguranca;
/

-- ===== packages/pkg_seguranca.pkb =====
CREATE OR REPLACE PACKAGE BODY pkg_seguranca AS

  FUNCTION login_atual RETURN VARCHAR2 IS
  BEGIN
    RETURN COALESCE(SYS_CONTEXT('APEX$SESSION', 'APP_USER'), c_sistema);
  END login_atual;

  FUNCTION usuario_id RETURN VARCHAR2 IS
    v_id tb_usuario.id%TYPE;
  BEGIN
    SELECT u.id INTO v_id FROM tb_usuario u WHERE LOWER(u.login) = LOWER(login_atual);
    RETURN v_id;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN RETURN NULL;
  END usuario_id;

  FUNCTION usuario_ativo RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n
      FROM tb_usuario u
     WHERE LOWER(u.login) = LOWER(login_atual)
       AND u.ativo = 1
       AND (u.bloqueado_ate IS NULL OR u.bloqueado_ate <= SYSTIMESTAMP)
       AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id);
    RETURN v_n > 0;
  END usuario_ativo;

  FUNCTION perfil_atual RETURN VARCHAR2 IS
    v_perfil user_roles.role_id%TYPE;
  BEGIN
    IF NOT usuario_ativo THEN RETURN NULL; END IF;
    SELECT MIN(ur.role_id) KEEP (DENSE_RANK FIRST ORDER BY CASE ur.role_id WHEN 'admin' THEN 0 ELSE 1 END, ur.role_id)
      INTO v_perfil
      FROM user_roles ur
     WHERE ur.user_id = usuario_id;
    RETURN v_perfil;
  END perfil_atual;

  FUNCTION tem_perfil(p_perfil IN VARCHAR2) RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    IF NOT usuario_ativo THEN RETURN FALSE; END IF;
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
     WHERE ur.user_id = usuario_id
       AND (ur.role_id = p_perfil OR ur.role_id = 'admin');
    RETURN v_n > 0;
  END tem_perfil;

  FUNCTION tem_algum_perfil(p_lista IN VARCHAR2) RETURN BOOLEAN IS
    v_perfis apex_t_varchar2 := apex_string.split(p_lista, ':');
  BEGIN
    FOR i IN 1 .. v_perfis.COUNT LOOP
      IF tem_perfil(TRIM(v_perfis(i))) THEN RETURN TRUE; END IF;
    END LOOP;
    RETURN FALSE;
  END tem_algum_perfil;

  FUNCTION tem_permissao(p_chave IN VARCHAR2) RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    IF NOT usuario_ativo THEN RETURN FALSE; END IF;
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
      JOIN role_permissions rp ON rp.role_id = ur.role_id
     WHERE ur.user_id = usuario_id
       AND rp.permission_key = p_chave;
    RETURN v_n > 0;
  END tem_permissao;

  FUNCTION tem_escopo(p_dominio IN VARCHAR2, p_tipo IN VARCHAR2, p_valor IN VARCHAR2) RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    IF usuario_id IS NULL THEN RETURN FALSE; END IF;
    -- GLOBAL: nenhuma atribuição individual é exigida
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
      JOIN role_domain_scopes rds
        ON rds.role_id = ur.role_id AND rds.domain = p_dominio AND rds.scope_type = 'GLOBAL'
     WHERE ur.user_id = usuario_id;
    IF v_n > 0 THEN RETURN TRUE; END IF;
    -- UNIT/ARP/ASSIGNED: papel com o mesmo tipo + atribuição individual correspondente
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
      JOIN role_domain_scopes rds
        ON rds.role_id = ur.role_id AND rds.domain = p_dominio AND rds.scope_type = p_tipo
      JOIN user_scope_assignments usa
        ON usa.user_id = ur.user_id AND usa.domain = p_dominio
       AND usa.scope_type = p_tipo AND usa.scope_value = p_valor
     WHERE ur.user_id = usuario_id;
    RETURN v_n > 0;
  END tem_escopo;

  PROCEDURE exigir_perfil(p_lista IN VARCHAR2) IS
  BEGIN
    IF NOT tem_algum_perfil(p_lista) THEN
      RAISE_APPLICATION_ERROR(-20403, 'Privilégios insuficientes para esta operação.');
    END IF;
  END exigir_perfil;

  PROCEDURE exigir_permissao(p_chave IN VARCHAR2) IS
  BEGIN
    IF NOT tem_permissao(p_chave) THEN
      RAISE_APPLICATION_ERROR(-20403, 'Privilégios insuficientes para esta operação.');
    END IF;
  END exigir_permissao;

  PROCEDURE pos_login(p_email IN VARCHAR2 DEFAULT NULL, p_nome IN VARCHAR2 DEFAULT NULL) IS
    v_login tb_usuario.login%TYPE := login_atual;
  BEGIN
    IF v_login = c_sistema THEN RETURN; END IF;
    MERGE INTO tb_usuario u
    USING (SELECT v_login AS login, p_email AS email, p_nome AS nome FROM dual) s
       ON (LOWER(u.login) = LOWER(s.login))
     WHEN MATCHED THEN UPDATE SET
          u.email = COALESCE(s.email, u.email),
          u.nome = COALESCE(s.nome, u.nome),
          u.ultimo_acesso_em = SYSTIMESTAMP
     WHEN NOT MATCHED THEN INSERT (login, email, nome, ultimo_acesso_em)
          VALUES (s.login, s.email, s.nome, SYSTIMESTAMP);
  END pos_login;

  -- número de coordenadores ativos
  FUNCTION qtd_admins RETURN NUMBER IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur JOIN tb_usuario u ON u.id = ur.user_id
     WHERE ur.role_id = 'admin' AND u.ativo = 1;
    RETURN v_n;
  END qtd_admins;

  PROCEDURE valida_perfil(p_perfil IN VARCHAR2) IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n FROM roles WHERE id = p_perfil;
    IF v_n = 0 THEN
      RAISE_APPLICATION_ERROR(-20400, 'Perfil desconhecido: ' || p_perfil);
    END IF;
  END valida_perfil;

  -- um perfil por usuário (como no sistema atual)
  PROCEDURE grava_perfil(p_usuario_id IN VARCHAR2, p_perfil IN VARCHAR2) IS
  BEGIN
    DELETE FROM user_roles WHERE user_id = p_usuario_id AND role_id <> p_perfil;
    MERGE INTO user_roles ur
    USING (SELECT p_usuario_id AS user_id, p_perfil AS role_id FROM dual) s
       ON (ur.user_id = s.user_id AND ur.role_id = s.role_id)
     WHEN NOT MATCHED THEN INSERT (user_id, role_id) VALUES (s.user_id, s.role_id);
  END grava_perfil;

  PROCEDURE cadastrar_usuario(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2, p_perfil IN VARCHAR2) IS
    v_id tb_usuario.id%TYPE;
  BEGIN
    exigir_permissao('governance.manage_users');
    valida_perfil(p_perfil);
    MERGE INTO tb_usuario u
    USING (SELECT TRIM(p_login) AS login, TRIM(p_email) AS email, TRIM(p_nome) AS nome FROM dual) s
       ON (LOWER(u.login) = LOWER(s.login))
     WHEN MATCHED THEN UPDATE SET u.email = COALESCE(s.email, u.email), u.nome = COALESCE(s.nome, u.nome), u.ativo = 1
     WHEN NOT MATCHED THEN INSERT (login, email, nome) VALUES (s.login, s.email, s.nome);
    SELECT id INTO v_id FROM tb_usuario WHERE LOWER(login) = LOWER(TRIM(p_login));
    grava_perfil(v_id, p_perfil);
  END cadastrar_usuario;

  PROCEDURE alterar_perfil(p_usuario_id IN VARCHAR2, p_perfil IN VARCHAR2) IS
    v_era_admin NUMBER;
  BEGIN
    exigir_permissao('governance.manage_users');
    valida_perfil(p_perfil);
    SELECT COUNT(*) INTO v_era_admin FROM user_roles WHERE user_id = p_usuario_id AND role_id = 'admin';
    IF v_era_admin > 0 AND p_perfil <> 'admin' AND qtd_admins <= 1 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Não é possível retirar o perfil do último Coordenador.');
    END IF;
    grava_perfil(p_usuario_id, p_perfil);
  END alterar_perfil;

  PROCEDURE definir_ativo(p_usuario_id IN VARCHAR2, p_ativo IN NUMBER) IS
    v_admin NUMBER;
  BEGIN
    exigir_permissao('governance.manage_users');
    IF p_ativo NOT IN (0, 1) THEN
      RAISE_APPLICATION_ERROR(-20400, 'Valor inválido para ativo.');
    END IF;
    SELECT COUNT(*) INTO v_admin FROM user_roles WHERE user_id = p_usuario_id AND role_id = 'admin';
    IF p_ativo = 0 AND v_admin > 0 AND qtd_admins <= 1 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Não é possível desativar o último Coordenador.');
    END IF;
    UPDATE tb_usuario SET ativo = p_ativo WHERE id = p_usuario_id;
  END definir_ativo;

  PROCEDURE criar_primeiro_coordenador(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2) IS
    v_id tb_usuario.id%TYPE;
  BEGIN
    IF qtd_admins > 0 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Já existe um Coordenador; use o cadastro de usuários do sistema.');
    END IF;
    MERGE INTO tb_usuario u
    USING (SELECT TRIM(p_login) AS login, TRIM(p_email) AS email, TRIM(p_nome) AS nome FROM dual) s
       ON (LOWER(u.login) = LOWER(s.login))
     WHEN MATCHED THEN UPDATE SET u.email = s.email, u.nome = s.nome, u.ativo = 1
     WHEN NOT MATCHED THEN INSERT (login, email, nome) VALUES (s.login, s.email, s.nome);
    SELECT id INTO v_id FROM tb_usuario WHERE LOWER(login) = LOWER(TRIM(p_login));
    grava_perfil(v_id, 'admin');
    COMMIT;
  END criar_primeiro_coordenador;

END pkg_seguranca;
/

-- ===== packages/prc_pos_login.sql =====
-- Post-Authentication do esquema "Keycloak" (Social Sign-In, OpenID/OAuth2 genérico).
-- Diferenças em relação ao procedimento do protótipo (prc_oauth_token_keycloak):
--   * NÃO guarda o access token no estado da sessão (não é usado e amplia a superfície de ataque);
--   * cria/atualiza o usuário em TB_USUARIO, mas NÃO concede perfil (acesso só com perfil atribuído);
--   * falha no cadastro derruba o login em vez de ser engolida em silêncio.
CREATE OR REPLACE PROCEDURE prc_pos_login AS
  l_token    VARCHAR2(4000);
  l_decoded  apex_jwt.t_token;
  l_nome     VARCHAR2(250);
  l_email    VARCHAR2(255);
BEGIN
  l_token   := TRIM(apex_json.get_clob('access_token'));
  l_decoded := apex_jwt.decode(p_value => l_token);
  l_nome    := json_value(l_decoded.payload, '$.name');
  l_email   := json_value(l_decoded.payload, '$.email');

  apex_util.set_session_state('G_NOME_COMPLETO', UPPER(l_nome));
  pkg_seguranca.pos_login(p_email => l_email, p_nome => l_nome);
EXCEPTION
  WHEN OTHERS THEN
    apex_debug.error('Falha no pós-login: %s', SQLERRM);
    RAISE;
END prc_pos_login;
/

-- ===== ddl/99_gatilhos_usuario.sql =====
-- Preenche as colunas que no Postgres tinham DEFAULT auth.uid() com o usuário da sessão APEX.
-- Requer o package PKG_SEGURANCA (apex/db/packages).
CREATE OR REPLACE TRIGGER trg_alert_settings_usr_updated_by
  BEFORE INSERT ON alert_settings FOR EACH ROW
BEGIN
  IF :NEW.updated_by IS NULL THEN :NEW.updated_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_arp_item_contract_dismissals_usr_dismissed_by
  BEFORE INSERT ON arp_item_contract_dismissals FOR EACH ROW
BEGIN
  IF :NEW.dismissed_by IS NULL THEN :NEW.dismissed_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_avisos_resolvidos_usr_resolvido_por
  BEFORE INSERT ON avisos_resolvidos FOR EACH ROW
BEGIN
  IF :NEW.resolvido_por IS NULL THEN :NEW.resolvido_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contract_payment_cycle_checklist_usr_conferido_por
  BEFORE INSERT ON contract_payment_cycle_checklist FOR EACH ROW
BEGIN
  IF :NEW.conferido_por IS NULL THEN :NEW.conferido_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contract_payment_cycle_documents_usr_created_by
  BEFORE INSERT ON contract_payment_cycle_documents FOR EACH ROW
BEGIN
  IF :NEW.created_by IS NULL THEN :NEW.created_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contract_payment_cycle_events_usr_registrado_por
  BEFORE INSERT ON contract_payment_cycle_events FOR EACH ROW
BEGIN
  IF :NEW.registrado_por IS NULL THEN :NEW.registrado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contrato_execucao_decisoes_usr_decidido_por
  BEFORE INSERT ON contrato_execucao_decisoes FOR EACH ROW
BEGIN
  IF :NEW.decidido_por IS NULL THEN :NEW.decidido_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contrato_expectativa_pagamento_usr_atualizado_por
  BEFORE INSERT ON contrato_expectativa_pagamento FOR EACH ROW
BEGIN
  IF :NEW.atualizado_por IS NULL THEN :NEW.atualizado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_holidays_usr_updated_by
  BEFORE INSERT ON holidays FOR EACH ROW
BEGIN
  IF :NEW.updated_by IS NULL THEN :NEW.updated_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_limites_lei_14133_art75_usr_updated_by
  BEFORE INSERT ON limites_lei_14133_art75 FOR EACH ROW
BEGIN
  IF :NEW.updated_by IS NULL THEN :NEW.updated_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_prazos_emendas_usr_atualizado_por
  BEFORE INSERT ON prazos_emendas FOR EACH ROW
BEGIN
  IF :NEW.atualizado_por IS NULL THEN :NEW.atualizado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_previsao_pagamentos_usr_enviado_por
  BEFORE INSERT ON previsao_pagamentos FOR EACH ROW
BEGIN
  IF :NEW.enviado_por IS NULL THEN :NEW.enviado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_previsao_pagamentos_ajustes_usr_ajustado_por
  BEFORE INSERT ON previsao_pagamentos_ajustes FOR EACH ROW
BEGIN
  IF :NEW.ajustado_por IS NULL THEN :NEW.ajustado_por := pkg_seguranca.usuario_id; END IF;
END;
/

-- ===== seed/10_dados_base.sql =====
-- Gerado por apex/tools/gerar_dados_base.py (cadastros de configuração). Reexecutável: usa MERGE.

-- roles
MERGE INTO roles d USING (SELECT 'admin' AS id, 'Coordenador / Diretor' AS label, 1 AS is_system FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.label = s.label, d.is_system = s.is_system WHEN NOT MATCHED THEN INSERT (id, label, is_system) VALUES (s.id, s.label, s.is_system);
MERGE INTO roles d USING (SELECT 'gestor' AS id, 'Gestor / Fiscal de Contrato' AS label, 1 AS is_system FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.label = s.label, d.is_system = s.is_system WHEN NOT MATCHED THEN INSERT (id, label, is_system) VALUES (s.id, s.label, s.is_system);
MERGE INTO roles d USING (SELECT 'gestor_emendas' AS id, 'Gestor de Emendas' AS label, 1 AS is_system FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.label = s.label, d.is_system = s.is_system WHEN NOT MATCHED THEN INSERT (id, label, is_system) VALUES (s.id, s.label, s.is_system);
MERGE INTO roles d USING (SELECT 'gestor_fiscalizacao' AS id, 'Gestor de Fiscalização' AS label, 1 AS is_system FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.label = s.label, d.is_system = s.is_system WHEN NOT MATCHED THEN INSERT (id, label, is_system) VALUES (s.id, s.label, s.is_system);
MERGE INTO roles d USING (SELECT 'gestor_saldos' AS id, 'Gestor de Saldo' AS label, 1 AS is_system FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.label = s.label, d.is_system = s.is_system WHEN NOT MATCHED THEN INSERT (id, label, is_system) VALUES (s.id, s.label, s.is_system);
MERGE INTO roles d USING (SELECT 'leitor' AS id, 'Consulta / Auditoria' AS label, 1 AS is_system FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.label = s.label, d.is_system = s.is_system WHEN NOT MATCHED THEN INSERT (id, label, is_system) VALUES (s.id, s.label, s.is_system);

-- permissions
MERGE INTO permissions d USING (SELECT 'allocations.link_empenho' AS key, 'allocations' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'allocations.manage' AS key, 'allocations' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'allocations.view' AS key, 'allocations' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'contracts.assign' AS key, 'contracts' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'contracts.manage' AS key, 'contracts' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'contracts.manage_tasks' AS key, 'contracts' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'contracts.view' AS key, 'contracts' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'departments.manage' AS key, 'departments' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'departments.view' AS key, 'departments' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'emendas.manage' AS key, 'emendas' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'emendas.view' AS key, 'emendas' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'financial.manage' AS key, 'financial' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'fiscalizacao.manage' AS key, 'fiscalizacao' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'fiscalizacao.view' AS key, 'fiscalizacao' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'governance.manage_roles' AS key, 'governance' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'governance.manage_users' AS key, 'governance' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);
MERGE INTO permissions d USING (SELECT 'reports.export' AS key, 'reports' AS domain FROM dual) s ON (d.key = s.key) WHEN MATCHED THEN UPDATE SET d.domain = s.domain WHEN NOT MATCHED THEN INSERT (key, domain) VALUES (s.key, s.domain);

-- role_permissions
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'allocations.link_empenho' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'allocations.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'allocations.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'contracts.assign' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'contracts.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'contracts.manage_tasks' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'contracts.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'departments.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'departments.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'emendas.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'emendas.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'financial.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'fiscalizacao.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'fiscalizacao.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'governance.manage_users' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'admin' AS role_id, 'reports.export' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'allocations.link_empenho' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'allocations.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'contracts.assign' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'contracts.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'contracts.manage_tasks' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'contracts.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'departments.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'fiscalizacao.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor' AS role_id, 'reports.export' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_emendas' AS role_id, 'emendas.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_emendas' AS role_id, 'emendas.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_emendas' AS role_id, 'fiscalizacao.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_fiscalizacao' AS role_id, 'fiscalizacao.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_fiscalizacao' AS role_id, 'fiscalizacao.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_saldos' AS role_id, 'allocations.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_saldos' AS role_id, 'allocations.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_saldos' AS role_id, 'departments.manage' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'gestor_saldos' AS role_id, 'emendas.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'leitor' AS role_id, 'allocations.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'leitor' AS role_id, 'contracts.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'leitor' AS role_id, 'departments.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'leitor' AS role_id, 'emendas.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'leitor' AS role_id, 'fiscalizacao.view' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);
MERGE INTO role_permissions d USING (SELECT 'leitor' AS role_id, 'reports.export' AS permission_key FROM dual) s ON (d.role_id = s.role_id AND d.permission_key = s.permission_key) WHEN NOT MATCHED THEN INSERT (role_id, permission_key) VALUES (s.role_id, s.permission_key);

-- role_domain_scopes
MERGE INTO role_domain_scopes d USING (SELECT 'admin' AS role_id, 'allocations' AS domain, 'GLOBAL' AS scope_type FROM dual) s ON (d.role_id = s.role_id AND d.domain = s.domain AND d.scope_type = s.scope_type) WHEN NOT MATCHED THEN INSERT (role_id, domain, scope_type) VALUES (s.role_id, s.domain, s.scope_type);
MERGE INTO role_domain_scopes d USING (SELECT 'admin' AS role_id, 'contracts' AS domain, 'GLOBAL' AS scope_type FROM dual) s ON (d.role_id = s.role_id AND d.domain = s.domain AND d.scope_type = s.scope_type) WHEN NOT MATCHED THEN INSERT (role_id, domain, scope_type) VALUES (s.role_id, s.domain, s.scope_type);
MERGE INTO role_domain_scopes d USING (SELECT 'gestor' AS role_id, 'allocations' AS domain, 'GLOBAL' AS scope_type FROM dual) s ON (d.role_id = s.role_id AND d.domain = s.domain AND d.scope_type = s.scope_type) WHEN NOT MATCHED THEN INSERT (role_id, domain, scope_type) VALUES (s.role_id, s.domain, s.scope_type);
MERGE INTO role_domain_scopes d USING (SELECT 'gestor' AS role_id, 'contracts' AS domain, 'ASSIGNED' AS scope_type FROM dual) s ON (d.role_id = s.role_id AND d.domain = s.domain AND d.scope_type = s.scope_type) WHEN NOT MATCHED THEN INSERT (role_id, domain, scope_type) VALUES (s.role_id, s.domain, s.scope_type);
MERGE INTO role_domain_scopes d USING (SELECT 'gestor_saldos' AS role_id, 'allocations' AS domain, 'GLOBAL' AS scope_type FROM dual) s ON (d.role_id = s.role_id AND d.domain = s.domain AND d.scope_type = s.scope_type) WHEN NOT MATCHED THEN INSERT (role_id, domain, scope_type) VALUES (s.role_id, s.domain, s.scope_type);
MERGE INTO role_domain_scopes d USING (SELECT 'leitor' AS role_id, 'contracts' AS domain, 'GLOBAL' AS scope_type FROM dual) s ON (d.role_id = s.role_id AND d.domain = s.domain AND d.scope_type = s.scope_type) WHEN NOT MATCHED THEN INSERT (role_id, domain, scope_type) VALUES (s.role_id, s.domain, s.scope_type);

-- limites_lei_14133_art75
MERGE INTO limites_lei_14133_art75 d USING (SELECT 2024 AS ano, 59906.02 AS valor, 'Decreto 11.871/2023' AS decreto, NULL AS updated_by FROM dual) s ON (d.ano = s.ano) WHEN MATCHED THEN UPDATE SET d.valor = s.valor, d.decreto = s.decreto, d.updated_by = s.updated_by WHEN NOT MATCHED THEN INSERT (ano, valor, decreto, updated_by) VALUES (s.ano, s.valor, s.decreto, s.updated_by);
MERGE INTO limites_lei_14133_art75 d USING (SELECT 2025 AS ano, 62725.59 AS valor, 'Decreto 12.343/2024' AS decreto, NULL AS updated_by FROM dual) s ON (d.ano = s.ano) WHEN MATCHED THEN UPDATE SET d.valor = s.valor, d.decreto = s.decreto, d.updated_by = s.updated_by WHEN NOT MATCHED THEN INSERT (ano, valor, decreto, updated_by) VALUES (s.ano, s.valor, s.decreto, s.updated_by);
MERGE INTO limites_lei_14133_art75 d USING (SELECT 2026 AS ano, 65492.11 AS valor, 'Decreto 12.807/2025' AS decreto, NULL AS updated_by FROM dual) s ON (d.ano = s.ano) WHEN MATCHED THEN UPDATE SET d.valor = s.valor, d.decreto = s.decreto, d.updated_by = s.updated_by WHEN NOT MATCHED THEN INSERT (ano, valor, decreto, updated_by) VALUES (s.ano, s.valor, s.decreto, s.updated_by);

-- plano_automatico_config
MERGE INTO plano_automatico_config d USING (SELECT 1 AS id, DATE '2026-12-07' AS implantado_em FROM dual) s ON (d.id = s.id) WHEN MATCHED THEN UPDATE SET d.implantado_em = s.implantado_em WHEN NOT MATCHED THEN INSERT (id, implantado_em) VALUES (s.id, s.implantado_em);

COMMIT;

