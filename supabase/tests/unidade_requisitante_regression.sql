-- ==============================================================================
-- REGRESSÃO — 20261231000366_unidade_requisitante.sql
-- Garante que:
--   1) a Diretoria nova nasce requisitante, as outras não, e salvar sem informar mantém a marca;
--   2) a demanda vai para a requisitante mais próxima, a própria unidade inclusive;
--   3) na unidade requisitante, a mesma pessoa coloca, recebe e aceita; na comum, não aceita;
--   4) só se liga pessoa a unidade ativa que tenha requisitante; unidade sem tipo pode ser requisitante;
--   5) desmarcar não deixa pessoa sem requisitante nem demanda enviada sem quem a analise.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/unidade_requisitante_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000366', 'admin.req@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('c0000000-0000-0000-0000-000000000366', 'c.req@exemplo.gov.br', '{"nome":"Pessoa da Coordenação"}'),
  ('d0000000-0000-0000-0000-000000000366', 'd.req@exemplo.gov.br', '{"nome":"Pessoa da Diretoria"}'),
  ('f0000000-0000-0000-0000-000000000366', 'g.req@exemplo.gov.br', '{"nome":"Pessoa da Geral"}');
INSERT INTO public.user_roles (user_id, role, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000366', 'admin', 'admin'),
  ('c0000000-0000-0000-0000-000000000366', 'leitor', 'demandante'),
  ('d0000000-0000-0000-0000-000000000366', 'leitor', 'demandante'),
  ('f0000000-0000-0000-0000-000000000366', 'leitor', 'leitor');
INSERT INTO public.internal_departments (id, sigla, nome_completo) VALUES ('t366s', 'T366S', 'Comissão sem tipo');

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000366', 'role', 'authenticated')::TEXT, TRUE);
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
CREATE OR REPLACE FUNCTION pg_temp.ve(p_caminho TEXT) RETURNS JSONB LANGUAGE sql AS $$ SELECT public.demandas_da_coleta(2097) #> p_caminho::TEXT[]; $$;
CREATE OR REPLACE FUNCTION pg_temp.v(p_caminho TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT public.demandas_da_coleta(2097) #>> p_caminho::TEXT[]; $$;
CREATE OR REPLACE FUNCTION pg_temp.hoje(p_dias INTEGER) RETURNS DATE LANGUAGE sql AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::DATE + p_dias; $$;

CREATE OR REPLACE FUNCTION pg_temp.req(p_sigla TEXT) RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT requisitante FROM public.internal_departments WHERE sigla = p_sigla; $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a0');
-- 1) Marca
SELECT public.save_internal_department_atomic(NULL, 'T366D', 'Diretoria', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T366G', 'Coordenação-Geral', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T366D'));
SELECT public.save_internal_department_atomic(NULL, 'T366C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T366G'));
SELECT pg_temp.confere(pg_temp.req('T366D') AND NOT pg_temp.req('T366G') AND NOT pg_temp.req('T366C'), 'só a Diretoria nasce requisitante');
SELECT public.save_internal_department_atomic(pg_temp.id_de('T366G'), 'T366G', 'Coordenação-Geral', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T366D'), TRUE);
SELECT public.save_internal_department_atomic(pg_temp.id_de('T366G'), 'T366G', 'Geral renomeada', NULL, TRUE);
SELECT pg_temp.confere(pg_temp.req('T366G'), 'salvar sem informar mantém a marca');

-- 4) Ligação
SELECT pg_temp.recusa($q$SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000366', 't366s')$q$, 'não é requisitante nem está ligada');
SELECT public.save_internal_department_atomic('t366s', 'T366S', 'Comissão sem tipo', NULL, TRUE, NULL, NULL, TRUE);
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000366', 't366s');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic('t366s', 'T366S', 'Comissão sem tipo', NULL, TRUE, NULL, NULL, FALSE)$q$, 'ficaria sem unidade requisitante');
SELECT public.save_internal_department_atomic('t366s', 'T366S', 'Comissão', NULL, TRUE, 'coordenacao', pg_temp.id_de('T366D'), TRUE);
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000366', pg_temp.id_de('T366C'));
SELECT public.definir_unidade_na_coleta('d0000000-0000-0000-0000-000000000366', pg_temp.id_de('T366D'));
SELECT public.definir_periodo_da_coleta(2097, pg_temp.hoje(0), pg_temp.hoje(1));

-- 2) Caminho: a Coordenação-Geral marcada recebe antes da Diretoria
SELECT pg_temp.como('c0');
SELECT pg_temp.recusa('SELECT public.definir_unidade_na_coleta(auth.uid(), NULL)', 'UNAUTHORIZED');
SELECT public.criar_demanda(2097);
SELECT pg_temp.confere(pg_temp.v('{demandas,0,dir}') = 'T366G' AND pg_temp.v('{pontoFocalDe}') IS NULL, 'vai para a requisitante mais próxima');
SELECT set_config('t.demanda', pg_temp.v('{demandas,0,id}'), TRUE);
SELECT public.incluir_item_demanda(current_setting('t.demanda')::UUID, '{"pdm":"Colete","area":"PM","finalidade":"x","codigo":"123456","descricao":"d","quantidade":5,"valorUnitario":10,"mes":"2097-06"}');
SELECT public.salvar_demanda(current_setting('t.demanda')::UUID, 'item', '{}', 'Justificativa', 1);
SELECT pg_temp.recusa($q$SELECT public.enviar_demanda(current_setting('t.demanda')::UUID)$q$, 'T366G ainda não tem Requisitante');
SELECT pg_temp.como('a0');
SELECT public.definir_unidade_na_coleta('f0000000-0000-0000-0000-000000000366', pg_temp.id_de('T366G'));
SELECT pg_temp.como('c0');
SELECT public.enviar_demanda(current_setting('t.demanda')::UUID);
SELECT pg_temp.recusa($q$SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE)$q$, 'Só o Requisitante');
SELECT pg_temp.como('d0');
SELECT pg_temp.confere(jsonb_array_length(pg_temp.ve('{demandas}')) = 0, 'a Diretoria não vê a que foi para a Coordenação-Geral');
SELECT pg_temp.recusa($q$SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE)$q$, 'Só o Requisitante');
SELECT pg_temp.como('f0');
SELECT pg_temp.confere(pg_temp.v('{pontoFocalDe}') = pg_temp.id_de('T366G') AND pg_temp.v('{diretorias,0,coordenacoes,0,sigla}') = 'T366C' AND pg_temp.v('{diretorias,0,pontoFocal}') = 'Pessoa da Geral', 'com perfil Consulta, recebe');
SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE);

-- 3) A mesma pessoa coloca e aceita
SELECT pg_temp.como('d0');
SELECT set_config('t.demanda', public.criar_demanda(2097)::TEXT, TRUE);
SELECT public.incluir_item_demanda(current_setting('t.demanda')::UUID, '{"pdm":"Colete","area":"PM","finalidade":"x","codigo":"123456","descricao":"d","quantidade":5,"valorUnitario":10,"mes":"2097-06"}');
SELECT public.salvar_demanda(current_setting('t.demanda')::UUID, 'item', '{}', 'Justificativa', 1);
SELECT public.enviar_demanda(current_setting('t.demanda')::UUID);
SELECT public.analisar_demanda(current_setting('t.demanda')::UUID, TRUE);
SELECT pg_temp.confere(pg_temp.v('{demandas,0,situacao}') = 'ACEITA' AND pg_temp.v('{demandas,0,dir}') = 'T366D', 'Demandante e Requisitante na mesma pessoa');

-- 5) Desmarcar
SELECT pg_temp.como('a0');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(pg_temp.id_de('T366G'), 'T366G', 'Geral', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T366D'), FALSE)$q$, 'já recebeu demandas');
SELECT public.save_internal_department_atomic('t366s', 'T366S', 'Comissão', NULL, TRUE, 'coordenacao', pg_temp.id_de('T366D'), FALSE);
SELECT pg_temp.confere(NOT pg_temp.req('T366S'), 'sem demanda e com requisitante acima, desmarca');
SELECT public.definir_unidade_na_coleta('d0000000-0000-0000-0000-000000000366', NULL);
SELECT pg_temp.confere((SELECT count(*) = 2 FROM public.demandas_vinculos_lista() WHERE email LIKE '%.req@exemplo.gov.br'), 'desligada');

ROLLBACK;
