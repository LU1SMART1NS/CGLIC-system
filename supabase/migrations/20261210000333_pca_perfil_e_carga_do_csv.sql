-- ==============================================================================
-- MIGRATION 333: PCA — ENTREGA 1 (PERFIL, CARGA DO CSV DO PGC E CONSULTA DFD)
-- Versão: 20261210000333_pca_perfil_e_carga_do_csv.sql
--
-- Plano aprovado em 10/12/2026 (docs/pca/plano-do-modulo.md). O PCA nasce e é aprovado no PGC; o sistema só lê.
-- Nesta entrega a fonte é o CSV "exportar PCA" que a responsável pelo Setor de Contratações (CGLIC) baixa do PGC e
-- envia pela tela: o navegador lê o arquivo (src/utils/pcaCsv.ts) e esta RPC grava.
--
-- 1) Perfil 'gestor_pca' (Gestor de PCA) e as permissões pca.view/pca.manage. Alteram: coordenador (admin) e gestor
--    de PCA. Lê: consulta (leitor). Os demais perfis não veem.
--
-- 2) pca_contratacoes: contratação do PCA (UASG + número nº/ano), com título, situação e datas.
--    pca_itens: item de DFD. A identidade é UASG + ano do PCA + DFD + classificação + número do item: no PGC o número
--    do item recomeça para material e para serviço dentro do mesmo DFD (DFD 121/2026 do PCA 2027 tem os dois "item 1").
--    O ano do DFD pode ser diferente do ano do PCA (DFD 102/2026 está no PCA 2027), e o mesmo DFD pode estar em dois
--    PCAs (contratação não realizada que passa ao ano seguinte): a carga de um ano nunca mexe nos itens de outro.
--
-- 3) pca_cargas e pca_alteracoes: cada carga e o que ela mudou (incluído e excluído com a linha inteira, alterado com
--    antes e depois). É o histórico que o PGC não guarda.
--
-- 4) importar_carga_pca(p_carga, p_aplicar): com p_aplicar = FALSE só calcula o que mudaria (prévia da tela);
--    com TRUE grava. Uma carga substitui o PCA daquele ano e UASG: o que não veio no arquivo sai.
--
-- 5) v_pca_itens: item com o título e a situação da contratação, base da Consulta DFD.
--
-- 6) pca_areas: de-para da área requisitante do PGC (o CSV traz o nome por extenso) para a unidade interna
--    (internal_departments.sigla, FK com ON UPDATE CASCADE, como a migration 288). Não é um cadastro de unidades: só
--    liga o nome do PGC à sigla. Grava só definir_area_pca (pca.manage). A unidade ligada conta como "em uso" (só
--    desativa). v_pca_areas lista as áreas que aparecem nos PCAs carregados, com a sigla ou sem ela.
--
-- Nada que já existe muda de comportamento. Toda tabela nova tem a política "Somente usuario ativo" (124).
-- ==============================================================================

-- 1) Perfil e permissões ------------------------------------------------------------------------
INSERT INTO public.roles (id, label, is_system) VALUES ('gestor_pca', 'Gestor de PCA', TRUE)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE v_nome TEXT;
BEGIN
  FOR v_nome IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.permissions'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%domain%'
  LOOP
    EXECUTE format('ALTER TABLE public.permissions DROP CONSTRAINT %I', v_nome);
  END LOOP;
  ALTER TABLE public.permissions ADD CONSTRAINT permissions_domain_check
    CHECK (domain IN ('contracts', 'financial', 'allocations', 'departments', 'governance', 'reports', 'emendas',
                      'fiscalizacao', 'pca'));
END $$;

INSERT INTO public.permissions (key, domain) VALUES
  ('pca.view',   'pca'),
  ('pca.manage', 'pca')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key) VALUES
  ('admin',      'pca.view'),
  ('admin',      'pca.manage'),
  ('gestor_pca', 'pca.view'),
  ('gestor_pca', 'pca.manage'),
  ('leitor',     'pca.view')
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- 2) Cargas ------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pca_cargas (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  ano_pca             INTEGER      NOT NULL,
  uasg                VARCHAR(6)   NOT NULL,
  origem              VARCHAR(10)  NOT NULL DEFAULT 'CSV',
  arquivo             VARCHAR(255),
  itens               INTEGER      NOT NULL,
  dfds                INTEGER      NOT NULL,
  contratacoes        INTEGER      NOT NULL,
  incluidos           INTEGER      NOT NULL,
  alterados           INTEGER      NOT NULL,
  excluidos           INTEGER      NOT NULL,
  importado_por       UUID,
  importado_por_nome  VARCHAR(200),
  importado_em        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_cargas_ano CHECK (ano_pca BETWEEN 2020 AND 2100),
  CONSTRAINT pca_cargas_uasg CHECK (uasg ~ '^[0-9]{6}$'),
  CONSTRAINT pca_cargas_origem CHECK (origem IN ('CSV'))
);
CREATE INDEX IF NOT EXISTS ix_pca_cargas_pca ON public.pca_cargas (uasg, ano_pca, importado_em DESC);
COMMENT ON TABLE public.pca_cargas IS
  'Cada carga do PCA (CSV exportado do PGC), com as contagens e o que mudou (migration 333). Grava só importar_carga_pca.';

-- 3) Contratações ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pca_contratacoes (
  uasg               VARCHAR(6)    NOT NULL,
  numero             VARCHAR(20)   NOT NULL,
  ano_pca            INTEGER       NOT NULL,
  titulo             TEXT          NOT NULL,
  status             VARCHAR(60),
  situacao_execucao  VARCHAR(60),
  categoria          VARCHAR(60),
  inicio             DATE,
  conclusao          DATE,
  prazo_dias         INTEGER,
  carga_id           UUID          NOT NULL REFERENCES public.pca_cargas(id),
  PRIMARY KEY (uasg, numero),
  CONSTRAINT pca_contratacoes_numero CHECK (numero ~ '^[0-9]+/[0-9]{4}$')
);
CREATE INDEX IF NOT EXISTS ix_pca_contratacoes_ano ON public.pca_contratacoes (uasg, ano_pca);
COMMENT ON TABLE public.pca_contratacoes IS
  'Contratação do PCA, pelo número do PGC (nº/ano) na UASG (migration 333). Grava só importar_carga_pca.';

-- 4) Itens dos DFDs ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pca_itens (
  uasg                 VARCHAR(6)     NOT NULL,
  numero_dfd           VARCHAR(20)    NOT NULL,
  classificacao        VARCHAR(8)     NOT NULL,
  numero_item          INTEGER        NOT NULL,
  ano_pca              INTEGER        NOT NULL,
  area                 VARCHAR(200)   NOT NULL,
  prioridade           VARCHAR(20),
  data_conclusao_dfd   DATE,
  numero_contratacao   VARCHAR(20),
  codigo_classe        VARCHAR(20),
  nome_classe          VARCHAR(255),
  codigo_pdm           VARCHAR(20),
  nome_pdm             VARCHAR(255),
  codigo_item          VARCHAR(20),
  descricao            TEXT,
  unidade              VARCHAR(60),
  valor_unitario       NUMERIC(20, 4),
  quantidade           NUMERIC(20, 5),
  valor_total          NUMERIC(20, 4),
  nivel                VARCHAR(6)     NOT NULL,
  carga_id             UUID           NOT NULL REFERENCES public.pca_cargas(id),
  PRIMARY KEY (uasg, ano_pca, numero_dfd, classificacao, numero_item),
  CONSTRAINT pca_itens_dfd CHECK (numero_dfd ~ '^[0-9]+/[0-9]{4}$'),
  CONSTRAINT pca_itens_classificacao CHECK (classificacao IN ('MATERIAL', 'SERVICO')),
  CONSTRAINT pca_itens_nivel CHECK (nivel IN ('ITEM', 'PDM', 'CLASSE')),
  CONSTRAINT pca_itens_numero CHECK (numero_item > 0)
);
CREATE INDEX IF NOT EXISTS ix_pca_itens_dfd ON public.pca_itens (uasg, numero_dfd);
CREATE INDEX IF NOT EXISTS ix_pca_itens_contratacao ON public.pca_itens (uasg, numero_contratacao);
COMMENT ON TABLE public.pca_itens IS
  'Item de DFD do PCA. Identidade: UASG + ano do PCA + DFD + classificação + número (o número recomeça para material '
  'e serviço; o mesmo DFD pode estar em dois PCAs). '
  'Nível: ITEM (com código), PDM (sem código, com PDM) ou CLASSE. Grava só importar_carga_pca (migration 333).';

-- 5) Alterações entre cargas ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pca_alteracoes (
  id             BIGSERIAL    PRIMARY KEY,
  carga_id       UUID         NOT NULL REFERENCES public.pca_cargas(id) ON DELETE CASCADE,
  uasg           VARCHAR(6)   NOT NULL,
  numero_dfd     VARCHAR(20)  NOT NULL,
  classificacao  VARCHAR(8)   NOT NULL,
  numero_item    INTEGER      NOT NULL,
  tipo           VARCHAR(9)   NOT NULL,
  campos         JSONB,
  CONSTRAINT pca_alteracoes_tipo CHECK (tipo IN ('INCLUIDO', 'ALTERADO', 'EXCLUIDO'))
);
CREATE INDEX IF NOT EXISTS ix_pca_alteracoes_dfd ON public.pca_alteracoes (uasg, numero_dfd);
CREATE INDEX IF NOT EXISTS ix_pca_alteracoes_carga ON public.pca_alteracoes (carga_id);
COMMENT ON TABLE public.pca_alteracoes IS
  'O que cada carga mudou, item a item. Em ALTERADO, campos = { campo: { antes, depois } }; em INCLUIDO e EXCLUIDO, '
  'campos = a linha inteira do item (migration 333).';

-- 6) De-para das áreas requisitantes --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pca_areas (
  area_pgc            VARCHAR(200)  PRIMARY KEY,
  sigla               VARCHAR(30)   NOT NULL REFERENCES public.internal_departments(sigla) ON UPDATE CASCADE,
  definido_por        UUID,
  definido_por_nome   VARCHAR(200),
  definido_em         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_areas_area CHECK (btrim(area_pgc) <> '')
);
CREATE INDEX IF NOT EXISTS ix_pca_areas_sigla ON public.pca_areas (sigla);
COMMENT ON TABLE public.pca_areas IS
  'De-para: nome da área requisitante no PGC (como vem no CSV) → sigla da unidade interna (migration 333). '
  'Grava só definir_area_pca.';

-- RLS: leitura com pca.view; gravação só pela RPC (SECURITY DEFINER) e pelo servidor.
DO $$
DECLARE v_tabela TEXT;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['pca_cargas', 'pca_contratacoes', 'pca_itens', 'pca_alteracoes', 'pca_areas'] LOOP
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
GRANT USAGE ON SEQUENCE public.pca_alteracoes_id_seq TO service_role;

-- Auditoria só da carga (quem importou, quando, o que mudou); os itens têm o histórico em pca_alteracoes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_pca_cargas ON public.pca_cargas;
    CREATE TRIGGER trg_audit_pca_cargas AFTER INSERT OR UPDATE OR DELETE ON public.pca_cargas
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
    DROP TRIGGER IF EXISTS trg_audit_pca_areas ON public.pca_areas;
    CREATE TRIGGER trg_audit_pca_areas AFTER INSERT OR UPDATE OR DELETE ON public.pca_areas
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- 7) Importação --------------------------------------------------------------------------------
-- p_carga: { ano_pca, uasg, arquivo,
--            contratacoes: [{ numero, titulo, status, situacao_execucao, categoria, inicio, conclusao, prazo_dias }],
--            itens: [{ numero_dfd, classificacao, numero_item, area, prioridade, data_conclusao_dfd, numero_contratacao,
--                      codigo_classe, nome_classe, codigo_pdm, nome_pdm, codigo_item, descricao, unidade,
--                      valor_unitario, quantidade, valor_total, nivel }] }
-- Devolve { carga_id (só ao gravar), itens, dfds, contratacoes, incluidos, alterados, excluidos,
--           dfds_alterados: [nº do DFD com alguma mudança, no máximo 500], primeira_carga }.
CREATE OR REPLACE FUNCTION public.importar_carga_pca(p_carga JSONB, p_aplicar BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ano        INTEGER;
  v_uasg       TEXT;
  v_carga      UUID;
  v_incluidos  INTEGER;
  v_alterados  INTEGER;
  v_excluidos  INTEGER;
  v_itens      INTEGER;
  v_dfds       INTEGER;
  v_contr      INTEGER;
  v_primeira   BOOLEAN;
  v_dfds_alt   JSONB;
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador importam o PCA.' USING ERRCODE = '42501';
  END IF;
  IF p_carga IS NULL OR jsonb_typeof(p_carga) <> 'object'
     OR jsonb_typeof(p_carga->'itens') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_carga->'contratacoes') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a carga deve ter itens e contratacoes (arrays JSON).' USING ERRCODE = '22023';
  END IF;
  v_ano := (p_carga->>'ano_pca')::INTEGER;
  v_uasg := p_carga->>'uasg';
  IF v_ano IS NULL OR v_ano NOT BETWEEN 2020 AND 2100 OR COALESCE(v_uasg, '') !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ano do PCA ou UASG inválidos.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_carga->'itens') = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a carga não tem itens.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_carga->'itens') > 20000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: no máximo 20.000 itens por carga.' USING ERRCODE = '22023';
  END IF;

  -- Uma carga por vez para o mesmo PCA.
  PERFORM pg_advisory_xact_lock(hashtext('pca_carga:' || v_uasg || ':' || v_ano));
  -- Mais de uma chamada na mesma transação (prévia e gravação num teste): as temporárias da anterior ainda existem.
  DROP TABLE IF EXISTS pg_temp.tmp_pca_itens, pg_temp.tmp_pca_contratacoes, pg_temp.tmp_pca_mudancas;

  CREATE TEMP TABLE tmp_pca_itens ON COMMIT DROP AS
  SELECT v_uasg::VARCHAR(6)                                   AS uasg,
         btrim(i->>'numero_dfd')::VARCHAR(20)                  AS numero_dfd,
         (i->>'classificacao')::VARCHAR(8)                     AS classificacao,
         (i->>'numero_item')::INTEGER                          AS numero_item,
         v_ano                                                 AS ano_pca,
         left(btrim(COALESCE(i->>'area', '')), 200)::VARCHAR(200) AS area,
         left(NULLIF(btrim(i->>'prioridade'), ''), 20)::VARCHAR(20) AS prioridade,
         NULLIF(i->>'data_conclusao_dfd', '')::DATE            AS data_conclusao_dfd,
         NULLIF(btrim(i->>'numero_contratacao'), '')::VARCHAR(20) AS numero_contratacao,
         left(NULLIF(btrim(i->>'codigo_classe'), ''), 20)::VARCHAR(20) AS codigo_classe,
         left(NULLIF(btrim(i->>'nome_classe'), ''), 255)::VARCHAR(255) AS nome_classe,
         left(NULLIF(btrim(i->>'codigo_pdm'), ''), 20)::VARCHAR(20) AS codigo_pdm,
         left(NULLIF(btrim(i->>'nome_pdm'), ''), 255)::VARCHAR(255) AS nome_pdm,
         left(NULLIF(btrim(i->>'codigo_item'), ''), 20)::VARCHAR(20) AS codigo_item,
         NULLIF(btrim(i->>'descricao'), '')                    AS descricao,
         left(NULLIF(btrim(i->>'unidade'), ''), 60)::VARCHAR(60) AS unidade,
         (i->>'valor_unitario')::NUMERIC(20, 4)                AS valor_unitario,
         (i->>'quantidade')::NUMERIC(20, 5)                    AS quantidade,
         (i->>'valor_total')::NUMERIC(20, 4)                   AS valor_total,
         (i->>'nivel')::VARCHAR(6)                             AS nivel
    FROM jsonb_array_elements(p_carga->'itens') AS e(i);

  IF EXISTS (SELECT 1 FROM tmp_pca_itens
              WHERE numero_dfd !~ '^[0-9]+/[0-9]{4}$' OR classificacao NOT IN ('MATERIAL', 'SERVICO')
                 OR numero_item IS NULL OR numero_item <= 0 OR nivel NOT IN ('ITEM', 'PDM', 'CLASSE')
                 OR (numero_contratacao IS NOT NULL AND numero_contratacao !~ '^[0-9]+/[0-9]{4}$')) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: há item com DFD, classificação, número, nível ou contratação inválidos.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM tmp_pca_itens GROUP BY numero_dfd, classificacao, numero_item HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: item repetido no mesmo DFD.' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE tmp_pca_contratacoes ON COMMIT DROP AS
  SELECT DISTINCT ON (btrim(c->>'numero'))
         btrim(c->>'numero')::VARCHAR(20)                       AS numero,
         COALESCE(NULLIF(btrim(c->>'titulo'), ''), '(sem título)') AS titulo,
         left(NULLIF(btrim(c->>'status'), ''), 60)::VARCHAR(60)  AS status,
         left(NULLIF(btrim(c->>'situacao_execucao'), ''), 60)::VARCHAR(60) AS situacao_execucao,
         left(NULLIF(btrim(c->>'categoria'), ''), 60)::VARCHAR(60) AS categoria,
         NULLIF(c->>'inicio', '')::DATE                         AS inicio,
         NULLIF(c->>'conclusao', '')::DATE                      AS conclusao,
         (c->>'prazo_dias')::NUMERIC::INTEGER                   AS prazo_dias
    FROM jsonb_array_elements(p_carga->'contratacoes') AS e(c)
   ORDER BY btrim(c->>'numero');
  IF EXISTS (SELECT 1 FROM tmp_pca_contratacoes WHERE numero !~ '^[0-9]+/[0-9]{4}$') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: número de contratação inválido.' USING ERRCODE = '22023';
  END IF;

  -- O que muda, comparado ao PCA gravado daquele ano e UASG.
  CREATE TEMP TABLE tmp_pca_mudancas ON COMMIT DROP AS
  WITH atual AS (SELECT * FROM public.pca_itens WHERE uasg = v_uasg AND ano_pca = v_ano)
  SELECT n.numero_dfd, n.classificacao, n.numero_item, 'INCLUIDO'::TEXT AS tipo,
         to_jsonb(n) - ARRAY['uasg', 'ano_pca', 'numero_dfd', 'classificacao', 'numero_item'] AS campos
    FROM tmp_pca_itens n
   WHERE NOT EXISTS (SELECT 1 FROM atual a WHERE a.numero_dfd = n.numero_dfd AND a.classificacao = n.classificacao
                                            AND a.numero_item = n.numero_item)
  UNION ALL
  SELECT a.numero_dfd, a.classificacao, a.numero_item, 'EXCLUIDO',
         to_jsonb(a) - ARRAY['uasg', 'ano_pca', 'numero_dfd', 'classificacao', 'numero_item', 'carga_id']
    FROM atual a
   WHERE NOT EXISTS (SELECT 1 FROM tmp_pca_itens n WHERE n.numero_dfd = a.numero_dfd AND n.classificacao = a.classificacao
                                                    AND n.numero_item = a.numero_item)
  UNION ALL
  SELECT n.numero_dfd, n.classificacao, n.numero_item, 'ALTERADO',
         (SELECT jsonb_object_agg(d.campo, jsonb_build_object('antes', d.antes, 'depois', d.depois))
            FROM (VALUES
              ('area', to_jsonb(a.area), to_jsonb(n.area)),
              ('prioridade', to_jsonb(a.prioridade), to_jsonb(n.prioridade)),
              ('data_conclusao_dfd', to_jsonb(a.data_conclusao_dfd), to_jsonb(n.data_conclusao_dfd)),
              ('numero_contratacao', to_jsonb(a.numero_contratacao), to_jsonb(n.numero_contratacao)),
              ('codigo_classe', to_jsonb(a.codigo_classe), to_jsonb(n.codigo_classe)),
              ('codigo_pdm', to_jsonb(a.codigo_pdm), to_jsonb(n.codigo_pdm)),
              ('codigo_item', to_jsonb(a.codigo_item), to_jsonb(n.codigo_item)),
              ('descricao', to_jsonb(a.descricao), to_jsonb(n.descricao)),
              ('unidade', to_jsonb(a.unidade), to_jsonb(n.unidade)),
              ('valor_unitario', to_jsonb(a.valor_unitario), to_jsonb(n.valor_unitario)),
              ('quantidade', to_jsonb(a.quantidade), to_jsonb(n.quantidade)),
              ('valor_total', to_jsonb(a.valor_total), to_jsonb(n.valor_total)),
              ('nivel', to_jsonb(a.nivel), to_jsonb(n.nivel))
            ) AS d(campo, antes, depois)
           WHERE d.antes IS DISTINCT FROM d.depois)
    FROM tmp_pca_itens n
    JOIN atual a ON a.numero_dfd = n.numero_dfd AND a.classificacao = n.classificacao AND a.numero_item = n.numero_item
   WHERE (a.area, a.prioridade, a.data_conclusao_dfd, a.numero_contratacao, a.codigo_classe, a.codigo_pdm, a.codigo_item,
          a.descricao, a.unidade, a.valor_unitario, a.quantidade, a.valor_total, a.nivel)
         IS DISTINCT FROM
         (n.area, n.prioridade, n.data_conclusao_dfd, n.numero_contratacao, n.codigo_classe, n.codigo_pdm, n.codigo_item,
          n.descricao, n.unidade, n.valor_unitario, n.quantidade, n.valor_total, n.nivel);

  SELECT count(*) FILTER (WHERE tipo = 'INCLUIDO'), count(*) FILTER (WHERE tipo = 'ALTERADO'),
         count(*) FILTER (WHERE tipo = 'EXCLUIDO')
    INTO v_incluidos, v_alterados, v_excluidos
    FROM tmp_pca_mudancas;
  SELECT count(*), count(DISTINCT numero_dfd) INTO v_itens, v_dfds FROM tmp_pca_itens;
  SELECT count(*) INTO v_contr FROM tmp_pca_contratacoes;
  v_primeira := NOT EXISTS (SELECT 1 FROM public.pca_cargas WHERE uasg = v_uasg AND ano_pca = v_ano);
  SELECT COALESCE(jsonb_agg(numero_dfd ORDER BY split_part(numero_dfd, '/', 2), split_part(numero_dfd, '/', 1)::INTEGER), '[]'::JSONB)
    INTO v_dfds_alt
    FROM (SELECT DISTINCT numero_dfd FROM tmp_pca_mudancas LIMIT 500) d;

  IF p_aplicar IS TRUE THEN
    INSERT INTO public.pca_cargas (ano_pca, uasg, origem, arquivo, itens, dfds, contratacoes, incluidos, alterados,
                                   excluidos, importado_por, importado_por_nome)
    VALUES (v_ano, v_uasg, 'CSV', left(NULLIF(btrim(p_carga->>'arquivo'), ''), 255), v_itens, v_dfds, v_contr,
            v_incluidos, v_alterados, v_excluidos, auth.uid(), left(public.nome_do_usuario_logado(), 200))
    RETURNING id INTO v_carga;

    INSERT INTO public.pca_alteracoes (carga_id, uasg, numero_dfd, classificacao, numero_item, tipo, campos)
    SELECT v_carga, v_uasg, numero_dfd, classificacao, numero_item, tipo, campos FROM tmp_pca_mudancas;

    -- Contratações: as do arquivo entram ou se atualizam; as daquele PCA que não vieram saem.
    INSERT INTO public.pca_contratacoes AS t (uasg, numero, ano_pca, titulo, status, situacao_execucao, categoria, inicio,
                                              conclusao, prazo_dias, carga_id)
    SELECT v_uasg, numero, v_ano, titulo, status, situacao_execucao, categoria, inicio, conclusao, prazo_dias, v_carga
      FROM tmp_pca_contratacoes
    ON CONFLICT (uasg, numero) DO UPDATE
      SET ano_pca = EXCLUDED.ano_pca, titulo = EXCLUDED.titulo, status = EXCLUDED.status,
          situacao_execucao = EXCLUDED.situacao_execucao, categoria = EXCLUDED.categoria, inicio = EXCLUDED.inicio,
          conclusao = EXCLUDED.conclusao, prazo_dias = EXCLUDED.prazo_dias, carga_id = EXCLUDED.carga_id;

    DELETE FROM public.pca_itens a
     WHERE a.uasg = v_uasg AND a.ano_pca = v_ano
       AND NOT EXISTS (SELECT 1 FROM tmp_pca_itens n WHERE n.numero_dfd = a.numero_dfd AND n.classificacao = a.classificacao
                                                      AND n.numero_item = a.numero_item);

    INSERT INTO public.pca_itens AS t (uasg, numero_dfd, classificacao, numero_item, ano_pca, area, prioridade,
                                       data_conclusao_dfd, numero_contratacao, codigo_classe, nome_classe, codigo_pdm,
                                       nome_pdm, codigo_item, descricao, unidade, valor_unitario, quantidade,
                                       valor_total, nivel, carga_id)
    SELECT uasg, numero_dfd, classificacao, numero_item, ano_pca, area, prioridade, data_conclusao_dfd,
           numero_contratacao, codigo_classe, nome_classe, codigo_pdm, nome_pdm, codigo_item, descricao, unidade,
           valor_unitario, quantidade, valor_total, nivel, v_carga
      FROM tmp_pca_itens
    ON CONFLICT (uasg, ano_pca, numero_dfd, classificacao, numero_item) DO UPDATE
      SET area = EXCLUDED.area, prioridade = EXCLUDED.prioridade,
          data_conclusao_dfd = EXCLUDED.data_conclusao_dfd, numero_contratacao = EXCLUDED.numero_contratacao,
          codigo_classe = EXCLUDED.codigo_classe, nome_classe = EXCLUDED.nome_classe, codigo_pdm = EXCLUDED.codigo_pdm,
          nome_pdm = EXCLUDED.nome_pdm, codigo_item = EXCLUDED.codigo_item, descricao = EXCLUDED.descricao,
          unidade = EXCLUDED.unidade, valor_unitario = EXCLUDED.valor_unitario, quantidade = EXCLUDED.quantidade,
          valor_total = EXCLUDED.valor_total, nivel = EXCLUDED.nivel, carga_id = EXCLUDED.carga_id;

    DELETE FROM public.pca_contratacoes c
     WHERE c.uasg = v_uasg AND c.ano_pca = v_ano
       AND NOT EXISTS (SELECT 1 FROM tmp_pca_contratacoes n WHERE n.numero = c.numero)
       AND NOT EXISTS (SELECT 1 FROM public.pca_itens i WHERE i.uasg = c.uasg AND i.numero_contratacao = c.numero);
  END IF;

  RETURN jsonb_build_object(
    'carga_id', v_carga, 'itens', v_itens, 'dfds', v_dfds, 'contratacoes', v_contr,
    'incluidos', v_incluidos, 'alterados', v_alterados, 'excluidos', v_excluidos,
    'dfds_alterados', v_dfds_alt, 'primeira_carga', v_primeira);
END;
$$;

REVOKE ALL ON FUNCTION public.importar_carga_pca(JSONB, BOOLEAN) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.importar_carga_pca(JSONB, BOOLEAN) TO authenticated;

-- 8) Consulta DFD ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_pca_itens
WITH (security_invoker = true) AS
SELECT i.uasg,
       i.numero_dfd,
       split_part(i.numero_dfd, '/', 1)::INTEGER AS dfd_numero,
       split_part(i.numero_dfd, '/', 2)::INTEGER AS dfd_ano,
       i.classificacao,
       i.numero_item,
       i.ano_pca,
       i.area,
       ar.sigla     AS sigla_area,
       i.prioridade,
       i.data_conclusao_dfd,
       i.numero_contratacao,
       c.titulo     AS titulo_contratacao,
       c.status     AS status_contratacao,
       c.situacao_execucao,
       c.categoria  AS categoria_contratacao,
       i.codigo_classe,
       i.nome_classe,
       i.codigo_pdm,
       i.nome_pdm,
       i.codigo_item,
       i.descricao,
       i.unidade,
       i.valor_unitario,
       i.quantidade,
       i.valor_total,
       i.nivel,
       k.importado_em AS carregado_em
  FROM public.pca_itens i
  LEFT JOIN public.pca_contratacoes c ON c.uasg = i.uasg AND c.numero = i.numero_contratacao
  LEFT JOIN public.pca_areas ar ON ar.area_pgc = i.area
  JOIN public.pca_cargas k ON k.id = i.carga_id;

COMMENT ON VIEW public.v_pca_itens IS
  'Item de DFD com a contratação em que entrou (título e situação). Base da Consulta DFD (migration 333).';
REVOKE ALL ON public.v_pca_itens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_pca_itens TO authenticated, service_role;

-- 9) DFDs ---------------------------------------------------------------------------------------
-- Um DFD por linha, para escolher o DFD pela área na Consulta DFD.
CREATE OR REPLACE VIEW public.v_pca_dfds
WITH (security_invoker = true) AS
SELECT i.uasg,
       i.numero_dfd,
       split_part(i.numero_dfd, '/', 1)::INTEGER AS dfd_numero,
       split_part(i.numero_dfd, '/', 2)::INTEGER AS dfd_ano,
       i.ano_pca,
       i.area,
       ar.sigla                                                  AS sigla_area,
       max(i.prioridade)                                         AS prioridade,
       max(i.data_conclusao_dfd)                                 AS data_conclusao_dfd,
       count(*)::INTEGER                                         AS itens,
       count(*) FILTER (WHERE i.nivel <> 'ITEM')::INTEGER        AS itens_genericos,
       count(*) FILTER (WHERE i.numero_contratacao IS NULL)::INTEGER AS itens_sem_contratacao,
       count(DISTINCT i.numero_contratacao)::INTEGER             AS contratacoes,
       sum(i.valor_total)                                        AS valor_total
  FROM public.pca_itens i
  LEFT JOIN public.pca_areas ar ON ar.area_pgc = i.area
 GROUP BY i.uasg, i.numero_dfd, i.ano_pca, i.area, ar.sigla;

COMMENT ON VIEW public.v_pca_dfds IS
  'Um DFD por linha: área, itens, itens genéricos (PDM ou classe), itens sem contratação e contratações (migration 333).';
REVOKE ALL ON public.v_pca_dfds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_pca_dfds TO authenticated, service_role;

-- 10) Áreas requisitantes ---------------------------------------------------------------------
-- Uma linha por área que aparece nos PCAs carregados (todas as UASGs), com a sigla ligada ou NULL.
CREATE OR REPLACE VIEW public.v_pca_areas
WITH (security_invoker = true) AS
SELECT i.area                                   AS area_pgc,
       ar.sigla,
       ar.definido_por_nome,
       ar.definido_em,
       count(DISTINCT (i.uasg, i.numero_dfd))::INTEGER AS dfds,
       count(*)::INTEGER                        AS itens,
       max(i.ano_pca)                           AS ultimo_ano_pca
  FROM public.pca_itens i
  LEFT JOIN public.pca_areas ar ON ar.area_pgc = i.area
 WHERE btrim(i.area) <> ''
 GROUP BY i.area, ar.sigla, ar.definido_por_nome, ar.definido_em;

COMMENT ON VIEW public.v_pca_areas IS
  'Áreas requisitantes dos PCAs carregados, com a unidade interna ligada (pca_areas) ou sem ela (migration 333).';
REVOKE ALL ON public.v_pca_areas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_pca_areas TO authenticated, service_role;

-- p_sigla NULL desfaz a ligação. Só unidade interna ativa.
CREATE OR REPLACE FUNCTION public.definir_area_pca(p_area_pgc TEXT, p_sigla TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_area TEXT := btrim(COALESCE(p_area_pgc, ''));
  v_sigla TEXT := NULLIF(btrim(COALESCE(p_sigla, '')), '');
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador ligam a área à unidade.' USING ERRCODE = '42501';
  END IF;
  IF v_area = '' OR length(v_area) > 200 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe a área requisitante do PGC.' USING ERRCODE = '22023';
  END IF;
  IF v_sigla IS NULL THEN
    DELETE FROM public.pca_areas WHERE area_pgc = v_area;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.internal_departments WHERE sigla = v_sigla AND ativo) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a unidade interna % não existe ou está desativada.', v_sigla USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.pca_areas (area_pgc, sigla, definido_por, definido_por_nome, definido_em)
  VALUES (v_area, v_sigla, auth.uid(), left(public.nome_do_usuario_logado(), 200), NOW())
  ON CONFLICT (area_pgc) DO UPDATE
    SET sigla = EXCLUDED.sigla, definido_por = EXCLUDED.definido_por,
        definido_por_nome = EXCLUDED.definido_por_nome, definido_em = EXCLUDED.definido_em
  WHERE pca_areas.sigla IS DISTINCT FROM EXCLUDED.sigla;
END;
$$;

REVOKE ALL ON FUNCTION public.definir_area_pca(TEXT, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.definir_area_pca(TEXT, TEXT) TO authenticated;

-- 11) Unidade ligada a área do PCA conta como "em uso" (só desativa), como a da fiscalização (migration 288).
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
    'em_uso', (a.n + d.n + p.n + f.n + c.n) > 0
  )
  FROM (SELECT COUNT(*)::INTEGER AS n FROM public.arp_allocations WHERE unit_name = p_sigla) a,
       (SELECT COUNT(*)::INTEGER AS n FROM public.contrato_item_divisao_unidades WHERE unit_name = p_sigla) d,
       (SELECT COUNT(*)::INTEGER AS n FROM public.user_scope_assignments WHERE scope_type = 'UNIT' AND scope_value = p_sigla) p,
       (SELECT COUNT(*)::INTEGER AS n FROM public.fisc_contratos WHERE unidade_area = p_sigla) f,
       (SELECT COUNT(*)::INTEGER AS n FROM public.pca_areas WHERE sigla = p_sigla) c;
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
    FROM public.internal_departments d
   WHERE auth.uid() IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.unidades_internas_em_uso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidades_internas_em_uso() TO authenticated;
