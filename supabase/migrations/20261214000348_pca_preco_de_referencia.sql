-- 348 — PCA, entrega 6c: valor fora da referência (Q10; docs/pca/plano-do-modulo.md, seção 8).
--
-- Decisão de 14/12/2026: mostrar, por item do PCA com código do catálogo, a mediana do valor unitário do mesmo item no PCA
-- de outros órgãos (endpoint 2 do PGC, /modulo-pgc/2_consultarPgcDetalheCatalogo, consultado por classe) e virar achado
-- só nos extremos (acima de 5 vezes ou abaixo de 1/5 da mediana, com pelo menos 3 órgãos). Medição no PCA 2027 da 200331:
-- 201 dos 590 itens com código têm referência em 3 ou mais órgãos; 116 deles passam de 2 vezes ou ficam abaixo da metade.
--
-- O servidor (recurso 'pca_precos' da sincronizar-fontes) lê as classes dos itens das UASGs da CGLIC no PCA do ano
-- corrente e do seguinte; cada classe é relida depois de 7 dias. Uma execução lê o que cabe em 90 s; o agendamento roda a
-- cada 2 horas, e a execução sem classe vencida só consulta o banco.
--   - pca_precos_referencia: por PCA, classificação e código do item, a mediana, o mínimo, o máximo e quantos órgãos.
--   - pca_precos_classes: quando cada classe foi lida (a fila do servidor).
-- Nenhum UPDATE ou DELETE sem WHERE (pg_safeupdate nas chamadas pela API; ver migration 342).

CREATE TABLE IF NOT EXISTS public.pca_precos_referencia (
  ano_pca           INTEGER        NOT NULL,
  classificacao     VARCHAR(10)    NOT NULL,
  codigo_item       VARCHAR(20)    NOT NULL,
  codigo_classe     INTEGER        NOT NULL,
  mediana           NUMERIC(18, 4) NOT NULL,
  minimo            NUMERIC(18, 4) NOT NULL,
  maximo            NUMERIC(18, 4) NOT NULL,
  orgaos            INTEGER        NOT NULL,
  registros         INTEGER        NOT NULL,
  lido_em           TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ano_pca, classificacao, codigo_item),
  CONSTRAINT pca_precos_classificacao CHECK (classificacao IN ('MATERIAL', 'SERVICO')),
  CONSTRAINT pca_precos_valores CHECK (minimo > 0 AND minimo <= mediana AND mediana <= maximo AND orgaos >= 1 AND registros >= orgaos)
);
CREATE INDEX IF NOT EXISTS ix_pca_precos_classe ON public.pca_precos_referencia (ano_pca, classificacao, codigo_classe);
COMMENT ON TABLE public.pca_precos_referencia IS
  'Valor unitário do mesmo item no PCA de outros órgãos (fora das UASGs da CGLIC), pela consulta 2 do PGC por classe: '
  'mediana, mínimo, máximo e número de UASGs. Grava só gravar_pca_precos (servidor, recurso pca_precos). Migration 348.';

CREATE TABLE IF NOT EXISTS public.pca_precos_classes (
  ano_pca           INTEGER        NOT NULL,
  classificacao     VARCHAR(10)    NOT NULL,
  codigo_classe     INTEGER        NOT NULL,
  lido_em           TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  registros         INTEGER        NOT NULL DEFAULT 0,
  completo          BOOLEAN        NOT NULL DEFAULT TRUE,
  PRIMARY KEY (ano_pca, classificacao, codigo_classe),
  CONSTRAINT pca_precos_classes_classificacao CHECK (classificacao IN ('MATERIAL', 'SERVICO'))
);
COMMENT ON TABLE public.pca_precos_classes IS
  'Quando cada classe foi lida na consulta 2 do PGC (fila do recurso pca_precos). completo = false: a classe passou do '
  'limite de páginas e a mediana saiu das primeiras linhas. Migration 348.';

DO $$
DECLARE v_tabela TEXT;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['pca_precos_referencia', 'pca_precos_classes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Leitura do PCA: ' || v_tabela, v_tabela);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.has_permission(''pca.view'')))',
      'Leitura do PCA: ' || v_tabela, v_tabela);
    EXECUTE format('DROP POLICY IF EXISTS "Somente usuario ativo" ON public.%I', v_tabela);
    EXECUTE format('CREATE POLICY "Somente usuario ativo" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()))', v_tabela);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_tabela);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', v_tabela);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', v_tabela);
  END LOOP;
END $$;

-- Fila do servidor: classes dos itens com código das UASGs (p_uasgs) nos PCAs pedidos, com os códigos de item delas
-- (só esses entram em pca_precos_referencia), a mais antiga (ou nunca lida) primeiro, só as lidas há mais de p_validade.
-- Só service_role.
CREATE OR REPLACE FUNCTION public.classes_para_precos_pca(p_anos INTEGER[], p_uasgs TEXT[], p_validade INTERVAL DEFAULT INTERVAL '7 days')
RETURNS TABLE (ano_pca INTEGER, classificacao TEXT, codigo_classe INTEGER, lido_em TIMESTAMPTZ, codigos TEXT[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT i.ano_pca, i.classificacao::TEXT, i.codigo_classe::INTEGER, c.lido_em,
         array_agg(DISTINCT btrim(i.codigo_item) ORDER BY btrim(i.codigo_item))
  FROM public.pca_itens i
  LEFT JOIN public.pca_precos_classes c
    ON c.ano_pca = i.ano_pca AND c.classificacao = i.classificacao AND c.codigo_classe::TEXT = i.codigo_classe
  WHERE i.ano_pca = ANY (p_anos)
    AND i.uasg = ANY (p_uasgs)
    AND i.nivel = 'ITEM'
    AND i.codigo_classe ~ '^[0-9]+$'
    AND NULLIF(btrim(i.codigo_item), '') IS NOT NULL
    AND (c.lido_em IS NULL OR c.lido_em < NOW() - p_validade)
  GROUP BY i.ano_pca, i.classificacao, i.codigo_classe, c.lido_em
  ORDER BY c.lido_em NULLS FIRST, i.ano_pca, i.classificacao::TEXT, i.codigo_classe::INTEGER;
$$;
REVOKE ALL ON FUNCTION public.classes_para_precos_pca(INTEGER[], TEXT[], INTERVAL) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.classes_para_precos_pca(INTEGER[], TEXT[], INTERVAL) TO service_role;

-- Grava os preços de uma classe lida. Payload: {"ano_pca": 2027, "classificacao": "MATERIAL", "codigo_classe": 8470,
-- "registros": 22, "completo": true, "precos": [{"codigo_item": "1", "mediana": 10, "minimo": 5, "maximo": 20,
-- "orgaos": 4, "registros": 6}]}. Troca os preços da classe (o item que sumiu da fonte sai). Só service_role.
CREATE OR REPLACE FUNCTION public.gravar_pca_precos(p_payload JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ano INTEGER;
  v_class TEXT := upper(btrim(COALESCE(p_payload->>'classificacao', '')));
  v_classe INTEGER;
  v_n INTEGER;
BEGIN
  BEGIN
    v_ano := (p_payload->>'ano_pca')::INTEGER;
    v_classe := (p_payload->>'codigo_classe')::INTEGER;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ano ou classe inválidos.' USING ERRCODE = '22023';
  END;
  IF v_ano IS NULL OR v_ano NOT BETWEEN 2020 AND 2100 OR v_classe IS NULL OR v_class NOT IN ('MATERIAL', 'SERVICO') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ano, classificação ou classe inválidos.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_payload->'precos') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: precos deve ser uma lista.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.pca_precos_referencia
  WHERE ano_pca = v_ano AND classificacao = v_class AND codigo_classe = v_classe;

  INSERT INTO public.pca_precos_referencia (ano_pca, classificacao, codigo_item, codigo_classe, mediana, minimo, maximo, orgaos, registros, lido_em)
  SELECT DISTINCT ON (btrim(p->>'codigo_item'))
    v_ano, v_class, btrim(p->>'codigo_item'), v_classe,
    (p->>'mediana')::NUMERIC, (p->>'minimo')::NUMERIC, (p->>'maximo')::NUMERIC,
    (p->>'orgaos')::INTEGER, (p->>'registros')::INTEGER, NOW()
  FROM jsonb_array_elements(p_payload->'precos') p
  WHERE NULLIF(btrim(p->>'codigo_item'), '') IS NOT NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  INSERT INTO public.pca_precos_classes AS c (ano_pca, classificacao, codigo_classe, lido_em, registros, completo)
  VALUES (v_ano, v_class, v_classe, NOW(), COALESCE((p_payload->>'registros')::INTEGER, 0), COALESCE((p_payload->>'completo')::BOOLEAN, TRUE))
  ON CONFLICT (ano_pca, classificacao, codigo_classe) DO UPDATE SET
    lido_em = EXCLUDED.lido_em, registros = EXCLUDED.registros, completo = EXCLUDED.completo;

  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_pca_precos(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_pca_precos(JSONB) TO service_role;
COMMENT ON FUNCTION public.gravar_pca_precos(JSONB) IS
  'Troca os preços de referência de uma classe lida pelo servidor (recurso pca_precos, migration 348). Só service_role.';

-- A cada 2 horas: a execução lê as classes vencidas (mais de 7 dias) que couberem; sem classe vencida, não consulta a fonte.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'sincronizar-pca-precos';
    PERFORM cron.schedule('sincronizar-pca-precos', '37 */2 * * *', $cron$SELECT public.disparar_sincronizacao('pca_precos', '000000')$cron$);
  END IF;
END $$;
