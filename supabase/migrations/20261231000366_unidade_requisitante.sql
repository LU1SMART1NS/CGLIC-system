-- ==============================================================================
-- MIGRATION 366: UNIDADE REQUISITANTE NA COLETA DE DEMANDAS
-- Versão: 20261231000366_unidade_requisitante.sql
--
-- Decisão de 29/12/2026 (docs/pca/plano-do-modulo.md, 47): Demandante e Requisitante são papéis, não perfis de acesso.
-- A pessoa é ligada a uma unidade interna, e a unidade diz o papel: em qualquer unidade ela coloca demandas; na unidade
-- marcada como requisitante, também recebe as das unidades abaixo e forma o DFD.
--
-- 1) internal_departments.requisitante. As Diretorias que já existem começam marcadas; a Diretoria nova também.
-- 2) demandas_vinculos: um vínculo por pessoa, sem papel (acabam COORDENACAO, TITULAR e SUBSTITUTO). Quem tinha dois
--    fica com o da Diretoria. A troca de perfil não tira mais o vínculo, que agora vale para qualquer perfil.
-- 3) A demanda vai para a requisitante mais próxima, da própria unidade para cima (demandas_requisitante_de, no lugar
--    de demandas_diretoria_de). A coluna diretoria_id guarda essa unidade.
-- 4) definir_unidade_na_coleta (só admin) no lugar de definir_coordenacao_do_demandante e definir_ponto_focal.
-- 5) Desmarcar a unidade, ou mudá-la de lugar, não pode deixar pessoa sem requisitante nem demanda enviada sem quem a
--    analise. O tipo volta a poder mudar com pessoas ligadas: ele não decide mais o caminho da demanda.
-- Publicar junto com a tela: a anterior usa as funções que saem.
-- ==============================================================================

-- 1) Unidade requisitante
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'internal_departments' AND column_name = 'requisitante') THEN
    ALTER TABLE public.internal_departments ADD COLUMN requisitante BOOLEAN NOT NULL DEFAULT FALSE;
    UPDATE public.internal_departments SET requisitante = TRUE WHERE tipo = 'diretoria';
  END IF;
END $$;
COMMENT ON COLUMN public.internal_departments.requisitante IS
  'Recebe as demandas das unidades abaixo e forma o DFD. Quem é ligado a ela é Demandante e Requisitante (migration 366).';

DROP FUNCTION IF EXISTS public.save_internal_department_atomic(VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN, TEXT, VARCHAR);
CREATE OR REPLACE FUNCTION public.save_internal_department_atomic(
  p_id VARCHAR(50) DEFAULT NULL,
  p_sigla VARCHAR(30) DEFAULT NULL,
  p_nome_completo VARCHAR(255) DEFAULT NULL,
  p_descricao TEXT DEFAULT NULL,
  p_ativo BOOLEAN DEFAULT TRUE,
  p_tipo TEXT DEFAULT NULL,
  p_superior_id VARCHAR(50) DEFAULT NULL,
  p_requisitante BOOLEAN DEFAULT NULL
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
  v_requisitante BOOLEAN;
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

  -- Sem informar, fica como está; na unidade nova, a Diretoria já nasce requisitante (migration 366).
  v_requisitante := COALESCE(p_requisitante, v_atual.requisitante, v_tipo = 'diretoria', FALSE);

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
      requisitante,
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
      v_requisitante,
      NOW(),
      NOW()
    )
    RETURNING id, sigla, nome_completo, descricao, ativo, tipo, superior_id, requisitante, created_at, updated_at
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
      requisitante = v_requisitante,
      updated_at = NOW()
    WHERE id = v_id
    RETURNING id, sigla, nome_completo, descricao, ativo, tipo, superior_id, requisitante, created_at, updated_at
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
      'requisitante', v_record.requisitante,
      'created_at', v_record.created_at,
      'updated_at', v_record.updated_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_internal_department_atomic(VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN, TEXT, VARCHAR, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_internal_department_atomic(VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN, TEXT, VARCHAR, BOOLEAN) TO authenticated;

-- 2) Um vínculo por pessoa
DROP TRIGGER IF EXISTS trg_demandante_sem_perfil ON public.user_roles;
DROP FUNCTION IF EXISTS public.trg_demandante_sem_perfil();
DROP TRIGGER IF EXISTS trg_unidade_com_pessoas_nao_muda_tipo ON public.internal_departments;
DROP FUNCTION IF EXISTS public.trg_unidade_com_pessoas_nao_muda_tipo();
DROP FUNCTION IF EXISTS public.definir_coordenacao_do_demandante(UUID, VARCHAR);
DROP FUNCTION IF EXISTS public.definir_ponto_focal(VARCHAR, UUID, UUID);
DROP FUNCTION IF EXISTS public.demandas_vinculos_lista();
DROP FUNCTION IF EXISTS public.meus_vinculos_demandas();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'demandas_vinculos' AND column_name = 'papel') THEN
    DELETE FROM public.demandas_vinculos v
     WHERE v.papel = 'COORDENACAO'
       AND EXISTS (SELECT 1 FROM public.demandas_vinculos o WHERE o.user_id = v.user_id AND o.papel <> 'COORDENACAO');
    ALTER TABLE public.demandas_vinculos DROP COLUMN papel; -- leva junto a regra e os índices por papel
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_vinculos_pessoa ON public.demandas_vinculos (user_id);
COMMENT ON TABLE public.demandas_vinculos IS
  'Unidade de cada pessoa na coleta de demandas, uma por pessoa. A unidade diz o papel: internal_departments.requisitante (migration 366). Grava só definir_unidade_na_coleta.';

-- 3) Caminho da demanda
CREATE OR REPLACE FUNCTION public.demandas_requisitante_de(p_unidade VARCHAR)
RETURNS VARCHAR
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  WITH RECURSIVE acima AS (
    SELECT u.id, u.superior_id, u.requisitante, 1 AS nivel FROM public.internal_departments u WHERE u.id = p_unidade
    UNION ALL
    SELECT s.id, s.superior_id, s.requisitante, a.nivel + 1
      FROM acima a JOIN public.internal_departments s ON s.id = a.superior_id
     WHERE NOT a.requisitante AND a.nivel < 5
  )
  SELECT id FROM acima WHERE requisitante ORDER BY nivel LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.demandas_requisitante_de(VARCHAR) FROM PUBLIC, anon, authenticated;

-- FALSE: a unidade da pessoa. TRUE: a mesma, só se for requisitante.
CREATE OR REPLACE FUNCTION public.demandas_minha_unidade(p_ponto_focal BOOLEAN)
RETURNS VARCHAR
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT v.unidade_id FROM public.demandas_vinculos v JOIN public.internal_departments d ON d.id = v.unidade_id
   WHERE v.user_id = auth.uid() AND (d.requisitante OR NOT p_ponto_focal) AND public.conta_ativa();
$$;

CREATE OR REPLACE FUNCTION public.demandas_da_coleta(p_ano INTEGER)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_cglic BOOLEAN;
  v_coord VARCHAR;
  v_dir   VARCHAR;
BEGIN
  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito às pessoas da coleta de demandas.' USING ERRCODE = '42501';
  END IF;
  v_cglic := public.has_permission('pca.manage');
  v_coord := public.demandas_minha_unidade(FALSE);
  v_dir := public.demandas_minha_unidade(TRUE);
  RETURN jsonb_build_object(
    'periodo', (SELECT jsonb_build_object('abre', c.abre, 'fecha', c.fecha) FROM public.demandas_ciclos c WHERE c.ano_pca = p_ano),
    'hoje', (now() AT TIME ZONE 'America/Sao_Paulo')::DATE,
    'aberta', public.demandas_coleta_aberta(p_ano),
    'cglic', v_cglic,
    'coordenacao', (SELECT jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome_completo, 'ativa', u.ativo, 'diretoriaId', public.demandas_requisitante_de(u.id))
                      FROM public.internal_departments u WHERE u.id = v_coord),
    'pontoFocalDe', v_dir,
    'diretorias', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'sigla', x.sigla, 'nome', x.nome_completo,
               'pontoFocal', (SELECT string_agg(COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1)), ', ' ORDER BY u.email)
                                FROM public.demandas_vinculos v JOIN auth.users u ON u.id = v.user_id WHERE v.unidade_id = x.id AND (u.banned_until IS NULL OR u.banned_until <= now())),
               'coordenacoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'sigla', c.sigla, 'nome', c.nome_completo) ORDER BY c.nome_completo)
                                  FROM public.internal_departments c WHERE c.ativo AND c.id <> x.id AND public.demandas_requisitante_de(c.id) = x.id
                                    AND (c.tipo = 'coordenacao' OR EXISTS (SELECT 1 FROM public.demandas_vinculos v WHERE v.unidade_id = c.id))), '[]'::JSONB)
             ) ORDER BY x.sigla)
        FROM public.internal_departments x
       WHERE x.id = v_dir OR x.id = public.demandas_requisitante_de(v_coord)
          OR (v_cglic AND ((x.requisitante AND x.ativo) OR EXISTS (SELECT 1 FROM public.demandas d WHERE d.diretoria_id = x.id AND d.ano_pca = p_ano)))
    ), '[]'::JSONB),
    'demandas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', d.id, 'num', d.numero, 'dirId', d.diretoria_id, 'dir', dd.sigla, 'coordId', d.unidade_id, 'coord', u.nome_completo,
               'porta', d.porta, 'politica', jsonb_build_object('nome', d.politica_nome, 'beneficiarios', d.politica_beneficiarios, 'objetivos', d.politica_objetivos, 'resultados', d.politica_resultados),
               'justificativa', d.justificativa, 'situacao', d.situacao, 'ajuste', d.ajuste, 'versao', d.versao,
               'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'tipo', i.tipo, 'pdm', i.pdm, 'area', i.area, 'finalidade', i.finalidade, 'codigo', COALESCE(i.codigo, ''),
                                    'descricao', i.descricao, 'quantidade', i.quantidade, 'valorUnitario', i.valor_unitario, 'mes', i.mes, 'prioridade', i.prioridade,
                                    'motivoPrioridade', i.motivo_prioridade, 'adaptacoes', i.adaptacoes, 'aviso', i.aviso, 'pedido', p.numero, 'pedidoSituacao', p.situacao) ORDER BY i.ordem)
                                   FROM public.demandas_itens i LEFT JOIN public.demandas_pedidos p ON p.id = i.pedido_id WHERE i.demanda_id = d.id), '[]'::JSONB)
             ) ORDER BY d.numero DESC)
        FROM public.demandas d
        JOIN public.internal_departments u ON u.id = d.unidade_id
        JOIN public.internal_departments dd ON dd.id = d.diretoria_id
       WHERE d.ano_pca = p_ano AND (v_cglic OR d.unidade_id = v_coord OR (d.situacao <> 'RASCUNHO' AND d.diretoria_id = v_dir))
    ), '[]'::JSONB),
    'pedidos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'num', p.numero, 'tipo', p.tipo, 'item', p.item, 'catalogo', p.catalogo, 'dir', dd.sigla, 'coordId', p.unidade_id, 'coord', u.nome_completo,
               'demanda', COALESCE(d.numero, ''), 'pedido', p.pedido, 'uso', p.uso, 'campos', p.campos, 'situacao', p.situacao, 'resposta', p.resposta) ORDER BY p.numero DESC)
        FROM public.demandas_pedidos p
        JOIN public.internal_departments u ON u.id = p.unidade_id
        JOIN public.internal_departments dd ON dd.id = p.diretoria_id
        LEFT JOIN public.demandas d ON d.id = p.demanda_id
       WHERE p.ano_pca = p_ano AND (v_cglic OR p.unidade_id = v_coord)
    ), '[]'::JSONB)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.criar_demanda(p_ano INTEGER)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_unidade VARCHAR := public.demandas_minha_unidade(FALSE); v_dir VARCHAR; v_n INTEGER; v_id UUID;
BEGIN
  IF v_unidade IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só as pessoas ligadas a uma unidade cadastram demandas.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.demandas_coleta_aberta(p_ano) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A coleta está fechada: agora só dá para consultar.' USING ERRCODE = '22023';
  END IF;
  v_dir := public.demandas_requisitante_de(v_unidade);
  IF v_dir IS NULL OR NOT EXISTS (SELECT 1 FROM public.internal_departments WHERE id = v_unidade AND ativo) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A sua unidade está desativada ou não tem unidade requisitante. Peça à CGLIC para corrigir.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_ciclos SET ultima_demanda = ultima_demanda + 1 WHERE ano_pca = p_ano RETURNING ultima_demanda INTO v_n;
  INSERT INTO public.demandas (ano_pca, numero, unidade_id, diretoria_id, criado_por)
  VALUES (p_ano, (p_ano - 1) || lpad(v_n::TEXT, 5, '0'), v_unidade, v_dir, auth.uid()) RETURNING id INTO v_id;
  PERFORM public.demandas_registrar(v_id, 'Criada');
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.enviar_demanda(p_demanda UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_falta TEXT[] := '{}'; v_dir VARCHAR; v_sigla TEXT; v_itens TEXT;
BEGIN
  d := public.demandas_para_editar(p_demanda);
  v_dir := public.demandas_requisitante_de(d.unidade_id);
  SELECT sigla INTO v_sigla FROM public.internal_departments WHERE id = v_dir;
  IF v_dir IS NULL OR NOT EXISTS (SELECT 1 FROM public.internal_departments WHERE id = d.unidade_id AND ativo) THEN
    v_falta := v_falta || 'A unidade está desativada ou não tem unidade requisitante: peça à CGLIC para corrigir.'::TEXT;
  END IF;
  IF d.porta = 'politica' AND '' IN (btrim(d.politica_nome), btrim(d.politica_beneficiarios), btrim(d.politica_objetivos), btrim(d.politica_resultados)) THEN
    v_falta := v_falta || 'Preencha a identificação da política.'::TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.demandas_itens WHERE demanda_id = d.id) THEN v_falta := v_falta || 'Adicione ao menos um item.'::TEXT; END IF;
  SELECT string_agg(DISTINCT pdm, ', ') INTO v_itens FROM public.demandas_itens WHERE demanda_id = d.id AND valor_unitario = 0;
  IF v_itens IS NOT NULL THEN v_falta := v_falta || ('Informe o valor estimado de: ' || v_itens || '.'); END IF;
  IF btrim(d.justificativa) = '' THEN v_falta := v_falta || 'Escreva a justificativa da demanda.'::TEXT; END IF;
  SELECT string_agg(DISTINCT i.pdm, ', ') INTO v_itens FROM public.demandas_itens i JOIN public.demandas_pedidos p ON p.id = i.pedido_id WHERE i.demanda_id = d.id AND p.situacao = 'RECUSADO';
  IF v_itens IS NOT NULL THEN v_falta := v_falta || ('Troque ou retire o que a CGLIC recusou: ' || v_itens || '.'); END IF;
  IF v_dir IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.demandas_vinculos v JOIN auth.users u ON u.id = v.user_id
                                       WHERE v.unidade_id = v_dir AND (u.banned_until IS NULL OR u.banned_until <= now())) THEN
    v_falta := v_falta || (v_sigla || ' ainda não tem Requisitante com acesso ativo: a CGLIC precisa escolher um.');
  END IF;
  IF cardinality(v_falta) > 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: %', array_to_string(v_falta, ' ') USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas SET situacao = 'ENVIADA', diretoria_id = v_dir, enviado_em = NOW() WHERE id = d.id;
  PERFORM public.demandas_registrar(d.id, CASE WHEN d.situacao = 'DEVOLVIDA' THEN 'Reenviada após o ajuste' ELSE 'Enviada ao Requisitante' END);
END;
$$;

DROP FUNCTION IF EXISTS public.demandas_diretoria_de(VARCHAR);

-- Só os textos: a pessoa pode ser de qualquer unidade, não só de uma Coordenação.
DO $$
DECLARE f REGPROCEDURE; v_def TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.demandas_para_editar(uuid)'::REGPROCEDURE,
    'public.salvar_demanda(uuid, character varying, jsonb, text, integer)'::REGPROCEDURE,
    'public.analisar_demanda(uuid, boolean, text)'::REGPROCEDURE,
    'public.decidir_pedido_demanda(uuid, boolean, text, text)'::REGPROCEDURE
  ] LOOP
    v_def := pg_get_functiondef(f);
    EXECUTE replace(replace(v_def, 'Requisitante da Diretoria', 'Requisitante da unidade'), 'Coordenação', 'unidade');
  END LOOP;
END $$;

-- 4) Vínculos
-- Unidade nula desliga a pessoa.
CREATE OR REPLACE FUNCTION public.definir_unidade_na_coleta(p_user_id UUID, p_unidade_id VARCHAR)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_id VARCHAR := NULLIF(btrim(COALESCE(p_unidade_id, '')), '');
  v_dep public.internal_departments%ROWTYPE;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o administrador liga a pessoa à unidade.' USING ERRCODE = '42501';
  END IF;
  IF v_id IS NULL THEN
    DELETE FROM public.demandas_vinculos WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', TRUE, 'unidade_id', NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r JOIN auth.users u ON u.id = r.user_id
                  WHERE r.user_id = p_user_id AND (u.banned_until IS NULL OR u.banned_until <= now())) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha uma pessoa ativa e com perfil no sistema.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('internal_departments.organograma'));
  SELECT * INTO v_dep FROM public.internal_departments WHERE id = v_id;
  IF NOT FOUND OR NOT v_dep.ativo THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha uma unidade ativa de Unidades Internas.' USING ERRCODE = '22023';
  END IF;
  IF public.demandas_requisitante_de(v_id) IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: % não é requisitante nem está ligada a uma. Acerte em Unidades Internas antes.', v_dep.sigla USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.demandas_vinculos (user_id, unidade_id, criado_por) VALUES (p_user_id, v_id, auth.uid())
  ON CONFLICT (user_id) DO UPDATE SET unidade_id = EXCLUDED.unidade_id, criado_por = EXCLUDED.criado_por, criado_em = NOW();
  RETURN jsonb_build_object('success', TRUE, 'unidade_id', v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.definir_unidade_na_coleta(UUID, VARCHAR) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_unidade_na_coleta(UUID, VARCHAR) TO authenticated;

CREATE OR REPLACE FUNCTION public.demandas_vinculos_lista()
RETURNS TABLE (user_id UUID, nome TEXT, email TEXT, unidade_id VARCHAR, ativo BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_permission('pca.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito ao coordenador e ao gestor de PCA.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT v.user_id, COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1))::TEXT, u.email::TEXT, v.unidade_id,
         (u.banned_until IS NULL OR u.banned_until <= now())
    FROM public.demandas_vinculos v JOIN auth.users u ON u.id = v.user_id
   ORDER BY 2;
END;
$$;
REVOKE ALL ON FUNCTION public.demandas_vinculos_lista() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.demandas_vinculos_lista() TO authenticated;

-- Quem tem linha aqui participa da coleta, com qualquer perfil.
CREATE OR REPLACE FUNCTION public.meus_vinculos_demandas()
RETURNS TABLE (sigla VARCHAR, nome TEXT, requisitante BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT d.sigla, d.nome_completo::TEXT, d.requisitante
    FROM public.demandas_vinculos v JOIN public.internal_departments d ON d.id = v.unidade_id
   WHERE v.user_id = auth.uid() AND public.conta_ativa();
$$;
REVOKE ALL ON FUNCTION public.meus_vinculos_demandas() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meus_vinculos_demandas() TO authenticated;

-- 5) Mudança na unidade
CREATE OR REPLACE FUNCTION public.trg_unidade_requisitante()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_sem TEXT;
BEGIN
  IF OLD.requisitante AND NOT NEW.requisitante
     AND EXISTS (SELECT 1 FROM public.demandas WHERE diretoria_id = NEW.id AND situacao <> 'RASCUNHO') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade % já recebeu demandas: ela continua requisitante.', NEW.sigla USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(DISTINCT d.sigla, ', ') INTO v_sem
    FROM public.demandas_vinculos v JOIN public.internal_departments d ON d.id = v.unidade_id
   WHERE d.ativo AND public.demandas_requisitante_de(d.id) IS NULL;
  IF v_sem IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Há pessoas ligadas a %, que ficaria sem unidade requisitante. Desligue as pessoas ou marque outra unidade antes.', v_sem USING ERRCODE = '22023';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_unidade_requisitante() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_unidade_requisitante ON public.internal_departments;
CREATE TRIGGER trg_unidade_requisitante AFTER UPDATE OF requisitante, superior_id ON public.internal_departments
  FOR EACH ROW WHEN (OLD.requisitante IS DISTINCT FROM NEW.requisitante OR OLD.superior_id IS DISTINCT FROM NEW.superior_id)
  EXECUTE FUNCTION public.trg_unidade_requisitante();

NOTIFY pgrst, 'reload schema';
