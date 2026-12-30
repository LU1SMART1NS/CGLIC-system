-- ==============================================================================
-- MIGRATION 367: DFDs DA COLETA DE DEMANDAS
-- Versão: 20261231000367_dfds_da_coleta.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisões 18, 19, 34, 35 e 48.
--
-- 1) demandas_dfds: o DFD que o Requisitante monta com os itens aceitos. MONTAGEM enquanto não vai para o PGC; LANCADO
--    com o nº que o PGC deu. demandas_itens.dfd_id diz em qual DFD o item está: um só.
-- 2) Só entra item de demanda aceita, com código e sem pedido esperando a CGLIC. O item que está em DFD não muda nem sai da
--    demanda, mesmo devolvida (decisão 35): antes, o Requisitante o retira do DFD.
-- 3) O DFD lançado só muda se for reaberto, o que vale até a publicação do PCA (decisão 19).
-- 4) demandas_da_coleta devolve os DFDs (à unidade requisitante e à CGLIC) e, em cada item, o DFD e o nº depois de lançado.
-- O sistema não grava no PGC: o Requisitante copia o pacote e registra aqui o nº.
-- ==============================================================================

-- 1) Tabelas ------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.demandas_dfds (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  ano_pca        INTEGER      NOT NULL REFERENCES public.demandas_ciclos(ano_pca),
  unidade_id     VARCHAR(50)  NOT NULL REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  situacao       VARCHAR(8)   NOT NULL DEFAULT 'MONTAGEM' CHECK (situacao IN ('MONTAGEM', 'LANCADO')),
  numero         VARCHAR(11)  UNIQUE CHECK (numero ~ '^[1-9]\d{0,5}/\d{4}$'),
  reaberto       BOOLEAN      NOT NULL DEFAULT FALSE,
  -- Nula: a tela usa as justificativas das demandas de origem.
  justificativa  TEXT         CHECK (length(justificativa) <= 20000),
  -- Nº do item no DFD, por "tipo|código": material e serviço têm numeração própria (decisão 18).
  numeros        JSONB        NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(numeros) = 'object' AND length(numeros::TEXT) <= 50000),
  versao         INTEGER      NOT NULL DEFAULT 1,
  criado_por     UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  lancado_por    UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  lancado_em     TIMESTAMPTZ,
  CONSTRAINT demandas_dfds_lancado CHECK (situacao <> 'LANCADO' OR (numero IS NOT NULL AND lancado_em IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_demandas_dfds_unidade ON public.demandas_dfds (unidade_id, ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_dfds_ano ON public.demandas_dfds (ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_dfds_criado_por ON public.demandas_dfds (criado_por);
CREATE INDEX IF NOT EXISTS ix_demandas_dfds_lancado_por ON public.demandas_dfds (lancado_por);

ALTER TABLE public.demandas_dfds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demandas_dfds FROM anon, authenticated;
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.demandas_dfds;
CREATE POLICY "Somente usuario ativo" ON public.demandas_dfds AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
COMMENT ON TABLE public.demandas_dfds IS
  'DFDs montados pelo Requisitante na coleta de demandas (migration 367). Sem acesso direto do navegador: só pelas funções da coleta.';

ALTER TABLE public.demandas_itens ADD COLUMN IF NOT EXISTS dfd_id UUID REFERENCES public.demandas_dfds(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS ix_demandas_itens_dfd ON public.demandas_itens (dfd_id);
COMMENT ON COLUMN public.demandas_itens.dfd_id IS 'DFD em que o item está (migration 367). Com ele, o item não muda nem sai da demanda.';

-- 2) O item em DFD fica como está ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_item_em_dfd_nao_muda()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_dfd TEXT;
BEGIN
  IF OLD.dfd_id IS NULL OR (TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'dfd_id' - 'pedido_id') = (to_jsonb(OLD) - 'dfd_id' - 'pedido_id')) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  SELECT COALESCE('no DFD ' || numero, 'em um DFD em montagem') INTO v_dfd FROM public.demandas_dfds WHERE id = OLD.dfd_id;
  RAISE EXCEPTION 'INVALID_PAYLOAD: O item % já está %. Para mudar ou remover, o Requisitante precisa antes retirá-lo do DFD.', left(OLD.pdm, 200), v_dfd
    USING ERRCODE = '22023';
END;
$$;
DROP TRIGGER IF EXISTS trg_item_em_dfd_nao_muda ON public.demandas_itens;
CREATE TRIGGER trg_item_em_dfd_nao_muda BEFORE UPDATE OR DELETE ON public.demandas_itens
  FOR EACH ROW EXECUTE FUNCTION public.trg_item_em_dfd_nao_muda();

-- O organograma pode mudar entre a devolução e o reenvio: a demanda com item em DFD continua com a requisitante que o montou.
CREATE OR REPLACE FUNCTION public.trg_demanda_em_dfd_nao_troca_de_requisitante()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.demandas_itens WHERE demanda_id = NEW.id AND dfd_id IS NOT NULL) THEN
    NEW.diretoria_id := OLD.diretoria_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_demanda_em_dfd_nao_troca_de_requisitante ON public.demandas;
CREATE TRIGGER trg_demanda_em_dfd_nao_troca_de_requisitante BEFORE UPDATE OF diretoria_id ON public.demandas
  FOR EACH ROW WHEN (OLD.diretoria_id IS DISTINCT FROM NEW.diretoria_id) EXECUTE FUNCTION public.trg_demanda_em_dfd_nao_troca_de_requisitante();

-- 3) Apoio (sem acesso do navegador) ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.demandas_pca_publicado(p_ano INTEGER)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM public.pca_publicado WHERE ano_pca = p_ano); $$;

-- Trava o DFD e confere: é da unidade requisitante da pessoa e, salvo para reabrir, ainda não foi lançado.
CREATE OR REPLACE FUNCTION public.demandas_dfd_travado(p_dfd UUID, p_situacao VARCHAR)
RETURNS public.demandas_dfds
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE;
BEGIN
  SELECT * INTO f FROM public.demandas_dfds WHERE id = p_dfd FOR UPDATE;
  IF NOT FOUND OR f.unidade_id IS DISTINCT FROM public.demandas_minha_unidade(TRUE) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o Requisitante da unidade muda o DFD, e ele pode ter sido desfeito por outra pessoa.' USING ERRCODE = '42501';
  END IF;
  IF f.situacao <> p_situacao THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: %', CASE WHEN f.situacao = 'LANCADO' THEN 'O DFD ' || f.numero || ' já foi lançado no PGC. Reabra-o para mudar.' ELSE 'O DFD já está aberto.' END
      USING ERRCODE = '22023';
  END IF;
  RETURN f;
END;
$$;

CREATE OR REPLACE FUNCTION public.demandas_por_no_dfd(f public.demandas_dfds, p_itens UUID[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_itens UUID[] := ARRAY(SELECT DISTINCT x FROM unnest(p_itens) x WHERE x IS NOT NULL); v_n INTEGER;
BEGIN
  IF cardinality(v_itens) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Marque ao menos um item.' USING ERRCODE = '22023';
  END IF;
  -- Trava as demandas antes dos itens, na mesma ordem de quem edita.
  PERFORM 1 FROM public.demandas d WHERE d.id IN (SELECT demanda_id FROM public.demandas_itens WHERE id = ANY (v_itens)) ORDER BY d.id FOR UPDATE;
  UPDATE public.demandas_itens i SET dfd_id = f.id
    FROM public.demandas d
   WHERE i.id = ANY (v_itens) AND d.id = i.demanda_id AND i.dfd_id IS NULL AND i.codigo IS NOT NULL
     AND d.situacao = 'ACEITA' AND d.diretoria_id = f.unidade_id AND d.ano_pca = f.ano_pca
     AND NOT EXISTS (SELECT 1 FROM public.demandas_pedidos p WHERE p.id = i.pedido_id AND p.situacao IN ('PENDENTE', 'RECUSADO'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> cardinality(v_itens) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Algum item marcado já está em outro DFD, espera a CGLIC ou saiu das demandas aceitas. Confira a lista e marque de novo.' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- Uma linha no histórico de cada demanda de origem, com os itens dela.
CREATE OR REPLACE FUNCTION public.demandas_registrar_dfd(p_dfd UUID, p_evento TEXT)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  INSERT INTO public.demandas_historico (demanda_id, evento, por)
  SELECT i.demanda_id, p_evento || ': ' || left(string_agg(DISTINCT i.pdm, ', '), 1000), auth.uid() FROM public.demandas_itens i WHERE i.dfd_id = p_dfd GROUP BY i.demanda_id;
$$;

-- p_versao é a que a tela leu: se outra pessoa mudou o DFD depois, recusa em vez de passar por cima.
CREATE OR REPLACE FUNCTION public.demandas_gravar_texto_do_dfd(f public.demandas_dfds, p_justificativa TEXT, p_numeros JSONB, p_versao INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF f.versao IS DISTINCT FROM p_versao THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Outra pessoa da unidade mudou este DFD. Copie o que você escreveu, feche e abra de novo.' USING ERRCODE = '22023';
  END IF;
  IF length(p_justificativa) > 20000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A justificativa passa de 20.000 caracteres: resuma.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(COALESCE(p_numeros, '{}'::JSONB)) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Numeração dos itens inválida.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_dfds SET justificativa = p_justificativa, numeros = COALESCE(p_numeros, '{}'::JSONB), versao = versao + 1 WHERE id = f.id;
  RETURN f.versao + 1;
END;
$$;

-- 4) Gravação -----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.criar_dfd_da_coleta(p_ano INTEGER, p_itens UUID[])
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE; v_unidade VARCHAR := public.demandas_minha_unidade(TRUE);
BEGIN
  IF v_unidade IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o Requisitante monta o DFD.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.demandas_ciclos WHERE ano_pca = p_ano) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Não há coleta do PCA %.', p_ano USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.demandas_dfds (ano_pca, unidade_id, criado_por) VALUES (p_ano, v_unidade, auth.uid()) RETURNING * INTO f;
  PERFORM public.demandas_por_no_dfd(f, p_itens);
  RETURN f.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.incluir_itens_no_dfd(p_dfd UUID, p_itens UUID[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE;
BEGIN
  f := public.demandas_dfd_travado(p_dfd, 'MONTAGEM');
  PERFORM public.demandas_por_no_dfd(f, p_itens);
  UPDATE public.demandas_dfds SET versao = versao + 1 WHERE id = f.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.retirar_item_do_dfd(p_dfd UUID, p_item UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE;
BEGIN
  f := public.demandas_dfd_travado(p_dfd, 'MONTAGEM');
  IF NOT EXISTS (SELECT 1 FROM public.demandas_itens WHERE dfd_id = f.id AND id <> p_item) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: É o único item do DFD: desfaça o DFD.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_itens SET dfd_id = NULL WHERE id = p_item AND dfd_id = f.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O item já não está neste DFD.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_dfds SET versao = versao + 1 WHERE id = f.id;
END;
$$;

-- Justificativa nula volta ao texto das demandas de origem. Devolve a versão nova.
CREATE OR REPLACE FUNCTION public.salvar_dfd_da_coleta(p_dfd UUID, p_justificativa TEXT, p_numeros JSONB, p_versao INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN public.demandas_gravar_texto_do_dfd(public.demandas_dfd_travado(p_dfd, 'MONTAGEM'), p_justificativa, p_numeros, p_versao);
END;
$$;

-- Guarda o texto e os números como foram para o PGC: depois do lançamento eles não mudam sozinhos.
CREATE OR REPLACE FUNCTION public.lancar_dfd_da_coleta(p_dfd UUID, p_numero TEXT, p_justificativa TEXT, p_numeros JSONB, p_versao INTEGER)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE; v_numero TEXT := ltrim(regexp_replace(COALESCE(p_numero, ''), '\s', '', 'g'), '0'); v_itens TEXT;
BEGIN
  f := public.demandas_dfd_travado(p_dfd, 'MONTAGEM');
  IF v_numero !~ '^[1-9]\d{0,5}/\d{4}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o nº do DFD que o PGC gerou, no formato 147/2027.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(btrim(p_justificativa), '') = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva a justificativa do DFD.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.demandas_gravar_texto_do_dfd(f, p_justificativa, p_numeros, p_versao);
  SELECT string_agg(DISTINCT codigo, ', ') INTO v_itens FROM public.demandas_itens WHERE dfd_id = f.id AND COALESCE(p_numeros->>(tipo || '|' || codigo), '') !~ '^[1-9]\d{0,3}$';
  IF v_itens IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o nº do item no DFD (só números) de: %.', v_itens USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(tipo || ' ' || n, ', ') INTO v_itens FROM (
    SELECT tipo, p_numeros->>(tipo || '|' || codigo) AS n FROM public.demandas_itens WHERE dfd_id = f.id GROUP BY 1, 2 HAVING count(DISTINCT codigo) > 1) r;
  IF v_itens IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Há códigos diferentes com o mesmo nº de item: %.', v_itens USING ERRCODE = '22023';
  END IF;
  BEGIN
    UPDATE public.demandas_dfds SET situacao = 'LANCADO', numero = v_numero, reaberto = FALSE, lancado_por = auth.uid(), lancado_em = NOW() WHERE id = f.id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O DFD % já está registrado.', v_numero USING ERRCODE = '22023';
  END;
  PERFORM public.demandas_registrar_dfd(f.id, 'Lançada no DFD ' || v_numero);
END;
$$;

CREATE OR REPLACE FUNCTION public.reabrir_dfd_da_coleta(p_dfd UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE;
BEGIN
  f := public.demandas_dfd_travado(p_dfd, 'LANCADO');
  IF public.demandas_pca_publicado(f.ano_pca) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O PCA foi publicado: mudanças agora só como alteração do PCA.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_dfds SET situacao = 'MONTAGEM', reaberto = TRUE, versao = versao + 1 WHERE id = f.id;
  PERFORM public.demandas_registrar_dfd(f.id, 'DFD ' || f.numero || ' reaberto');
END;
$$;

CREATE OR REPLACE FUNCTION public.desfazer_dfd_da_coleta(p_dfd UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE f public.demandas_dfds%ROWTYPE;
BEGIN
  f := public.demandas_dfd_travado(p_dfd, 'MONTAGEM');
  IF f.numero IS NOT NULL THEN PERFORM public.demandas_registrar_dfd(f.id, 'DFD ' || f.numero || ' desfeito'); END IF;
  UPDATE public.demandas_itens SET dfd_id = NULL WHERE dfd_id = f.id;
  DELETE FROM public.demandas_dfds WHERE id = f.id;
END;
$$;

-- 5) Leitura: a da migration 366, com os DFDs, a publicação do PCA e o DFD de cada item -----------------------------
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
    'pcaPublicado', public.demandas_pca_publicado(p_ano),
    'dfds', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'unidadeId', f.unidade_id, 'dir', u.sigla, 'registrado', f.situacao = 'LANCADO', 'numero', COALESCE(f.numero, ''), 'reaberto', f.reaberto,
               'justificativa', f.justificativa, 'numeros', f.numeros, 'versao', f.versao) ORDER BY f.criado_em DESC, f.id)
        FROM public.demandas_dfds f JOIN public.internal_departments u ON u.id = f.unidade_id
       WHERE f.ano_pca = p_ano AND (v_cglic OR f.unidade_id = v_dir)
    ), '[]'::JSONB),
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
                                    'motivoPrioridade', i.motivo_prioridade, 'adaptacoes', i.adaptacoes, 'aviso', i.aviso, 'pedido', p.numero, 'pedidoSituacao', p.situacao,
                                    'dfd', i.dfd_id, 'dfdNumero', CASE WHEN f.situacao = 'LANCADO' THEN f.numero END) ORDER BY i.ordem)
                                   FROM public.demandas_itens i LEFT JOIN public.demandas_pedidos p ON p.id = i.pedido_id LEFT JOIN public.demandas_dfds f ON f.id = i.dfd_id
                                  WHERE i.demanda_id = d.id), '[]'::JSONB)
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

-- Permissões das funções: as de apoio só rodam por dentro das outras.
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS nome, p.proname IN ('criar_dfd_da_coleta', 'incluir_itens_no_dfd', 'retirar_item_do_dfd', 'salvar_dfd_da_coleta', 'lancar_dfd_da_coleta',
                                                      'reabrir_dfd_da_coleta', 'desfazer_dfd_da_coleta') AS da_tela
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('criar_dfd_da_coleta', 'incluir_itens_no_dfd', 'retirar_item_do_dfd', 'salvar_dfd_da_coleta', 'lancar_dfd_da_coleta',
           'reabrir_dfd_da_coleta', 'desfazer_dfd_da_coleta', 'trg_item_em_dfd_nao_muda', 'trg_demanda_em_dfd_nao_troca_de_requisitante', 'demandas_pca_publicado',
           'demandas_dfd_travado', 'demandas_por_no_dfd', 'demandas_registrar_dfd', 'demandas_gravar_texto_do_dfd')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.nome);
    IF f.da_tela THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.nome); END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
