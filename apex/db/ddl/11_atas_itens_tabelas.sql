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
