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
