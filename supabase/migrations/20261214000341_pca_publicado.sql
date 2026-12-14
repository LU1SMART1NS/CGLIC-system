-- 341 — PCA, entrega 4: o PCA publicado e as alterações (docs/pca/plano-do-modulo.md, seções 3, 4 e 7.2).
--
-- O servidor lê, uma vez por dia, o PCA publicado nos dados abertos do Compras.gov.br (/modulo-pgc/1_consultarPgcDetalhe),
-- recurso 'pca_publicado' da função sincronizar-fontes (src/services/pcaPublicadoSyncService.ts):
--   - dois CNPJs: o do Ministério (00394494000136) e o da própria SENASP (00394494000560). Medição de 14/12/2026: o PCA
--     2027 da UASG 200331 (1.363 linhas, 680 itens) só sai pelo CNPJ da SENASP; o PCA 2026 saiu pelos dois (11
--     contratações em 27/01/2026 pelo do Ministério; 10 em 15/09/2026 pelo da SENASP);
--   - o ano corrente e o seguinte, nas UASGs da CGLIC.
-- O endpoint 3 (agregação) não serve de gatilho: a data dele (08/10/2026) não acompanhou itens atualizados em 09/11/2026.
--
-- Três tabelas, só o servidor grava (gravar_pca_publicado, service_role):
--   - pca_publicado: um item do PCA publicado por linha. Tabela própria: o publicado não entra em pca_itens, porque a
--     carga do CSV troca o PCA inteiro e apagaria o consolidado (plano, seção 4);
--   - pca_publicado_alteracoes: item incluído ou alterado entre duas leituras, com os campos antes e depois. A primeira
--     leitura de cada órgão, ano e UASG é a base e não gera alteração;
--   - pca_publicado_leituras: a última leitura de cada órgão, ano e UASG.
-- Item que some da fonte não é apagado: ganha ausente_desde e volta sem registro se reaparecer com os mesmos dados (a
-- regra das migrations 292 e 329: sumiço é instabilidade). A tela só o trata como fora do publicado depois de 7 dias.
-- Leitura vazia de quem tinha itens não marca nada (fonte instável).
--
-- pedir_leitura_pca_publicado: o botão "Ler o publicado agora" da gestora de PCA (pca.manage). Chama a função pelo
-- mesmo caminho do agendamento (disparar_sincronizacao), sem forçar: a leitura feita há menos de 1 hora não se repete.

CREATE TABLE IF NOT EXISTS public.pca_publicado (
  orgao                       VARCHAR(14)   NOT NULL,
  ano_pca                     SMALLINT      NOT NULL,
  uasg                        VARCHAR(6)    NOT NULL,
  numero_item_pncp            INTEGER       NOT NULL,
  numero_contratacao          VARCHAR(20)   NOT NULL,
  titulo_contratacao          TEXT,
  categoria                   SMALLINT,
  ordem_dfd                   INTEGER,
  objeto_dfd                  TEXT,
  prioridade_dfd              SMALLINT,
  area_codigo                 VARCHAR(20),
  data_formalizacao           DATE,
  tipo_item                   VARCHAR(1),
  codigo_item                 VARCHAR(20),
  codigo_pdm                  INTEGER,
  nome_pdm                    TEXT,
  codigo_classe               INTEGER,
  nome_classe                 TEXT,
  descricao_item              TEXT,
  unidade                     VARCHAR(60),
  quantidade                  NUMERIC(18, 5),
  valor_unitario              NUMERIC(18, 4),
  valor_total                 NUMERIC(18, 4),
  data_inicio                 DATE,
  data_fim                    DATE,
  situacao_execucao           SMALLINT,
  publicado_em                TIMESTAMPTZ,
  atualizado_item_em          TIMESTAMPTZ,
  atualizado_dfd_em           TIMESTAMPTZ,
  atualizado_contratacao_em   TIMESTAMPTZ,
  lido_primeiro_em            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  lido_em                     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  ausente_desde               TIMESTAMPTZ,
  PRIMARY KEY (orgao, ano_pca, uasg, numero_item_pncp),
  CONSTRAINT pca_publicado_orgao CHECK (orgao ~ '^[0-9]{14}$'),
  CONSTRAINT pca_publicado_uasg CHECK (uasg ~ '^[0-9]{6}$'),
  CONSTRAINT pca_publicado_contratacao CHECK (numero_contratacao ~ '^[0-9]+/[0-9]{4}$'),
  CONSTRAINT pca_publicado_tipo CHECK (tipo_item IS NULL OR tipo_item IN ('M', 'S'))
);
CREATE INDEX IF NOT EXISTS pca_publicado_uasg_ano ON public.pca_publicado (uasg, ano_pca);
COMMENT ON TABLE public.pca_publicado IS
  'Itens do PCA publicado (dados abertos do Compras.gov.br, /modulo-pgc/1_consultarPgcDetalhe), lidos pelo servidor '
  '(recurso pca_publicado, migration 341). Separado de pca_itens (CSV do PGC). Grava só gravar_pca_publicado.';
COMMENT ON COLUMN public.pca_publicado.ausente_desde IS
  'Primeira leitura em que o item não veio. Volta a NULL se ele reaparecer. A tela só o trata como fora do publicado '
  'depois de 7 dias (sumiço da fonte é instabilidade, migrations 292 e 329).';

CREATE TABLE IF NOT EXISTS public.pca_publicado_alteracoes (
  id                    BIGSERIAL     PRIMARY KEY,
  orgao                 VARCHAR(14)   NOT NULL,
  ano_pca               SMALLINT      NOT NULL,
  uasg                  VARCHAR(6)    NOT NULL,
  numero_item_pncp      INTEGER       NOT NULL,
  numero_contratacao    VARCHAR(20)   NOT NULL,
  tipo                  VARCHAR(10)   NOT NULL,
  campos                JSONB,
  atualizado_na_fonte_em TIMESTAMPTZ,
  registrado_em         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_publicado_alteracoes_tipo CHECK (tipo IN ('INCLUIDO', 'ALTERADO'))
);
CREATE INDEX IF NOT EXISTS pca_publicado_alteracoes_uasg_ano ON public.pca_publicado_alteracoes (uasg, ano_pca);
COMMENT ON TABLE public.pca_publicado_alteracoes IS
  'Item do PCA publicado incluído ou alterado entre duas leituras do servidor (migration 341). Em ALTERADO, campos = '
  '{"campo": [antes, depois]}. A primeira leitura de cada órgão, ano e UASG é a base e não gera registro.';

CREATE TABLE IF NOT EXISTS public.pca_publicado_leituras (
  orgao         VARCHAR(14)   NOT NULL,
  ano_pca       SMALLINT      NOT NULL,
  uasg          VARCHAR(6)    NOT NULL,
  lido_em       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  itens         INTEGER       NOT NULL DEFAULT 0,
  incluidos     INTEGER       NOT NULL DEFAULT 0,
  alterados     INTEGER       NOT NULL DEFAULT 0,
  ausentes      INTEGER       NOT NULL DEFAULT 0,
  PRIMARY KEY (orgao, ano_pca, uasg)
);
COMMENT ON TABLE public.pca_publicado_leituras IS
  'Última leitura do PCA publicado de cada órgão, ano e UASG (migration 341).';

DO $$
DECLARE
  v_tabela TEXT;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['pca_publicado', 'pca_publicado_alteracoes', 'pca_publicado_leituras'] LOOP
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
GRANT USAGE ON SEQUENCE public.pca_publicado_alteracoes_id_seq TO service_role;

-- Grava a leitura de um órgão, ano e UASG. p_payload:
-- {"orgao": "00394494000560", "ano_pca": 2027, "uasg": "200331", "itens": [{"numero_item_pncp": 290, ...}]}
-- Os itens vêm sem repetição (o serviço deixa só a versão mais recente de cada numero_item_pncp). Devolve
-- {"itens", "incluidos", "alterados", "ausentes"}.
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
    valor_total = round(valor_total, 4), codigo_item = NULLIF(left(btrim(codigo_item), 20), '');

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
COMMENT ON FUNCTION public.gravar_pca_publicado(JSONB) IS
  'Grava a leitura do PCA publicado de um órgão, ano e UASG; registra incluídos e alterados e marca ausentes '
  '(migration 341). Só o servidor (service_role).';

-- Botão "Ler o publicado agora" da gestora de PCA.
CREATE OR REPLACE FUNCTION public.pedir_leitura_pca_publicado()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador pedem a leitura do PCA publicado.'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.disparar_sincronizacao('pca_publicado', '000000') IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.pedir_leitura_pca_publicado() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pedir_leitura_pca_publicado() TO authenticated;
COMMENT ON FUNCTION public.pedir_leitura_pca_publicado() IS
  'Pede ao servidor a leitura do PCA publicado (recurso pca_publicado), sem forçar (migration 341). pca.manage.';

-- Uma vez por dia, 03:17 de Brasília (06:17 UTC).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'sincronizar-pca-publicado';
    PERFORM cron.schedule('sincronizar-pca-publicado', '17 6 * * *', $c$SELECT public.disparar_sincronizacao('pca_publicado', '000000')$c$);
  END IF;
END $$;
