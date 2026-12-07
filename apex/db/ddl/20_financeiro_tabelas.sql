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
