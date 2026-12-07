# Pendências da tradução Postgres → Oracle

Gerado por `apex/tools/gerar_ddl_oracle.py`. Itens que o gerador não converteu sozinho ou que mudam de comportamento no Oracle. Cada um precisa de decisão ou ajuste manual.


## CHECK não traduzidos (revisar à mão) (6)

- `ata_prazo_entrega.ata_prazo_entrega_recebimento: identificador/função não suportado: fisc_recebimento_normalizado :: CHECK ((((recebimento IS NULL) OR (recebimento = fisc_recebimento_normalizado(recebimento))) AND ((recebimento_sugerido IS NULL) OR (recebimento_sugerido = fisc_recebimento_normalizado(recebimento_sugerido))) AND ((recebimento IS NULL) OR (recebimento_confirmado_em IS NOT NULL))))`
- `ata_prazo_entrega.ata_prazo_entrega_substituicao: identificador/função não suportado: fisc_substituicao_normalizada :: CHECK ((((substituicao IS NULL) OR (substituicao = fisc_substituicao_normalizada(substituicao))) AND ((substituicao_sugerida IS NULL) OR (substituicao_sugerida = fisc_substituicao_normalizada(substituicao_sugerida)))))`
- `itens_ata_unidades_copia.itens_ata_unidades_copia_lista: identificador/função não suportado: jsonb_array_length :: CHECK (((unidades IS NULL) OR ((jsonb_typeof(unidades) = 'array'::text) AND (jsonb_array_length(unidades) > 0))))`
- `emenda_beneficiarios.emenda_beneficiarios_cnpj: identificador/função não suportado: cnpj_valido :: CHECK (((cnpj IS NULL) OR cnpj_valido((cnpj)::text)))`
- `emenda_beneficiarios.emenda_beneficiarios_nome: identificador/função não suportado: chave_nome_beneficiario :: CHECK ((chave_nome_beneficiario((nome)::text) IS NOT NULL))`
- `fisc_contratos.fisc_contratos_prazo_recebimento: identificador/função não suportado: fisc_recebimento_normalizado :: CHECK (((prazo_recebimento IS NULL) OR (fisc_recebimento_normalizado(prazo_recebimento) IS NOT NULL)))`

## FK com ON UPDATE CASCADE (inexistente no Oracle: a renomeação da chave natural deve ser feita por procedure) (6)

- `arp_allocations.arp_allocations_unit_name_fkey -> internal_departments(sigla)`
- `contrato_item_divisao_unidades.contrato_item_divisao_unidades_divisao -> contrato_item_divisoes(item_key, contract_key)`
- `contrato_item_divisao_unidades.contrato_item_divisao_unidades_unit_name_fkey -> internal_departments(sigla)`
- `contrato_item_divisoes.contrato_item_divisoes_vinculo -> arp_item_contract_links(item_key, contract_key)`
- `fisc_contratos.fisc_contratos_unidade_area_fkey -> internal_departments(sigla)`
- `vinculo_automatico_a_conferir.vinculo_automatico_a_conferir_vinculo -> arp_item_contract_links(item_key, contract_key)`

## NOT NULL com DEFAULT '' (Oracle trata '' como NULL; NOT NULL removido, validar na carga) (3)

- `contratos_oficiais.numero`
- `contratos_oficiais.ano`
- `plano_automatico_registros.ciclo`

## arrays do Postgres guardados como JSON (lista) em VARCHAR2 (20)

- `sincronizacao_fontes.fontes_com_falha (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_item_remanejamentos_nao_participante.adesoes_conhecidas (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_prazo_entrega.trechos (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_prazo_entrega.recebimento_trechos (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_reajuste_parametros.documentos_pncp_lidos (_int4): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_reajustes.valores_documento (_numeric): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_task_template_tasks.lista (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_task_templates.variantes (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ata_tasks.lista (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `contract_task_template_tasks.lista (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `contract_task_templates.variantes (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `contract_tasks.lista (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `ordens_bancarias.empenhos (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_avancos_pela_fonte.notas (_uuid): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_beneficiarios.outros_nomes (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_execucao_portal.notas_senasp (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_pedido_anulacoes.notas (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_pedido_movimentos.linha_ids (_uuid): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_pedidos.empenhado_documentos_sei (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`
- `emenda_pedidos.contratacao_documentos_sei (_text): consultas com ANY/unnest viram JSON_TABLE/JSON_EXISTS`

## colunas que apontavam para auth.users (agora VARCHAR2(36) com FK para TB_USUARIO) (56)

- `adesao_quantidade_informada.informado_por_user_id`
- `arp_item_contract_dismissals.dismissed_by`
- `arp_item_contract_links.ajustado_por_user_id`
- `arp_item_contract_links.criado_por`
- `ata_item_adesao_conferida.decidido_por_user_id`
- `ata_item_assinada_registros.informado_por_user_id`
- `ata_item_continua_orgao.marcado_por_user_id`
- `ata_item_remanejamentos.confirmado_por_user_id`
- `ata_item_remanejamentos_nao_participante.registrado_por_user_id`
- `ata_managers.gestor_user_id`
- `ata_tasks.concluido_por_user_id`
- `ata_tasks.responsavel_user_id`
- `ausente_da_fonte_decisoes.decidido_por`
- `contract_ata_descartes.descartado_por_user_id`
- `contract_managers.gestor_user_id`
- `contract_payment_cycles.responsavel_user_id`
- `contract_sem_ata_confirmacoes.confirmado_por_user_id`
- `contract_sem_ata_desfeitos.desfeito_por_user_id`
- `contract_tasks.concluido_por_user_id`
- `contract_tasks.responsavel_user_id`
- `contrato_empenho_descartes.descartado_por_user_id`
- `contrato_empenho_distribuicoes.distribuido_por_user_id`
- `contrato_empenho_itens.informada_por_user_id`
- `contrato_empenho_vinculo_recusado.recusado_por_user_id`
- `contrato_empenhos.vinculado_por_user_id`
- `contrato_empenhos_sincronizacao.tentativa_por`
- `contrato_item_divisoes.dividido_por_user_id`
- `contrato_item_quantidade_ajustes.feito_por_user_id`
- `correcoes_empenho_na_fonte.desfeito_por`
- `correcoes_empenho_na_fonte.marcado_por`
- `correcoes_nota_no_contrato.desfeito_por`
- `correcoes_nota_no_contrato.marcado_por`
- `distribuicao_avisos.feito_por_user_id`
- `distribuicao_avisos.lido_por_user_id`
- `fatura_ausente_da_fonte.mantida_por_user_id`
- `fisc_contratos.fiscal_user_id`
- `fisc_transferencias_temporarias.ausente_user_id`
- `fisc_transferencias_temporarias.criado_por_user_id`
- `fisc_transferencias_temporarias.desfeita_por_user_id`
- `fisc_transferencias_temporarias.destino_user_id`
- `gestor_niveis.definido_por_user_id`
- `gestor_niveis.user_id`
- `gestor_niveis_historico.definido_por_user_id`
- `gestor_niveis_historico.user_id`
- `instrument_complexity_overrides.ajustado_por_user_id`
- `notas_inclusao_na_fonte.desfeito_por`
- `notas_inclusao_na_fonte.marcado_por`
- `sincronizacao_fontes.em_andamento_por`
- `transferencias_temporarias.ausente_user_id`
- `transferencias_temporarias.criado_por_user_id`
- `transferencias_temporarias.desfeita_por_user_id`
- `transferencias_temporarias_itens.destino_user_id`
- `transferencias_temporarias_itens.origem_user_id`
- `user_roles.user_id`
- `user_scope_assignments.user_id`
- `vinculo_automatico_decisoes.decidido_por`

## defaults não traduzidos (coluna ficou sem DEFAULT) (1)

- `emenda_pedidos.reservado_em: ((now() AT TIME ZONE 'America/Sao_Paulo'::text))::date`
