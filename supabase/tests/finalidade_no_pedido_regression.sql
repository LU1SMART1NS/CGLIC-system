-- ==============================================================================
-- REGRESSÃO — 20261231000369_finalidade_no_pedido.sql
-- Garante que:
--   1) a CGLIC cria a finalidade ao aprovar, com o item e a área, e ela vale para as unidades na hora se confirmada;
--   2) nome repetido, finalidade que não existe e área fora do cadastro são recusados, sem gravar nada;
--   3) incluir em finalidade confirmada não a tira do ar; sem confirmar, ela fica a revisar;
--   4) a chamada antiga, com três parâmetros, continua funcionando, e só a CGLIC aprova.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/finalidade_no_pedido_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000369', 'admin.fp@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000369', 'pca.fp@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000369', 'c.fp@exemplo.gov.br', '{"nome":"Demandante"}'),
  ('f1000000-0000-0000-0000-000000000369', 'f1.fp@exemplo.gov.br', '{"nome":"Requisitante um"}'),
  ('f2000000-0000-0000-0000-000000000369', 'f2.fp@exemplo.gov.br', '{"nome":"Requisitante de outra"}');
INSERT INTO public.user_roles (user_id, role, role_id)
SELECT id, CASE WHEN email LIKE 'admin%' THEN 'admin' ELSE 'leitor' END, CASE WHEN email LIKE 'admin%' THEN 'admin' WHEN email LIKE 'pca%' THEN 'gestor_pca' ELSE 'demandante' END
  FROM auth.users WHERE email LIKE '%.fp@exemplo.gov.br';

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000369', 'role', 'authenticated')::TEXT, TRUE);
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
  SELECT set_config('t.' || p_pdm, public.incluir_item_demanda(p_demanda, jsonb_build_object('tipo', p_tipo, 'pdm', p_pdm, 'area', 'Area 369', 'finalidade', 'x', 'codigo', p_codigo,
    'descricao', p_pdm, 'quantidade', 2, 'valorUnitario', 10, 'mes', '2099-06'), p_pedido)::TEXT, TRUE); $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a0');
SELECT public.save_internal_department_atomic(NULL, 'T369D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T369E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T369C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T369D'));
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000369', pg_temp.id_de('T369C'));
SELECT public.definir_unidade_na_coleta('f1000000-0000-0000-0000-000000000369', pg_temp.id_de('T369D'));
SELECT public.definir_unidade_na_coleta('f2000000-0000-0000-0000-000000000369', pg_temp.id_de('T369E'));
SELECT public.definir_periodo_da_coleta(2099, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE);

SELECT public.incluir_instituicao_demandas('Area 369', 'X369');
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
CREATE OR REPLACE FUNCTION pg_temp.fin(p_nome TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT f FROM jsonb_array_elements(public.finalidades_da_coleta()->'finalidades') f WHERE f->>'nome' = p_nome; $$;
SELECT set_config('t.nb', '{"tipo":"Material","pdm":"Notebook","codigo":"444444","descricao":"Notebook","codigoPdm":862,"finalidade":"Desporto 369"}', TRUE);

-- 4) e 2)
SELECT pg_temp.como('f1');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.nb')::JSONB, NULL, '{"nova":true,"confirmar":true}')$q$, 'UNAUTHORIZED');
SELECT pg_temp.como('b0');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.nb')::JSONB, NULL, '{"confirmar":true}')$q$, 'não existe mais na tabela');
SELECT public.salvar_finalidade(NULL, 'Ocupada 369', '');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.nb')::JSONB || '{"finalidade":"ocupada 369"}', NULL, '{"nova":true}')$q$, 'Já existe uma finalidade');
SELECT pg_temp.confere(pg_temp.pedido('Notebook')->>'situacao' = 'PENDENTE' AND pg_temp.fin('Desporto 369') IS NULL, 'recusa não grava nada');

-- 1)
SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p1'), current_setting('t.nb')::JSONB, NULL, '{"nova":true,"uso":"Atividades físicas","confirmar":true}');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(f->>'uso' = 'Atividades físicas' AND jsonb_array_length(f->'itens') = 1 AND jsonb_array_length(f#>'{itens,0,inst}') = 1, 'a unidade já vê a finalidade, com item e área')
  FROM (SELECT pg_temp.fin('Desporto 369') AS f) x;
SELECT pg_temp.confere(pg_temp.item('Notebook')->>'finalidade' = 'Desporto 369' AND pg_temp.pedido('Notebook')->>'resposta'
  = 'Item ajustado pela CGLIC: finalidade Desporto 369 no lugar de x. Item incluído na tabela, na finalidade Desporto 369.', 'item e resposta: ' || (pg_temp.pedido('Notebook')->>'resposta'));

-- 3) Segundo item na finalidade confirmada, e a mesma sem confirmar
SELECT pg_temp.como('b0');
SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p2'), '{"tipo":"Material","pdm":"Ração","codigo":"888888","descricao":"Ração","finalidade":"Desporto 369"}', NULL, '{"confirmar":true}');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(jsonb_array_length(pg_temp.fin('Desporto 369')->'itens') = 2, 'continua valendo, com os dois itens');
SELECT set_config('t.d3', public.criar_demanda(2099)::TEXT, TRUE);
SELECT pg_temp.novo(pg_temp.g('d3'), 'Bola', 'Material', '999111', '{"tipo":"Item na tabela","item":"Bola","pedido":"Orientar","uso":"y"}'), pg_temp.novo(pg_temp.g('d3'), 'Rede', 'Material', '999222', '{"tipo":"Item na tabela","item":"Rede","pedido":"Orientar","uso":"y"}');
SELECT set_config('t.p3', pg_temp.pedido('Bola')->>'id', TRUE), set_config('t.p4', pg_temp.pedido('Rede')->>'id', TRUE);
SELECT pg_temp.como('b0');
SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p3'), '{"tipo":"Material","pdm":"Bola","codigo":"999111","descricao":"Bola","finalidade":"Desporto 369"}', NULL, '{"confirmar":false}');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(pg_temp.fin('Desporto 369') IS NULL, 'sem confirmar, fica a revisar');
SELECT pg_temp.como('b0');
SELECT public.aprovar_pedido_com_ajuste(p_pedido => pg_temp.g('p4'), p_item => '{"tipo":"Material","pdm":"Rede","codigo":"999333","descricao":"Rede"}', p_resposta => 'ok');
SELECT pg_temp.confere(pg_temp.item('Rede')->>'codigo' = '999333', 'chamada antiga');

-- 1) Oficializar o nome que a unidade escreveu não aparece como troca
SELECT pg_temp.como('c0');
SELECT pg_temp.novo(pg_temp.g('d3'), 'Cone', 'Material', '999555', '{"tipo":"Item na tabela","item":"Cone","pedido":"Orientar","uso":"y"}');
SELECT set_config('t.p6', pg_temp.pedido('Cone')->>'id', TRUE);
RESET ROLE; UPDATE public.demandas_itens SET finalidade = 'Outra: Treino 369' WHERE pdm = 'Cone'; SET LOCAL ROLE authenticated;
SELECT pg_temp.como('b0');
SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p6'), '{"tipo":"Material","pdm":"Cone","codigo":"999555","descricao":"Cone","finalidade":"Treino 369"}', NULL, '{"nova":true,"confirmar":true}');
SELECT pg_temp.confere(pg_temp.pedido('Cone')->>'resposta' = 'Item incluído na tabela, na finalidade Treino 369.' AND pg_temp.item('Cone')->>'finalidade' = 'Treino 369', 'sem troca aparente: ' || (pg_temp.pedido('Cone')->>'resposta'));

-- 2) Área que saiu do cadastro
SELECT pg_temp.como('c0');
SELECT pg_temp.novo(pg_temp.g('d3'), 'Apito', 'Material', '999444', '{"tipo":"Item na tabela","item":"Apito","pedido":"Orientar","uso":"y"}');
SELECT set_config('t.p5', pg_temp.pedido('Apito')->>'id', TRUE);
RESET ROLE; UPDATE public.demandas_itens SET area = 'Sumiu 369' WHERE pdm = 'Apito'; SET LOCAL ROLE authenticated;
SELECT pg_temp.como('b0');
SELECT pg_temp.recusa($q$SELECT public.aprovar_pedido_com_ajuste(pg_temp.g('p5'), '{"tipo":"Material","pdm":"Apito","codigo":"999444","descricao":"Apito","finalidade":"Nova 369"}', NULL, '{"nova":true}')$q$, 'não está mais cadastrada');

ROLLBACK;
