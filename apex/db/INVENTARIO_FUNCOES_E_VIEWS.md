# Inventário de funções e views do Postgres a portar para o Oracle

Gerado do esquema reconstruído a partir das 329 migrations. **475 funções** (385 com SECURITY DEFINER, 52 de gravação 'save/informar/salvar/definir') e **42 views**. Em PL/SQL viram procedures/funções em packages por domínio; views viram views Oracle. Linhas = tamanho do corpo (indicador de esforço).

## Views

| View | Linhas da definição |
|---|---|
| v_arp_item_contrato_empenhado | 10 |
| v_arp_item_contrato_quantidade | 70 |
| v_arp_item_saldo_detalhado | 270 |
| v_arp_item_unidade_contratado | 21 |
| v_ata_gti_fatias | 29 |
| v_ata_reajuste_resumo | 58 |
| v_ata_termos_prorrogacao | 12 |
| v_atas_a_montar | 59 |
| v_ausentes_da_fonte | 41 |
| v_contrato_empenho_distribuicao | 82 |
| v_contrato_empenhos_lastro | 12 |
| v_contrato_execucao | 85 |
| v_contrato_faturas | 52 |
| v_contrato_faturas_resumo | 13 |
| v_contrato_itens_empenhado_acima | 135 |
| v_contrato_itens_execucao | 38 |
| v_contrato_itens_numerados | 13 |
| v_divisao_da_ata_montada | 41 |
| v_emenda_pedido_emendas | 14 |
| v_emendas_credor_diferente | 34 |
| v_emendas_do_painel | 17 |
| v_emendas_empenho_x_pedido | 206 |
| v_emendas_itens_caep | 19 |
| v_emendas_notas_sem_pedido | 50 |
| v_emendas_notas_sem_pedido_pedidos | 43 |
| v_emendas_painel_sem_parlamentar | 13 |
| v_emendas_reservado_por_item | 15 |
| v_empenho_conferencia_nota | 85 |
| v_empenho_nota_siafi | 14 |
| v_empenho_saldo_contabil | 41 |
| v_empenho_serie_temporal | 19 |
| v_empenhos_citados_fora_do_contrato | 122 |
| v_empenhos_resumo | 32 |
| v_fatura_conferencia_tesouro | 69 |
| v_item_gti_fatias | 18 |
| v_item_quantitativos | 68 |
| v_item_quantitativos_orgaos | 337 |
| v_item_registrado_acima | 56 |
| v_notas_fora_do_contrato | 188 |
| v_participantes_contratos_fila | 11 |
| v_uasgs_participantes_gti | 42 |
| v_vinculos_a_conferir | 27 |

## Funções

| Função | Retorno | Gatilho | Linhas | Definer |
|---|---|---|---|---|
| acertar_senasp_do_item(3) | void |  | 27 |  |
| add_payment_cycle_document_atomic(6) | jsonb |  | 28 | sim |
| adesoes_do_item(1) | TABLE(uasg character varying, aprovada_em character varying, quantidade numeric, situacao text) |  | 23 |  |
| ajustar_prazo_tarefa_ata(2) | jsonb |  | 34 | sim |
| ajustar_prazo_tarefa_contrato(2) | jsonb |  | 35 | sim |
| ajustar_quantidade_contratada(5) | jsonb |  | 75 | sim |
| alocacao_extra_do_item(1) | jsonb |  | 31 | sim |
| apagar_emenda_siop(2) | void |  | 20 | sim |
| aplicar_distribuicao_automatica(1) | void |  | 95 | sim |
| aplicar_distribuicao_automatica_do_contrato(1) | integer |  | 12 | sim |
| aplicar_divisao_automatica_item(1) | void |  | 100 | sim |
| aplicar_empenhado_do_tesouro(0) | jsonb |  | 135 | sim |
| aplicar_modulo_ata(7) | jsonb |  | 87 | sim |
| aplicar_modulo_contrato(9) | jsonb |  | 90 | sim |
| aplicar_preco_do_termo(1) | integer |  | 74 | sim |
| aplicar_vinculo_pela_nota(1) | void |  | 109 | sim |
| aplicar_vinculo_pelo_valor(1) | void |  | 83 | sim |
| apply_ata_task_template_atomic(3) | jsonb |  | 10 | sim |
| apply_contract_task_template_atomic(5) | jsonb |  | 10 | sim |
| apply_contract_task_template_to_key_atomic(5) | jsonb |  | 83 | sim |
| aprender_codigos_dos_autores(0) | integer |  | 16 | sim |
| ata_key_from_item_key(1) | text |  | 3 |  |
| ata_uasg_from_item_key(1) | text |  | 3 |  |
| atas_a_montar_para_ler(0) | TABLE(numero_controle_compra text, itens_lidos_em timestamp with time zone, minuta_estado text, minuta_tentativas integer, tem_fornecedor_sem_ata boolean) |  | 12 | sim |
| atas_da_compra_para_tr(0) | TABLE(ata_key text, numero_ata text, uasg text, compra text) |  | 7 | sim |
| atas_para_leitura_do_nome(1) | TABLE(numero_controle_pncp text, numero_ata text, codigo_uasg text, tentativas integer, itens jsonb) |  | 18 | sim |
| atas_para_leitura_do_tr(1) | TABLE(numero_controle_compra text, atas text[], tentativas integer) |  | 11 | sim |
| atas_para_reajuste(1) | TABLE(ata_id uuid, numero_ata character varying, codigo_uasg character varying, numero_controle_pncp character varying, data_vigencia_inicial date, data_vigencia_final date, edital_lido_em timestamp with time zone, documentos_pncp_lidos integer[], documentos_lidos_em timestamp with time zone, itens_sem_homologado integer, edital_tentativas integer) |  | 25 | sim |
| atas_prazo_a_confirmar(0) | SETOF ata_prazo_entrega |  | 18 | sim |
| atualizar_contrato_oficial(2) | integer |  | 30 | sim |
| atualizar_modulo_ata(4) | jsonb |  | 35 | sim |
| atualizar_modulo_contrato(4) | jsonb |  | 35 | sim |
| auditoria_colunas_de_controle(0) | text[] |  | 4 |  |
| avancar_pedido_emenda(4) | jsonb |  | 236 | sim |
| avisar_gestores_diferentes(4) | void |  | 13 | sim |
| build_payment_cycle_key(3) | character varying |  | 18 |  |
| calcular_prazos_modulo(4) | jsonb |  | 81 |  |
| cancelar_pedido_emenda(3) | jsonb |  | 30 | sim |
| candidatos_plano_automatico(0) | TABLE(tipo text, chave text, uasg text, numero text, ano integer, template_id text, ciclo text, variante text, motivo text) |  | 87 | sim |
| chave_gestao_ata(1) | text |  | 8 |  |
| chave_nome_beneficiario(1) | text |  | 11 |  |
| clear_contract_sem_ata(1) | jsonb |  | 36 | sim |
| clear_instrument_complexity(2) | jsonb |  | 17 | sim |
| cnpj_valido(1) | boolean |  | 16 |  |
| compra_da_ata(1) | text |  | 8 | sim |
| conciliar_ciclos_pagamento(0) | jsonb |  | 106 | sim |
| concluir_sincronizacao(6) | boolean |  | 29 | sim |
| concluir_tarefa_pregao_ata(2) | jsonb |  | 45 | sim |
| conferir_oficio_pedido(6) | jsonb |  | 29 | sim |
| conferir_quantidades_empenho(1) | jsonb |  | 34 | sim |
| confirm_contract_sem_ata(1) | jsonb |  | 46 | sim |
| confirmar_execucao_contrato(4) | jsonb |  | 40 | sim |
| confirmar_prazo_entrega_ata(9) | jsonb |  | 107 | sim |
| confirmar_remanejamento(5) | jsonb |  | 55 | sim |
| contrato_raw_resumido(1) | jsonb |  | 23 |  |
| contrato_registro_tela(1) | jsonb |  | 6 |  |
| corrigir_etapa_entregas(5) | jsonb |  | 15 | sim |
| create_ata_task_atomic(5) | jsonb |  | 47 | sim |
| create_contract_task_atomic(5) | jsonb |  | 47 | sim |
| create_payment_cycle_atomic(13) | jsonb |  | 129 | sim |
| credor_e_fornecedor_da_ata(4) | boolean |  | 27 |  |
| decidir_adesao_do_remanejamento(4) | jsonb |  | 32 | sim |
| decidir_ausente_da_fonte(4) | jsonb |  | 120 | sim |
| decidir_registrado_acima(5) | jsonb |  | 74 | sim |
| definir_expectativa_pagamento(5) | jsonb |  | 30 | sim |
| definir_fiscalizacao_contrato(6) | jsonb |  | 75 | sim |
| definir_grupos_beneficiarios_emenda(1) | integer |  | 56 | sim |
| definir_grupos_uasgs(1) | integer |  | 56 | sim |
| definir_prazo_entrega_contrato(5) | jsonb |  | 40 | sim |
| definir_prazo_recebimento_contrato(7) | jsonb |  | 41 | sim |
| definir_prevista_entregas(2) | jsonb |  | 12 | sim |
| definir_programa_das_entregas(3) | jsonb |  | 50 | sim |
| definir_responsavel_entregas(3) | jsonb |  | 28 | sim |
| definir_sei_tarefa_ata(3) | jsonb |  | 37 | sim |
| definir_sei_tarefa_contrato(3) | jsonb |  | 37 | sim |
| delete_ata_task_atomic(1) | jsonb |  | 18 | sim |
| delete_ata_task_macrotask_atomic(1) | jsonb |  | 18 | sim |
| delete_ata_task_module_atomic(2) | jsonb |  | 26 | sim |
| delete_ata_task_template_atomic(1) | jsonb |  | 35 | sim |
| delete_ata_task_template_macrotask_atomic(1) | jsonb |  | 24 | sim |
| delete_ata_task_template_task_atomic(1) | jsonb |  | 24 | sim |
| delete_contract_task_atomic(1) | jsonb |  | 18 | sim |
| delete_contract_task_macrotask_atomic(1) | jsonb |  | 18 | sim |
| delete_contract_task_module_atomic(2) | jsonb |  | 26 | sim |
| delete_contract_task_template_atomic(1) | jsonb |  | 35 | sim |
| delete_contract_task_template_macrotask_atomic(1) | jsonb |  | 24 | sim |
| delete_contract_task_template_task_atomic(1) | jsonb |  | 24 | sim |
| delete_holiday_atomic(1) | jsonb |  | 18 | sim |
| delete_internal_department_atomic(2) | jsonb |  | 73 | sim |
| delete_payment_cycle_atomic(1) | jsonb |  | 29 | sim |
| descartar_ata_do_contrato(2) | jsonb |  | 37 | sim |
| descartar_empenho_do_contrato(3) | jsonb |  | 68 | sim |
| desfazer_ajuste_quantidade_contratada(3) | jsonb |  | 58 | sim |
| desfazer_continua_do_orgao(2) | void |  | 13 | sim |
| desfazer_correcao_empenho_na_fonte(2) | jsonb |  | 18 | sim |
| desfazer_correcao_nota_no_contrato(1) | jsonb |  | 18 | sim |
| desfazer_decisao_execucao(1) | jsonb |  | 12 | sim |
| desfazer_decisao_registrado_acima(1) | jsonb |  | 16 | sim |
| desfazer_distribuicao_empenho(2) | jsonb |  | 47 | sim |
| desfazer_divisao_contrato_unidades(3) | jsonb |  | 38 | sim |
| desfazer_envio_ccga(4) | jsonb |  | 56 | sim |
| desfazer_inclusao_nota_na_fonte(1) | jsonb |  | 18 | sim |
| desfazer_indicacao_fornecedor_da_ata(1) | jsonb |  | 42 | sim |
| desfazer_remanejamento_nao_participante(2) | jsonb |  | 24 | sim |
| desfazer_remanejamentos(2) | integer |  | 19 | sim |
| desfazer_transferencia_fiscal(1) | jsonb |  | 41 | sim |
| desfazer_transferencia_temporaria(1) | jsonb |  | 62 | sim |
| desvincular_empenho_manual_do_contrato(2) | jsonb |  | 41 | sim |
| devolver_itens_ccga(4) | jsonb |  | 63 | sim |
| dismiss_contract_suggestion_atomic(2) | jsonb |  | 33 | sim |
| disparar_sincronizacao(2) | bigint |  | 30 | sim |
| dispensar_modulo_ata(2) | jsonb |  | 41 | sim |
| dispensar_modulo_contrato(2) | jsonb |  | 41 | sim |
| distribuir_empenho_nos_itens(4) | jsonb |  | 133 | sim |
| dividir_contrato_nas_unidades(6) | jsonb |  | 147 | sim |
| dividir_contratos_de_emenda_na_caep(0) | jsonb |  | 106 | sim |
| dividir_entrega(2) | jsonb |  | 23 | sim |
| dividir_entrega_entre_beneficiarios(4) | jsonb |  | 93 | sim |
| domingo_de_pascoa(1) | date |  | 18 |  |
| eh_service_role(0) | boolean |  | 7 |  |
| emendas_a_contratar(0) | TABLE(tipo text, pedido_id uuid, numero_no_ano smallint, ano_do_numero integer, siop_emenda text, reservado_em date, origem text, autor_nome text, autor_uf text, ata_key text, gestor_user_id uuid, gestor_nome text, linha_id uuid, item_key text, quantidade integer, nota text, documento_sei text, data date, motivo text, por_nome text) |  | 31 | sim |
| emendas_a_ler_no_portal(0) | TABLE(codigo text) |  | 11 | sim |
| emendas_acertar_etapa_ccga(1) | void |  | 14 | sim |
| emendas_alvos_da_ordem(1) | TABLE(pedido_id uuid, contract_key text) |  | 29 | sim |
| emendas_ata_da_linha(1) | text |  | 3 |  |
| emendas_atas_do_pedido(1) | SETOF text |  | 13 | sim |
| emendas_avancar_pela_fonte(0) | jsonb |  | 93 | sim |
| emendas_cobrir_linhas_da_ata(1) | integer |  | 20 | sim |
| emendas_conferir_ordem(2) | text |  | 19 | sim |
| emendas_conferir_prazo_do_item(1) | void |  | 14 | sim |
| emendas_conferir_reajuste_do_item(4) | void |  | 26 | sim |
| emendas_conferir_saldo_do_item(2) | void |  | 19 | sim |
| emendas_contrato_do_pedido(2) | boolean |  | 6 | sim |
| emendas_corte_indicacao_dias(0) | integer |  | 3 | sim |
| emendas_corte_reajuste_dias(0) | integer |  | 3 | sim |
| emendas_descricao_curta(1) | text |  | 4 |  |
| emendas_documentos_das_colunas(1) | integer |  | 21 | sim |
| emendas_emenda_do_pedido(3) | uuid |  | 49 | sim |
| emendas_gravar_linhas(3) | boolean |  | 120 | sim |
| emendas_itens_da_linha(3) | SETOF text |  | 5 |  |
| emendas_ligar_linhas_da_solicitacao(2) | integer |  | 47 | sim |
| emendas_ligar_notas(0) | jsonb |  | 413 | sim |
| emendas_linha_contratada(1) | boolean |  | 3 | sim |
| emendas_linhas_da_ata(2) | SETOF uuid |  | 12 | sim |
| emendas_motivos_devolucao_ccga(0) | text[] |  | 4 |  |
| emendas_numero_e_ano(2) | TABLE(numero character, ano smallint) |  | 19 |  |
| emendas_precos_previstos(0) | TABLE(item_key text, preco_atual numeric, preco_previsto numeric, motivo text, devido boolean, efeito date, percentual numeric, meses_estimados integer) |  | 33 |  |
| emendas_reajuste_dos_itens(1) | TABLE(item_key text, preco_atual numeric, data_reajuste date, origem text, devido boolean, preco_devido numeric) |  | 35 |  |
| emendas_reservado_do_item(1) | numeric |  | 12 | sim |
| emendas_solicitacoes_das_atas(1) | void |  | 24 | sim |
| emendas_tramite_contrato_dias(0) | integer |  | 3 | sim |
| emendas_validade_minuta_dias_uteis(0) | integer |  | 3 | sim |
| emendas_valor_notas_senasp(1) | TABLE(empenhado numeric, sem_valor integer) |  | 9 | sim |
| empenhado_confiavel_do_tesouro(2) | numeric |  | 29 |  |
| empenhado_do_tesouro(2) | numeric |  | 9 |  |
| encerrar_entregas(4) | jsonb |  | 32 | sim |
| enviar_pedido_ccga(3) | jsonb |  | 71 | sim |
| espelhar_participacao_na_carteira(2) | void |  | 97 | sim |
| evidencia_da_fonte_ata(3) | text |  | 43 | sim |
| evidencia_da_fonte_contrato(3) | text |  | 76 | sim |
| excluir_fisc_programa(1) | void |  | 14 | sim |
| excluir_kit_emenda(2) | void |  | 26 | sim |
| excluir_reajuste_ata(3) | jsonb |  | 34 | sim |
| execucao_entregas_do_contrato(1) | TABLE(id uuid, item text, beneficiario text, municipio text, uf text, quantidade integer, etapa text, etapa_em date, trd_sei text, trd_em date) |  | 32 | sim |
| executar_plano_automatico(0) | jsonb |  | 46 | sim |
| executar_vinculos_automaticos(4) | jsonb |  | 196 | sim |
| exigir_alcance_da_nota(1) | void |  | 31 | sim |
| exigir_alcance_do_aviso(1) | void |  | 28 | sim |
| exigir_alcance_do_gestor(2) | void |  | 28 | sim |
| exigir_decisao_execucao(1) | void |  | 11 | sim |
| fechar_tarefas_pela_fonte(0) | integer |  | 46 | sim |
| feriados_calculados(1) | TABLE(data date, nome text, tipo text, meio_expediente boolean) |  | 27 |  |
| fisc_aplicar_etapa(7) | integer |  | 75 | sim |
| fisc_aplicar_regra_aos_itens(2) | integer |  | 38 | sim |
| fisc_assinatura_do_contrato(1) | date |  | 5 |  |
| fisc_aviso_da_entrega(2) | jsonb |  | 25 | sim |
| fisc_chave_do_nome(1) | text |  | 4 |  |
| fisc_conferir_entregas(1) | void |  | 25 | sim |
| fisc_contratos_para_distribuicao(0) | TABLE(contract_key text, uasg text, numero text, fornecedor text, objeto text, assinatura date, vigencia_fim date, emendas text[], situacao text, motivo text, fiscal_user_id uuid, fiscal_nome text, portaria_sei text, processo_sei text, autuado_em date, definido_por_nome text, definido_em timestamp with time zone, atas text[], unidade_area text, unidades_do_contrato text[], processo_nup text, processo_autuado_em date, prazo_entrega jsonb, prazo_recebimento jsonb) |  | 68 | sim |
| fisc_criar_entregas_do_contrato(1) | jsonb |  | 58 | sim |
| fisc_criar_entregas_pendentes(0) | jsonb |  | 15 | sim |
| fisc_destino_presente(1) | void |  | 7 | sim |
| fisc_dia_util(1) | boolean |  | 4 |  |
| fisc_dias_do_item(2) | integer |  | 4 |  |
| fisc_emendas_do_contrato(1) | text[] |  | 7 | sim |
| fisc_entregas_das_emendas(0) | TABLE(id uuid, pedido_id uuid, linha_id uuid, contract_key text, quantidade integer, responsavel text, etapa text, etapa_em date, prevista date, entregue_em date, dividida_de uuid, fiscal_nome text) |  | 9 | sim |
| fisc_entregas_do_pedido(1) | TABLE(id uuid, linha_id uuid, contract_key text, quantidade integer, responsavel text, etapa text, etapa_em date, prevista date, entregue_em date, dividida_de uuid, fiscal_nome text) |  | 10 | sim |
| fisc_entregas_lista(2) | TABLE(id uuid, contract_key text, contrato_numero text, fornecedor text, fiscal_user_id uuid, fiscal_nome text, fiscalizacao text, item_key text, item_nome text, item_descricao text, item_texto text, beneficiario_id uuid, beneficiario_nome text, beneficiario_sigla text, beneficiario_razao text, beneficiario_texto text, municipio text, uf text, quantidade integer, origem text, emenda text, pedido_id uuid, responsavel text, etapa text, etapa_em date, prevista date, entregue_em date, dividida_de uuid, programa_texto text, carga_linha integer, faturado_em date, pago_em date, atualizado_por_nome text, atualizado_em timestamp with time zone, programa_id uuid, programa_ativo boolean, parlamentar_nome text, entrega_logradouro text, entrega_numero text, entrega_complemento text, entrega_bairro text, entrega_cep text, aviso jsonb, encerrada_em date, encerrada_motivo text, prevista_origem text, ordem_recebida_em date, prazo_dias integer, prevista_anterior date, prevista_original date, dias_suspensos integer, prazo_inicio text, prazo_contagem text, trp_ate date, trd_ate date, envio_ate date, regra_recebimento boolean, comissao_enviada_em date, comissao_cobrada_em date, comissao_cobrancas integer, ocorrencias jsonb) |  | 70 | sim |
| fisc_entregas_lista_json(2) | json |  | 4 |  |
| fisc_entregas_para_pagamento(2) | TABLE(contract_key text, situacao text, data date, itens integer, valor numeric, sem_preco integer) |  | 25 | sim |
| fisc_envio_pagamento_dias(0) | integer |  | 3 | sim |
| fisc_item_da_ata(1) | TABLE(nome_curto text, descricao_item text) |  | 9 |  |
| fisc_itens_da_ata_do_contrato(1) | TABLE(item_key text, nome_curto text, descricao_item text, contratado numeric) |  | 13 | sim |
| fisc_ligar_beneficiarios_automaticos(0) | integer |  | 33 | sim |
| fisc_ligar_itens_automaticos(0) | jsonb |  | 52 | sim |
| fisc_mesma_uf(2) | boolean |  | 4 |  |
| fisc_movimentos_da_entrega(1) | TABLE(id uuid, tipo text, etapa text, data date, documento_sei text, observacao text, criado_por_nome text, criado_em timestamp with time zone) |  | 7 | sim |
| fisc_nome_do_fiscal(1) | text |  | 15 | sim |
| fisc_normalizar(1) | text |  | 3 |  |
| fisc_nup(1) | text |  | 10 |  |
| fisc_ordem_da_etapa(1) | integer |  | 4 |  |
| fisc_prazo_na_divisao(0) | trigger | sim | 13 |  |
| fisc_prazo_na_etapa(0) | trigger | sim | 79 |  |
| fisc_previsao_de_entregas(1) | TABLE(contract_key text, nota text, itens integer, valor numeric, sem_preco integer, primeira date, ultima date) |  | 26 | sim |
| fisc_prevista_pela_regra(3) | date |  | 16 |  |
| fisc_programas_lista(0) | TABLE(id uuid, nome text, unidade_id text, unidade_sigla text, origem_recurso text, ativo boolean, itens integer, atualizado_por_nome text, atualizado_em timestamp with time zone) |  | 14 | sim |
| fisc_proximas_etapas(3) | text[] |  | 18 |  |
| fisc_recebimento_normalizado(1) | jsonb |  | 11 |  |
| fisc_regra_de_recebimento(1) | jsonb |  | 25 | sim |
| fisc_regra_de_substituicao(1) | jsonb |  | 16 | sim |
| fisc_regra_do_contrato(1) | jsonb |  | 35 | sim |
| fisc_rotulo_do_item(1) | text |  | 3 |  |
| fisc_sei(2) | text |  | 10 |  |
| fisc_substituicao_normalizada(1) | jsonb |  | 6 |  |
| fn_user_roles_default_role_id(0) | trigger | sim | 8 |  |
| garantir_feriados(0) | jsonb |  | 10 | sim |
| garantir_feriados_do_ano(1) | integer |  | 26 | sim |
| gestor_alcanca_ata(1) | boolean |  | 13 | sim |
| gestor_alcanca_contrato(1) | boolean |  | 12 | sim |
| get_system_users(0) | TABLE(id uuid, nome text, email text, perfil text, status text, ativo boolean, last_sign_in_at timestamp with time zone, created_at timestamp with time zone, allocation_scope_type text, allocation_scope_value text) |  | 47 | sim |
| gravar_ata_a_montar_compra(1) | jsonb |  | 58 | sim |
| gravar_atas_participacao(2) | integer |  | 134 | sim |
| gravar_autores_emendas(1) | integer |  | 45 | sim |
| gravar_cadastro_uasgs(1) | integer |  | 83 | sim |
| gravar_classificacao_empenhos(1) | integer |  | 27 | sim |
| gravar_contratos_oficiais(2) | integer |  | 70 | sim |
| gravar_contratos_participantes(2) | integer |  | 54 | sim |
| gravar_detalhes_contratos(2) | integer |  | 78 | sim |
| gravar_emendas_siop_painel(3) | jsonb |  | 131 | sim |
| gravar_execucao_emendas_portal(1) | integer |  | 33 | sim |
| gravar_itens_contratos(2) | integer |  | 91 | sim |
| gravar_leitura_prazo_tr(1) | integer |  | 68 | sim |
| gravar_leituras_siafi(1) | integer |  | 45 | sim |
| gravar_nomes_lidos_da_ata(1) | integer |  | 37 | sim |
| gravar_notas_do_tesouro(2) | jsonb |  | 127 | sim |
| gravar_notas_pelo_portal(1) | jsonb |  | 90 | sim |
| gravar_ordens_bancarias(4) | integer |  | 51 | sim |
| gravar_reajuste_fontes(1) | jsonb |  | 169 | sim |
| gravar_saldo_contabil(4) | jsonb |  | 67 | sim |
| gravar_unidades_itens(2) | integer |  | 138 | sim |
| has_permission(1) | boolean |  | 15 | sim |
| has_role(1) | boolean |  | 14 | sim |
| has_scope(3) | boolean |  | 36 | sim |
| herdar_gestor_da_ata(3) | boolean |  | 32 | sim |
| hoje_brasilia(0) | date |  | 1 |  |
| import_holidays_atomic(2) | jsonb |  | 51 | sim |
| importar_relatorio_ata(4) | jsonb |  | 125 | sim |
| incluir_entregas_contrato(6) | jsonb |  | 104 | sim |
| indicar_fornecedor_da_ata(3) | jsonb |  | 52 | sim |
| informar_preco_apostilamento(5) | jsonb |  | 71 | sim |
| informar_quantidade_adesao(7) | jsonb |  | 88 | sim |
| informar_quantidade_empenho_item(4) | jsonb |  | 81 | sim |
| informar_quantidades_ata_assinada(5) | jsonb |  | 134 | sim |
| informar_reajuste_ata(8) | jsonb |  | 74 | sim |
| informar_solicitacao_da_ata(6) | jsonb |  | 67 | sim |
| informar_termo_conformidade(4) | jsonb |  | 47 | sim |
| item_pelo_valor_da_nota(2) | TABLE(numero_item integer, quantidade numeric, regra text) |  | 73 | sim |
| itens_checklist_pagamento(0) | text[] |  | 7 |  |
| juntar_beneficiarios_emenda(5) | jsonb |  | 101 | sim |
| ligar_emenda_ao_pedido(3) | jsonb |  | 69 | sim |
| ligar_entregas_ao_beneficiario(2) | integer |  | 53 | sim |
| ligar_entregas_ao_item_da_ata(2) | integer |  | 39 | sim |
| ligar_faturas_ciclo(4) | jsonb |  | 66 | sim |
| ligar_notas_das_emendas_aos_contratos(0) | jsonb |  | 87 | sim |
| ligar_reserva_a_emenda(3) | jsonb |  | 39 | sim |
| limites_adesao_do_item(1) | TABLE(homologado numeric, limite_total numeric, por_orgao numeric) |  | 13 |  |
| limpar_auditoria_do_servidor(1) | integer |  | 16 | sim |
| link_contract_to_item_atomic(3) | jsonb |  | 41 | sim |
| link_contract_to_items_atomic(3) | jsonb |  | 71 | sim |
| link_empenho_to_contract_atomic(3) | jsonb |  | 102 | sim |
| manter_vinculo_a_conferir(3) | jsonb |  | 38 | sim |
| marcar_avisos_distribuicao_lidos(1) | jsonb |  | 17 | sim |
| marcar_beneficiarios_diferentes(3) | void |  | 20 | sim |
| marcar_continua_do_orgao(4) | jsonb |  | 36 | sim |
| marcar_contrato_nao_terminou(1) | jsonb |  | 27 | sim |
| marcar_correcao_empenho_na_fonte(4) | jsonb |  | 42 | sim |
| marcar_correcao_nota_no_contrato(3) | jsonb |  | 34 | sim |
| marcar_inclusao_nota_na_fonte(3) | jsonb |  | 41 | sim |
| marcar_pedido_tarefa_ata(3) | jsonb |  | 33 | sim |
| marcar_pedido_tarefa_contrato(3) | jsonb |  | 33 | sim |
| merge_internal_department_allocations_atomic(2) | jsonb |  | 134 | sim |
| mudar_etapa_entregas(5) | jsonb |  | 7 | sim |
| mudar_retorno_transferencia_temporaria(2) | jsonb |  | 23 | sim |
| nome_do_usuario_logado(0) | character varying |  | 9 | sim |
| nome_para_comparar(1) | text |  | 4 |  |
| normalizar_numero_sei(1) | text |  | 19 |  |
| normalize_contract_key(3) | character varying |  | 60 |  |
| nota_casa_com_emenda(2) | boolean |  | 5 |  |
| nota_descreve_emenda(2) | boolean |  | 4 |  |
| nota_siafi_no_contrato(1) | TABLE(lida boolean, motivo text, itens jsonb, itens_fora integer[], outro_preco jsonb, preco_diferente boolean, valor_em_dobro boolean, total_siafi numeric, lido_em timestamp with time zone) |  | 88 | sim |
| notas_das_emendas_a_trazer(1) | TABLE(numero_oficial character varying, emendas text[], tentativa_em timestamp with time zone, situacao character varying) |  | 57 | sim |
| notas_das_emendas_pelo_portal(1) | TABLE(numero_oficial character varying, emenda text, anos integer[]) |  | 35 | sim |
| notas_para_ler_no_siafi(2) | TABLE(empenho_id uuid, numero_oficial character varying, uasg_emitente character varying, motivo text) |  | 43 | sim |
| numero_empenho_normalizado(1) | text |  | 6 |  |
| numero_item_from_item_key(1) | integer |  | 3 |  |
| ob_cita_fatura(2) | boolean |  | 22 |  |
| preservar_raw_contrato_oficial(0) | trigger | sim | 31 |  |
| prever_vinculos_automaticos(1) | TABLE(contract_key text, situacao text, motivo text, item_key text, ata_key text, quantidade numeric, valor_unitario numeric) |  | 126 | sim |
| programas_para_alocacao(0) | TABLE(id uuid, nome text, area text, ativo boolean, emendas boolean) |  | 12 | sim |
| projetar_prazos_ata(3) | integer |  | 49 | sim |
| projetar_prazos_contrato(3) | integer |  | 49 | sim |
| prorrogar_prazo_entregas(4) | jsonb |  | 36 | sim |
| quantidade_informada_valida(2) | numeric |  | 13 |  |
| quantidade_senasp_da_adesao(2) | numeric |  | 15 |  |
| raiz_documento(1) | text |  | 8 |  |
| reabrir_entrega(2) | void |  | 29 | sim |
| reajuste_ciclos_ata(2) | TABLE(ciclo integer, data_base date, aniversario date, efeito_inicio date, situacao text, percentual numeric, percentual_calculado numeric, meses_estimados integer, periodo_inicio date, periodo_fim date, reajuste_id uuid) |  | 83 |  |
| reajuste_itens_ata(2) | TABLE(ata_id uuid, numero_item character varying, preco_homologado numeric, homologado_lido boolean, preco_atual numeric, percentual_no_preco numeric, preco_devido numeric, preco_aplicado numeric, situacao_item text, proximo_efeito date, proximo_situacao text, proximo_percentual numeric, proximo_meses_estimados integer, preco_projetado numeric) |  | 54 |  |
| reajuste_reservas_de_emenda(2) | integer |  | 8 | sim |
| reajuste_variacao_12_meses(2) | TABLE(percentual numeric, meses_estimados integer, primeiro_mes date, ultimo_mes date) |  | 20 |  |
| recalcular_pagamento_faturas(0) | jsonb |  | 88 | sim |
| reexibir_aviso(1) | jsonb |  | 32 | sim |
| register_payment_cycle_marco_atomic(14) | jsonb |  | 245 | sim |
| registrado_efetivo(2) | TABLE(uasg character varying, nome_orgao text, tipo_unidade text, quantidade numeric, incluido_em timestamp without time zone, atualizado_em timestamp without time zone, origem text) |  | 15 |  |
| registrado_efetivo_json(2) | jsonb |  | 4 |  |
| registrado_por_uasg(1) | TABLE(uasg character varying, nome_orgao text, tipo_unidade text, quantidade numeric, incluido_em timestamp without time zone, atualizado_em timestamp without time zone) |  | 36 |  |
| registrar_anulacao_empenho(3) | jsonb |  | 170 | sim |
| registrar_autuacao_fiscalizacao(3) | jsonb |  | 28 | sim |
| registrar_comissao_recebimento(4) | jsonb |  | 53 | sim |
| registrar_contato_emenda(2) | uuid |  | 30 | sim |
| registrar_envio_cgofi(4) | jsonb |  | 80 | sim |
| registrar_envio_previsao(5) | jsonb |  | 23 | sim |
| registrar_informacao_ordem(3) | jsonb |  | 28 | sim |
| registrar_ocorrencia_entregas(8) | jsonb |  | 89 | sim |
| registrar_oficio_retificador(4) | jsonb |  | 138 | sim |
| registrar_ordem_fornecimento_contrato(3) | jsonb |  | 29 | sim |
| registrar_processo_fiscalizacao(3) | jsonb |  | 28 | sim |
| registrar_recebimento_ordem(3) | jsonb |  | 64 | sim |
| registrar_resposta_tarefa_ata(3) | jsonb |  | 33 | sim |
| registrar_resposta_tarefa_contrato(3) | jsonb |  | 33 | sim |
| registrar_sincronizacao_empenhos_contrato(6) | jsonb |  | 49 | sim |
| registrar_tentativa_leitura_nome(1) | void |  | 5 | sim |
| registrar_tentativa_leitura_tr(1) | void |  | 5 | sim |
| remanejar_para_nao_participante(7) | jsonb |  | 109 | sim |
| remove_payment_cycle_document_atomic(1) | jsonb |  | 24 | sim |
| remover_emenda_do_pedido(2) | jsonb |  | 35 | sim |
| rename_ata_task_module_atomic(3) | jsonb |  | 28 | sim |
| rename_contract_task_module_atomic(3) | jsonb |  | 28 | sim |
| rename_role(2) | jsonb |  | 35 | sim |
| reservar_sincronizacao(4) | boolean |  | 36 | sim |
| resolver_aviso(3) | jsonb |  | 55 | sim |
| responder_pergunta_etapa_ata(2) | jsonb |  | 40 | sim |
| responder_pergunta_etapa_contrato(2) | jsonb |  | 40 | sim |
| restaurar_ata_do_contrato(2) | jsonb |  | 16 | sim |
| restaurar_empenho_do_contrato(2) | jsonb |  | 37 | sim |
| restore_contract_suggestion_atomic(2) | jsonb |  | 27 | sim |
| retirar_vinculo_a_conferir(3) | jsonb |  | 60 | sim |
| salvar_ajuste_previsao(11) | jsonb |  | 45 | sim |
| salvar_aspar_emenda(1) | void |  | 30 | sim |
| salvar_beneficiario_emenda(1) | jsonb |  | 109 | sim |
| salvar_dados_item_emenda(4) | jsonb |  | 37 | sim |
| salvar_detalhes_modelo(6) | jsonb |  | 40 | sim |
| salvar_detalhes_modelo_ata(5) | jsonb |  | 3 | sim |
| salvar_detalhes_modelo_contrato(5) | jsonb |  | 3 | sim |
| salvar_emenda_siop(1) | jsonb |  | 86 | sim |
| salvar_fisc_programa(5) | uuid |  | 37 | sim |
| salvar_kit_emenda(1) | jsonb |  | 94 | sim |
| salvar_limite_art75(3) | jsonb |  | 20 | sim |
| salvar_pedido_emenda(1) | jsonb |  | 117 | sim |
| salvar_prazo_emenda(4) | jsonb |  | 15 | sim |
| salvar_rascunho_ata_a_montar(3) | jsonb |  | 28 | sim |
| salvar_regra_tarefa_modelo(16) | jsonb |  | 89 | sim |
| salvar_regra_tarefa_modelo_ata(15) | jsonb |  | 4 | sim |
| salvar_regra_tarefa_modelo_contrato(15) | jsonb |  | 4 | sim |
| salvar_valor_oficio_pedido(3) | jsonb |  | 38 | sim |
| save_alert_settings_atomic(1) | jsonb |  | 54 | sim |
| save_allocations_atomic(3) | jsonb |  | 255 | sim |
| save_ata_manager_atomic(3) | jsonb |  | 45 | sim |
| save_ata_task_macrotask_atomic(3) | jsonb |  | 46 | sim |
| save_ata_task_template_atomic(4) | jsonb |  | 73 | sim |
| save_ata_task_template_macrotask_atomic(4) | jsonb |  | 63 | sim |
| save_ata_task_template_task_atomic(5) | jsonb |  | 71 | sim |
| save_contract_manager_atomic(5) | jsonb |  | 60 | sim |
| save_contract_task_macrotask_atomic(3) | jsonb |  | 46 | sim |
| save_contract_task_template_atomic(4) | jsonb |  | 73 | sim |
| save_contract_task_template_macrotask_atomic(4) | jsonb |  | 63 | sim |
| save_contract_task_template_task_atomic(5) | jsonb |  | 74 | sim |
| save_empenho_links_atomic(3) | jsonb |  | 235 | sim |
| save_empenho_soberano_atomic(1) | jsonb |  | 415 | sim |
| save_holiday_atomic(6) | jsonb |  | 57 | sim |
| save_internal_department_atomic(5) | jsonb |  | 127 | sim |
| senasp_das_unidades(2) | numeric |  | 10 |  |
| set_gestor_nivel(3) | jsonb |  | 53 | sim |
| set_instrument_complexity(4) | jsonb |  | 59 | sim |
| soma_de_dois_itens_fecha(5) | boolean |  | 30 |  |
| somar_dias_uteis(2) | date |  | 21 |  |
| start_ata_task_plan_atomic(1) | jsonb |  | 35 | sim |
| start_contract_task_plan_atomic(3) | jsonb |  | 40 | sim |
| sync_contract_empenhos_atomic(3) | jsonb |  | 235 | sim |
| sync_contract_item_quantity_atomic(4) | jsonb |  | 56 | sim |
| sync_contrato_faturas_atomic(3) | jsonb |  | 124 | sim |
| sync_item_senasp_quantity_atomic(2) | jsonb |  | 43 | sim |
| tarefas_abertas_por_instrumento(1) | TABLE(tipo text, chave text, abertas integer, vencidas integer) |  | 32 |  |
| tarefas_do_modulo_ata(1) | jsonb |  | 13 | sim |
| tarefas_do_modulo_contrato(1) | jsonb |  | 13 | sim |
| tarefas_do_pregao_ata(1) | TABLE(task_id text, ata_key text, numero_ata text) |  | 26 | sim |
| texto_para_data(1) | date |  | 10 |  |
| transferir_carteira_temporaria(8) | jsonb |  | 125 | sim |
| transferir_contratos_fiscal(3) | jsonb |  | 41 | sim |
| transferir_contratos_fiscal_temporaria(6) | jsonb |  | 57 | sim |
| trg_ata_carteira_padrao(0) | trigger | sim | 8 |  |
| trg_ata_manager_propaga_contratos(0) | trigger | sim | 30 | sim |
| trg_ata_reajustes_mes_do_termo(0) | trigger | sim | 18 | sim |
| trg_ata_valor_pelos_itens(0) | trigger | sim | 6 |  |
| trg_ata_vigencia_reprojetar(0) | trigger | sim | 14 | sim |
| trg_audit_log_capture(0) | trigger | sim | 33 | sim |
| trg_base_senasp_da_copia(0) | trigger | sim | 6 | sim |
| trg_contrato_empenhos_distribuicao(0) | trigger | sim | 6 | sim |
| trg_contrato_vigencia_reprojetar(0) | trigger | sim | 11 | sim |
| trg_divisao_auto_das_alocacoes(0) | trigger | sim | 11 | sim |
| trg_divisao_auto_do_vinculo(0) | trigger | sim | 11 | sim |
| trg_emendas_autor_para_avancar(0) | trigger | sim | 8 |  |
| trg_emendas_ccga_da_linha(0) | trigger | sim | 12 |  |
| trg_emendas_ccga_do_pedido(0) | trigger | sim | 16 | sim |
| trg_emendas_conferencia_preco(0) | trigger | sim | 30 | sim |
| trg_emendas_documentos_das_colunas(0) | trigger | sim | 6 | sim |
| trg_emendas_minuta_reajuste(0) | trigger | sim | 33 | sim |
| trg_emendas_numero_no_ano(0) | trigger | sim | 24 | sim |
| trg_emendas_pedido_liga_emenda(0) | trigger | sim | 16 | sim |
| trg_emendas_pedido_limpa_oficio_valor(0) | trigger | sim | 10 |  |
| trg_emendas_pedido_sem_emenda(0) | trigger | sim | 6 | sim |
| trg_emendas_prazo_linha(0) | trigger | sim | 22 | sim |
| trg_emendas_prazo_oficio(0) | trigger | sim | 16 | sim |
| trg_emendas_solicitacao_linhas(0) | trigger | sim | 12 | sim |
| trg_emendas_solicitacoes_das_atas(0) | trigger | sim | 6 | sim |
| trg_emendas_trava_alocacao(0) | trigger | sim | 10 | sim |
| trg_emendas_trava_linhas(0) | trigger | sim | 17 | sim |
| trg_emendas_trava_pedidos(0) | trigger | sim | 15 | sim |
| trg_feriados_reprojetar_planos(0) | trigger | sim | 23 | sim |
| trg_fisc_contrato_entregas(0) | trigger | sim | 18 | sim |
| trg_itens_ata_preco_apostilado(0) | trigger | sim | 16 | sim |
| trg_itens_ata_recalcula_valor_da_ata(0) | trigger | sim | 18 | sim |
| trg_itens_contrato_distribuicao(0) | trigger | sim | 10 | sim |
| trg_macrotask_limpar_modulo(0) | trigger | sim | 17 | sim |
| trg_prevent_empenho_eventos_mutation(0) | trigger | sim | 6 |  |
| trg_registrado_da_copia(0) | trigger | sim | 6 |  |
| trg_tarefa_ata_reprojetar(0) | trigger | sim | 22 | sim |
| trg_tarefa_contrato_reprojetar(0) | trigger | sim | 22 | sim |
| trg_tarefa_prazo_ajustado(0) | trigger | sim | 11 |  |
| trg_tarefa_quem_concluiu(0) | trigger | sim | 15 | sim |
| trg_tarefa_reaberta_bloqueia_fonte(0) | trigger | sim | 9 |  |
| trg_unidade_interna_sigla_permissoes(0) | trigger | sim | 18 | sim |
| trg_vinculo_grava_quem_vinculou(0) | trigger | sim | 8 | sim |
| trg_vinculo_herda_gestor_da_ata(0) | trigger | sim | 73 | sim |
| trg_vinculo_item_do_contrato_uma_ata(0) | trigger | sim | 37 | sim |
| trg_vinculo_limpa_descarte_da_ata(0) | trigger | sim | 7 | sim |
| trg_vinculo_limpa_sem_ata_desfeito(0) | trigger | sim | 6 | sim |
| trocar_beneficiario_entrega(4) | jsonb |  | 50 | sim |
| uasgs_para_cadastrar(1) | TABLE(codigo_uasg character varying) |  | 31 | sim |
| unidade_das_emendas(0) | character varying |  | 1 |  |
| unidades_internas_em_uso(0) | TABLE(sigla character varying, em_uso boolean) |  | 9 | sim |
| unlink_contract_from_item_atomic(1) | jsonb |  | 38 | sim |
| unlink_empenho_from_contract_atomic(1) | jsonb |  | 69 | sim |
| update_ata_task_atomic(8) | jsonb |  | 88 | sim |
| update_contract_task_atomic(8) | jsonb |  | 88 | sim |
| update_payment_cycle_info_atomic(4) | jsonb |  | 21 | sim |
| uso_unidade_interna(1) | jsonb |  | 13 | sim |
| usuario_ativo(0) | boolean |  | 11 | sim |
| valor_da_ata(2) | numeric |  | 10 |  |
| versao_adesoes(1) | text |  | 7 |  |
| versao_ata_assinada(1) | text |  | 13 |  |
| versao_divisao(2) | text |  | 11 |  |
| versao_edicao(1) | text |  | 1 |  |
| versao_edicao(1) | text |  | 1 |  |
| versao_nota_itens(1) | text |  | 12 |  |
| versao_quantitativos_item(1) | jsonb |  | 6 |  |
| vigencia_da_ata(1) | TABLE(inicio date, fim date) |  | 13 | sim |
| vigencia_do_contrato(1) | TABLE(inicio date, fim date) |  | 14 | sim |
| vincular_contratos_automaticamente(1) | jsonb |  | 8 | sim |
| vincular_empenho_aos_itens(4) | jsonb |  | 142 | sim |
| vincular_empenho_manual_ao_contrato(3) | jsonb |  | 84 | sim |
| vinculo_auto_digitos(1) | text |  | 3 |  |
| vinculo_auto_primeira_palavra(1) | text |  | 7 |  |
| voltar_etapa_entrega(2) | jsonb |  | 51 | sim |
| voltar_etapa_pedido(3) | jsonb |  | 77 | sim |
