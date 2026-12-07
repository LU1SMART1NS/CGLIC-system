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
