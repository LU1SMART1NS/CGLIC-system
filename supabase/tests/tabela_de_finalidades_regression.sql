-- ==============================================================================
-- REGRESSÃO — 20261230000364_tabela_de_finalidades.sql
-- Garante que:
--   1) só a CGLIC (pca.manage) muda a tabela, e o navegador não lê nem grava as tabelas direto;
--   2) a Coordenação só recebe a finalidade confirmada, e nela só o item com código e com instituição;
--   3) mudar os itens devolve a finalidade para "a revisar"; mudar o nome ou a observação, não;
--   4) o mesmo código serve a duas finalidades sem se repetir no catálogo; mover e incluir também funcionam;
--   5) instituição em uso e finalidade com itens não são excluídas.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/tabela_de_finalidades_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('b0000000-0000-0000-0000-000000000364', 'pca.fin@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000364', 'dem.fin@exemplo.gov.br', '{"nome":"Demandante teste"}');
INSERT INTO public.user_roles (user_id, role, role_id) VALUES
  ('b0000000-0000-0000-0000-000000000364', 'leitor', 'gestor_pca'), ('c0000000-0000-0000-0000-000000000364', 'leitor', 'demandante');

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000364', 'role', 'authenticated')::TEXT, TRUE);
$$;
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
-- A finalidade (pelo nome) e a instituição (pela sigla) como a pessoa vê
CREATE OR REPLACE FUNCTION pg_temp.fin(p_nome TEXT) RETURNS JSONB LANGUAGE sql AS $$ SELECT f FROM jsonb_array_elements(public.finalidades_da_coleta()->'finalidades') f WHERE f->>'nome' = p_nome; $$;
CREATE OR REPLACE FUNCTION pg_temp.fid(p_nome TEXT) RETURNS UUID LANGUAGE sql AS $$ SELECT (pg_temp.fin(p_nome)->>'id')::UUID; $$;
CREATE OR REPLACE FUNCTION pg_temp.inst(p_sigla TEXT) RETURNS UUID LANGUAGE sql AS $$ SELECT (i->>'id')::UUID FROM jsonb_array_elements(public.finalidades_da_coleta()->'instituicoes') i WHERE i->>'sigla' = p_sigla; $$;
CREATE OR REPLACE FUNCTION pg_temp.item(p_pdm TEXT) RETURNS UUID LANGUAGE sql AS $$ SELECT (i->>'id')::UUID FROM jsonb_array_elements(public.finalidades_da_coleta()->'itens') i WHERE i->>'pdm' = p_pdm; $$;

-- Carga inicial: toda a revisar, sem item com código e papel de avaliação trocados
SELECT pg_temp.confere(NOT EXISTS (SELECT 1 FROM public.demandas_finalidades_itens fi JOIN public.demandas_catalogo c ON c.id = fi.item_id WHERE (c.codigo IS NULL) <> (fi.papel = 'Código em avaliação')), 'carga coerente');

SET LOCAL ROLE authenticated;

-- 1) Só a CGLIC
SELECT pg_temp.como('c0');
SELECT pg_temp.recusa($$SELECT public.salvar_finalidade(NULL, 'T364 A', '')$$, 'Só o coordenador e o gestor');
SELECT pg_temp.recusa($$SELECT public.incluir_instituicao_demandas('T364', 'T364')$$, 'Só o coordenador e o gestor');
SELECT pg_temp.recusa($$SELECT * FROM public.demandas_finalidades$$, 'permission denied');
SELECT pg_temp.recusa($$SELECT public.finalidade_mudou(gen_random_uuid())$$, 'permission denied');

SELECT pg_temp.como('b0');
SELECT public.salvar_finalidade(NULL, 'T364 A', 'uso');
SELECT public.salvar_finalidade(NULL, 'T364 B', '');
SELECT pg_temp.recusa($$SELECT public.salvar_finalidade(NULL, ' t364 a ', '')$$, 'Já existe uma finalidade');
SELECT public.incluir_instituicao_demandas('Instituição T364', 't364');
SELECT pg_temp.recusa($$SELECT public.incluir_instituicao_demandas('Outra', 'T364')$$, 'Já existe uma instituição');
SELECT public.incluir_item_finalidade(pg_temp.fid('T364 A'), '{"codigo":"999364","codigoPdm":999,"pdm":"Item T364","descricao":"Item de teste"}');
SELECT public.incluir_item_finalidade(pg_temp.fid('T364 A'), '{"pdm":"Sem código T364"}');
SELECT pg_temp.recusa($$SELECT public.incluir_item_finalidade(pg_temp.fid('T364 A'), '{"codigo":"999364","pdm":"Item T364"}')$$, 'já está na finalidade');
SELECT pg_temp.recusa($$SELECT public.incluir_item_finalidade(pg_temp.fid('T364 A'), '{"codigo":"12a","pdm":"X"}')$$, 'só números');

-- 2) Confirmar pede item com código e instituição; a Coordenação só vê o que orienta
SELECT pg_temp.recusa($$SELECT public.confirmar_finalidade(pg_temp.fid('T364 A'), TRUE)$$, 'ao menos um item');
SELECT public.mudar_itens_finalidade(pg_temp.fid('T364 A'), ARRAY[pg_temp.item('Item T364'), pg_temp.item('Sem código T364')], NULL, pg_temp.inst('T364'), TRUE);
SELECT pg_temp.recusa($$SELECT public.mudar_itens_finalidade(pg_temp.fid('T364 A'), ARRAY[pg_temp.item('Sem código T364')], 'Indicado')$$, 'fica em avaliação');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(pg_temp.fin('T364 A') IS NULL AND pg_temp.item('Item T364') IS NULL, 'a revisar não aparece para a Coordenação');
SELECT pg_temp.como('b0');
SELECT public.confirmar_finalidade(pg_temp.fid('T364 A'), TRUE);
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(jsonb_array_length(pg_temp.fin('T364 A')->'itens') = 1 AND pg_temp.item('Sem código T364') IS NULL, 'só o item com código aparece');

-- 3) O que tira e o que não tira a confirmação
SELECT pg_temp.como('b0');
SELECT public.salvar_finalidade(pg_temp.fid('T364 A'), 'T364 A', 'outro uso');
SELECT public.detalhar_item_finalidade(pg_temp.fid('T364 A'), pg_temp.item('Item T364'), 'Obs', 'apelido', ARRAY['Capa', ' ', 'Bolsa ']);
SELECT pg_temp.confere((pg_temp.fin('T364 A')->>'ok')::BOOLEAN AND pg_temp.fin('T364 A')#>>'{itens,0,adaptacoes}' = '["Capa", "Bolsa"]', 'texto e detalhes mantêm a confirmação');
SELECT public.mudar_itens_finalidade(pg_temp.fid('T364 A'), ARRAY[pg_temp.item('Item T364')], 'Alternativa');
SELECT pg_temp.confere(NOT (pg_temp.fin('T364 A')->>'ok')::BOOLEAN, 'mudar o item volta a revisar');

-- 4) Incluir também e mover
SELECT public.levar_itens_finalidade(jsonb_build_array(jsonb_build_object('finalidade', pg_temp.fid('T364 A'), 'item', pg_temp.item('Item T364'))), pg_temp.fid('T364 B'), FALSE);
SELECT pg_temp.confere(jsonb_array_length(pg_temp.fin('T364 A')->'itens') = 2 AND pg_temp.fin('T364 B')#>>'{itens,0,papel}' = 'Alternativa'
  AND jsonb_array_length(pg_temp.fin('T364 B')#>'{itens,0,inst}') = 1, 'incluir também leva a sugestão e as instituições');
SELECT public.levar_itens_finalidade(jsonb_build_array(jsonb_build_object('finalidade', pg_temp.fid('T364 A'), 'item', pg_temp.item('Item T364')),
  jsonb_build_object('finalidade', pg_temp.fid('T364 A'), 'item', pg_temp.item('Sem código T364'))), pg_temp.fid('T364 B'), TRUE);
SELECT pg_temp.confere(jsonb_array_length(pg_temp.fin('T364 A')->'itens') = 0 AND jsonb_array_length(pg_temp.fin('T364 B')->'itens') = 2, 'mover tira da origem');

-- 5) Exclusões
SELECT pg_temp.recusa($$SELECT public.excluir_instituicao_demandas(pg_temp.inst('T364'))$$, 'ainda está marcada');
SELECT pg_temp.recusa($$SELECT public.excluir_finalidade(pg_temp.fid('T364 B'))$$, 'ainda tem itens');
SELECT public.excluir_finalidade(pg_temp.fid('T364 A'));
SELECT public.retirar_item_finalidade(pg_temp.fid('T364 B'), pg_temp.item('Item T364'));
SELECT public.retirar_item_finalidade(pg_temp.fid('T364 B'), pg_temp.item('Sem código T364'));
SELECT public.excluir_finalidade(pg_temp.fid('T364 B'));
SELECT public.excluir_instituicao_demandas(pg_temp.inst('T364'));
SELECT pg_temp.confere(pg_temp.item('Item T364') IS NULL AND pg_temp.inst('T364') IS NULL AND pg_temp.fin('T364 B') IS NULL, 'tudo excluído, sem sobra no catálogo');

ROLLBACK;
