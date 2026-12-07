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
