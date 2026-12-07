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
