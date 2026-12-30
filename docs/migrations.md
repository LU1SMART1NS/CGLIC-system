# Migrations do banco (Supabase)

Resumo de cada migration de `supabase/migrations/`: o que cria, muda ou apaga no banco. No fim estão os grupos por tema, os jobs do pg_cron e as tabelas que existem hoje.

O **Nº** é o número no fim do nome do arquivo (é como a equipe se refere: "migration 109"). A numeração tem repetições: 20 a 23 aparecem duas vezes, com datas diferentes (a segunda vez está marcada com "b"). Os arquivos 34 e 35 vêm antes do 33, e não existe a 79. A ordem real de aplicação é a do nome do arquivo.

Situação em 14/10/2026: 126 arquivos, de `20260917000001` a `20261014000124`.

## Lista completa

| Nº | Arquivo | O que faz |
|---|---|---|
| 1 | `20260917000001_canonical_schema.sql` | Esquema inicial: atas (`atas_registro_preco`), itens (`itens_ata`), unidades internas (`internal_departments`), processos SEI, alocações por unidade (`arp_allocations` + `item_allocation_state`) e as tabelas manuais de empenho e contrato. |
| 2 | `20260917000002_rbac_and_rls.sql` | `user_roles` e `has_role`; RLS em todas as tabelas; escrita restrita a gestor/admin. |
| 3 | `20260917000003_audit_triggers.sql` | `audit_logs` e o gatilho `trg_audit_log_capture` (inclusão, alteração e exclusão nas tabelas manuais). Só o admin lê. |
| 4 | `20260917000004_rpc_allocations.sql` | `save_allocations_atomic`: grava as alocações de um item de uma vez, com controle de versão. |
| 5 | `20260917000005_rpc_contracts.sql` | `save_manual_contrato_atomic`: contrato manual exige ao menos um empenho vinculado. |
| 6 | `20260917000006_backend_authority_hardening.sql` | Sem escrita direta em alocações e contratos manuais (só por função); versão esperada nas regravações. |
| 7 | `20260917000007_rpc_empenho_links.sql` | `item_empenho_link_state` e `save_empenho_links_atomic` (empenho ligado à alocação). |
| 8 | `20260917000008_manual_data_transactions.sql` | Funções atômicas e versão para empenhos manuais e suas quantidades. |
| 9 | `20260918000009_department_authority.sql` | Criar, excluir e fundir unidades internas. |
| 10 | `20260918000010_sei_authority.sql` | Gravar e excluir processos SEI. |
| 11 | `20260921000011_revoke_direct_write_sei_departments.sql` | Sem escrita direta em unidades internas e processos SEI. |
| 12 | `20260921000012_rpc_delete_manual_contrato.sql` | `delete_manual_contrato_atomic`. |
| 13 | `20260922000013_contract_management_schema.sql` | Gestor do contrato (`contract_managers`), modelos e plano de tarefas por contrato (`contract_task_*`). |
| 14 | `20260922000014_rpc_contract_management.sql` | `normalize_contract_key` (UASG-NÚMERO-ANO) e funções de gestor, modelos e planos. |
| 15 | `20260924000015_arp_item_contract_links.sql` | `arp_item_contract_links` (item da ata ↔ contrato) e funções de vincular/desvincular. |
| 16 | `20260924000016_canonical_empenhos_schema.sql` | `empenhos`, `arp_item_empenhos`, `contrato_empenhos` e `empenho_eventos_historico`. |
| 17 | `20260924000017_rpc_empenhos_atomic.sql` | Gravar a nota e ligá-la ao item e ao contrato. |
| 18 | `20260924000018_empenho_sync_and_views.sql` | Views: resumo das notas, série mensal, saldo detalhado do item (`v_arp_item_saldo_detalhado`), lastro do contrato. |
| 19 | `20260924000019_seed_standard_contract_task_templates.sql` | 8 modelos padrão de gestão contratual da Lei 14.133. |
| 20 | `20260925000020_rpc_get_system_users.sql` | `get_system_users` (usuários e situação do login). |
| 21 | `20260925000021_fix_arp_allocations_updated_at.sql` | Coluna `updated_at` em `arp_allocations`. |
| 22 | `20260925000022_fix_get_system_users_unassigned_fallback.sql` | Usuário sem perfil aparece como "sem perfil". |
| 23 | `20260925000023_rbac_foundation_phase1.sql` | Novo controle de acesso: `roles`, `permissions`, `role_permissions`, `role_domain_scopes`, `user_scope_assignments`, `user_roles.role_id`. |
| 24 | `20260925000024_rbac_authorization_engine.sql` | `has_permission` e `has_scope` (negam por padrão). |
| 25 | `20260925000025_migrate_save_allocations_atomic_to_permission_scope.sql` | Alocações exigem `allocations.manage` com escopo. |
| 26 | `20260925000026_migrate_save_empenho_links_atomic_to_permission_scope.sql` | O mesmo para `save_empenho_links_atomic`. |
| 27 | `20260925000027_migrate_department_rpcs_to_permission.sql` | Unidades internas exigem `departments.manage`. |
| 28 | `20260925000028_migrate_merge_department_allocations_to_permission_scope.sql` | Fusão de unidades exige `allocations.manage`. |
| 29 | `20260925000029_merge_department_allocations_origin_must_be_legacy.sql` | Fusão só a partir de nome antigo ou unidade inativa. |
| 30 | `20260925000030_create_gestor_saldo_role.sql` | Perfil `gestor_saldos`. |
| 31 | `20260925000031_get_system_users_expose_allocation_scope.sql` | Lista de usuários mostra o escopo de alocação. |
| 32 | `20260925000032_gestor_saldo_scope_global.sql` | Gestor de saldo vale para todas as atas. |
| 34 | `20260925000034_contract_task_templates_rpc_grants.sql` | Editar modelos de tarefas (etapas e tarefas). |
| 35 | `20260925000035_sync_arp_allocations_updated_at.sql` | Registra no repositório a coluna que já existia no banco (não muda nada). |
| 33 | `20260926000033_align_gestor_scope_to_contracts.sql` | `gestor` fica só com contratos; gestor de saldo ganha `departments.manage`. |
| 21b | `20260927000021_task_execution_mode.sql` | Modo de execução da tarefa (interna, externa, automática, confirmação). |
| 22b | `20260927000022_contract_payment_cycles.sql` | `contract_payment_cycles` (pagamento, antes guardado no navegador). |
| 23b | `20260927000023_identity_bridge_contract_tasks.sql` | Responsável da tarefa ligado ao usuário (`responsavel_user_id`). |
| 36 | `20260928000036_harden_get_system_users_execute.sql` | Visitante não logado não chama `get_system_users`. |
| 37 | `20260928000037_identity_bridge_contract_managers.sql` | Gestor do contrato ligado ao usuário (`gestor_user_id`). |
| 38 | `20260929000038_ata_managers_schema.sql` | `ata_managers` (gestor por ata). |
| 39 | `20260930000039_ata_management_schema.sql` | Modelos e plano de tarefas por ata (`ata_task_*`). |
| 40 | `20260930000040_rpc_ata_management.sql` | Funções dos modelos e planos de ata. |
| 41 | `20260930000041_drop_unused_sei_write_rpcs.sql` | Apaga as funções de gravar SEI; a tabela fica só para leitura. |
| 42 | `20261001000042_contract_task_plan_crud.sql` | Plano do contrato editável (etapas e tarefas). |
| 43 | `20261001000043_ata_task_plan_crud.sql` | O mesmo para o plano da ata. |
| 44 | `20261001000044_task_plan_modules.sql` | Cada modelo aplicado vira um módulo do plano. |
| 45 | `20261001000045_rename_payment_macro_recepcao.sql` | Etapa 1 do pagamento: "Recepção do Atesto". |
| 46 | `20261002000046_reminder_dismissals.sql` | `reminder_dismissals` (lembrete dispensado). |
| 47 | `20261002000047_security_advisor_hardening.sql` | Funções que gravam fora do alcance de não logados; `search_path` fixo. |
| 48 | `20261002000048_arp_item_contract_dismissals.sql` | `arp_item_contract_dismissals` ("este contrato não é deste item"). |
| 49 | `20261002000049_link_contract_to_items_atomic.sql` | Vincula um contrato a vários itens de uma vez. |
| 50 | `20261002000050_arp_item_contract_links_sem_quantidade.sql` | Vínculo item ↔ contrato sem quantidade digitada (vem da API). |
| 51 | `20261002000051_empenho_item_quantidade_fonte.sql` | Empenho do item vem do contrato vinculado, com a origem da quantidade. |
| 52 | `20261002000052_item_saldo_oficial_empenhos.sql` | `arp_item_saldo_oficial` (empenhado segundo o Compras.gov.br). |
| 53 | `20261002000053_empenhos_so_contrato_fora_saldo_oficial.sql` | Acerto: empenho que só o contrato conhece fica fora do saldo oficial. |
| 54 | `20261002000054_saldo_item_por_quantidade_contratada.sql` | Consumo do item = quantidade contratada nos contratos vinculados. |
| 55 | `20261002000055_gestor_vincula_empenho_unidade.sql` | Permissão `allocations.link_empenho` (nota → unidade interna). |
| 56 | `20261002000056_quantitativo_senasp_item.sql` | `itens_ata.quantidade_senasp`; saldo sobre a cota da SENASP. |
| 57 | `20261002000057_alert_settings.sql` | `alert_settings` (regras de alerta; só o admin grava). |
| 58 | `20261002000058_ciclo_pagamento_tres_marcos.sql` | Marcos do ciclo de pagamento com data e prazos; documentos e eventos do ciclo. |
| 59 | `20261002000059_holidays.sql` | `holidays` (feriados). |
| 60 | `20261002000060_recria_modelo_acompanhamento_pagamento.sql` | Recria o modelo de acompanhamento de pagamento. |
| 61 | `20261002000061_justificativa_prazo_so_alem_do_padrao.sql` | Justificativa só quando o prazo passa do padrão. |
| 62 | `20261002000062_excluir_ciclo_pagamento.sql` | Excluir ciclo de pagamento (só admin). |
| 63 | `20261002000063_pagamentos_sem_checklist.sql` | Pagamento só com os marcos; regularidade fiscal na conferência. |
| 64 | `20261003000064_task_plan_module_nome.sql` | Nome próprio do módulo do plano. |
| 65 | `20261004000065_leitura_somente_autenticados.sql` | Toda leitura só para usuário logado. |
| 66 | `20261005000066_ajuste_complexidade_instrumento.sql` | `instrument_complexity_overrides` (complexidade ajustada pelo coordenador). |
| 67 | `20261005000067_fk_usuarios_set_null.sql` | Excluir usuário não é bloqueado; referências ficam vazias, nome em texto mantido. |
| 68 | `20261005000068_renomear_perfil.sql` | `rename_role` (nome de exibição dos perfis). |
| 69 | `20261005000069_atribuicao_so_coordenador_e_contrato_sem_ata.sql` | Só o coordenador atribui gestor; contrato herda o gestor da ata; `contract_sem_ata_confirmacoes`. |
| 70 | `20261005000070_vinculo_ata_assume_gestor_e_avisos.sql` | Ata sem gestor assume o do contrato; `distribuicao_avisos`. |
| 71 | `20261005000071_descarte_ata_do_contrato.sql` | `contract_ata_descartes` ("esta ata não é a deste contrato"). |
| 72 | `20261006000072_contratos_oficiais.sql` | `contratos_oficiais` e `sincronizacao_fontes` (controle e trava da sincronização). |
| 73 | `20261006000073_itens_ata_fornecedor_identificador_longo.sql` | Coluna do fornecedor cabe identificador estrangeiro. |
| 74 | `20261006000074_advisor_gatilhos_e_indices_fk.sql` | Funções de gatilho fora do alcance de não logados; índices em 16 chaves estrangeiras. |
| 75 | `20261006000075_advisor_policies_rls.sql` | Políticas repetidas da RLS arrumadas por desempenho. |
| 76 | `20261006000076_sincronizacao_acesso_do_servidor.sql` | `eh_service_role`; funções de sincronização aceitam o servidor. |
| 77 | `20261006000077_agendamento_da_sincronizacao.sql` | pg_cron e pg_net; `disparar_sincronizacao` (endereço e segredo no Vault); primeiros jobs. |
| 78 | `20261006000078_itens_dos_contratos.sql` | `itens_contrato`, `itens_contrato_leituras` e `gravar_itens_contratos`. |
| 80 | `20261006000080_situacao_sincronizacao_empenhos_contrato.sql` | `contrato_empenhos_sincronizacao` (última leitura de empenhos de cada contrato). |
| 81 | `20261006000081_ciclo_de_vida_vinculo_empenho_contrato.sql` | `sync_contract_empenhos_atomic` (lista vazia da fonte não remove nada). |
| 82 | `20261006000082_empenhos_no_servidor.sql` | Funções de empenho aceitam o servidor; jobs de empenhos. |
| 83 | `20261006000083_faturas_e_ordens_bancarias.sql` | Faturas (`contrato_faturas`, `fatura_empenhos`…) e ordens bancárias (`ordens_bancarias`, `np_consultas`); jobs. |
| 84 | `20261006000084_atas_e_itens_so_o_servidor_grava.sql` | Só o servidor grava atas e itens. |
| 85 | `20261006000085_vinculo_hibrido_empenho_contrato.sql` | Vínculo nota ↔ contrato com origem (fonte ou manual); `contrato_empenho_descartes`. |
| 86 | `20261007000086_contrato_em_varias_atas.sql` | Contrato em várias atas da mesma compra (cada item em uma ata só). |
| 87 | `20261007000087_ciclo_pagamento_portaria50.sql` | Ciclo de pagamento na Portaria 50/2025 e IN 77/2022; conciliação automática dos ciclos (cron). |
| 88 | `20261007000088_ciclo_escolher_fatura.sql` | `ligar_faturas_ciclo`; `limites_lei_14133_art75`. |
| 89 | `20261007000089_expectativa_pagamento_contrato.sql` | Como cada contrato é pago (mensal, por entrega, eventual). |
| 90 | `20261007000090_previsao_mensal_pagamentos.sql` | Previsão mensal de pagamentos e prazos de emendas. |
| 91 | `20261007000091_copia_unidades_dos_itens.sql` | `itens_ata_unidades_copia` (última lista válida dos órgãos de cada item). |
| 92 | `20261007000092_copia_adesoes_dos_itens.sql` | A cópia guarda também as adesões. |
| 93 | `20261007000093_copia_detalhes_dos_contratos.sql` | `contratos_detalhes_copia` (histórico, responsáveis e garantias). |
| 94 | `20261008000094_distribuicao_empenho_itens_contrato.sql` | Nota dividida pelos itens do contrato; automática em contrato de um item; views de execução. |
| 95 | `20261008000095_vinculo_automatico_ata_contrato.sql` | Vínculo automático ata ↔ contrato (compra + fornecedor + item); job de hora em hora. |
| 96 | `20261008000096_processo_da_compra_nas_atas.sql` | Processo da compra nas atas (PNCP). |
| 97 | `20261008000097_get_system_users_perfil_por_role_id.sql` | Lista de usuários lê o perfil de `role_id`. |
| 98 | `20261008000098_unidade_interna_so_gestor_coordenador.sql` | Só gestor e coordenador ligam a nota à unidade interna. |
| 99 | `20261008000099_apagar_copia_antiga_empenho_item.sql` | Apaga `arp_item_empenhos` (cópia fechada em `arp_item_empenhos_descartada`) e `arp_item_saldo_oficial`. |
| 100 | `20261008000100_prever_vinculos_automaticos_rapido.sql` | `prever_vinculos_automaticos` de ~20 s para menos de 1 s. |
| 101 | `20261008000101_avisos_resolvidos.sql` | `avisos_resolvidos` (com justificativa); apaga `reminder_dismissals`. |
| 102 | `20261008000102_base_senasp_acompanha_copia_orgaos.sql` | Cota SENASP recalculada quando a lista de órgãos muda. |
| 103 | `20261009000103_contratado_por_unidade_interna.sql` | Quantidade contratada ajustável com justificativa; divisão do contratado entre as unidades. |
| 104 | `20261009000104_quantidade_informada_nota_item.sql` | Gestor informa a quantidade da nota em cada item. |
| 105 | `20261009000105_atas_em_que_a_senasp_participa.sql` | Atas de outros órgãos em que a SENASP participa ou aderiu; jobs. |
| 106 | `20261009000106_atas_de_outros_orgaos_na_carteira.sql` | Essas atas na carteira; chave de gestão número-UASG. |
| 107 | `20261009000107_fornecedor_da_ata_pelo_pncp.sql` | `atas_fornecedor_pncp`: coordenador indica o fornecedor da ata só no PNCP. |
| 108 | `20261009000108_unidade_interna_em_uso_so_desativa.sql` | Unidade em uso só se desativa. |
| 109 | `20261013000109_quantitativos_ata_assinada.sql` | Ata assinada por órgão (nº SEI), histórico do registrado, remanejamentos, cota própria, contratos dos participantes; jobs. |
| 110 | `20261013000110_divisao_automatica_segura.sql` | Divisão automática só com uma unidade e quantidade que cabe no alocado. |
| 111 | `20261013000111_cadastro_uasgs.sql` | `uasgs_cadastro` (nome, cidade e UF das UASGs); job. |
| 112 | `20261013000112_vinculo_automatico_protege_trabalho_do_gestor.sql` | Cron marca para conferir em vez de apagar vínculo com trabalho do gestor. |
| 113 | `20261013000113_sincronizacao_protege_notas_e_faturas.sql` | Nota com trabalho do gestor e fatura em ciclo ficam a conferir. |
| 114 | `20261013000114_quantitativos_participante_e_adesao.sql` | Ata assinada em ata de outro órgão (só SENASP); `adesao_quantidade_informada`. |
| 115 | `20261013000115_vinculo_guarda_quem_vinculou.sql` | Vínculo guarda o nome de quem vinculou. |
| 116 | `20261013000116_alocacao_sem_ata_assinada.sql` | Colunas para os avisos de alocação sem ata assinada (sem bloqueio). |
| 117 | `20261013000117_empenhos_citados_fora_do_contrato.sql` | Notas citadas por fatura fora do contrato; "vou corrigir no Contratos.gov.br"; desliga o vínculo de nota à mão. |
| 118 | `20261013000118_vinculo_empenho_item_pelo_valor.sql` | Nota ao item pelo valor (origem VALOR). |
| 119 | `20261014000119_ob_paga_pela_outra_ug.sql` | `ob_cita_fatura`: OB da outra UG vale se cita a fatura. |
| 120 | `20261014000120_ob_cita_fatura_zeros.sql` | Citação aceita zeros à esquerda. |
| 121 | `20261014000121_itens_da_nota_siafi.sql` | Itens da nota pelo Portal da Transparência (origem SIAFI); jobs. |
| 122 | `20261014000122_resumo_faturas_sem_np.sql` | Resumo separa liquidadas sem NP. |
| 123 | `20261014000123_pagamento_a_conferir.sql` | `fatura_pagamento`: OB só confirma se citar a fatura ou pagar o fornecedor certo; job de recálculo. |
| 124 | `20261014000124_perfil_canonico_e_usuario_desativado.sql` | `has_role` lê `role_id`; `usuario_ativo`; usuário desativado perde o acesso na hora. |
| 134 | `20261014000134_cron_mais_leve.sql` | Cron mais leve: quatro jobs passam a uma vez por hora, nenhum minuto com dois jobs; `rotinas_controle` e `recalcular_pagamento_faturas()` sai cedo quando nada mudou. |
| 155 | `20261023000155_emendas_cadastros.sql` | Emendas, entrega 1: perfil `gestor_emendas`, autores (Câmara, Senado, bancadas), beneficiários pelo CNPJ, kits e itens alocados à CAEP; leitura semanal dos autores. |
| 156 | `20261023000156_autores_emendas_em_sao_paulo.sql` | A leitura semanal dos autores chama a função na região de São Paulo (`x-region: sa-east-1`): a Câmara recusa conexão de fora do Brasil. |
| 157 | `20261023000157_emendas_pedidos.sql` | Emendas, entrega 2: pedidos dos parlamentares com etapas (reserva → minuta → ofício → conferência SIOP → autorização → empenho), linhas de item ou kit com beneficiário, trava de saldo adiada nos dois lados (pedido ≤ alocado à CAEP; alocação da CAEP ≥ reservado). |
| 158 | `20261023000158_reajuste_das_atas.sql` | Reajuste dos preços registrados (ON AGU 100/2025): índices mensais (IPCA oficial e Focus), base por ata (Termo de Conformidade informado pelo gestor, mês pelo apostilamento ou data do edital como sugestão), reajustes publicados no PNCP ou informados, preço homologado do item; conta dos ciclos (`reajuste_ciclos_ata`) e dos itens (`reajuste_itens_ata`), resumo `v_ata_reajuste_resumo`; RPCs `informar_termo_conformidade`, `informar_reajuste_ata` e `gravar_reajuste_fontes` (só servidor). Reajuste vale na assinatura, se o aniversário já passou, ou na prorrogação. |
| 159 | `20261023000159_reajuste_atas_leitura_servidor.sql` | Reajuste das atas, leitura pelo servidor (recurso `reajuste_atas`): documentos da ata no PNCP já lidos, fila `atas_para_reajuste` (só servidor), `gravar_reajuste_fontes` com documentos lidos, preço homologado completo e mês/SEI do Termo de Conformidade deduzidos do primeiro reajuste publicado; o mesmo reajuste em dois documentos conta uma vez (gravação e `reajuste_ciclos_ata`); agendamento de 3 em 3 horas no minuto 44. |
| 160 | `20261023000160_emendas_carga_planilhas.sql` | Emendas, carga das planilhas da CAEP: a linha do pedido guarda o nome do beneficiário (até o cadastro com CNPJ), o documento SEI do empenho (a nota é achada pelo contrato ou pelo Portal), o número do contrato, o que conferir entre as planilhas e de onde veio. Só acrescenta colunas. Aplicada em 23/10/2026 junto com a carga (143 pedidos, 2.569 linhas). |
| 161 | `20261023000161_reajuste_edital_pesado.sql` | Reajuste das atas: a leitura de um edital pesado não trava a fila. `edital_tentativas` por ata (o servidor soma antes de ler o edital); `atas_para_reajuste` devolve as tentativas e põe essas atas por último; depois de 2 tentativas o edital fica "a conferir". Motivo: a primeira leitura em produção (23/10/2026) foi derrubada no edital da compra 275/2026. |
| 162 | `20261023000162_emendas_prazo_indicacao.sql` | Emendas, prazo para receber indicação: o contrato precisa ser assinado antes do fim da ata, então a menos de 35 dias do fim (ajustável em Regras de Alertas, `emendas.corteIndicacaoAntesDias`) o banco recusa nova reserva, troca ou aumento de item e o registro do ofício com itens da ata. Diminuir, tirar linha e cancelar continuam livres; a carga feita pelo servidor não passa pela trava. O aviso de 60 dias (`emendas.avisoIndicacaoAntesDias`) fica só nas telas. |
| 163 | `20261023000163_emendas_reserva_para_orgao.sql` | Emendas, reserva para um órgão: a CAEP também separa itens a pedido do beneficiário final antes de haver parlamentar. `emenda_pedidos.autor_id` aceita vazio só em Reservado (ou Cancelado); `salvar_pedido_emenda` aceita `para_orgao` (toda linha com beneficiário) e indica o autor depois, uma vez só; gatilho com mensagem clara ao tentar a minuta ou o ofício sem autor. |
| 164 | `20261023000164_emendas_notas_e_execucao.sql` | Emendas, entrega 4: acha a nota de empenho de cada linha empenhada pelo plano interno da nota, que traz a emenda (regras: contrato da linha, contrato que tem o item, autor no código do PI; só notas do ano do pedido; mais de uma possível = sem nota). Tabela `emenda_linha_notas` com a nota ou o motivo, os valores da nota (empenhado, liquidado, pago) e a próxima entrega prevista do contrato; `emendas_ligar_notas()` refaz tudo no cron às :58 (1,6 s). Primeira ligação: 1.406 de 2.134 linhas. |
| 165 | `20261023000165_emendas_quadro_gabinete.sql` | Emendas, quadro da reserva para o gabinete (formato do Anexo da CAEP, para copiar no SEI e no WhatsApp): `emenda_beneficiarios.orgao` (lista fixa, coluna ÓRGÃO) gravado por `salvar_beneficiario_emenda`; tabela `emenda_itens_dados` (nome curto e GND do item, RPC `salvar_dados_item_emenda` com versão) e as colunas `nome_curto`, `gnd` e `dados_versao` no fim de `v_emendas_itens_caep`; `emendas_precos_previstos()` dá o preço de hoje e o previsto pelo reajuste da ata (projetado, devido ou de hoje, com o motivo). Só acrescenta. |
| 177 | `20261024000177_emendas_documentos_sei.sql` | Emendas, todos os documentos SEI de cada etapa: tabela `emenda_pedido_documentos_sei` (ofício, autorização de DDO e NE com a assinatura da DGFNSP, envio à CGOFI, notas de empenho, despachos à CCGA; origem SEI ou SISTEMA), gatilho que copia para ela os documentos gravados nas colunas do pedido, autorização que cobre cada linha, regra SEI na ligação das notas (vale a nota cujo documento está no pedido; número repetido nas UGs 200330 e 200331 resolvido pelo plano interno) e saída da coluna `emenda_pedido_linhas.nota_empenho` (vazia). |
| 178 | `20261024000178_emendas_solicitacao_por_ata.sql` | Emendas, uma solicitação de autorização de empenho para cada ata do pedido: `emenda_pedido_documentos_sei.ata_key` (uma por ata no pedido; carga pelas linhas e saída de `emenda_pedido_linhas.autorizacao_documento_sei`), `emendas_atas_do_pedido()` (itens e kits), gatilho que liga sozinho a solicitação do pedido de uma ata e assina as solicitações sem data ao registrar a autorização, RPC `informar_solicitacao_da_ata` (número, ata e dia da assinatura; troca a da ata, recusa número de outra ata) e `fornecedor` no fim de `v_emendas_itens_caep`. |
| 179 | `20261024000179_emendas_solicitacao_por_rodada.sql` | Emendas, a ata aceita mais de uma solicitação de autorização de empenho (uma por rodada): sai a trava de uma por ata (`ux_emenda_pedido_documentos_sei_ata`) e `informar_solicitacao_da_ata` ganha `p_substitui` (troca só aquela solicitação; sem ele, entra a mais na ata). |
| 181 | `20261024000181_emendas_sem_textos_da_planilha.sql` | Emendas, saem os textos fixos da carga das planilhas da CAEP: colunas `emenda_pedido_linhas.a_conferir` e `planilha_ref` apagadas e a observação da carga limpa nos 144 pedidos importados (os pedidos foram conferidos com as autorizações do SEI em 24/10/2026). Cópia em `supabase/limpezas/copia-20261024-emendas-textos-planilha.json`. |
| 182 | `20261024000182_notas_das_emendas_no_portal.sql` | Leitura das notas no Portal da Transparência (SIAFI): `notas_para_ler_no_siafi` passa a incluir as notas das emendas parlamentares (ligadas às linhas dos pedidos ou citadas nos despachos de empenho do SEI), em qualquer contrato, para conferir os pedidos com o empenho de fato. Gravação e Edge Function iguais. |
| 183 | `20261025000183_emendas_nota_sei_da_emenda.sql` | Emendas, a nota citada no SEI só liga à linha do pedido quando o plano interno é da emenda (número da emenda ou código do autor). Antes, faltando a nota da 200330, a regra pegava a de mesmo número da 200331 (outra despesa): 41 linhas em 16 pedidos em 25/10/2026. |
| 187 | `20261025000187_emendas_empenho_x_pedido.sql` | Emendas, empenhado × pedido: view `v_emendas_empenho_x_pedido` compara, por emenda e item, as linhas dos pedidos já empenhados com as notas da emenda lidas no Portal (A_MAIS, A_MENOS, A_CONFERIR, IGUAL, SEM_NOTA). Avisos "Empenhado a mais/a menos" no Início e em Pedidos; `avisos_resolvidos` ganha o tipo EMPENHO, resolvido pelo gestor de emendas ou pelo coordenador (`resolver_aviso`/`reexibir_aviso`). |
| 238 | `20261028000238_atas_a_montar.sql` | Atas a montar, entrega 1 (leitura pelo servidor, recurso `atas_a_montar`): `atas_a_montar_compras` (pregões de registro de preços homologados no PNCP: itens com resultado e leitura da minuta da ata do edital — descrição, CATMAT, gerenciador e participantes; só o servidor grava por `gravar_ata_a_montar_compra`), `atas_a_montar_rascunhos` (o que o gestor preenche, por `salvar_rascunho_ata_a_montar`, gestor e coordenador), view `v_atas_a_montar` (um fornecedor vencedor por linha, some quando a ata chega ao banco), fila `atas_a_montar_para_ler` (só servidor); agendamento de 2 em 2 horas no minuto 52. |
| 240 | `20261029000240_divisao_da_ata_montada.sql` | Atas a montar, entrega 3 (D5): view `v_divisao_da_ata_montada` — a divisão do gerenciador entre as unidades internas planejada no Quadro 2 da montagem, por item da ata já publicada (ligada pela compra, pelo fornecedor e pelo número do item). Só sugestão: a janela "Alocação do item" oferece "Usar esta divisão" em item sem alocação e a gravação continua pelo `save_allocations_atomic`. |
| 252 | `20261103000252_emendas_painel_siop.sql` | Emendas registradas sozinhas pelo Painel do Orçamento Federal do SIOP (recurso `emendas_siop_painel`, só o órgão 30000 - MJSP): `siop_painel_emendas` (foto a partir de 2026, uma linha por emenda × ação × GND × modalidade), `emenda_autor_codigos` (código do autor no SIOP → parlamentar ou bancada; as 27 bancadas da 155 não tinham código), `emendas_siop.origem` (CAEP ou PAINEL), views `v_emendas_do_painel` e `v_emendas_painel_sem_parlamentar`, `gravar_emendas_siop_painel` (só servidor, uma transação: troca a foto, aprende os códigos, registra a emenda nova de compra direta 21BM/90 com valor > 0 e, sem pedido, acompanha valor e GND do painel), `disparar_sincronizacao` com `x-region: sa-east-1`; agendamento diário às 13:22 UTC. |
| 333 | `20261210000333_pca_perfil_e_carga_do_csv.sql` | PCA, entrega 1: perfil `gestor_pca` (Gestor de PCA) e permissões `pca.view` (coordenador, gestor de PCA e consulta) e `pca.manage` (coordenador e gestor de PCA); tabelas `pca_cargas`, `pca_contratacoes`, `pca_itens` (chave UASG + ano do PCA + DFD + classificação + nº do item: no PGC a numeração recomeça entre material e serviço, e o mesmo DFD pode estar em dois PCAs) e `pca_alteracoes` (o que cada carga incluiu e excluiu, com a linha inteira, e alterou, campo a campo); `pca_areas` (de-para da área do PGC para a unidade interna, FK em `internal_departments.sigla`; a unidade ligada fica em uso em `uso_unidade_interna`/`unidades_internas_em_uso`); RPCs `importar_carga_pca` (prévia sem gravar ou gravação; cada carga substitui o PCA da UASG naquele ano) e `definir_area_pca`; views `v_pca_itens`, `v_pca_dfds` e `v_pca_areas`. Só leitura direta pelas telas; a escrita é só pelas RPCs. Teste: `supabase/tests/pca_regression.sql`. |
| 334 | `20261210000334_codigo_do_item_da_ata.sql` | `itens_ata.codigo_item` (CATMAT/CATSER) e `tipo_item` (Material/Serviço), gravados pela sincronização das atas com o que o Compras.gov.br publica; o PNCP não traz o código e, pelo gatilho `trg_itens_ata_mantem_codigo`, a leitura por ele não apaga o já gravado. Índice (tipo, código) para a Q8 do PCA. Antes, a leitura do banco punha o número do item no lugar do código. |
| 340 | `20261214000340_pca_planejamento_das_contratacoes.sql` | PCA, entrega 3: `pca_contratacao_planejamento` (complexidade ALTA/MEDIA/BAIXA, prazo para a área mandar o ETP e o TR à CGLIC e observação de cada contratação do PCA, por UASG + número; sem chave estrangeira, para a carga do CSV não apagar), leitura por `pca.view`, auditoria; RPC `gravar_planejamento_pca` (em lote, até 500; os três campos vazios apagam; a contratação tem de estar num PCA carregado da UASG) por `pca.manage`. As sugestões e os avisos são calculados na tela. Teste: `supabase/tests/pca_planejamento_regression.sql`. |
| 341 | `20261214000341_pca_publicado.sql` | PCA, entrega 4: o PCA publicado nos dados abertos, lido pelo servidor (recurso `pca_publicado` da `sincronizar-fontes`, uma vez por dia às 03:17; dois CNPJs, o do Ministério e o da SENASP). `pca_publicado` (item por órgão, ano, UASG e número do item no PNCP; `ausente_desde` em vez de apagar), `pca_publicado_alteracoes` (incluído e alterado, com antes e depois; a primeira leitura é a base) e `pca_publicado_leituras`; leitura por `pca.view`. `gravar_pca_publicado` só pelo servidor (service_role; leitura vazia não marca ausência); `pedir_leitura_pca_publicado` por `pca.manage`. Teste: `supabase/tests/pca_publicado_regression.sql`. |
| 342 | `20261214000342_pca_publicado_update_com_where.sql` | Correção da 341: chamadas pela API passam pelo `pg_safeupdate`, que recusa UPDATE sem WHERE; o arredondamento da tabela temporária em `gravar_pca_publicado` ganhou `WHERE TRUE`. A primeira leitura em produção (14/12/2026) falhou em todas as fontes por isso. |
| 343 | `20261214000343_pca_execucao.sql` | PCA, entrega 5: execução. `pca_contratacao_execucao` (situação ajustada pela gestora, com motivo; sem linha vale a calculada pela fase do PGC e pelas datas) e `pca_contratacao_vinculos` + `v_pca_contratacao_vinculos` (ata ou contrato que executou a contratação, ligado à mão: os dados públicos não trazem a ligação). RPCs `ajustar_execucao_pca`, `vincular_contratacao_pca`, `desvincular_contratacao_pca` (pca.manage); leitura por `pca.view`. Teste: `supabase/tests/pca_execucao_regression.sql`. |
| 347 | `20261214000347_pca_compras_da_uasg.sql` | PCA, entrega 6b: contratação fora do PCA (Q11). `pca_compras` (compras da Lei 14.133 publicadas pelas UASGs da CGLIC, lidas pelo servidor no recurso `pca_compras` da `sincronizar-fontes`, uma vez por dia às 03:27; a excluída na fonte fica marcada, não se apaga) e `pca_compra_vinculos` (a gestora liga a compra a uma contratação do PCA, ou a marca como fora do PCA com justificativa de 5 a 1.000 caracteres). `gravar_pca_compras` só pelo servidor (service_role); `ligar_compra_pca` e `pedir_leitura_pca_compras` por `pca.manage`; leitura por `pca.view`. Teste: `supabase/tests/pca_compras_regression.sql`. |
| 348 | `20261214000348_pca_preco_de_referencia.sql` | PCA, entrega 6c: valor fora da referência (Q10). `pca_precos_referencia` (por PCA, classificação e código do item: mediana, mínimo, máximo e número de UASGs no PCA de outros órgãos, pela consulta 2 do PGC) e `pca_precos_classes` (quando cada classe foi lida). `classes_para_precos_pca` (fila: classes dos itens com código da CGLIC, nunca lidas ou lidas há mais de 7 dias, com os códigos) e `gravar_pca_precos` (troca os preços da classe) só pelo servidor (service_role, recurso `pca_precos` a cada 2 horas); leitura por `pca.view`. Teste: `supabase/tests/pca_precos_regression.sql`. |
| 339 | `20261211000339_pca_atas_e_contratos_no_ano.sql` | PCA, entrega 2b: `itens_contrato.codigo_item` (CATMAT/CATSER, lido do Compras.gov.br; a sincronização junta com a leitura do Contratos.gov.br pelo número e tipo do item) e índice (tipo, código); `gravar_itens_contratos` (a da migration 78) grava o código e, quando a leitura vem sem ele, mantém o já gravado para o mesmo número e tipo; `v_pca_itens_com_ata` passa a contar a ata vigente em algum dia do ano do PCA (antes, vigente hoje); view nova `v_pca_itens_com_contrato` (item do PCA com contrato vigente no ano do PCA, de qualquer UASG, pelo tipo + código). |
| 338 | `20261210000338_pca_triagem_e_devolucao.sql` | PCA, entrega 2: `pca_devolucoes` (devolução feita no PGC e registrada aqui: data, prazo de reenvio, despacho e achados) e a view `v_pca_devolucoes` (o reenvio é a primeira carga, depois do registro, que mudou item do DFD); RPCs `registrar_devolucao_pca` e `desfazer_devolucao_pca` (só sem reenvio), ambas por `pca.manage`; `avisos_resolvidos` ganha o tipo PCA (achado aceito com motivo), resolvido e reexibido por `pca.manage` em `resolver_aviso`/`reexibir_aviso`; view `v_pca_itens_com_ata` (Q8: item do PCA com ata vigente da SENASP com saldo, pelo código ou pelo PDM). Os achados são calculados na tela. Teste: `supabase/tests/pca_triagem_regression.sql`. |
| 361 | `20261228000361_unidades_internas_tipo_e_superior.sql` | Unidades internas com `tipo` (Diretoria ou Gabinete, Coordenação-Geral, Coordenação) e `superior_id`. `save_internal_department_atomic` grava e confere o organograma (sem `p_tipo`, fica como está); unidade com outras ativas ligadas a ela não se desativa, e com qualquer uma ligada não se exclui. As antigas cujo nome começa com Diretoria ou Gabinete são classificadas; as outras ficam "A classificar". O Gestor de PCA recebe `departments.manage`. |
| 362 | `20261228000362_demandante_e_pontos_focais.sql` | Perfil `demandante` (pessoa da Coordenação) e tabela `demandas_vinculos` (Coordenação de cada Demandante; ponto focal titular e substituto de cada Diretoria), gravada só pelo admin com `definir_coordenacao_do_demandante` e `definir_ponto_focal`; leitura por `demandas_vinculos_lista` (`pca.manage`) e `meus_vinculos_demandas`. `usuario_ativo()` passa a ser falso para quem só é Demandante, o que fecha a ele tabelas, `has_role` e `has_permission`; o que é da coleta usa `conta_ativa()`. A política "Somente usuario ativo" entra nas tabelas que estavam sem ela; três views e sete funções de leitura que não conferiam perfil passam a usar `so_demandante()` (o corpo antigo das funções fica em `<nome>_interna`: **mudança futura no cálculo recria a `_interna`**, e recriar a view exige manter a conferência). Unidade com pessoa ligada conta como em uso e não muda de tipo. Exige publicar `invite-user` e `manage-user` depois dela e antes das telas |
| 363 | `20261229000363_coleta_de_demandas.sql` | Coleta de demandas gravada: `demandas_ciclos` (período da coleta e numeração de cada PCA), `demandas`, `demandas_itens`, `demandas_pedidos` e `demandas_historico` (quem fez e quando). O navegador não acessa as tabelas: lê por `demandas_da_coleta` e `demandas_historico_de` e grava por `criar_demanda`, `salvar_demanda` (com versão, para um colega não gravar por cima do outro), `incluir_item_demanda`, `alterar_item_demanda`, `remover_item_demanda`, `pedir_area_demanda`, `enviar_demanda`, `excluir_demanda`, `analisar_demanda` (ponto focal), `decidir_pedido_demanda` e `definir_periodo_da_coleta` (`pca.manage`). Unidade com demanda conta como em uso e não muda de tipo. |
| 364 | `20261230000364_tabela_de_finalidades.sql` | Tabela de finalidades da coleta: `demandas_instituicoes`, `demandas_finalidades`, `demandas_catalogo`, `demandas_finalidades_itens` e `demandas_finalidades_instituicoes`. O navegador não acessa as tabelas: lê por `finalidades_da_coleta` (a Coordenação só recebe as confirmadas) e só `pca.manage` grava, pelas funções. Carga inicial toda "a revisar", só com as tabelas vazias. |
| 365 | `20261230000365_requisitante_na_coleta.sql` | Só textos: o ponto focal da Diretoria passa a se chamar Requisitante nas mensagens e no histórico de `enviar_demanda`, `analisar_demanda` e `definir_ponto_focal`, e no histórico já gravado. Nomes de funções e papéis não mudam. Depende da 362 e da 363. |
| 366 | `20261231000366_unidade_requisitante.sql` | Unidade requisitante: `internal_departments.requisitante` (as Diretorias começam marcadas; `save_internal_department_atomic` ganha `p_requisitante`). `demandas_vinculos` passa a ter uma unidade por pessoa, sem papel, com qualquer perfil; `definir_unidade_na_coleta` (só admin) substitui `definir_coordenacao_do_demandante` e `definir_ponto_focal`. A demanda vai para a requisitante mais próxima, a própria unidade inclusive (`demandas_requisitante_de`, no lugar de `demandas_diretoria_de`; a coluna `diretoria_id` guarda essa unidade). Gatilho `trg_unidade_requisitante` impede deixar pessoa sem requisitante ou desmarcar unidade que já recebeu demanda; o tipo da unidade volta a poder mudar. **Publicar junto com as telas**: as anteriores usam as funções que saem. Teste: `supabase/tests/unidade_requisitante_regression.sql`. |
| 367 | `20261231000367_dfds_da_coleta.sql` | DFDs da coleta: `demandas_dfds` e `demandas_itens.dfd_id`. O Requisitante monta, muda, lança (com o nº do PGC), reabre e desfaz por `criar_dfd_da_coleta`, `incluir_itens_no_dfd`, `retirar_item_do_dfd`, `salvar_dfd_da_coleta`, `lancar_dfd_da_coleta`, `reabrir_dfd_da_coleta` e `desfazer_dfd_da_coleta`. Gatilhos impedem mudar ou apagar o item em DFD e trocar a requisitante da demanda dele. `demandas_da_coleta` passa a devolver `dfds`, `pcaPublicado` e o DFD de cada item. Depende da 341, da 363 e da 366. **Publicar antes das telas ou junto com elas.** Teste: `supabase/tests/dfds_da_coleta_regression.sql`. |
| 368 | `20261231000368_pedido_aprovado_com_ajuste.sql` | `aprovar_pedido_com_ajuste` (só `pca.manage`): aprova o pedido à CGLIC trocando item, código, descrição e finalidade do item da demanda, com a mudança na resposta e no histórico. Depende da 363. **Publicar antes das telas ou junto com elas.** Teste: `supabase/tests/pedido_com_ajuste_regression.sql`. |
| 369 | `20261231000369_finalidade_no_pedido.sql` | `aprovar_pedido_com_ajuste` ganha `p_tabela`: ao aprovar, cria a finalidade ou usa a existente, inclui nela o item e a área do pedido e, se pedido, confirma. A chamada com três parâmetros continua valendo. Depende da 364 e da 368. **Publicar antes das telas ou junto com elas.** Teste: `supabase/tests/finalidade_no_pedido_regression.sql`. |
| 370 | `20261231000370_editar_item_da_demanda.sql` | `editar_item_demanda`: a unidade troca item, código, área, finalidade e complementos na demanda; a troca cancela o pedido pendente e pode criar outro. Coluna `demandas_itens.valor_complementos`. Recria `incluir_item_demanda` (363) e `demandas_da_coleta` (367) com esse valor. **Publicar antes das telas ou junto com elas.** Teste: `supabase/tests/editar_item_da_demanda_regression.sql`. |
| 371 | `20261231000371_beneficiarios_do_item.sql` | Quem recebe cada item da demanda: `demandas_itens_beneficiarios`, ligada a `emenda_beneficiarios`; `beneficiarios_da_coleta` (cadastro sem endereço nem contato), `beneficiarios_pedidos_na_coleta` e `ligar_beneficiario_da_coleta` (equipe de Emendas); gatilho que acompanha a junção de beneficiários. Recria as funções da 370. **Publicar antes das telas ou junto com elas.** Teste: `supabase/tests/beneficiarios_do_item_regression.sql`. |
| 360 | `20261228000360_licitacao_etapas_modelos_epcs.sql` | Licitação, entrega 1: permissões `licitacao.view` e `licitacao.manage` (só o coordenador, até o módulo abrir para as EPCs); `licitacao_atividades` (catálogo de 18 atividades), `licitacao_modelos` e `licitacao_modelo_atividades` (4 modelos de cronograma em dias úteis, com dias de exemplo), `licitacao_etapas` (16 etapas de acompanhamento, cada uma concluída por uma atividade obrigatória), `licitacao_epcs`, `licitacao_epc_membros` e `licitacao_epc_portarias` (Equipe de Planejamento da Contratação e histórico das portarias). RPCs `salvar_modelo_licitacao` (a atividade obrigatória não sai do modelo), `salvar_etapa_licitacao`, `retirar_etapa_licitacao`, `salvar_epc_licitacao` (mínimo de três pessoas; pode começar sem a portaria) e `excluir_epc_licitacao`. Leitura por `licitacao.view`, gravação só pelas RPCs. |

## Por tema

- **Atas e itens:** 1, 56, 73, 84, 91–92, 96, 102, 105–107, 109, 111, 114, 116, 238, 240; código do item 334.
- **Contratos e gestão:** planos e modelos 5, 12–14, 19, 34, 21b, 23b, 37–44, 64; complexidade 66; gestor e distribuição 69–71, 86; contratos oficiais 72, itens 78, detalhes 93; avisos 46, 101.
- **Notas de empenho:** 16–18, 51–54, 80–82, 85, 94, 99, 104, 113, 117, 118, 121.
- **Faturas e OB:** 83, 119, 120, 122, 123.
- **Ciclo de pagamento e previsão:** 22b, 45, 58, 60–63, 87–90; feriados 59, importação automática 228.
- **Alocação e unidades internas:** 4, 6–9, 11, 21, 28, 29, 35; nota → unidade 55, 98; contratado por unidade 103, 110; unidade em uso 108.
- **Vínculos automáticos:** item ↔ contrato 15, 48–50, 95, 100, 112, 115; nota ↔ item 94 (contrato de um item), 118 (pelo valor), 121 (SIAFI).
- **Sincronização e cron:** 72, 76, 77, 78, 80, 82, 83, 87, 91, 95, 105, 109, 111, 121, 123, 238, 252.
- **Segurança, perfis e RLS:** 2, 3, 6, 11, 20, 22–32, 33, 36, 47, 55, 65, 67, 68, 74, 75, 76, 84, 97, 98, 124.
- **PCA (Plano de Contratações Anual):** 333; código do item nas atas (para a Q8) 334; triagem e devolução 338; contratos e vigência no ano do PCA 339.
- **Licitação:** etapas, modelos de cronograma e EPCs 360.
- **Limpezas e acertos de dados:** 41, 53, 60, 99, 101, 110.

## Jobs do pg_cron

Os jobs de sincronização chamam `disparar_sincronizacao(recurso, uasg)`, que aciona a Edge Function `sincronizar-fontes`. Horário = minuto de cada hora, no relógio do banco.

| Job | Horário | O que faz | Migration |
|---|---|---|---|
| sincronizar-itens-notas-siafi-200330 / -200331 | :02 / :17 | itens da nota (Portal da Transparência) | 121 (134 passa a 1×/h) |
| sincronizar-contratos-200330 / -200331 | :05 / :07 | contratos | 77 (134 separa) |
| sincronizar-saldo-contabil-200330 / -200331 | :09 / :27, de 6 em 6 h | saldo contábil das notas no Tesouro (STA) | 128 (134 move a 200330) |
| sincronizar-atas-participacao-200330 / -200331 | :10 / :12 | atas em que a SENASP participa ou aderiu | 105 |
| sincronizar-atas-200330 / -200331 | :15 / :18 | atas | 77 (134 separa) |
| sincronizar-faturas-200330 / -200331 | :20 / :22 | faturas | 83 |
| sincronizar-itens-contratos-200330 / -200331 | :25 / :38 | itens, histórico, responsáveis e garantias dos contratos | 78 (93 amplia; 134 separa) |
| recalcular-pagamento-faturas | :28 | `recalcular_pagamento_faturas()`; sai cedo se nada mudou | 123 (134 passa a 1×/h) |
| conciliar-ciclos-pagamento | :31 | `conciliar_ciclos_pagamento()` | 87 (134 passa a 1×/h) |
| sincronizar-contratos-participantes-200330 / -200331 | :32 / :34 | contratos dos órgãos participantes | 109 |
| sincronizar-saldos-itens | :35 | saldos dos itens | 77 |
| sincronizar-unidades-itens-200330 / -200331 | :40 / :42 | órgãos e adesões dos itens | 91 |
| sincronizar-reajuste-atas | :44, de 3 em 3 h | reajuste das atas: IPCA e Focus (Banco Central), editais, apostilamentos e preço homologado (PNCP) | 159 |
| sincronizar-empenhos-200330 / -200331 | :45 / :50 | empenhos | 82 |
| sincronizar-cadastro-uasgs | :48 | cadastro de UASGs | 111 |
| sincronizar-atas-a-montar | :52, de 2 em 2 h | atas a montar: pregões homologados, resultado dos itens e minuta da ata do edital (PNCP) | 238 |
| sincronizar-autores-emendas | segunda-feira 06:40 UTC | deputados e senadores (Câmara e Senado), na região de São Paulo | 155, 156 |
| sincronizar-emendas-siop-painel | todo dia 13:22 UTC (10:22 em Brasília) | emendas do MJSP no Painel do Orçamento Federal (SIOP), na região de São Paulo | 252 |
| sincronizar-ordens-bancarias-200330 / -200331 | :53 / :57 | ordens bancárias | 83 (134 move a 200330) |
| vincular-contratos-automaticamente | :55 | `executar_vinculos_automaticos(...,'CRON')` | 95 |
| limpar-historico-do-cron | domingo 03:00 | apaga o histórico do cron com mais de 7 dias | 77 |
| garantir-feriados | todo dia 09:13 UTC (06:13 em Brasília) | `garantir_feriados()`: importa os feriados calculados do ano corrente e do seguinte, só no ano sem nenhuma data cadastrada | 228 |
| limpar-auditoria-do-servidor | todo dia 06:23 UTC (03:23 em Brasília) | `limpar_auditoria_do_servidor()`: apaga em lote (10 mil) o que o servidor/rotinas gravaram em `audit_logs` há mais de 30 dias e as regravações sem mudança real; o que os usuários fizeram fica | 315 |
| plano-automatico | todo dia 10:00 UTC (07:00 em Brasília) | `executar_plano_automatico()`: módulos que entram sozinhos no plano e tarefas que a fonte fecha; cada rodada fica em `plano_automatico_execucoes` | 225 |

Nenhum job foi removido: as migrations 87 e 123 usam `cron.unschedule` só para recriar o próprio job; a 134 só troca horários (`cron.alter_job` pelo nome) e confere no fim que nenhum minuto ficou com dois jobs. O endereço da função e o segredo ficam no Vault, fora das migrations.

## Tabelas no estado final

- **Atas e itens:** `atas_registro_preco`, `itens_ata`, `itens_ata_unidades_copia`, `itens_ata_unidades_historico`, `atas_participacao`, `itens_ata_participacao`, `participacao_compras_lidas`, `atas_fornecedor_pncp`, `ata_item_quantidade_assinada`, `ata_item_assinada_registros`, `ata_item_remanejamentos`, `ata_item_continua_orgao`, `adesao_quantidade_informada`, `atas_a_montar_compras`, `atas_a_montar_rascunhos`, `uasgs_cadastro`, `participantes_contratos_itens`, `participantes_contratos_leituras`.
- **Contratos e gestão:** `contratos_oficiais`, `itens_contrato`, `itens_contrato_leituras`, `contratos_detalhes_copia`, `contract_managers`, `ata_managers`, `contract_task_*` (7), `ata_task_*` (7) (210: módulos `contract_task_modulos`/`ata_task_modulos`, ação do gestor e prazo projetado nas tarefas; 215: o coordenador edita a regra das tarefas e os detalhes dos modelos; 225: plano automático, com módulos que entram sozinhos todo dia, tarefas fechadas pela fonte, dispensa de módulo e tarefa do pregão, registrados em `plano_automatico_*`), `instrument_complexity_overrides`, `contract_sem_ata_confirmacoes`, `contract_ata_descartes`, `distribuicao_avisos`, `avisos_resolvidos`.
- **Vínculos:** `arp_item_contract_links`, `arp_item_contract_dismissals`, `vinculo_automatico_execucoes`, `vinculo_automatico_a_conferir`, `vinculo_automatico_decisoes`.
- **Empenhos:** `empenhos`, `contrato_empenhos`, `empenho_eventos_historico`, `contrato_empenhos_sincronizacao`, `contrato_empenho_descartes`, `contrato_empenho_distribuicoes`, `contrato_empenho_itens`, `contrato_empenho_vinculo_recusado`, `contrato_empenho_ausente_da_fonte`, `ausente_da_fonte_decisoes`, `correcoes_empenho_na_fonte`, `empenho_leituras_siafi`, `empenho_itens_siafi`, `correcoes_nota_no_contrato`.
- **Faturas, OB e pagamento:** `contrato_faturas`, `fatura_empenhos`, `contrato_faturas_sincronizacao`, `fatura_ausente_da_fonte`, `fatura_pagamento`, `ordens_bancarias`, `np_consultas`, `contract_payment_cycles` e tabelas do ciclo (documentos, eventos, checklist, faturas, itens), `contrato_expectativa_pagamento`, `contrato_entregas_previstas`, `previsao_pagamentos`, `previsao_pagamentos_ajustes`, `prazos_emendas`, `limites_lei_14133_art75`, `holidays`, `alert_settings`.
- **Alocação e unidades:** `internal_departments`, `arp_allocations`, `item_allocation_state`, `empenho_links`, `item_empenho_link_state`, `contrato_item_quantidade_ajustes`, `contrato_item_divisoes`, `contrato_item_divisao_unidades`.
- **Renovação na prorrogação (349):** `contrato_renovacoes` e `contrato_renovacao_itens` (quantidade renovada por termo aditivo; não consome a ata) e a view `v_contrato_itens_renovado`; `v_contrato_itens_empenhado_acima` compara o empenhado com o contratado mais o renovado.
- **Reajuste das atas (158):** `indices_precos_mensais`, `ata_reajuste_parametros`, `ata_reajustes`, `itens_ata_preco_homologado` e a view `v_ata_reajuste_resumo`.
- **Emendas (155, 157, 160, 162, 163, 164, 165):** `emenda_autores`, `emenda_beneficiarios`, `emenda_kits`, `emenda_kit_itens`, `emenda_itens_dados`, `emenda_pedidos` (217: `numero_no_ano` e `ano_do_numero`, o número do pedido nas telas, por parlamentar e ano da emenda), `emenda_pedido_linhas`, `emenda_linha_notas`, `emenda_beneficiario_grupo` (218: o conselho de cada beneficiário, base da coluna Captação principal; grava só `definir_grupos_beneficiarios_emenda`) e as views `v_emendas_itens_caep` e `v_emendas_reservado_por_item`.
- **PCA (333, 338, 339, 340):** `pca_cargas`, `pca_contratacoes`, `pca_itens`, `pca_alteracoes`, `pca_areas`, `pca_devolucoes`, `pca_contratacao_planejamento` e as views `v_pca_itens`, `v_pca_dfds`, `v_pca_areas`, `v_pca_devolucoes`, `v_pca_itens_com_ata` e `v_pca_itens_com_contrato`.
- **Licitação (360):** `licitacao_atividades`, `licitacao_modelos`, `licitacao_modelo_atividades`, `licitacao_etapas`, `licitacao_epcs`, `licitacao_epc_membros`, `licitacao_epc_portarias`.
- **Coleta de demandas (362 a 367):** `demandas_instituicoes`, `demandas_finalidades`, `demandas_catalogo`, `demandas_finalidades_itens`, `demandas_finalidades_instituicoes`, `demandas_vinculos`, `demandas_ciclos`, `demandas`, `demandas_itens`, `demandas_pedidos`, `demandas_historico`, `demandas_dfds`.
- **Controle e segurança:** `user_roles`, `roles`, `permissions`, `role_permissions`, `role_domain_scopes`, `user_scope_assignments`, `audit_logs`, `sincronizacao_fontes`.
- **Antigas, ainda no banco sem uso pelas telas:** `processos_sei` (só leitura), `empenhos_manuais`, `empenho_manual_quantidades`, `contratos_manuais`, `contrato_empenho_links`, `item_manual_empenho_state`, `item_manual_quantity_state`, e a cópia fechada `arp_item_empenhos_descartada` (99). A migration 51 previu apagar três delas, mas isso nunca foi feito.
- **Apagadas:** `arp_item_empenhos` e `arp_item_saldo_oficial` (99), `reminder_dismissals` (101).
