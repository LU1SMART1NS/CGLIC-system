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
