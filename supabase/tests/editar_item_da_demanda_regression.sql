-- ==============================================================================
-- REGRESSÃO — 20261231000370_editar_item_da_demanda.sql
-- Garante que:
--   1) só a unidade edita o item, enquanto a demanda está com ela, e quem abriu o item antes de outra troca é recusado;
--   2) mudar só quantidade, valor ou prazo mantém o pedido pendente, com a quantidade nova;
--   3) trocar o item, a área ou a finalidade cancela o pedido pendente e cria outro só se vier; sem código, ele é obrigatório;
--   4) trocar o item recusado libera o reenvio; o histórico diz o que mudou;
--   5) o valor dos complementos é guardado à parte; item em DFD continua travado.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/editar_item_da_demanda_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000370', 'admin.ed@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000370', 'pca.ed@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000370', 'c.ed@exemplo.gov.br', '{"nome":"Demandante"}'),
  ('f1000000-0000-0000-0000-000000000370', 'f1.ed@exemplo.gov.br', '{"nome":"Requisitante um"}'),
  ('f2000000-0000-0000-0000-000000000370', 'f2.ed@exemplo.gov.br', '{"nome":"Requisitante de outra"}');
INSERT INTO public.user_roles (user_id, role, role_id)
SELECT id, CASE WHEN email LIKE 'admin%' THEN 'admin' ELSE 'leitor' END, CASE WHEN email LIKE 'admin%' THEN 'admin' WHEN email LIKE 'pca%' THEN 'gestor_pca' ELSE 'demandante' END
  FROM auth.users WHERE email LIKE '%.ed@exemplo.gov.br';

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000370', 'role', 'authenticated')::TEXT, TRUE);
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
SELECT public.save_internal_department_atomic(NULL, 'T370D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T370E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T370C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T370D'));
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000370', pg_temp.id_de('T370C'));
SELECT public.definir_unidade_na_coleta('f1000000-0000-0000-0000-000000000370', pg_temp.id_de('T370D'));
SELECT public.definir_unidade_na_coleta('f2000000-0000-0000-0000-000000000370', pg_temp.id_de('T370E'));
SELECT public.definir_periodo_da_coleta(2099, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE);

SELECT pg_temp.como('c0');
SELECT set_config('t.d1', public.criar_demanda(2099)::TEXT, TRUE), set_config('t.d2', public.criar_demanda(2099)::TEXT, TRUE);
SELECT public.salvar_demanda(pg_temp.g('d1'), 'item', '{}', 'Primeira', 1), public.salvar_demanda(pg_temp.g('d2'), 'item', '{}', 'Segunda', 1);
SELECT pg_temp.novo(pg_temp.g('d1'), 'Pistola', 'Material', '111111'), pg_temp.novo(pg_temp.g('d1'), 'Colete', 'Material', '222222'), pg_temp.novo(pg_temp.g('d1'), 'Curso', 'Serviço', '3333'),
       pg_temp.novo(pg_temp.g('d1'), 'Notebook', 'Material', '444444', '{"tipo":"Item na tabela","item":"Notebook","pedido":"Orientar","uso":"y"}'),
       pg_temp.novo(pg_temp.g('d1'), 'Racao', 'Material', '', '{"tipo":"Classificar item","item":"Racao","pedido":"Achar","uso":"y"}'), pg_temp.novo(pg_temp.g('d2'), 'Radio', 'Material', '555555');
CREATE OR REPLACE FUNCTION pg_temp.pedido(p_num TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT p FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'pedidos') p WHERE p->>'num' = p_num; $$;
-- O item como está, com o que muda por cima: é o que a tela manda.
CREATE OR REPLACE FUNCTION pg_temp.com(p_pdm TEXT, p_muda JSONB) RETURNS JSONB LANGUAGE sql AS $$
  SELECT i || jsonb_build_object('antes', i) || p_muda FROM pg_temp.item(p_pdm) i; $$;
CREATE OR REPLACE FUNCTION pg_temp.edita(p_pdm TEXT, p_muda JSONB, p_pedido JSONB DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  SELECT public.editar_item_demanda((pg_temp.item(p_pdm)->>'id')::UUID, pg_temp.com(p_pdm, p_muda), p_pedido); $$;
CREATE OR REPLACE FUNCTION pg_temp.evento(p_trecho TEXT) RETURNS BOOLEAN LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM public.demandas_historico_de(pg_temp.g('d1')) h WHERE h.evento = p_trecho); $$;

-- 2) e 5)
SELECT set_config('t.n1', pg_temp.item('Notebook')->>'pedido', TRUE), set_config('t.velho', pg_temp.com('Notebook', '{}')::TEXT, TRUE);
SELECT pg_temp.edita('Notebook', '{"quantidade":7,"valorUnitario":150.5,"valorComplementos":50.5,"mes":"2099-09","adaptacoes":["Capa"]}', '{"tipo":"Item na tabela","item":"Notebook","pedido":"não deve nascer"}');
SELECT pg_temp.confere(i->>'pedido' = current_setting('t.n1') AND i->>'pedidoSituacao' = 'PENDENTE' AND (i->>'valorComplementos')::NUMERIC = 50.5 AND (i->>'valorUnitario')::NUMERIC = 150.5 AND i->'adaptacoes' = '["Capa"]', 'pedido mantido: ' || i::TEXT)
  FROM pg_temp.item('Notebook') i;
SELECT pg_temp.confere(pg_temp.evento('Mudou o item Notebook: quantidade de 2 para 7'), 'histórico da quantidade');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Notebook', '{"valorUnitario":10,"valorComplementos":20}')$q$, 'valor não pode');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Notebook', '{"quantidade":0}')$q$, 'quantidade');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Notebook', '{"prioridade":"Alta"}')$q$, 'prioridade é alta');

-- 3)
SELECT pg_temp.edita('Notebook', '{"finalidade":"Outra: Aulas","area":"Bombeiros"}', '{"tipo":"Item na tabela","item":"Notebook","pedido":"Orientar","campos":[["Área","Bombeiros"],["Quantidade","7"]]}');
SELECT pg_temp.confere(pg_temp.pedido(current_setting('t.n1'))->>'situacao' = 'CANCELADO' AND pg_temp.item('Notebook')->>'pedidoSituacao' = 'PENDENTE' AND pg_temp.item('Notebook')->>'pedido' <> current_setting('t.n1'), 'cancela e cria outro');
SELECT pg_temp.confere(pg_temp.evento('Mudou o item Notebook: área de PM para Bombeiros; finalidade de x para Aulas. Cancelou o pedido ' || current_setting('t.n1')), 'histórico da troca de uso');
SELECT pg_temp.edita('Notebook', '{"quantidade":9}');
SELECT pg_temp.confere(pg_temp.pedido(pg_temp.item('Notebook')->>'pedido')->'campos' = '[["Área","Bombeiros"],["Quantidade","9"]]', 'pedido segue com a quantidade nova');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Notebook', '{"codigo":""}')$q$, 'sem código precisa');
SELECT set_config('t.n1', pg_temp.item('Notebook')->>'pedido', TRUE);
SELECT pg_temp.edita('Notebook', '{"pdm":"Tablet","codigo":"777777","descricao":"Tablet 10","area":"PM","finalidade":"x"}');
SELECT pg_temp.confere(i->>'descricao' = 'Tablet 10' AND i->>'pedido' IS NULL AND pg_temp.pedido(current_setting('t.n1'))->>'situacao' = 'CANCELADO', 'troca do item') FROM pg_temp.item('Tablet') i;
SELECT pg_temp.confere(pg_temp.evento('Trocou o item Notebook (código 444444) por Tablet (código 777777): área de Bombeiros para PM; finalidade de Aulas para x. Cancelou o pedido ' || current_setting('t.n1')), 'histórico da troca');
-- Mesmo código com o nome escrito de outro jeito não é troca
SELECT pg_temp.edita('Tablet', '{"pdm":"TABLET","descricao":"outra"}');
SELECT pg_temp.confere(pg_temp.item('Tablet')->>'descricao' = 'Tablet 10', 'o código é que identifica');

-- 1)
SELECT pg_temp.recusa($q$SELECT public.editar_item_demanda((pg_temp.item('Tablet')->>'id')::UUID, current_setting('t.velho')::JSONB)$q$, 'mudou enquanto');
SELECT pg_temp.recusa($q$SELECT public.editar_item_demanda(gen_random_uuid(), '{}')$q$, 'já foi removido');
SELECT set_config('t.tablet', pg_temp.item('Tablet')->>'id', TRUE), set_config('t.pist', pg_temp.com('Pistola', '{"quantidade":5}')::TEXT, TRUE);
SELECT pg_temp.como('f1');
SELECT pg_temp.recusa($q$SELECT public.editar_item_demanda(pg_temp.g('tablet'), '{}')$q$, 'UNAUTHORIZED');

-- 4) Recusado: só reenvia depois da troca
SELECT pg_temp.como('c0');
SELECT public.enviar_demanda(pg_temp.g('d1'));
SELECT pg_temp.recusa($q$SELECT public.editar_item_demanda(pg_temp.g('Pistola'), current_setting('t.pist')::JSONB)$q$, 'não está mais com a unidade');
SELECT set_config('t.p2', pg_temp.pedido(pg_temp.item('Racao')->>'pedido')->>'id', TRUE);
SELECT pg_temp.como('b0');
SELECT public.decidir_pedido_demanda(pg_temp.g('p2'), FALSE, 'Fora do escopo');
SELECT pg_temp.como('c0');
SELECT pg_temp.edita('Racao', '{"quantidade":3}');
SELECT pg_temp.recusa($q$SELECT public.enviar_demanda(pg_temp.g('d1'))$q$, 'CGLIC recusou');
SELECT pg_temp.edita('Racao', '{"pdm":"Ração animal","codigo":"888888","descricao":"Ração animal"}');
SELECT public.enviar_demanda(pg_temp.g('d1'));

-- 5) Em DFD
SELECT pg_temp.como('f1');
SELECT public.analisar_demanda(pg_temp.g('d1'), TRUE);
SELECT set_config('t.dfd', public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Pistola')])::TEXT, TRUE);
RESET ROLE; UPDATE public.demandas SET situacao = 'DEVOLVIDA' WHERE id = pg_temp.g('d1'); SET LOCAL ROLE authenticated;
SELECT pg_temp.como('c0');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', '{"quantidade":5}')$q$, 'retirá-lo do DFD');

ROLLBACK;
