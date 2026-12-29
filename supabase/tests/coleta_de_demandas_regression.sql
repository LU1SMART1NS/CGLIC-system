-- ==============================================================================
-- REGRESSÃO — 20261229000363_coleta_de_demandas.sql
-- Garante que:
--   1) sem período, ou fora dele, a Coordenação não cadastra, não edita e não envia; a devolvida ela corrige e reenvia;
--   2) todas as pessoas da Coordenação editam a mesma demanda; outra Coordenação não vê nem edita;
--   3) o ponto focal só vê as enviadas da Diretoria dele, e só ele aceita ou devolve (com motivo);
--   4) a CGLIC vê todas e responde aos pedidos; a recusa devolve a demanda; aprovar código leva o código ao item;
--   5) a demanda que não está com a Coordenação não muda; quem gravou antes não é atropelado (versão);
--   6) o navegador não lê nem grava as tabelas direto; o histórico guarda quem fez.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/coleta_de_demandas_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000363', 'admin.col@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000363', 'pca.col@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c1000000-0000-0000-0000-000000000363', 'c1.col@exemplo.gov.br', '{"nome":"Demandante um"}'),
  ('c2000000-0000-0000-0000-000000000363', 'c2.col@exemplo.gov.br', '{"nome":"Demandante dois"}'),
  ('d0000000-0000-0000-0000-000000000363', 'd.col@exemplo.gov.br', '{"nome":"Demandante de outra"}'),
  ('f1000000-0000-0000-0000-000000000363', 'f1.col@exemplo.gov.br', '{"nome":"Ponto focal um"}'),
  ('f2000000-0000-0000-0000-000000000363', 'f2.col@exemplo.gov.br', '{"nome":"Ponto focal dois"}'),
  ('e0000000-0000-0000-0000-000000000363', 'leitor.col@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role, role_id)
SELECT id, CASE WHEN email LIKE 'admin%' THEN 'admin' ELSE 'leitor' END,
       CASE WHEN email LIKE 'admin%' THEN 'admin' WHEN email LIKE 'pca%' THEN 'gestor_pca' WHEN email LIKE 'leitor%' OR email LIKE 'f2%' THEN 'leitor' ELSE 'demandante' END
  FROM auth.users WHERE email LIKE '%.col@exemplo.gov.br';

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000363', 'role', 'authenticated')::TEXT, TRUE);
$$;
CREATE OR REPLACE FUNCTION pg_temp.id_de(p_sigla TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$ SELECT id::TEXT FROM public.internal_departments WHERE sigla = p_sigla; $$;
CREATE OR REPLACE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_caso TEXT) RETURNS VOID LANGUAGE plpgsql AS $$ BEGIN IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHA: %', p_caso; END IF; END; $$;
CREATE OR REPLACE FUNCTION pg_temp.recusa(p_sql TEXT, p_trecho TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%' || p_trecho || '%' THEN RAISE EXCEPTION 'FALHA: esperava "%", veio "%"', p_trecho, SQLERRM; END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'FALHA: deveria recusar (%): %', p_trecho, p_sql;
END;
$$;
-- A coleta vista pela pessoa, e a demanda/pedido/item pela posição
CREATE OR REPLACE FUNCTION pg_temp.ve(p_caminho TEXT) RETURNS JSONB LANGUAGE sql AS $$ SELECT public.demandas_da_coleta(2099) #> p_caminho::TEXT[]; $$;
CREATE OR REPLACE FUNCTION pg_temp.v(p_caminho TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT public.demandas_da_coleta(2099) #>> p_caminho::TEXT[]; $$;
CREATE OR REPLACE FUNCTION pg_temp.hoje(p_dias INTEGER) RETURNS DATE LANGUAGE sql AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::DATE + p_dias; $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a0');
SELECT public.save_internal_department_atomic(NULL, 'T363D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T363E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T363G', 'Coordenação-Geral', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T363D'));
SELECT public.save_internal_department_atomic(NULL, 'T363C', 'Coordenação um', NULL, TRUE, 'coordenacao', pg_temp.id_de('T363G'));
SELECT public.save_internal_department_atomic(NULL, 'T363F', 'Coordenação dois', NULL, TRUE, 'coordenacao', pg_temp.id_de('T363D'));
SELECT public.definir_coordenacao_do_demandante('c1000000-0000-0000-0000-000000000363', pg_temp.id_de('T363C'));
SELECT public.definir_coordenacao_do_demandante('c2000000-0000-0000-0000-000000000363', pg_temp.id_de('T363C'));
SELECT public.definir_coordenacao_do_demandante('d0000000-0000-0000-0000-000000000363', pg_temp.id_de('T363F'));
SELECT public.definir_ponto_focal(pg_temp.id_de('T363E'), 'f2000000-0000-0000-0000-000000000363', NULL);

-- 1) Período
SELECT pg_temp.como('c1');
SELECT pg_temp.recusa('SELECT public.criar_demanda(2099)', 'coleta está fechada');
SELECT pg_temp.recusa('SELECT public.definir_periodo_da_coleta(2099, pg_temp.hoje(0), pg_temp.hoje(1))', 'UNAUTHORIZED');
SELECT pg_temp.como('b0');
SELECT pg_temp.recusa('SELECT public.definir_periodo_da_coleta(2099, pg_temp.hoje(1), pg_temp.hoje(0))', 'antes do início');
SELECT pg_temp.recusa('SELECT public.definir_periodo_da_coleta(2099, pg_temp.hoje(1), NULL)', 'início e o fim');
SELECT public.definir_periodo_da_coleta(2099, pg_temp.hoje(0), pg_temp.hoje(0));
SELECT pg_temp.recusa('SELECT public.criar_demanda(2099)', 'UNAUTHORIZED');

-- 2) Cadastro pelas pessoas da Coordenação
SELECT pg_temp.como('c1');
SELECT public.criar_demanda(2099);
SELECT pg_temp.confere(pg_temp.v('{demandas,0,num}') = '209800001' AND pg_temp.v('{demandas,0,dir}') = 'T363D' AND pg_temp.v('{demandas,0,situacao}') = 'RASCUNHO', 'numeração e Diretoria pela Coordenação-Geral');
SELECT pg_temp.como('c2');
SELECT pg_temp.confere(public.salvar_demanda((pg_temp.v('{demandas,0,id}'))::UUID, 'item', '{}', 'Justificativa', 1) = 2, 'outra pessoa da Coordenação edita');
SELECT pg_temp.como('c1');
SELECT pg_temp.recusa($q$SELECT public.salvar_demanda((pg_temp.v('{demandas,0,id}'))::UUID, 'item', '{}', 'Por cima', 1)$q$, 'Outra pessoa da Coordenação');
SELECT pg_temp.recusa($q$SELECT public.incluir_item_demanda((pg_temp.v('{demandas,0,id}'))::UUID, '{"pdm":"Pistola","area":"PM","finalidade":"x","descricao":"d","quantidade":5,"mes":"2099-06"}')$q$, 'precisa de um pedido');
SELECT pg_temp.recusa($q$SELECT public.incluir_item_demanda((pg_temp.v('{demandas,0,id}'))::UUID, '{"pdm":"Pistola","area":"PM","finalidade":"x","codigo":"123456","descricao":"d","quantidade":0.5,"mes":"2099-06"}')$q$, 'número inteiro');
SELECT public.incluir_item_demanda((pg_temp.v('{demandas,0,id}'))::UUID, '{"pdm":"Pick-up","area":"PM","finalidade":"Patrulha","codigo":"483232","descricao":"Pick-up","quantidade":2,"valorUnitario":0,"mes":"2099-06","prioridade":"Média","adaptacoes":["Sirene"]}');
SELECT public.incluir_item_demanda((pg_temp.v('{demandas,0,id}'))::UUID, '{"pdm":"Pistola","area":"PM","finalidade":"Outra: x","codigo":"","descricao":"Pistola","quantidade":5,"valorUnitario":10.5,"mes":"2099-06"}',
  '{"tipo":"Código no catálogo","item":"Pistola","pedido":"Criar código","uso":"x","campos":[["Área","PM"]]}');
SELECT public.incluir_item_demanda((pg_temp.v('{demandas,0,id}'))::UUID, '{"pdm":"Notebook","area":"PM","finalidade":"Outra: y","codigo":"451899","descricao":"Notebook","quantidade":1,"valorUnitario":10,"mes":"2099-06"}',
  '{"tipo":"Item na tabela","item":"Notebook","pedido":"Orientar","uso":"y","campos":[]}');
SELECT pg_temp.confere(public.pedir_area_demanda((pg_temp.v('{demandas,0,id}'))::UUID, '{"item":"Colete","pedido":"Incluir a área","uso":"z"}') = '209800003-PED', 'pedido de área numerado');
SELECT pg_temp.confere(pg_temp.v('{pedidos,0,demanda}') = '' AND jsonb_array_length(pg_temp.ve('{pedidos}')) = 3, 'pedido de área fica sem demanda');

-- 5) O que falta para enviar
SELECT pg_temp.recusa($q$SELECT public.enviar_demanda((pg_temp.v('{demandas,0,id}'))::UUID)$q$, 'valor estimado de: Pick-up. T363D ainda não tem Requisitante');
SELECT pg_temp.recusa($q$SELECT public.alterar_item_demanda((pg_temp.v('{demandas,0,itens,0,id}'))::UUID, 3, 100, '2099-07', 'Alta', ' ')$q$, 'prioridade é alta');
SELECT public.alterar_item_demanda((pg_temp.v('{demandas,0,itens,0,id}'))::UUID, 3, 100, '2099-07', 'Alta', 'Urgente');
SELECT pg_temp.como('a0');
SELECT public.definir_ponto_focal(pg_temp.id_de('T363D'), 'f1000000-0000-0000-0000-000000000363', NULL);

-- 2) e 3) Quem vê o rascunho
SELECT pg_temp.como('d0'); SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0 AND jsonb_array_length(pg_temp.ve('{pedidos}')) = 0, 'outra Coordenação não vê');
SELECT pg_temp.como('f1'); SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0, 'ponto focal não vê rascunho');
SELECT pg_temp.como('e0'); SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0 AND jsonb_array_length(pg_temp.ve('{diretorias}')) = 0, 'a Consulta sem vínculo não vê');
SELECT pg_temp.como('b0'); SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 1 AND jsonb_array_length(pg_temp.ve('{pedidos}')) = 3, 'a CGLIC vê tudo');
SELECT set_config('t.demanda', pg_temp.v('{demandas,0,id}'), TRUE), set_config('t.pistola', pg_temp.v('{pedidos,2,id}'), TRUE), set_config('t.notebook', pg_temp.v('{pedidos,1,id}'), TRUE), set_config('t.area', pg_temp.v('{pedidos,0,id}'), TRUE);
SELECT pg_temp.como('d0');
SELECT pg_temp.recusa($q$SELECT public.salvar_demanda(current_setting('t.demanda')::UUID, 'item', '{}', 'x', 2)$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT * FROM public.demandas_historico_de(current_setting('t.demanda')::UUID)$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT public.excluir_demanda(current_setting('t.demanda')::UUID)$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT public.decidir_pedido_demanda(current_setting('t.area')::UUID, TRUE)$q$, 'UNAUTHORIZED');

-- 5) Enviada: a Coordenação só consulta
SELECT pg_temp.como('c1');
SELECT public.enviar_demanda(current_setting('t.demanda')::UUID);
SELECT pg_temp.recusa($q$SELECT public.salvar_demanda(current_setting('t.demanda')::UUID, 'item', '{}', 'x', 2)$q$, 'não está mais com a Coordenação');
SELECT pg_temp.recusa($q$SELECT public.remover_item_demanda((pg_temp.v('{demandas,0,itens,0,id}'))::UUID)$q$, 'não está mais com a Coordenação');
SELECT pg_temp.recusa($q$SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE)$q$, 'Só o Requisitante');
SELECT pg_temp.como('f2'); SELECT pg_temp.recusa($q$SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE)$q$, 'Só o Requisitante');
SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0, 'ponto focal de outra Diretoria não vê');
SELECT pg_temp.como('a0'); SELECT pg_temp.recusa($q$SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE)$q$, 'Só o Requisitante');

-- 3) e 1) Devolvida depois do fim da coleta: a Coordenação corrige e reenvia
SELECT pg_temp.como('b0'); SELECT public.definir_periodo_da_coleta(2099, pg_temp.hoje(-5), pg_temp.hoje(-1));
SELECT pg_temp.como('f1');
SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 1 AND jsonb_array_length(pg_temp.ve('{diretorias,0,coordenacoes}')) = 2, 'ponto focal vê a enviada e as Coordenações');
SELECT pg_temp.recusa($q$SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, FALSE, ' ')$q$, 'precisa ajustar');
SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, FALSE, 'Rever a quantidade.');
SELECT pg_temp.como('c2');
SELECT pg_temp.recusa('SELECT public.criar_demanda(2099)', 'coleta está fechada');
SELECT pg_temp.recusa($q$SELECT public.excluir_demanda(current_setting('t.demanda')::UUID)$q$, 'Só o rascunho');
SELECT public.salvar_demanda(current_setting('t.demanda')::UUID, 'item', '{}', 'Justificativa revista', 2);

-- 4) Pedidos: a recusa soma o motivo e trava o reenvio até tirar o item
SELECT pg_temp.como('b0');
SELECT pg_temp.recusa($q$SELECT public.decidir_pedido_demanda(current_setting('t.notebook')::UUID, FALSE, '')$q$, 'antes de recusar');
SELECT pg_temp.recusa($q$SELECT public.decidir_pedido_demanda(current_setting('t.pistola')::UUID, TRUE)$q$, 'Informe o código');
SELECT public.decidir_pedido_demanda(current_setting('t.notebook')::UUID, FALSE, 'Fora do escopo');
SELECT public.decidir_pedido_demanda(current_setting('t.area')::UUID, FALSE, 'Não');
SELECT pg_temp.recusa($q$SELECT public.decidir_pedido_demanda(current_setting('t.notebook')::UUID, TRUE)$q$, 'já foi respondido');
SELECT pg_temp.como('c1');
SELECT pg_temp.confere(pg_temp.v('{demandas,0,ajuste}') LIKE 'Rever a quantidade. A CGLIC recusou o pedido do item Notebook: Fora do escopo. Troque%', 'ajuste soma os motivos');
SELECT pg_temp.recusa($q$SELECT public.enviar_demanda(current_setting('t.demanda')::UUID)$q$, 'recusou: Notebook');
SELECT public.remover_item_demanda((pg_temp.v('{demandas,0,itens,2,id}'))::UUID);
SELECT public.enviar_demanda(current_setting('t.demanda')::UUID);
SELECT pg_temp.como('f1'); SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE);
SELECT pg_temp.como('b0'); SELECT public.decidir_pedido_demanda(current_setting('t.pistola')::UUID, TRUE, NULL, '654321');
SELECT pg_temp.confere(pg_temp.v('{demandas,0,situacao}') = 'ACEITA' AND pg_temp.v('{demandas,0,ajuste}') IS NULL AND pg_temp.v('{demandas,0,itens,1,codigo}') = '654321', 'aceita, com o código no item');

-- 6) Histórico com quem fez, e tabelas fechadas
SELECT pg_temp.confere((SELECT count(*) FILTER (WHERE quem = 'Demandante um') > 3 AND count(*) FILTER (WHERE quem = 'Demandante dois' AND evento LIKE 'Mudou%justificativa') = 2
                          AND count(*) FILTER (WHERE quem = 'Ponto focal um') = 2 FROM public.demandas_historico_de(current_setting('t.demanda')::UUID)), 'histórico com quem fez');
SELECT pg_temp.recusa('SELECT * FROM public.demandas', 'permission denied');
SELECT pg_temp.recusa('INSERT INTO public.demandas_ciclos (ano_pca) VALUES (2098)', 'permission denied');
SELECT pg_temp.recusa($q$SELECT public.demandas_registrar(current_setting('t.demanda')::UUID, 'x')$q$, 'permission denied');

-- Excluir o rascunho cancela o pedido; tirar o item, também
SELECT public.definir_periodo_da_coleta(2099, pg_temp.hoje(0), pg_temp.hoje(3));
SELECT pg_temp.como('d0');
SELECT public.incluir_item_demanda(public.criar_demanda(2099), '{"pdm":"Ração","area":"PC","finalidade":"Outra: x","descricao":"Ração","quantidade":5,"mes":"2099-06"}', '{"tipo":"Classificar item","item":"Ração","pedido":"Achar","uso":"x"}');
SELECT public.remover_item_demanda((pg_temp.v('{demandas,0,itens,0,id}'))::UUID);
SELECT pg_temp.confere(pg_temp.v('{pedidos,0,situacao}') = 'CANCELADO', 'tirar o item cancela o pedido');
SELECT public.excluir_demanda((pg_temp.v('{demandas,0,id}'))::UUID);
SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0 AND pg_temp.v('{pedidos,0,demanda}') = '', 'rascunho excluído');

-- Unidade com demanda
SELECT pg_temp.como('a0');
SELECT public.definir_coordenacao_do_demandante('c1000000-0000-0000-0000-000000000363', NULL), public.definir_coordenacao_do_demandante('c2000000-0000-0000-0000-000000000363', NULL);
SELECT pg_temp.confere((SELECT em_uso FROM public.unidades_internas_em_uso() WHERE sigla = 'T363C'), 'unidade com demanda está em uso');
SELECT pg_temp.recusa($q$SELECT public.delete_internal_department_atomic(pg_temp.id_de('T363C'))$q$, 'em uso');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(pg_temp.id_de('T363C'), 'T363C', 'Coordenação um', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T363D'))$q$, 'tem demandas');
SELECT pg_temp.como('c1');
SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0, 'quem sai da Coordenação deixa de ver');

ROLLBACK;
