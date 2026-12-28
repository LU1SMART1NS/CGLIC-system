-- ==============================================================================
-- REGRESSÃO — 20261228000361_unidades_internas_tipo_e_superior.sql
-- Garante que:
--   1) o Gestor de PCA cadastra; o perfil Consulta, não;
--   2) Diretoria não tem superior; Coordenação-Geral liga-se a Diretoria; Coordenação, a uma das duas;
--   3) sem p_tipo, o tipo e a unidade superior ficam como estão;
--   4) unidade com outras ativas ligadas a ela não é desativada (pelas duas funções) nem excluída;
--   5) não se reativa unidade com a superior desativada, nem se muda o tipo deixando filha sem lugar.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/unidades_internas_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000360', 'pca.unid@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000360', 'consulta.unid@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000360', 'leitor', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000360', 'leitor', 'leitor');

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;
CREATE OR REPLACE FUNCTION pg_temp.id_de(p_sigla TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT id::TEXT FROM public.internal_departments WHERE sigla = p_sigla;
$$;
CREATE OR REPLACE FUNCTION pg_temp.recusa(p_sql TEXT, p_trecho TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%' || p_trecho || '%' THEN
      RAISE EXCEPTION 'FALHA: esperava "%", veio "%"', p_trecho, SQLERRM;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'FALHA: deveria recusar (%): %', p_trecho, p_sql;
END;
$$;

SET LOCAL ROLE authenticated;

-- 1) Permissão
SELECT pg_temp.como('b0000000-0000-0000-0000-000000000360');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(NULL, 'T360X', 'Diretoria X', NULL, TRUE, 'diretoria', NULL)$q$, 'UNAUTHORIZED');
SELECT pg_temp.como('a0000000-0000-0000-0000-000000000360');
SELECT public.save_internal_department_atomic(NULL, 'T360D', 'Diretoria de teste', NULL, TRUE, 'diretoria', NULL);

-- 2) Organograma
SELECT public.save_internal_department_atomic(NULL, 'T360CG', 'Coordenação-Geral de teste', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T360D'));
SELECT public.save_internal_department_atomic(NULL, 'T360C', 'Coordenação de teste', NULL, TRUE, 'coordenacao', pg_temp.id_de('T360CG'));
SELECT public.save_internal_department_atomic(NULL, 'T360C2', 'Coordenação ligada à Diretoria', NULL, TRUE, 'coordenacao', pg_temp.id_de('T360D'));
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(NULL, 'T360E', 'X', NULL, TRUE, 'diretoria', pg_temp.id_de('T360D'))$q$, 'não têm unidade superior');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(NULL, 'T360E', 'X', NULL, TRUE, 'coordenacao', NULL)$q$, 'Informe a unidade superior');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(NULL, 'T360E', 'X', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T360CG'))$q$, 'ligada a uma Diretoria');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(NULL, 'T360E', 'X', NULL, TRUE, 'coordenacao', pg_temp.id_de('T360C'))$q$, 'ligada a uma Coordenação-Geral');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(NULL, 'T360E', 'X', NULL, TRUE, 'setor', NULL)$q$, 'Tipo de unidade inválido');

-- 3) Chamada antiga, de 5 parâmetros
SELECT public.save_internal_department_atomic(pg_temp.id_de('T360C'), 'T360C', 'Coordenação renomeada', NULL, TRUE);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.internal_departments WHERE sigla = 'T360C' AND nome_completo = 'Coordenação renomeada'
                  AND tipo = 'coordenacao' AND superior_id = pg_temp.id_de('T360CG')) THEN
    RAISE EXCEPTION 'FALHA: salvar sem o tipo mexeu no vínculo';
  END IF;
END $$;

-- 4) Unidade com outras ligadas a ela
SELECT pg_temp.recusa($q$SELECT public.delete_internal_department_atomic(pg_temp.id_de('T360CG'), TRUE)$q$, 'DEPARTMENT_HAS_ACTIVE_CHILDREN');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(pg_temp.id_de('T360CG'), 'T360CG', 'X', NULL, FALSE)$q$, 'DEPARTMENT_HAS_ACTIVE_CHILDREN');
SELECT pg_temp.recusa($q$SELECT public.delete_internal_department_atomic(pg_temp.id_de('T360CG'), FALSE)$q$, 'CANNOT_DELETE');
DO $$ BEGIN
  IF NOT (SELECT em_uso FROM public.unidades_internas_em_uso() WHERE sigla = 'T360CG')
     OR (SELECT em_uso FROM public.unidades_internas_em_uso() WHERE sigla = 'T360C') THEN
    RAISE EXCEPTION 'FALHA: uso da unidade com outras ligadas a ela';
  END IF;
END $$;

-- 5) Tipo e reativação
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(pg_temp.id_de('T360CG'), 'T360CG', 'X', NULL, TRUE, 'coordenacao', pg_temp.id_de('T360D'))$q$, 'O tipo não pode mudar');
SELECT public.delete_internal_department_atomic(pg_temp.id_de('T360C'), TRUE);
SELECT public.delete_internal_department_atomic(pg_temp.id_de('T360CG'), TRUE);
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(pg_temp.id_de('T360C'), 'T360C', 'X', NULL, TRUE)$q$, 'está desativada');
SELECT public.save_internal_department_atomic(pg_temp.id_de('T360C'), 'T360C', 'Coordenação de teste', NULL, TRUE, 'coordenacao', pg_temp.id_de('T360D'));
SELECT public.delete_internal_department_atomic(pg_temp.id_de('T360CG'), FALSE);

RESET ROLE;
DO $$ BEGIN RAISE NOTICE 'OK: unidades internas com tipo e unidade superior'; END $$;
ROLLBACK;
