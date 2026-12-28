-- ==============================================================================
-- MIGRATION 362: PERFIL DEMANDANTE E PONTOS FOCAIS DA COLETA DE DEMANDAS
-- Versão: 20261228000362_demandante_e_pontos_focais.sql
--
-- Decisões 26, 37 e 38 (docs/pca/plano-do-modulo.md): quem é da Coordenação entra com o perfil Demandante, e só o
-- administrador (coordenador da CGLIC) dá o acesso, liga a pessoa à Coordenação e escolhe o ponto focal.
--
-- 1) Perfil 'demandante', sem nenhuma permissão dos outros módulos.
-- 2) Quem é de fora da CGLIC não pode ler o resto do sistema. A leitura de muitas tabelas é aberta a todo usuário ativo
--    (o corte por perfil é da tela), então o fechamento é aqui: usuario_ativo() passa a ser falso para quem só tem o
--    perfil Demandante. has_role, has_permission e a política "Somente usuario ativo" usam essa função: tudo nasce
--    fechado para ele, inclusive tabela nova. O que é da coleta usa conta_ativa(). Para os outros perfis nada muda.
-- 3) A política "Somente usuario ativo" entra nas tabelas com RLS que ficaram sem ela (o teste da 124 exige), e as views
--    e funções de leitura que não conferiam perfil deixam de responder ao Demandante.
-- 4) demandas_vinculos: a Coordenação de cada Demandante e o ponto focal (titular e substituto) de cada Diretoria.
-- 5) RPCs: definir_coordenacao_do_demandante e definir_ponto_focal (só admin); demandas_vinculos_lista (admin e gestor
--    de PCA); meus_vinculos_demandas (a própria pessoa).
-- 6) Unidade com pessoa ligada conta como em uso e não muda de tipo.
-- ==============================================================================

-- 1) Perfil
INSERT INTO public.roles (id, label, is_system) VALUES ('demandante', 'Demandante', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 2) Conta ativa x usuário ativo
CREATE OR REPLACE FUNCTION public.conta_ativa()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid())
     AND NOT EXISTS (
       SELECT 1
         FROM auth.users u
        WHERE u.id = auth.uid()
          AND u.banned_until IS NOT NULL
          AND u.banned_until > now()
     );
$$;
COMMENT ON FUNCTION public.conta_ativa() IS
  'Tem perfil e não está desativado, inclusive o Demandante (migration 362). Só para o que é da coleta de demandas.';
REVOKE ALL ON FUNCTION public.conta_ativa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conta_ativa() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.usuario_ativo()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.role_id IS DISTINCT FROM 'demandante'
     )
     AND NOT EXISTS (
       SELECT 1
         FROM auth.users u
        WHERE u.id = auth.uid()
          AND u.banned_until IS NOT NULL
          AND u.banned_until > now()
     );
$$;
COMMENT ON FUNCTION public.usuario_ativo() IS
  'Tem perfil da CGLIC e não está desativado. Falso para quem só é Demandante: é o que fecha o resto do sistema para ele (migration 362).';

-- Falso no servidor (sem auth.uid()): as rotinas agendadas continuam lendo tudo.
CREATE OR REPLACE FUNCTION public.so_demandante()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role_id = 'demandante')
     AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role_id IS DISTINCT FROM 'demandante');
$$;
REVOKE ALL ON FUNCTION public.so_demandante() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.so_demandante() TO authenticated, service_role;

-- 3) Tabelas sem a política restritiva
DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
       AND NOT EXISTS (SELECT 1 FROM pg_policies p
                        WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.policyname = 'Somente usuario ativo')
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()))',
      'Somente usuario ativo', t.relname
    );
  END LOOP;
END $$;

-- O Demandante lê o próprio perfil (a política permissiva só mostra a própria linha a quem não é admin). Não grava.
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.user_roles;
CREATE POLICY "Somente usuario ativo" ON public.user_roles AS RESTRICTIVE
  FOR ALL TO authenticated
  USING ((SELECT public.conta_ativa())) WITH CHECK ((SELECT public.usuario_ativo()));

-- Views que leem com o dono (sem security_invoker) e não conferiam o perfil. A definição de cada uma fica igual.
DO $$
DECLARE v RECORD;
BEGIN
  FOR v IN
    SELECT c.oid, c.relname, pg_get_viewdef(c.oid) AS def, c.reloptions
      FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v'
       AND has_table_privilege('authenticated', c.oid, 'SELECT')
       AND COALESCE(array_to_string(c.reloptions, ','), '') !~ 'security_invoker=(true|on|1)'
       AND pg_get_viewdef(c.oid) !~ 'has_permission|has_role|usuario_ativo|so_demandante'
  LOOP
    EXECUTE format('CREATE OR REPLACE VIEW public.%I %s AS SELECT x.* FROM (%s) x WHERE NOT (SELECT public.so_demandante())',
      v.relname,
      CASE WHEN v.reloptions IS NULL THEN '' ELSE 'WITH (' || array_to_string(v.reloptions, ', ') || ')' END,
      rtrim(btrim(v.def), ';'));
  END LOOP;
END $$;

-- Funções de leitura que devolviam dados a qualquer conta: o corpo atual passa para <nome>_interna, fora do alcance do
-- navegador, e a de mesmo nome (mesma assinatura, permissões e dependências) não responde ao Demandante.
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid, p.proname, p.proname || '_interna' AS interna,
           pg_get_function_arguments(p.oid) AS args, pg_get_function_identity_arguments(p.oid) AS ident,
           pg_get_function_result(p.oid) AS ret,
           (SELECT COALESCE(string_agg('$' || i, ', '), '') FROM generate_series(1, p.pronargs) i) AS chamada
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN ('prever_vinculos_automaticos', 'atas_prazo_a_confirmar', 'fisc_regras_dos_contratos', 'nota_siafi_no_contrato',
                         'tarefas_do_pregao_ata', 'emendas_reservado_do_item', 'reajuste_reservas_de_emenda')
       AND p.prosrc !~ 'so_demandante'
  LOOP
    EXECUTE regexp_replace(pg_get_functiondef(f.oid), 'FUNCTION public\.' || f.proname || '\(', 'FUNCTION public.' || f.interna || '(');
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated', f.interna, f.ident);
    EXECUTE format(
      'CREATE OR REPLACE FUNCTION public.%I(%s) RETURNS %s LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp '
      'AS $f$ SELECT * FROM public.%I(%s) WHERE NOT public.so_demandante() $f$',
      f.proname, f.args, f.ret, f.interna, f.chamada);
  END LOOP;
END $$;

-- 4) Vínculos
CREATE TABLE IF NOT EXISTS public.demandas_vinculos (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  unidade_id  VARCHAR(50)  NOT NULL REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  papel       VARCHAR(12)  NOT NULL,
  criado_por  UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT demandas_vinculos_papel CHECK (papel IN ('COORDENACAO', 'TITULAR', 'SUBSTITUTO'))
);
-- Uma Coordenação por pessoa; ponto focal de uma unidade só (decisão 26); um titular e um substituto por unidade.
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_vinculos_coordenacao ON public.demandas_vinculos (user_id) WHERE papel = 'COORDENACAO';
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_vinculos_ponto_focal ON public.demandas_vinculos (user_id) WHERE papel <> 'COORDENACAO';
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_vinculos_papel ON public.demandas_vinculos (unidade_id, papel) WHERE papel <> 'COORDENACAO';
CREATE INDEX IF NOT EXISTS ix_demandas_vinculos_unidade ON public.demandas_vinculos (unidade_id);
CREATE INDEX IF NOT EXISTS ix_demandas_vinculos_criado_por ON public.demandas_vinculos (criado_por);
COMMENT ON TABLE public.demandas_vinculos IS
  'Coordenação de cada Demandante e ponto focal de cada Diretoria (migration 362). Grava só definir_coordenacao_do_demandante e definir_ponto_focal.';

ALTER TABLE public.demandas_vinculos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demandas_vinculos FROM anon, authenticated;
GRANT SELECT ON public.demandas_vinculos TO authenticated;
DROP POLICY IF EXISTS "Le vinculos das demandas" ON public.demandas_vinculos;
CREATE POLICY "Le vinculos das demandas" ON public.demandas_vinculos FOR SELECT TO authenticated
  USING ((SELECT public.has_permission('pca.manage')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.demandas_vinculos;
CREATE POLICY "Somente usuario ativo" ON public.demandas_vinculos AS RESTRICTIVE
  FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));

-- Quem deixa de ser Demandante perde a Coordenação. O ponto focal pode ter outro perfil, e fica.
CREATE OR REPLACE FUNCTION public.trg_demandante_sem_perfil()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.demandas_vinculos v
   WHERE v.user_id = OLD.user_id AND v.papel = 'COORDENACAO'
     AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = OLD.user_id AND r.role_id = 'demandante');
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_demandante_sem_perfil() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_demandante_sem_perfil ON public.user_roles;
CREATE TRIGGER trg_demandante_sem_perfil AFTER UPDATE OF role_id OR DELETE ON public.user_roles
  FOR EACH ROW WHEN (OLD.role_id = 'demandante') EXECUTE FUNCTION public.trg_demandante_sem_perfil();

-- 5) RPCs
CREATE OR REPLACE FUNCTION public.definir_coordenacao_do_demandante(p_user_id UUID, p_unidade_id VARCHAR)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id VARCHAR := NULLIF(btrim(COALESCE(p_unidade_id, '')), '');
  v_dep public.internal_departments%ROWTYPE;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o administrador liga a pessoa à Coordenação.' USING ERRCODE = '42501';
  END IF;
  IF v_id IS NULL THEN
    DELETE FROM public.demandas_vinculos WHERE user_id = p_user_id AND papel = 'COORDENACAO';
    RETURN jsonb_build_object('success', TRUE, 'unidade_id', NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user_id AND role_id = 'demandante') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Só quem tem o perfil Demandante é ligado a uma Coordenação.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_dep FROM public.internal_departments WHERE id = v_id FOR SHARE;
  IF NOT FOUND OR v_dep.tipo IS DISTINCT FROM 'coordenacao' OR NOT v_dep.ativo THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha uma Coordenação ativa de Unidades Internas.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.demandas_vinculos (user_id, unidade_id, papel, criado_por)
  VALUES (p_user_id, v_id, 'COORDENACAO', auth.uid())
  ON CONFLICT (user_id) WHERE papel = 'COORDENACAO'
  DO UPDATE SET unidade_id = EXCLUDED.unidade_id, criado_por = EXCLUDED.criado_por, criado_em = NOW();
  RETURN jsonb_build_object('success', TRUE, 'unidade_id', v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.definir_coordenacao_do_demandante(UUID, VARCHAR) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_coordenacao_do_demandante(UUID, VARCHAR) TO authenticated;

-- Grava titular e substituto juntos; nulo tira a pessoa.
CREATE OR REPLACE FUNCTION public.definir_ponto_focal(p_unidade_id VARCHAR, p_titular UUID, p_substituto UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_dep public.internal_departments%ROWTYPE;
  v_pessoa UUID;
  v_outra VARCHAR;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o administrador escolhe o ponto focal.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_dep FROM public.internal_departments WHERE id = btrim(COALESCE(p_unidade_id, '')) FOR UPDATE;
  IF NOT FOUND OR v_dep.tipo IS DISTINCT FROM 'diretoria' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O ponto focal é de uma Diretoria ou do Gabinete.' USING ERRCODE = '22023';
  END IF;
  IF p_titular IS NULL AND p_substituto IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha o titular antes do substituto.' USING ERRCODE = '22023';
  END IF;
  IF p_titular = p_substituto THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O titular e o substituto precisam ser pessoas diferentes.' USING ERRCODE = '22023';
  END IF;
  IF p_titular IS NOT NULL AND NOT v_dep.ativo THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade está desativada.' USING ERRCODE = '22023';
  END IF;
  FOREACH v_pessoa IN ARRAY array_remove(ARRAY[p_titular, p_substituto], NULL) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.user_roles r JOIN auth.users u ON u.id = r.user_id
                    WHERE r.user_id = v_pessoa AND (u.banned_until IS NULL OR u.banned_until <= now())) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha uma pessoa ativa e com perfil no sistema.' USING ERRCODE = '22023';
    END IF;
    SELECT d.sigla INTO v_outra FROM public.demandas_vinculos v JOIN public.internal_departments d ON d.id = v.unidade_id
     WHERE v.user_id = v_pessoa AND v.papel <> 'COORDENACAO' AND v.unidade_id <> v_dep.id;
    IF FOUND THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Esta pessoa já é ponto focal de %. Cada pessoa é ponto focal de uma unidade só.', v_outra USING ERRCODE = '22023';
    END IF;
  END LOOP;

  DELETE FROM public.demandas_vinculos WHERE unidade_id = v_dep.id AND papel <> 'COORDENACAO';
  INSERT INTO public.demandas_vinculos (user_id, unidade_id, papel, criado_por)
  SELECT x.pessoa, v_dep.id, x.papel, auth.uid()
    FROM (VALUES (p_titular, 'TITULAR'), (p_substituto, 'SUBSTITUTO')) x(pessoa, papel)
   WHERE x.pessoa IS NOT NULL;
  RETURN jsonb_build_object('success', TRUE, 'unidade_id', v_dep.id);
END;
$$;
REVOKE ALL ON FUNCTION public.definir_ponto_focal(VARCHAR, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_ponto_focal(VARCHAR, UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.demandas_vinculos_lista()
RETURNS TABLE (user_id UUID, nome TEXT, email TEXT, unidade_id VARCHAR, papel VARCHAR, ativo BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_permission('pca.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito ao coordenador e ao gestor de PCA.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT v.user_id,
         COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1))::TEXT,
         u.email::TEXT, v.unidade_id, v.papel,
         (u.banned_until IS NULL OR u.banned_until <= now())
    FROM public.demandas_vinculos v
    JOIN auth.users u ON u.id = v.user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.demandas_vinculos_lista() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.demandas_vinculos_lista() TO authenticated;

CREATE OR REPLACE FUNCTION public.meus_vinculos_demandas()
RETURNS TABLE (papel VARCHAR, sigla VARCHAR, nome TEXT, superior TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT v.papel, d.sigla, d.nome_completo::TEXT, s.nome_completo::TEXT
    FROM public.demandas_vinculos v
    JOIN public.internal_departments d ON d.id = v.unidade_id
    LEFT JOIN public.internal_departments s ON s.id = d.superior_id
   WHERE v.user_id = auth.uid() AND public.conta_ativa()
   ORDER BY v.papel;
$$;
REVOKE ALL ON FUNCTION public.meus_vinculos_demandas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meus_vinculos_demandas() TO authenticated;

-- 6) Uso da unidade
CREATE OR REPLACE FUNCTION public.uso_unidade_interna(p_sigla VARCHAR)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'alocacoes', a.n,
    'divisoes', d.n,
    'permissoes', p.n + v.n,
    'fiscalizacao', f.n,
    'pca', c.n,
    'unidades', s.n,
    'em_uso', (a.n + d.n + p.n + f.n + c.n + s.n + v.n) > 0
  )
  FROM (SELECT COUNT(*)::INTEGER AS n FROM public.arp_allocations WHERE unit_name = p_sigla) a,
       (SELECT COUNT(*)::INTEGER AS n FROM public.contrato_item_divisao_unidades WHERE unit_name = p_sigla) d,
       (SELECT COUNT(*)::INTEGER AS n FROM public.user_scope_assignments WHERE scope_type = 'UNIT' AND scope_value = p_sigla) p,
       (SELECT COUNT(*)::INTEGER AS n FROM public.fisc_contratos WHERE unidade_area = p_sigla) f,
       (SELECT COUNT(*)::INTEGER AS n FROM public.pca_areas WHERE sigla = p_sigla) c,
       (SELECT COUNT(*)::INTEGER AS n FROM public.internal_departments f JOIN public.internal_departments m ON m.id = f.superior_id WHERE m.sigla = p_sigla) s,
       (SELECT COUNT(*)::INTEGER AS n FROM public.demandas_vinculos x JOIN public.internal_departments m ON m.id = x.unidade_id WHERE m.sigla = p_sigla) v;
$$;
REVOKE ALL ON FUNCTION public.uso_unidade_interna(VARCHAR) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.unidades_internas_em_uso()
RETURNS TABLE (sigla VARCHAR, em_uso BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT d.sigla,
         EXISTS (SELECT 1 FROM public.arp_allocations a WHERE a.unit_name = d.sigla)
      OR EXISTS (SELECT 1 FROM public.contrato_item_divisao_unidades c WHERE c.unit_name = d.sigla)
      OR EXISTS (SELECT 1 FROM public.user_scope_assignments u WHERE u.scope_type = 'UNIT' AND u.scope_value = d.sigla)
      OR EXISTS (SELECT 1 FROM public.fisc_contratos f WHERE f.unidade_area = d.sigla)
      OR EXISTS (SELECT 1 FROM public.pca_areas p WHERE p.sigla = d.sigla)
      OR EXISTS (SELECT 1 FROM public.internal_departments s WHERE s.superior_id = d.id)
      OR EXISTS (SELECT 1 FROM public.demandas_vinculos v WHERE v.unidade_id = d.id)
    FROM public.internal_departments d
   WHERE public.usuario_ativo();
$$;
REVOKE ALL ON FUNCTION public.unidades_internas_em_uso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidades_internas_em_uso() TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_unidade_com_pessoas_nao_muda_tipo()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.demandas_vinculos WHERE unidade_id = NEW.id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade % tem pessoas da coleta de demandas ligadas a ela. Desligue-as antes de mudar o tipo.', NEW.sigla
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_unidade_com_pessoas_nao_muda_tipo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_unidade_com_pessoas_nao_muda_tipo ON public.internal_departments;
CREATE TRIGGER trg_unidade_com_pessoas_nao_muda_tipo BEFORE UPDATE OF tipo ON public.internal_departments
  FOR EACH ROW WHEN (OLD.tipo IS DISTINCT FROM NEW.tipo) EXECUTE FUNCTION public.trg_unidade_com_pessoas_nao_muda_tipo();

NOTIFY pgrst, 'reload schema';
