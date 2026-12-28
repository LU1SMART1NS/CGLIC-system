-- ==============================================================================
-- MIGRATION 361: TIPO E UNIDADE SUPERIOR NAS UNIDADES INTERNAS
-- Versão: 20261228000361_unidades_internas_tipo_e_superior.sql
--
-- Decisões de 28/12/2026 (docs/pca/plano-do-modulo.md, 25 e 29): a CGLIC cadastra as Diretorias, as
-- Coordenações-Gerais e as Coordenações; unidade extinta é desativada, e só depois das ativas abaixo dela.
--
-- 1) internal_departments ganha tipo ('diretoria', 'coordenacao_geral', 'coordenacao') e superior_id.
--    O Gabinete é uma unidade como as Diretorias: tipo 'diretoria', sem unidade superior.
--    Nas unidades que já existem, só o nome que começa com "Diretoria" ou "Gabinete" é classificado aqui; as
--    outras ficam sem tipo ("A classificar" na tela), porque a unidade superior não está no banco.
-- 2) save_internal_department_atomic: grava os dois campos e confere o organograma. Sem p_tipo, eles ficam como
--    estão (a tela antiga, aberta durante a publicação, continua salvando). A versão de 5 parâmetros sai, para a
--    API não ficar com duas funções de mesmo nome.
-- 3) delete_internal_department_atomic: não desativa unidade com outras ativas ligadas a ela.
-- 4) uso_unidade_interna e unidades_internas_em_uso: unidade com outras ligadas a ela conta como em uso.
-- 5) O perfil Gestor de PCA (gestor_pca) recebe departments.manage.
-- ==============================================================================

-- 1) Colunas
ALTER TABLE public.internal_departments
  ADD COLUMN IF NOT EXISTS tipo VARCHAR(20),
  ADD COLUMN IF NOT EXISTS superior_id VARCHAR(50);

ALTER TABLE public.internal_departments
  DROP CONSTRAINT IF EXISTS internal_departments_superior_fk,
  DROP CONSTRAINT IF EXISTS internal_departments_tipo_check,
  DROP CONSTRAINT IF EXISTS internal_departments_tipo_superior_check;
ALTER TABLE public.internal_departments
  ADD CONSTRAINT internal_departments_superior_fk
    FOREIGN KEY (superior_id) REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  ADD CONSTRAINT internal_departments_tipo_check
    CHECK (tipo IN ('diretoria', 'coordenacao_geral', 'coordenacao')),
  -- Sem tipo ou Diretoria: sem superior. Coordenação-Geral e Coordenação: com superior, que não é ela mesma.
  ADD CONSTRAINT internal_departments_tipo_superior_check
    CHECK ((COALESCE(tipo, 'diretoria') = 'diretoria') = (superior_id IS NULL) AND superior_id IS DISTINCT FROM id);

CREATE INDEX IF NOT EXISTS idx_internal_departments_superior ON public.internal_departments (superior_id);

COMMENT ON COLUMN public.internal_departments.tipo IS 'diretoria (inclui o Gabinete), coordenacao_geral ou coordenacao; nulo = a classificar.';
COMMENT ON COLUMN public.internal_departments.superior_id IS 'Unidade a que esta se liga (id). Nulo na Diretoria, no Gabinete e na unidade a classificar.';

UPDATE public.internal_departments
   SET tipo = 'diretoria'
 WHERE tipo IS NULL
   AND nome_completo ~* '^\s*(diretoria|gabinete)\M';

-- 2) Salvar
CREATE OR REPLACE FUNCTION public.exigir_sem_filhas_ativas(p_id VARCHAR, p_sigla VARCHAR)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_filhas TEXT;
BEGIN
  SELECT string_agg(sigla, ', ' ORDER BY sigla) INTO v_filhas
    FROM public.internal_departments
   WHERE superior_id = p_id AND ativo;
  IF v_filhas IS NOT NULL THEN
    RAISE EXCEPTION 'DEPARTMENT_HAS_ACTIVE_CHILDREN: A unidade "%" tem unidades ativas ligadas a ela (%). Desative-as ou mude o vínculo delas antes.', p_sigla, v_filhas
      USING ERRCODE = '22023';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.exigir_sem_filhas_ativas(VARCHAR, VARCHAR) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.save_internal_department_atomic(VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION public.save_internal_department_atomic(
  p_id VARCHAR(50) DEFAULT NULL,
  p_sigla VARCHAR(30) DEFAULT NULL,
  p_nome_completo VARCHAR(255) DEFAULT NULL,
  p_descricao TEXT DEFAULT NULL,
  p_ativo BOOLEAN DEFAULT TRUE,
  p_tipo TEXT DEFAULT NULL,
  p_superior_id VARCHAR(50) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id VARCHAR(50);
  v_sigla VARCHAR(30);
  v_nome_completo VARCHAR(255);
  v_descricao TEXT;
  v_ativo BOOLEAN;
  v_tipo VARCHAR(20);
  v_superior_id VARCHAR(50);
  v_atual public.internal_departments%ROWTYPE;
  v_sup public.internal_departments%ROWTYPE;
  v_filhas INTEGER;
  v_record RECORD;
BEGIN
  -- --------------------------------------------------------------------------
  -- PASSO 1: AUTORIZAÇÃO — permission (Fase 2B-3: a checagem antiga baseada
  -- em roles foi substituída por has_permission('departments.manage'); sem
  -- escopo adicional — ver justificativa no cabeçalho da migration 27)
  -- --------------------------------------------------------------------------
  IF NOT public.has_permission('departments.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a usuários com a permissão departments.manage.'
      USING ERRCODE = '42501';
  END IF;

  -- --------------------------------------------------------------------------
  -- PASSO 2: NORMALIZAÇÃO E VALIDAÇÕES DE ENTRADA
  -- --------------------------------------------------------------------------
  v_sigla := TRIM(UPPER(COALESCE(p_sigla, '')));
  v_nome_completo := TRIM(COALESCE(p_nome_completo, ''));
  v_descricao := NULLIF(TRIM(COALESCE(p_descricao, '')), '');
  v_ativo := COALESCE(p_ativo, TRUE);

  IF v_sigla = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A sigla do departamento é obrigatória.'
      USING ERRCODE = '22023';
  END IF;

  IF LENGTH(v_sigla) > 30 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A sigla do departamento não pode exceder 30 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  IF v_nome_completo = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O nome completo do departamento é obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  IF LENGTH(v_nome_completo) > 255 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O nome completo do departamento não pode exceder 255 caracteres.'
      USING ERRCODE = '22023';
  END IF;

  -- --------------------------------------------------------------------------
  -- PASSO 2B: TIPO E UNIDADE SUPERIOR (migration 361)
  -- Trava as gravações do organograma entre si: a conferência abaixo depende das outras linhas.
  -- --------------------------------------------------------------------------
  PERFORM pg_advisory_xact_lock(hashtext('internal_departments.organograma'));

  v_id := NULLIF(TRIM(COALESCE(p_id, '')), '');
  IF v_id IS NOT NULL THEN
    SELECT * INTO v_atual FROM public.internal_departments WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'DEPARTMENT_NOT_FOUND: Departamento com id "%" não encontrado.', v_id
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  v_tipo := NULLIF(LOWER(TRIM(COALESCE(p_tipo, ''))), '');
  IF v_tipo IS NULL THEN
    -- Sem o tipo (tela antiga ainda aberta): o tipo e a unidade superior ficam como estão.
    v_tipo := v_atual.tipo;
    v_superior_id := v_atual.superior_id;
  ELSE
    v_superior_id := NULLIF(TRIM(COALESCE(p_superior_id, '')), '');
    IF v_tipo NOT IN ('diretoria', 'coordenacao_geral', 'coordenacao') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Tipo de unidade inválido: "%".', p_tipo
        USING ERRCODE = '22023';
    END IF;
    IF v_tipo = 'diretoria' AND v_superior_id IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Diretoria e Gabinete não têm unidade superior.'
        USING ERRCODE = '22023';
    END IF;
    IF v_tipo <> 'diretoria' AND v_superior_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a unidade superior.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_superior_id IS NOT NULL THEN
    SELECT * INTO v_sup FROM public.internal_departments WHERE id = v_superior_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade superior não existe mais no cadastro.'
        USING ERRCODE = '22023';
    END IF;
    IF v_sup.id = v_id
       OR v_sup.tipo IS NULL
       OR (v_tipo = 'coordenacao_geral' AND v_sup.tipo <> 'diretoria')
       OR (v_tipo = 'coordenacao' AND v_sup.tipo NOT IN ('diretoria', 'coordenacao_geral')) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: %', CASE v_tipo
        WHEN 'coordenacao_geral' THEN 'A Coordenação-Geral fica ligada a uma Diretoria ou ao Gabinete.'
        ELSE 'A Coordenação fica ligada a uma Coordenação-Geral, a uma Diretoria ou ao Gabinete.' END
        USING ERRCODE = '22023';
    END IF;
    IF v_ativo AND NOT v_sup.ativo THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade superior "%" está desativada. Reative-a antes ou escolha outra.', v_sup.sigla
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_id IS NOT NULL THEN
    IF v_tipo IS DISTINCT FROM v_atual.tipo THEN
      SELECT COUNT(*) INTO v_filhas FROM public.internal_departments
       WHERE superior_id = v_id
         AND NOT (v_tipo = 'diretoria' OR (v_tipo = 'coordenacao_geral' AND tipo = 'coordenacao'));
      IF v_filhas > 0 THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: O tipo não pode mudar: % unidade(s) ligada(s) a "%" não cabem no novo tipo. Mude o vínculo delas antes.', v_filhas, v_atual.sigla
          USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_atual.ativo AND NOT v_ativo THEN
      PERFORM public.exigir_sem_filhas_ativas(v_id, v_atual.sigla);
    END IF;
  END IF;

  -- --------------------------------------------------------------------------
  -- PASSO 3: EXECUÇÃO DE CRIAÇÃO (INSERT) OU ATUALIZAÇÃO (UPDATE)
  -- --------------------------------------------------------------------------
  IF v_id IS NULL THEN
    -- Inserção: Valida se a sigla já existe
    IF EXISTS (SELECT 1 FROM public.internal_departments WHERE sigla = v_sigla) THEN
      RAISE EXCEPTION 'DUPLICATE_DEPARTMENT: Já existe um departamento cadastrado com a sigla "%".', v_sigla
        USING ERRCODE = '23505';
    END IF;

    -- Gera ID determinístico no backend
    v_id := 'dep-' || gen_random_uuid()::text;

    INSERT INTO public.internal_departments (
      id,
      sigla,
      nome_completo,
      descricao,
      ativo,
      tipo,
      superior_id,
      created_at,
      updated_at
    )
    VALUES (
      v_id,
      v_sigla,
      v_nome_completo,
      v_descricao,
      v_ativo,
      v_tipo,
      v_superior_id,
      NOW(),
      NOW()
    )
    RETURNING id, sigla, nome_completo, descricao, ativo, tipo, superior_id, created_at, updated_at
    INTO v_record;

  ELSE
    -- Valida se a nova sigla colide com outro registro
    IF EXISTS (SELECT 1 FROM public.internal_departments WHERE sigla = v_sigla AND id <> v_id) THEN
      RAISE EXCEPTION 'DUPLICATE_DEPARTMENT: Já existe outro departamento cadastrado com a sigla "%".', v_sigla
        USING ERRCODE = '23505';
    END IF;

    -- Atualiza o departamento (ON UPDATE CASCADE propaga para arp_allocations automaticamente)
    UPDATE public.internal_departments
    SET
      sigla = v_sigla,
      nome_completo = v_nome_completo,
      descricao = v_descricao,
      ativo = v_ativo,
      tipo = v_tipo,
      superior_id = v_superior_id,
      updated_at = NOW()
    WHERE id = v_id
    RETURNING id, sigla, nome_completo, descricao, ativo, tipo, superior_id, created_at, updated_at
    INTO v_record;

  END IF;

  -- --------------------------------------------------------------------------
  -- PASSO 4: RESPOSTA CANÔNICA ESTRUTURADA
  -- --------------------------------------------------------------------------
  RETURN jsonb_build_object(
    'success', true,
    'department', jsonb_build_object(
      'id', v_record.id,
      'sigla', v_record.sigla,
      'nome_completo', v_record.nome_completo,
      'descricao', v_record.descricao,
      'ativo', v_record.ativo,
      'tipo', v_record.tipo,
      'superior_id', v_record.superior_id,
      'created_at', v_record.created_at,
      'updated_at', v_record.updated_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_internal_department_atomic(VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN, TEXT, VARCHAR) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_internal_department_atomic(VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN, TEXT, VARCHAR) TO authenticated;

-- 3) Excluir e desativar
CREATE OR REPLACE FUNCTION public.delete_internal_department_atomic(
  p_id VARCHAR(50),
  p_force_deactivate BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id VARCHAR(50);
  v_dep RECORD;
  v_uso JSONB;
BEGIN
  -- --------------------------------------------------------------------------
  -- PASSO 1: AUTORIZAÇÃO — permission (Fase 2B-3: mesma substituição de
  -- save_internal_department_atomic, sem escopo adicional)
  -- --------------------------------------------------------------------------
  IF NOT public.has_permission('departments.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a usuários com a permissão departments.manage.'
      USING ERRCODE = '42501';
  END IF;

  -- --------------------------------------------------------------------------
  -- PASSO 2: LOCALIZAÇÃO DO DEPARTAMENTO
  -- --------------------------------------------------------------------------
  v_id := TRIM(COALESCE(p_id, ''));
  IF v_id = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O identificador do departamento é obrigatório.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('internal_departments.organograma'));
  SELECT * INTO v_dep FROM public.internal_departments WHERE id = v_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPARTMENT_NOT_FOUND: Departamento com ID "%" não encontrado.', v_id
      USING ERRCODE = 'P0002';
  END IF;

  -- --------------------------------------------------------------------------
  -- PASSO 3: USO DA UNIDADE (migration 108)
  -- Em uso = tem alocação, divisão do contratado (migration 103) ou permissão de usuário por
  -- unidade. Em uso: só desativa. Desativar (p_force_deactivate) nunca apaga.
  -- --------------------------------------------------------------------------
  v_uso := public.uso_unidade_interna(v_dep.sigla);

  IF COALESCE(p_force_deactivate, FALSE) THEN
    PERFORM public.exigir_sem_filhas_ativas(v_id, v_dep.sigla);
    UPDATE public.internal_departments
       SET ativo = FALSE,
           updated_at = NOW()
     WHERE id = v_id;

    RETURN jsonb_build_object(
      'success', true,
      'deleted', false,
      'deactivated', true,
      'id', v_id,
      'sigla', v_dep.sigla,
      'allocations_count', (v_uso->>'alocacoes')::INTEGER,
      'message', 'Unidade desativada.'
    );
  END IF;

  IF (v_uso->>'em_uso')::BOOLEAN THEN
    RAISE EXCEPTION 'CANNOT_DELETE_DEPARTMENT_WITH_ALLOCATIONS: A unidade "%" está em uso (% alocação(ões), % divisão(ões) do contratado, % permissão(ões) de usuário, % unidade(s) ligada(s) a ela) e não pode ser excluída. Desative-a.',
      v_dep.sigla, v_uso->>'alocacoes', v_uso->>'divisoes', v_uso->>'permissoes', v_uso->>'unidades'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.internal_departments WHERE id = v_id;

  RETURN jsonb_build_object(
    'success', true,
    'deleted', true,
    'deactivated', false,
    'id', v_id,
    'sigla', v_dep.sigla,
    'allocations_count', 0,
    'message', 'Unidade excluída.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_internal_department_atomic(VARCHAR, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_internal_department_atomic(VARCHAR, BOOLEAN) TO authenticated;

-- 4) Uso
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
    'permissoes', p.n,
    'fiscalizacao', f.n,
    'pca', c.n,
    'unidades', s.n,
    'em_uso', (a.n + d.n + p.n + f.n + c.n + s.n) > 0
  )
  FROM (SELECT COUNT(*)::INTEGER AS n FROM public.arp_allocations WHERE unit_name = p_sigla) a,
       (SELECT COUNT(*)::INTEGER AS n FROM public.contrato_item_divisao_unidades WHERE unit_name = p_sigla) d,
       (SELECT COUNT(*)::INTEGER AS n FROM public.user_scope_assignments WHERE scope_type = 'UNIT' AND scope_value = p_sigla) p,
       (SELECT COUNT(*)::INTEGER AS n FROM public.fisc_contratos WHERE unidade_area = p_sigla) f,
       (SELECT COUNT(*)::INTEGER AS n FROM public.pca_areas WHERE sigla = p_sigla) c,
       (SELECT COUNT(*)::INTEGER AS n FROM public.internal_departments f JOIN public.internal_departments m ON m.id = f.superior_id WHERE m.sigla = p_sigla) s;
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
    FROM public.internal_departments d
   WHERE auth.uid() IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.unidades_internas_em_uso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidades_internas_em_uso() TO authenticated;

-- 5) Gestor de PCA (Setor de Contratações) mantém o cadastro
INSERT INTO public.role_permissions (role_id, permission_key) VALUES
  ('gestor_pca', 'departments.view'),
  ('gestor_pca', 'departments.manage')
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';
