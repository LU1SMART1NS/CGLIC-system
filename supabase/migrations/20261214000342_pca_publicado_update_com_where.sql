-- 342: a primeira leitura do PCA publicado (14/12/2026) falhou em todas as fontes com
-- "UPDATE requires a WHERE clause". Chamadas pela API passam pelo pg_safeupdate, que recusa
-- UPDATE sem WHERE; o arredondamento da tabela temporária em gravar_pca_publicado não tinha.
-- Única mudança em relação à 341: "WHERE TRUE" nesse UPDATE.

CREATE OR REPLACE FUNCTION public.gravar_pca_publicado(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_orgao TEXT := btrim(COALESCE(p_payload->>'orgao', ''));
  v_uasg TEXT := btrim(COALESCE(p_payload->>'uasg', ''));
  v_ano SMALLINT;
  v_itens JSONB := p_payload->'itens';
  v_primeira BOOLEAN;
  v_qtd INTEGER;
  v_incluidos INTEGER := 0;
  v_alterados INTEGER := 0;
  v_ausentes INTEGER := 0;
BEGIN
  IF v_orgao !~ '^[0-9]{14}$' OR v_uasg !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: órgão ou UASG inválido.' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_ano := (p_payload->>'ano_pca')::SMALLINT;
  EXCEPTION WHEN others THEN
    v_ano := NULL;
  END;
  IF v_ano IS NULL OR v_ano < 2020 OR v_ano > 2100 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ano do PCA inválido.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(v_itens) > 20000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: itens deve ser uma lista de até 20.000.' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE _pca_pub ON COMMIT DROP AS
  SELECT DISTINCT ON (r.numero_item_pncp) r.*
  FROM jsonb_to_recordset(v_itens) AS r(
    numero_item_pncp INTEGER, numero_contratacao TEXT, titulo_contratacao TEXT, categoria SMALLINT, ordem_dfd INTEGER,
    objeto_dfd TEXT, prioridade_dfd SMALLINT, area_codigo TEXT, data_formalizacao DATE, tipo_item TEXT,
    codigo_item TEXT, codigo_pdm INTEGER, nome_pdm TEXT, codigo_classe INTEGER, nome_classe TEXT, descricao_item TEXT,
    unidade TEXT, quantidade NUMERIC, valor_unitario NUMERIC, valor_total NUMERIC, data_inicio DATE, data_fim DATE,
    situacao_execucao SMALLINT, publicado_em TIMESTAMPTZ, atualizado_item_em TIMESTAMPTZ, atualizado_dfd_em TIMESTAMPTZ,
    atualizado_contratacao_em TIMESTAMPTZ)
  WHERE r.numero_item_pncp IS NOT NULL
  ORDER BY r.numero_item_pncp, r.atualizado_item_em DESC NULLS LAST;
  -- Na precisão das colunas: senão a comparação com o gravado acusaria alteração em toda leitura.
  UPDATE _pca_pub SET quantidade = round(quantidade, 5), valor_unitario = round(valor_unitario, 4),
    valor_total = round(valor_total, 4), codigo_item = NULLIF(left(btrim(codigo_item), 20), '')
  WHERE TRUE;

  IF EXISTS (SELECT 1 FROM _pca_pub WHERE numero_contratacao IS NULL OR numero_contratacao !~ '^[0-9]+/[0-9]{4}$') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: item sem número de contratação válido.' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_qtd FROM _pca_pub;
  v_primeira := NOT EXISTS (
    SELECT 1 FROM public.pca_publicado_leituras WHERE orgao = v_orgao AND ano_pca = v_ano AND uasg = v_uasg
  );

  IF NOT v_primeira THEN
    -- Incluído: item novo depois da primeira leitura.
    INSERT INTO public.pca_publicado_alteracoes (orgao, ano_pca, uasg, numero_item_pncp, numero_contratacao, tipo, campos, atualizado_na_fonte_em)
    SELECT v_orgao, v_ano, v_uasg, n.numero_item_pncp, n.numero_contratacao, 'INCLUIDO', NULL, n.atualizado_item_em
    FROM _pca_pub n
    WHERE NOT EXISTS (SELECT 1 FROM public.pca_publicado p
                      WHERE p.orgao = v_orgao AND p.ano_pca = v_ano AND p.uasg = v_uasg AND p.numero_item_pncp = n.numero_item_pncp);
    GET DIAGNOSTICS v_incluidos = ROW_COUNT;

    -- Alterado: algum campo que importa mudou (vale também para o item que sumiu e voltou diferente).
    INSERT INTO public.pca_publicado_alteracoes (orgao, ano_pca, uasg, numero_item_pncp, numero_contratacao, tipo, campos, atualizado_na_fonte_em)
    SELECT v_orgao, v_ano, v_uasg, x.numero_item_pncp, x.numero_contratacao, 'ALTERADO', x.campos, x.atualizado_item_em
    FROM (
      SELECT n.numero_item_pncp, n.numero_contratacao, n.atualizado_item_em,
        jsonb_strip_nulls(jsonb_build_object(
          'contratacao', CASE WHEN p.numero_contratacao IS DISTINCT FROM n.numero_contratacao THEN jsonb_build_array(p.numero_contratacao, n.numero_contratacao) END,
          'codigo_item', CASE WHEN p.codigo_item IS DISTINCT FROM n.codigo_item THEN jsonb_build_array(p.codigo_item, n.codigo_item) END,
          'quantidade', CASE WHEN p.quantidade IS DISTINCT FROM n.quantidade THEN jsonb_build_array(p.quantidade, n.quantidade) END,
          'valor_unitario', CASE WHEN p.valor_unitario IS DISTINCT FROM n.valor_unitario THEN jsonb_build_array(p.valor_unitario, n.valor_unitario) END,
          'valor_total', CASE WHEN p.valor_total IS DISTINCT FROM n.valor_total THEN jsonb_build_array(p.valor_total, n.valor_total) END,
          'data_formalizacao', CASE WHEN p.data_formalizacao IS DISTINCT FROM n.data_formalizacao THEN jsonb_build_array(p.data_formalizacao, n.data_formalizacao) END,
          'data_inicio', CASE WHEN p.data_inicio IS DISTINCT FROM n.data_inicio THEN jsonb_build_array(p.data_inicio, n.data_inicio) END,
          'data_fim', CASE WHEN p.data_fim IS DISTINCT FROM n.data_fim THEN jsonb_build_array(p.data_fim, n.data_fim) END,
          'prioridade_dfd', CASE WHEN p.prioridade_dfd IS DISTINCT FROM n.prioridade_dfd THEN jsonb_build_array(p.prioridade_dfd, n.prioridade_dfd) END,
          'objeto_dfd', CASE WHEN p.objeto_dfd IS DISTINCT FROM n.objeto_dfd THEN jsonb_build_array(p.objeto_dfd, n.objeto_dfd) END
        )) AS campos
      FROM _pca_pub n
      JOIN public.pca_publicado p
        ON p.orgao = v_orgao AND p.ano_pca = v_ano AND p.uasg = v_uasg AND p.numero_item_pncp = n.numero_item_pncp
    ) x
    WHERE x.campos <> '{}'::JSONB;
    GET DIAGNOSTICS v_alterados = ROW_COUNT;
  END IF;

  INSERT INTO public.pca_publicado AS t (
    orgao, ano_pca, uasg, numero_item_pncp, numero_contratacao, titulo_contratacao, categoria, ordem_dfd, objeto_dfd,
    prioridade_dfd, area_codigo, data_formalizacao, tipo_item, codigo_item, codigo_pdm, nome_pdm, codigo_classe,
    nome_classe, descricao_item, unidade, quantidade, valor_unitario, valor_total, data_inicio, data_fim,
    situacao_execucao, publicado_em, atualizado_item_em, atualizado_dfd_em, atualizado_contratacao_em, lido_em, ausente_desde)
  SELECT v_orgao, v_ano, v_uasg, n.numero_item_pncp, n.numero_contratacao, n.titulo_contratacao, n.categoria, n.ordem_dfd,
    n.objeto_dfd, n.prioridade_dfd, left(n.area_codigo, 20), n.data_formalizacao,
    CASE WHEN n.tipo_item IN ('M', 'S') THEN n.tipo_item END, n.codigo_item, n.codigo_pdm, n.nome_pdm,
    n.codigo_classe, n.nome_classe, n.descricao_item, left(n.unidade, 60), n.quantidade, n.valor_unitario, n.valor_total,
    n.data_inicio, n.data_fim, n.situacao_execucao, n.publicado_em, n.atualizado_item_em, n.atualizado_dfd_em,
    n.atualizado_contratacao_em, NOW(), NULL
  FROM _pca_pub n
  ON CONFLICT (orgao, ano_pca, uasg, numero_item_pncp) DO UPDATE SET
    numero_contratacao = EXCLUDED.numero_contratacao, titulo_contratacao = EXCLUDED.titulo_contratacao,
    categoria = EXCLUDED.categoria, ordem_dfd = EXCLUDED.ordem_dfd, objeto_dfd = EXCLUDED.objeto_dfd,
    prioridade_dfd = EXCLUDED.prioridade_dfd, area_codigo = EXCLUDED.area_codigo,
    data_formalizacao = EXCLUDED.data_formalizacao, tipo_item = EXCLUDED.tipo_item, codigo_item = EXCLUDED.codigo_item,
    codigo_pdm = EXCLUDED.codigo_pdm, nome_pdm = EXCLUDED.nome_pdm, codigo_classe = EXCLUDED.codigo_classe,
    nome_classe = EXCLUDED.nome_classe, descricao_item = EXCLUDED.descricao_item, unidade = EXCLUDED.unidade,
    quantidade = EXCLUDED.quantidade, valor_unitario = EXCLUDED.valor_unitario, valor_total = EXCLUDED.valor_total,
    data_inicio = EXCLUDED.data_inicio, data_fim = EXCLUDED.data_fim, situacao_execucao = EXCLUDED.situacao_execucao,
    publicado_em = EXCLUDED.publicado_em, atualizado_item_em = EXCLUDED.atualizado_item_em,
    atualizado_dfd_em = EXCLUDED.atualizado_dfd_em, atualizado_contratacao_em = EXCLUDED.atualizado_contratacao_em,
    lido_em = EXCLUDED.lido_em, ausente_desde = NULL;

  -- Ausente: só quando a leitura trouxe itens (leitura vazia de quem tinha itens é fonte instável).
  IF v_qtd > 0 THEN
    UPDATE public.pca_publicado p SET ausente_desde = NOW()
    WHERE p.orgao = v_orgao AND p.ano_pca = v_ano AND p.uasg = v_uasg AND p.ausente_desde IS NULL
      AND NOT EXISTS (SELECT 1 FROM _pca_pub n WHERE n.numero_item_pncp = p.numero_item_pncp);
    GET DIAGNOSTICS v_ausentes = ROW_COUNT;
  END IF;

  INSERT INTO public.pca_publicado_leituras AS l (orgao, ano_pca, uasg, lido_em, itens, incluidos, alterados, ausentes)
  VALUES (v_orgao, v_ano, v_uasg, NOW(), v_qtd, v_incluidos, v_alterados, v_ausentes)
  ON CONFLICT (orgao, ano_pca, uasg) DO UPDATE SET
    lido_em = EXCLUDED.lido_em, itens = EXCLUDED.itens, incluidos = EXCLUDED.incluidos,
    alterados = EXCLUDED.alterados, ausentes = EXCLUDED.ausentes;

  DROP TABLE IF EXISTS _pca_pub;
  RETURN jsonb_build_object('itens', v_qtd, 'incluidos', v_incluidos, 'alterados', v_alterados, 'ausentes', v_ausentes);
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_pca_publicado(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_pca_publicado(JSONB) TO service_role;
