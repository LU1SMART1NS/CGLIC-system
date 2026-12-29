-- ==============================================================================
-- REGRESSÃO — 20261228000362_demandante_e_pontos_focais.sql
-- Garante que:
--   1) o Demandante não lê nenhuma linha de tabela ou view do sistema, só o próprio perfil e o próprio vínculo;
--   2) funções de leitura que não conferiam perfil não respondem a ele, e continuam respondendo aos outros perfis;
--   3) só o administrador liga a pessoa à Coordenação e escolhe o ponto focal;
--   4) uma Coordenação por Demandante; ponto focal de uma unidade só; titular e substituto diferentes;
--   5) quem perde o perfil perde a Coordenação; unidade com pessoas não é excluída nem muda de tipo.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/demandante_e_pontos_focais_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000362', 'admin.dem@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000362', 'pca.dem@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000362', 'dem1@exemplo.gov.br', '{"nome":"Demandante um"}'),
  ('d0000000-0000-0000-0000-000000000362', 'dem2@exemplo.gov.br', '{"nome":"Demandante dois"}'),
  ('e0000000-0000-0000-0000-000000000362', 'leitor.dem@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000362', 'admin', 'admin'),
  ('b0000000-0000-0000-0000-000000000362', 'leitor', 'gestor_pca'),
  ('c0000000-0000-0000-0000-000000000362', 'leitor', 'demandante'),
  ('d0000000-0000-0000-0000-000000000362', 'leitor', 'demandante'),
  ('e0000000-0000-0000-0000-000000000362', 'leitor', 'leitor');

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;
CREATE OR REPLACE FUNCTION pg_temp.id_de(p_sigla TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT id::TEXT FROM public.internal_departments WHERE sigla = p_sigla;
$$;
CREATE OR REPLACE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_caso TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHA: %', p_caso; END IF;
END;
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

-- Organograma, pelo administrador
SELECT pg_temp.como('a0000000-0000-0000-0000-000000000362');
SELECT public.save_internal_department_atomic(NULL, 'T362D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T362E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T362C', 'Coordenação um', NULL, TRUE, 'coordenacao', pg_temp.id_de('T362D'));
SELECT public.save_internal_department_atomic(NULL, 'T362F', 'Coordenação dois', NULL, TRUE, 'coordenacao', pg_temp.id_de('T362D'));

-- 3) e 4) Vínculos
SELECT public.definir_coordenacao_do_demandante('c0000000-0000-0000-0000-000000000362', pg_temp.id_de('T362C'));
SELECT public.definir_coordenacao_do_demandante('d0000000-0000-0000-0000-000000000362', pg_temp.id_de('T362C'));
SELECT public.definir_coordenacao_do_demandante('d0000000-0000-0000-0000-000000000362', pg_temp.id_de('T362F'));
SELECT pg_temp.confere((SELECT count(*) = 1 FROM public.demandas_vinculos WHERE user_id = 'd0000000-0000-0000-0000-000000000362'), 'uma Coordenação por pessoa');
SELECT pg_temp.recusa($q$SELECT public.definir_coordenacao_do_demandante('d0000000-0000-0000-0000-000000000362', pg_temp.id_de('T362D'))$q$, 'Coordenação ativa');
SELECT pg_temp.recusa($q$SELECT public.definir_coordenacao_do_demandante('e0000000-0000-0000-0000-000000000362', pg_temp.id_de('T362C'))$q$, 'perfil Demandante');

SELECT public.definir_ponto_focal(pg_temp.id_de('T362D'), 'c0000000-0000-0000-0000-000000000362', 'e0000000-0000-0000-0000-000000000362');
-- Troca titular e substituto de lugar na mesma gravação
SELECT public.definir_ponto_focal(pg_temp.id_de('T362D'), 'e0000000-0000-0000-0000-000000000362', 'c0000000-0000-0000-0000-000000000362');
SELECT pg_temp.recusa($q$SELECT public.definir_ponto_focal(pg_temp.id_de('T362E'), 'c0000000-0000-0000-0000-000000000362', NULL)$q$, 'já é Requisitante de T362D');
SELECT pg_temp.recusa($q$SELECT public.definir_ponto_focal(pg_temp.id_de('T362E'), NULL, 'd0000000-0000-0000-0000-000000000362')$q$, 'titular antes');
SELECT pg_temp.recusa($q$SELECT public.definir_ponto_focal(pg_temp.id_de('T362E'), 'd0000000-0000-0000-0000-000000000362', 'd0000000-0000-0000-0000-000000000362')$q$, 'pessoas diferentes');
SELECT pg_temp.recusa($q$SELECT public.definir_ponto_focal(pg_temp.id_de('T362C'), 'd0000000-0000-0000-0000-000000000362', NULL)$q$, 'de uma Diretoria');
SELECT pg_temp.recusa($q$SELECT public.definir_ponto_focal(pg_temp.id_de('T362E'), gen_random_uuid(), NULL)$q$, 'com perfil no sistema');
SELECT pg_temp.recusa($q$INSERT INTO public.demandas_vinculos (user_id, unidade_id, papel) VALUES ('d0000000-0000-0000-0000-000000000362', pg_temp.id_de('T362E'), 'TITULAR')$q$, 'permission denied');

SELECT pg_temp.como('b0000000-0000-0000-0000-000000000362');
SELECT pg_temp.confere((SELECT count(*) = 4 FROM public.demandas_vinculos_lista() WHERE email LIKE '%.dem@exemplo.gov.br' OR email LIKE 'dem_@exemplo.gov.br'), 'gestor de PCA vê os vínculos');
SELECT pg_temp.recusa($q$SELECT public.definir_ponto_focal('x', NULL, NULL)$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT public.definir_coordenacao_do_demandante('c0000000-0000-0000-0000-000000000362', NULL)$q$, 'UNAUTHORIZED');
SELECT pg_temp.como('e0000000-0000-0000-0000-000000000362');
SELECT pg_temp.recusa('SELECT * FROM public.demandas_vinculos_lista()', 'UNAUTHORIZED');
SELECT pg_temp.confere(public.usuario_ativo() AND NOT public.so_demandante() AND public.has_role('leitor'), 'a Consulta continua igual');
SELECT pg_temp.confere((SELECT count(*) > 0 FROM public.internal_departments), 'a Consulta lê as unidades');

-- 5) Unidade em uso
SELECT pg_temp.como('a0000000-0000-0000-0000-000000000362');
SELECT pg_temp.confere((SELECT em_uso FROM public.unidades_internas_em_uso() WHERE sigla = 'T362C'), 'unidade com pessoa está em uso');
SELECT pg_temp.recusa($q$SELECT public.delete_internal_department_atomic(pg_temp.id_de('T362C'))$q$, 'em uso');
SELECT pg_temp.recusa($q$SELECT public.save_internal_department_atomic(pg_temp.id_de('T362C'), 'T362C', 'Coordenação um', NULL, TRUE, 'coordenacao_geral', pg_temp.id_de('T362D'))$q$, 'tem pessoas da coleta');

-- 1) O que o Demandante lê
RESET ROLE;
CREATE TEMP TABLE t_alvos ON COMMIT DROP AS
  SELECT c.relname, c.relkind FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
     AND has_table_privilege('authenticated', c.oid, 'SELECT') AND c.relname <> 'user_roles';
GRANT SELECT ON t_alvos TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('c0000000-0000-0000-0000-000000000362');
DO $$
DECLARE t RECORD; v_n BIGINT; v_total INT := 0;
BEGIN
  FOR t IN SELECT * FROM t_alvos ORDER BY relname LOOP
    -- Views de soma devolvem uma linha mesmo sem dado: conta só linha com algum valor diferente de zero.
    BEGIN
      EXECUTE format($q$SELECT count(*) FROM public.%I x
        WHERE EXISTS (SELECT 1 FROM jsonb_each_text(jsonb_strip_nulls(to_jsonb(x))) e WHERE e.value NOT IN ('0', 'false', '[]', '{}', ''))$q$, t.relname) INTO v_n;
    EXCEPTION WHEN insufficient_privilege OR raise_exception THEN v_n := 0;
    END;
    IF v_n > 0 THEN RAISE EXCEPTION 'FALHA: o Demandante lê % linha(s) de %', v_n, t.relname; END IF;
    v_total := v_total + 1;
  END LOOP;
  RAISE NOTICE 'OK: % tabelas e views fechadas ao Demandante', v_total;
END $$;
SELECT pg_temp.confere((SELECT count(*) = 1 FROM public.user_roles), 'lê só o próprio perfil');
SELECT pg_temp.recusa($q$INSERT INTO public.user_roles (user_id, role, role_id) VALUES ('c0000000-0000-0000-0000-000000000362', 'admin', 'admin')$q$, 'row-level security');
SELECT pg_temp.confere((SELECT count(*) = 2 AND bool_or(papel = 'COORDENACAO' AND sigla = 'T362C' AND superior = 'Diretoria um') FROM public.meus_vinculos_demandas()), 'lê os próprios vínculos');
SELECT pg_temp.confere(public.conta_ativa() AND NOT public.usuario_ativo() AND public.so_demandante() AND NOT public.has_role('leitor'), 'sem autoridade fora da coleta');
SELECT pg_temp.recusa('SELECT * FROM public.get_system_users()', 'UNAUTHORIZED');
SELECT pg_temp.recusa('SELECT * FROM public.prever_vinculos_automaticos_interna(NULL)', 'permission denied');

-- 2) Funções com a conferência (uma migration futura que as recrie precisa manter so_demandante)
RESET ROLE;
DO $$
DECLARE v TEXT;
BEGIN
  SELECT string_agg(n, ', ') INTO v
    FROM unnest(ARRAY['prever_vinculos_automaticos', 'atas_prazo_a_confirmar', 'fisc_regras_dos_contratos', 'nota_siafi_no_contrato',
                      'tarefas_do_pregao_ata', 'emendas_reservado_do_item', 'reajuste_reservas_de_emenda']) n
   WHERE NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = n
                      AND p.prosrc ~ 'so_demandante|has_role|has_permission|usuario_ativo');
  IF v IS NOT NULL THEN RAISE EXCEPTION 'FALHA: respondem ao Demandante: %', v; END IF;
  SELECT string_agg(c.relname, ', ') INTO v
    FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v' AND has_table_privilege('authenticated', c.oid, 'SELECT')
     AND COALESCE(array_to_string(c.reloptions, ','), '') !~ 'security_invoker=(true|on|1)'
     AND pg_get_viewdef(c.oid) !~ 'has_permission|has_role|usuario_ativo|so_demandante';
  IF v IS NOT NULL THEN RAISE EXCEPTION 'FALHA: views sem conferência de perfil: %', v; END IF;
END $$;

-- 5) Troca de perfil e conta desativada
UPDATE public.user_roles SET role_id = 'leitor' WHERE user_id = 'c0000000-0000-0000-0000-000000000362';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.demandas_vinculos WHERE user_id = 'c0000000-0000-0000-0000-000000000362' AND papel = 'COORDENACAO') THEN
    RAISE EXCEPTION 'FALHA: perdeu o perfil e ficou com a Coordenação';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.demandas_vinculos WHERE user_id = 'c0000000-0000-0000-0000-000000000362' AND papel = 'SUBSTITUTO') THEN
    RAISE EXCEPTION 'FALHA: a troca de perfil não deveria tirar o ponto focal';
  END IF;
END $$;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = 'd0000000-0000-0000-0000-000000000362';
SET LOCAL ROLE authenticated;
SELECT pg_temp.como('d0000000-0000-0000-0000-000000000362');
SELECT pg_temp.confere(NOT public.conta_ativa() AND (SELECT count(*) = 0 FROM public.meus_vinculos_demandas()), 'desativado não lê nada');

ROLLBACK;
