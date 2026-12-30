-- ==============================================================================
-- REGRESSÃO — 20261231000368_pedido_aprovado_com_ajuste.sql
-- Garante que:
--   1) só a CGLIC aprova com ajuste, com item e código do catálogo, e só o que mudou de fato;
--   2) o item da demanda troca, e quantidade, valor, prazo e área continuam os da unidade;
--   3) o pedido guarda o que foi pedido; a resposta e o histórico dizem o que mudou, e a unidade vê;
--   4) o item ajustado fica pronto para o DFD, e o pedido não é respondido duas vezes.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pedido_com_ajuste_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000368', 'admin.aj@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000368', 'pca.aj@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000368', 'c.aj@exemplo.gov.br', '{"nome":"Demandante"}'),
  ('f1000000-0000-0000-0000-000000000368', 'f1.aj@exemplo.gov.br', '{"nome":"Requisitante um"}'),
  ('f2000000-0000-0000-0000-000000000368', 'f2.aj@exemplo.gov.br', '{"nome":"Requisitante de outra"}');
INSERT INTO public.user_roles (user_id, role, role_id)
SELECT id, CASE WHEN email LIKE 'admin%' THEN 'admin' ELSE 'leitor' END, CASE WHEN email LIKE 'admin%' THEN 'admin' WHEN email LIKE 'pca%' THEN 'gestor_pca' ELSE 'demandante' END
  FROM auth.users WHERE email LIKE '%.aj@exemplo.gov.br';

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000368', 'role', 'authenticated')::TEXT, TRUE);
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
CREATE OR REPLACE FUNCTION pg_temp.v(p_caminho TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT public.demandas_da_coleta(2099) #>> p_caminho::TEXT[]; $$;
-- O item, pelo que ele é, na coleta vista pela pessoa
CREATE OR REPLACE FUNCTION pg_temp.item(p_pdm TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT i FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'demandas') d, jsonb_array_elements(d->'itens') i WHERE i->>'pdm' = p_pdm; $$;
CREATE OR REPLACE FUNCTION pg_temp.g(p_nome TEXT) RETURNS UUID LANGUAGE sql AS $$ SELECT current_setting('t.' || p_nome)::UUID; $$;
CREATE OR REPLACE FUNCTION pg_temp.novo(p_demanda UUID, p_pdm TEXT, p_tipo TEXT, p_codigo TEXT, p_pedido JSONB DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('t.' || p_pdm, public.incluir_item_demanda(p_demanda, jsonb_build_object('tipo', p_tipo, 'pdm', p_pdm, 'area', 'PM', 'finalidade', 'x', 'codigo', p_codigo,
    'descricao', p_pdm, 'quantidade', 2, 'valorUnitario', 10, 'mes', '2099-06'), p_pedido)::TEXT, TRUE); $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a0');
SELECT public.save_internal_department_atomic(NULL, 'T368D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T368E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T368C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T368D'));
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000368', pg_temp.id_de('T368C'));
SELECT public.definir_unidade_na_coleta('f1000000-0000-0000-0000-000000000368', pg_temp.id_de('T368D'));
SELECT public.definir_unidade_na_coleta('f2000000-0000-0000-0000-000000000368', pg_temp.id_de('T368E'));
SELECT public.definir_periodo_da_coleta(2099, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE);

SELECT pg_temp.como('c0');
SELECT set_config('t.d1', public.criar_demanda(2099)::TEXT, TRUE), set_config('t.d2', public.criar_demanda(2099)::TEXT, TRUE);
SELECT public.salvar_demanda(pg_temp.g('d1'), 'item', '{}', 'Primeira', 1), public.salvar_demanda(pg_temp.g('d2'), 'item', '{}', 'Segunda', 1);
SELECT pg_temp.novo(pg_temp.g('d1'), 'Pistola', 'Material', '111111'), pg_temp.novo(pg_temp.g('d1'), 'Colete', 'Material', '222222'), pg_temp.novo(pg_temp.g('d1'), 'Curso', 'Serviço', '3333'),
       pg_temp.novo(pg_temp.g('d1'), 'Notebook', 'Material', '444444', '{"tipo":"Item na tabela","item":"Notebook","pedido":"Orientar","uso":"y"}'),
       pg_temp.novo(pg_temp.g('d1'), 'Racao', 'Material', '', '{"tipo":"Classificar item","item":"Racao","pedido":"Achar","uso":"y"}'), pg_temp.novo(pg_temp.g('d2'), 'Radio', 'Material', '555555');
SELECT public.enviar_demanda(pg_temp.g('d1')), public.enviar_demanda(pg_temp.g('d2'));

CREATE OR REPLACE FUNCTION pg_temp.pedido(p_item TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT p FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'pedidos') p WHERE p->>'item' = p_item; $$;
SELECT set_config('t.p1', pg_temp.pedido('Notebook')->>'id', TRUE), set_config('t.p2', pg_temp.pedido('Racao')->>'id', TRUE);
SELECT set_config('t.ok', '{"tipo":"Material","pdm":"Microcomputador portátil","codigo":"777777","descricao":"Microcomputador portátil, tela 14","finalidade":"Escritório"}', TRUE);

-- 1)
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.ok')::JSONB)$q$, 'UNAUTHORIZED');
SELECT pg_temp.como('f1');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.ok')::JSONB)$q$, 'UNAUTHORIZED');
SELECT public.analisar_demanda(pg_temp.g('d1'), TRUE);
SELECT pg_temp.como('b0');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), '{"tipo":"Material","pdm":"x","codigo":"","descricao":"x"}')$q$, 'Escolha no catálogo');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), NULL)$q$, 'Escolha no catálogo');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), '{"tipo":"Material","pdm":"Notebook","codigo":"444444","descricao":"Notebook"}')$q$, 'Nada mudou');

-- 2) e 3)
SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.ok')::JSONB, 'O código antigo era de tablet.');
SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p2'), '{"tipo":"Material","pdm":"Ração","codigo":"888888","descricao":"Ração para cães"}');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.ok')::JSONB)$q$, 'já foi respondido');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(i->>'codigo' = '777777' AND i->>'descricao' = 'Microcomputador portátil, tela 14' AND i->>'finalidade' = 'Escritório' AND i->>'quantidade' = '2'
  AND (i->>'valorUnitario')::NUMERIC = 10 AND i->>'area' = 'PM' AND i->>'mes' = '2099-06' AND i->>'pedidoSituacao' = 'APROVADO', 'troca o item e mantém o que é da unidade')
  FROM pg_temp.item('Microcomputador portátil') i;
SELECT pg_temp.confere(p->>'situacao' = 'APROVADO' AND p->>'item' = 'Notebook'
  AND p->>'resposta' = 'Item ajustado pela CGLIC: Microcomputador portátil (código 777777) no lugar de Notebook (código 444444); finalidade Escritório no lugar de x. O código antigo era de tablet.', 'resposta: ' || (p->>'resposta'))
  FROM pg_temp.pedido('Notebook') p;
SELECT pg_temp.confere(pg_temp.pedido('Racao')->>'resposta' = 'Item ajustado pela CGLIC: Ração (código 888888) no lugar de Racao (sem código).', 'item sem código, mesma finalidade');
SELECT pg_temp.confere((SELECT count(*) = 2 FROM public.demandas_historico_de(pg_temp.g('d1')) WHERE evento LIKE 'Pedido % aprovado. Item ajustado pela CGLIC:%' AND quem = 'Gestor PCA teste'), 'histórico com quem ajustou');

-- 4)
SELECT pg_temp.como('f1');
SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Notebook'), pg_temp.g('Racao')]);

ROLLBACK;
