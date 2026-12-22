-- ==============================================================================
-- Migration 359: preço novo pelo termo publicado no PNCP nas atas de outros órgãos
-- ==============================================================================
-- Caso de 22/12/2026 (ata 00005/2025 da UASG 200342, SENASP participante): o Termo Aditivo 01/2026 (reequilíbrio)
-- levou o item 1 de R$ 4.257,00 a R$ 7.312,82, mas o Compras.gov.br continua com o preço antigo e a leitura do
-- reajuste (158, 159, 258) só olha as atas gerenciadas pela SENASP. As 00008/2025 e 00009/2025 têm o mesmo problema.
--
-- Nas atas de outros órgãos não há ciclo de reajuste a calcular nem Termo de Conformidade a informar: vale o preço que
-- a gerenciadora publicou. Por isso nada aqui usa ata_reajuste_parametros (uma linha lá criaria aviso de "Termo de
-- Conformidade a informar" no Início do gestor).
--   1) ata_termos_preco: termo que muda preço (reequilíbrio ou reajuste), com os preços lidos por item.
--      ata_termos_leitura: documentos do PNCP já lidos de cada ata.
--   2) atas_para_termos_de_preco: fila do servidor (atas vigentes de outros órgãos, uma vez por dia).
--   3) aplicar_termos_de_preco: grava em itens_ata_preco_apostilado (247), que a fonte não sobrescreve. Só se o preço
--      de hoje for o "antes" do termo, só depois do início dos efeitos e nunca por cima do informado pelo gestor.
--   4) gravar_termos_de_preco: gravação pelo servidor.
--   5) informar_preco_ata_outro_orgao: gestor da ata ou coordenador informa ou corrige o preço de um item.
--   6) emendas_ligar_notas (316): a nota de antes do termo é conferida com o preço de antes.
-- Os contratos assinados não mudam: guardam o próprio preço (itens_contrato, arp_item_contract_links).
-- ==============================================================================

-- 1) Tabelas -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ata_termos_preco (
  ata_id                    UUID NOT NULL REFERENCES public.atas_registro_preco(id) ON DELETE CASCADE,
  documento_pncp_sequencial INTEGER NOT NULL,
  documento_titulo          VARCHAR(300),
  documento_publicado_em    DATE,
  tipo                      VARCHAR(12) NOT NULL CHECK (tipo IN ('REEQUILIBRIO', 'REAJUSTE')),
  percentual                NUMERIC(9, 6),
  indice                    VARCHAR(10),
  efeito_inicio             DATE,
  sei_documento             VARCHAR(10) CHECK (sei_documento ~ '^\d{7,10}$'),
  -- [{"numero_item": "00001", "preco_antes": 4257.00, "preco": 7312.82}]; vazio: o preço não pôde ser lido.
  itens                     JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(itens) = 'array'),
  lido_em                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ata_id, documento_pncp_sequencial)
);
COMMENT ON TABLE public.ata_termos_preco IS
  'Termos publicados no PNCP que mudam o preço das atas de outros órgãos (SENASP participante ou adesão). itens vazio: o preço não pôde ser lido e o gestor da ata informa. Migration 359.';

CREATE TABLE IF NOT EXISTS public.ata_termos_leitura (
  ata_id                UUID PRIMARY KEY REFERENCES public.atas_registro_preco(id) ON DELETE CASCADE,
  documentos_pncp_lidos INTEGER[] NOT NULL DEFAULT '{}',
  -- Última leitura completa; nulo enquanto a primeira não terminou (a ata volta na execução seguinte).
  lido_em               TIMESTAMPTZ
);
COMMENT ON TABLE public.ata_termos_leitura IS 'Documentos do PNCP já lidos das atas de outros órgãos (só servidor). Migration 359.';

ALTER TABLE public.ata_termos_preco ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ata_termos_leitura ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: ata_termos_preco" ON public.ata_termos_preco;
CREATE POLICY "Authenticated Read: ata_termos_preco" ON public.ata_termos_preco FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.ata_termos_preco;
CREATE POLICY "Somente usuario ativo" ON public.ata_termos_preco AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.ata_termos_preco, public.ata_termos_leitura FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ata_termos_preco TO authenticated;
GRANT ALL ON public.ata_termos_preco, public.ata_termos_leitura TO service_role;

-- 2) Fila ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.atas_para_termos_de_preco(p_limite INTEGER DEFAULT 50)
RETURNS TABLE (ata_id UUID, numero_ata TEXT, codigo_uasg TEXT, numero_controle_pncp TEXT, documentos_pncp_lidos INTEGER[], itens JSONB)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.id, a.numero_ata::TEXT, a.codigo_uasg::TEXT, a.numero_controle_pncp::TEXT, COALESCE(l.documentos_pncp_lidos, '{}'),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('numero_item', i.numero_item, 'preco', i.valor_unitario) ORDER BY i.numero_item), '[]'::JSONB)
            FROM public.itens_ata i WHERE i.ata_id = a.id AND COALESCE(i.valor_unitario, 0) > 0)
    FROM public.atas_registro_preco a
    LEFT JOIN public.ata_termos_leitura l ON l.ata_id = a.id
   WHERE a.papel_senasp IN ('PARTICIPANTE', 'ADESAO')
     AND a.data_vigencia_final >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE
     AND a.numero_controle_pncp ~ '^\d{14}-1-\d{6}/\d{4}-\d{6}$'
     AND (l.lido_em IS NULL OR l.lido_em < NOW() - INTERVAL '20 hours')
   ORDER BY l.lido_em NULLS FIRST, a.numero_controle_pncp
   LIMIT GREATEST(1, LEAST(COALESCE(p_limite, 50), 200));
$$;
REVOKE ALL ON FUNCTION public.atas_para_termos_de_preco(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atas_para_termos_de_preco(INTEGER) TO service_role;

-- 3) Preço do termo no item ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.aplicar_termos_de_preco(p_ata_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_t     RECORD;
  v_atual NUMERIC;
  v_n     INTEGER := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.atas_registro_preco WHERE id = p_ata_id AND papel_senasp IN ('PARTICIPANTE', 'ADESAO')) THEN
    RETURN 0;
  END IF;
  FOR v_t IN
    SELECT t.sei_documento, t.efeito_inicio, i.numero_item, (x ->> 'preco_antes')::NUMERIC AS preco_antes,
           round((x ->> 'preco')::NUMERIC, 2) AS preco
      FROM public.ata_termos_preco t
      CROSS JOIN LATERAL jsonb_array_elements(t.itens) x
      JOIN public.itens_ata i ON i.ata_id = t.ata_id AND lpad(i.numero_item, 5, '0') = lpad(x ->> 'numero_item', 5, '0')
     WHERE t.ata_id = p_ata_id
       AND t.sei_documento IS NOT NULL
       AND t.efeito_inicio <= (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE
       AND (x ->> 'preco')::NUMERIC > 0
     ORDER BY t.efeito_inicio, t.documento_pncp_sequencial
  LOOP
    -- O preço de agora (outro termo pode ter mudado nesta mesma chamada) tem de ser o "antes" deste termo.
    SELECT valor_unitario INTO v_atual FROM public.itens_ata WHERE ata_id = p_ata_id AND numero_item = v_t.numero_item;
    CONTINUE WHEN v_atual IS NULL OR v_t.preco_antes IS NULL OR abs(v_atual - v_t.preco_antes) > 0.005;
    -- O preço que o gestor informou depois do início dos efeitos fica.
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.itens_ata_preco_apostilado p
       WHERE p.ata_id = p_ata_id AND p.numero_item = v_t.numero_item
         AND p.origem = 'GESTOR' AND (p.informado_em AT TIME ZONE 'America/Sao_Paulo')::DATE >= v_t.efeito_inicio);

    INSERT INTO public.itens_ata_preco_apostilado (ata_id, numero_item, preco, preco_antes, fonte_valor, sei_apostilamento,
                                                   informado_por, informado_por_nome, informado_em, origem)
    VALUES (p_ata_id, v_t.numero_item, v_t.preco, v_atual, v_atual, v_t.sei_documento, NULL,
            'Leitura do termo no PNCP', NOW(), 'PNCP')
    ON CONFLICT (ata_id, numero_item) DO UPDATE
      SET preco = EXCLUDED.preco, ata_reajuste_id = NULL, sei_apostilamento = EXCLUDED.sei_apostilamento, informado_por = NULL,
          informado_por_nome = EXCLUDED.informado_por_nome, informado_em = EXCLUDED.informado_em, origem = 'PNCP';
    -- O valor da ata é recalculado pelo gatilho dos itens (migration 269).
    UPDATE public.itens_ata SET valor_unitario = v_t.preco, valor_total = COALESCE(quantidade_homologada, 0) * v_t.preco
     WHERE ata_id = p_ata_id AND numero_item = v_t.numero_item;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.aplicar_termos_de_preco(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_termos_de_preco(UUID) TO service_role;

-- 4) Gravação pelo servidor -----------------------------------------------------------
-- {"ata_id", "documentos_lidos": [1, 2], "completo": true, "termos": [{documento_pncp_sequencial, documento_titulo, documento_publicado_em,
--   tipo, percentual, indice, efeito_inicio, sei_documento, itens}]}
CREATE OR REPLACE FUNCTION public.gravar_termos_de_preco(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata    UUID := (p_payload ->> 'ata_id')::UUID;
  v_termos INTEGER;
BEGIN
  IF NOT public.eh_service_role() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o servidor grava os termos lidos no PNCP.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.atas_registro_preco WHERE id = v_ata AND papel_senasp IN ('PARTICIPANTE', 'ADESAO')) THEN
    RETURN jsonb_build_object('success', false, 'termos', 0, 'precos', 0);
  END IF;

  INSERT INTO public.ata_termos_preco (ata_id, documento_pncp_sequencial, documento_titulo, documento_publicado_em, tipo, percentual,
                                       indice, efeito_inicio, sei_documento, itens, lido_em)
  SELECT v_ata, (t ->> 'documento_pncp_sequencial')::INTEGER, left(t ->> 'documento_titulo', 300),
         NULLIF(t ->> 'documento_publicado_em', '')::DATE, t ->> 'tipo', NULLIF(t ->> 'percentual', '')::NUMERIC,
         NULLIF(t ->> 'indice', ''), NULLIF(t ->> 'efeito_inicio', '')::DATE,
         CASE WHEN t ->> 'sei_documento' ~ '^\d{7,10}$' THEN t ->> 'sei_documento' END,
         CASE WHEN jsonb_typeof(t -> 'itens') = 'array' THEN t -> 'itens' ELSE '[]'::JSONB END, NOW()
    FROM jsonb_array_elements(COALESCE(p_payload -> 'termos', '[]'::JSONB)) t
  ON CONFLICT (ata_id, documento_pncp_sequencial) DO UPDATE
     SET documento_titulo = EXCLUDED.documento_titulo, documento_publicado_em = EXCLUDED.documento_publicado_em,
         tipo = EXCLUDED.tipo, percentual = EXCLUDED.percentual, indice = EXCLUDED.indice, efeito_inicio = EXCLUDED.efeito_inicio,
         sei_documento = EXCLUDED.sei_documento, itens = EXCLUDED.itens, lido_em = NOW();
  GET DIAGNOSTICS v_termos = ROW_COUNT;

  INSERT INTO public.ata_termos_leitura AS l (ata_id, documentos_pncp_lidos, lido_em)
  SELECT v_ata, ARRAY(SELECT DISTINCT d::INTEGER FROM jsonb_array_elements_text(COALESCE(p_payload -> 'documentos_lidos', '[]'::JSONB)) d ORDER BY 1),
         CASE WHEN COALESCE((p_payload ->> 'completo')::BOOLEAN, TRUE) THEN NOW() END
  ON CONFLICT (ata_id) DO UPDATE
     SET documentos_pncp_lidos = ARRAY(SELECT DISTINCT d FROM unnest(l.documentos_pncp_lidos || EXCLUDED.documentos_pncp_lidos) d ORDER BY 1),
         lido_em = COALESCE(EXCLUDED.lido_em, l.lido_em);

  -- Também sem documento novo: um termo já lido pode ter começado a valer hoje.
  RETURN jsonb_build_object('success', true, 'termos', v_termos, 'precos', public.aplicar_termos_de_preco(v_ata));
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_termos_de_preco(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_termos_de_preco(JSONB) TO service_role;

-- 5) Preço informado pelo gestor da ata ---------------------------------------------------
-- p_preco_visto: o preço que estava na tela; se outra pessoa (ou a leitura do PNCP) mudou nesse meio-tempo, recusa.
CREATE OR REPLACE FUNCTION public.informar_preco_ata_outro_orgao(p_item_key TEXT, p_preco NUMERIC, p_sei TEXT, p_preco_visto NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_partes TEXT[] := regexp_match(btrim(COALESCE(p_item_key, '')), '^(\d{5}/\d{4})-(\d{6})-(\d{1,5})$');
  v_sei    TEXT := btrim(COALESCE(p_sei, ''));
  v_preco  NUMERIC := round(p_preco, 2);
  v_ata    public.atas_registro_preco%ROWTYPE;
  v_item   public.itens_ata%ROWTYPE;
BEGIN
  IF NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor da ata ou o coordenador informa o preço do termo.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ata FROM public.atas_registro_preco WHERE numero_ata = v_partes[1] AND codigo_uasg = v_partes[2];
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF COALESCE(v_ata.papel_senasp, 'GERENCIADORA') = 'GERENCIADORA' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Nas atas gerenciadas pela CGLIC, o preço é informado na aba Reajuste da ata.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, public.chave_gestao_ata(v_ata.numero_ata || '-' || v_ata.codigo_uasg));
  IF v_preco IS NULL OR v_preco <= 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o preço unitário do termo.' USING ERRCODE = '22023';
  END IF;
  IF v_sei !~ '^\d{7,10}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o número do documento SEI do termo, com 7 a 10 dígitos.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_item FROM public.itens_ata
   WHERE ata_id = v_ata.id AND lpad(numero_item, 5, '0') = lpad(v_partes[3], 5, '0') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ITEM_NAO_ENCONTRADO: O item não está nesta ata.' USING ERRCODE = 'P0002';
  END IF;
  IF p_preco_visto IS NOT NULL AND abs(v_item.valor_unitario - p_preco_visto) > 0.005 THEN
    RAISE EXCEPTION 'CONFLITO_EDICAO: Outra pessoa alterou isto enquanto você editava.' USING ERRCODE = '40001';
  END IF;

  INSERT INTO public.itens_ata_preco_apostilado (ata_id, numero_item, preco, preco_antes, fonte_valor, sei_apostilamento,
                                                 informado_por, informado_por_nome, informado_em, origem)
  VALUES (v_ata.id, v_item.numero_item, v_preco, v_item.valor_unitario, v_item.valor_unitario, v_sei,
          auth.uid(), public.nome_do_usuario_logado(), NOW(), 'GESTOR')
  ON CONFLICT (ata_id, numero_item) DO UPDATE
    SET preco = EXCLUDED.preco, ata_reajuste_id = NULL, sei_apostilamento = EXCLUDED.sei_apostilamento, informado_por = EXCLUDED.informado_por,
        informado_por_nome = EXCLUDED.informado_por_nome, informado_em = EXCLUDED.informado_em, origem = 'GESTOR';
  UPDATE public.itens_ata SET valor_unitario = v_preco, valor_total = COALESCE(quantidade_homologada, 0) * v_preco WHERE id = v_item.id;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.informar_preco_ata_outro_orgao(TEXT, NUMERIC, TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.informar_preco_ata_outro_orgao(TEXT, NUMERIC, TEXT, NUMERIC) TO authenticated, service_role;

-- 6) Notas das emendas: preço em vigor na data da linha -----------------------------------------
CREATE OR REPLACE FUNCTION public.preco_do_item_no_dia(p_ata_id UUID, p_numero_item TEXT, p_preco_atual NUMERIC, p_dia DATE)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  WITH t AS (
    SELECT t.efeito_inicio, t.documento_pncp_sequencial, (x ->> 'preco_antes')::NUMERIC AS preco_antes
      FROM public.ata_termos_preco t CROSS JOIN LATERAL jsonb_array_elements(t.itens) x
     WHERE t.ata_id = p_ata_id AND t.sei_documento IS NOT NULL
       AND t.efeito_inicio <= (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE
       AND lpad(x ->> 'numero_item', 5, '0') = lpad(p_numero_item, 5, '0'))
  SELECT COALESCE(
    -- O primeiro termo depois do dia diz o preço que valia antes dele.
    (SELECT t.preco_antes FROM t WHERE t.efeito_inicio > p_dia ORDER BY t.efeito_inicio, t.documento_pncp_sequencial LIMIT 1),
    -- Preço informado pelo gestor sem termo lido: vale do dia em que foi informado em diante.
    (SELECT pa.preco_antes
       FROM public.itens_ata_preco_apostilado pa
       JOIN public.atas_registro_preco a ON a.id = pa.ata_id AND a.papel_senasp IN ('PARTICIPANTE', 'ADESAO')
      WHERE pa.ata_id = p_ata_id AND pa.numero_item = p_numero_item AND pa.origem = 'GESTOR'
        AND (pa.informado_em AT TIME ZONE 'America/Sao_Paulo')::DATE > p_dia
        AND NOT EXISTS (SELECT 1 FROM t)),
    p_preco_atual);
$$;
COMMENT ON FUNCTION public.preco_do_item_no_dia(UUID, TEXT, NUMERIC, DATE) IS
  'Preço unitário do item da ata em vigor num dia, pelos termos das atas de outros órgãos; sem termo, o preço atual. Migration 359.';
REVOKE ALL ON FUNCTION public.preco_do_item_no_dia(UUID, TEXT, NUMERIC, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preco_do_item_no_dia(UUID, TEXT, NUMERIC, DATE) TO service_role;

-- Igual à migration 316, menos o preço das tabelas temporárias forn e item_curta.
CREATE OR REPLACE FUNCTION public.emendas_ligar_notas()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_hoje DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_res  JSONB;
BEGIN
  IF auth.uid() IS NOT NULL AND public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador atualizam as notas.' USING ERRCODE = '42501';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS tmp_emenda_notas (
    linha_id UUID PRIMARY KEY, empenho_id UUID, regra TEXT, motivo TEXT, contract_key TEXT
  ) ON COMMIT DROP;
  TRUNCATE tmp_emenda_notas;


  -- Migration 316: as linhas, o fornecedor e os valores viram tabelas temporárias com índice (antes eram CTEs
  -- relidas linha a linha: 10 s de 12 s da rotina). As regras abaixo são as mesmas.
  DROP TABLE IF EXISTS pg_temp.l, pg_temp.l_em, pg_temp.forn, pg_temp.item_valor, pg_temp.linha_valor, pg_temp.ne_pi;
  CREATE TEMP TABLE l ON COMMIT DROP AS SELECT l.id, l.pedido_id, l.item_key, l.quantidade, l.contrato_numero, p.siop_emenda AS emenda, p.siop_emenda_ano AS emenda_ano,
           EXTRACT(YEAR FROM COALESCE(p.empenhado_em, (p.criado_em AT TIME ZONE 'America/Sao_Paulo')::DATE))::INTEGER AS ano,
           -- Migration 189: pedido conferido no SIOP e ainda sem o empenho registrado. Só a regra FORNECEDOR vale, e só
           -- com nota emitida a partir do dia em que a solicitação de empenho que cobre a linha foi assinada (a nota de
           -- uma rodada anterior da mesma emenda e do mesmo fornecedor é mais antiga).
           p.etapa NOT IN ('EMPENHADO', 'CONTRATACAO') AS antes,
           (SELECT (d.assinado_em AT TIME ZONE 'America/Sao_Paulo')::DATE
              FROM public.emenda_solicitacao_linhas sl
              JOIN public.emenda_pedido_documentos_sei d ON d.id = sl.documento_id
             WHERE sl.linha_id = l.id AND d.assinado_em IS NOT NULL) AS assinada_em
      FROM public.emenda_pedido_linhas l
      JOIN public.emenda_pedidos p ON p.id = l.pedido_id
     WHERE NOT l.cancelada AND l.item_key IS NOT NULL
       AND (p.etapa IN ('EMPENHADO', 'CONTRATACAO')
            OR (p.etapa IN ('CONFERIDO', 'SOLICITADO', 'AUTORIZADO', 'CGOFI') AND p.siop_emenda IS NOT NULL));
  ALTER TABLE l ADD PRIMARY KEY (id);
  CREATE INDEX ON l (pedido_id, item_key);
  CREATE TEMP TABLE l_em ON COMMIT DROP AS SELECT l.id, pe.numero, pe.ano FROM l JOIN public.v_emenda_pedido_emendas pe ON pe.pedido_id = l.pedido_id;
  CREATE INDEX ON l_em (id);
  CREATE TEMP TABLE forn ON COMMIT DROP AS SELECT l.id, regexp_replace(COALESCE(i.fornecedor_cnpj_cpf, ''), '\D', '', 'g') AS cnpj,
           i.fornecedor_cnpj_cpf AS doc, i.fornecedor_razao_social AS nome,
           -- Migration 359: o preço em vigor na data da linha. A nota de antes do reequilíbrio foi emitida pelo preço
           -- antigo (2026NE000082: 1 × R$ 4.257,00) e deixaria de fechar com o preço de hoje (R$ 7.312,82).
           public.preco_do_item_no_dia(r.id, i.numero_item, i.valor_unitario, dl.dia) AS preco
      FROM l
      JOIN public.atas_registro_preco r ON r.numero_ata = split_part(l.item_key, '-', 1) AND r.codigo_uasg = split_part(l.item_key, '-', 2)
      JOIN public.itens_ata i ON i.ata_id = r.id AND lpad(i.numero_item, 5, '0') = split_part(l.item_key, '-', 3)
      -- Data da linha: assinatura da solicitação de empenho; sem ela, o empenho registrado, a primeira nota citada no
      -- pedido ou o cadastro (os pedidos importados foram cadastrados em outubro, depois das notas de março e abril).
      CROSS JOIN LATERAL (
        SELECT COALESCE(l.assinada_em, p.empenhado_em::DATE,
                        (SELECT min(e.data_emissao)::DATE FROM public.emenda_pedido_documentos_sei d
                           JOIN public.empenhos e ON e.numero_oficial = d.nota_empenho AND e.uasg_emitente IN ('200330', '200331')
                          WHERE d.pedido_id = l.pedido_id AND d.etapa = 'EMPENHO'
                            AND e.ano_exercicio = l.ano),
                        (p.criado_em AT TIME ZONE 'America/Sao_Paulo')::DATE) AS dia
          FROM public.emenda_pedidos p WHERE p.id = l.pedido_id) dl;
  CREATE INDEX ON forn (id);
  CREATE TEMP TABLE item_valor ON COMMIT DROP AS SELECT l.pedido_id, l.item_key, max(forn.preco) * sum(l.quantidade) AS valor
      FROM l JOIN forn ON forn.id = l.id GROUP BY l.pedido_id, l.item_key;
  CREATE INDEX ON item_valor (pedido_id);
  CREATE TEMP TABLE linha_valor ON COMMIT DROP AS SELECT l.id, iv.valor AS valor_item, forn.preco * l.quantidade AS valor_linha,
           count(*) OVER (PARTITION BY l.pedido_id, l.item_key, l.quantidade) = 1 AS linha_unica
      FROM l JOIN forn ON forn.id = l.id
      JOIN item_valor iv ON iv.pedido_id = l.pedido_id AND iv.item_key = l.item_key;
  CREATE INDEX ON linha_valor (id);
  -- Número e ano da emenda no plano interno de cada nota da CGLIC, lidos uma vez (antes, a cada par linha × nota).
  CREATE TEMP TABLE ne_pi ON COMMIT DROP AS
    SELECT e.id, substring(e.plano_interno from '20[0-9]{2}([0-9]{8})') AS emenda_txt,
           substring(e.plano_interno from '(20[0-9]{2})[0-9]{8}')::INTEGER AS ano_pi
      FROM public.empenhos e WHERE e.uasg_emitente IN ('200330', '200331');
  CREATE INDEX ON ne_pi (emenda_txt);
  ANALYZE l; ANALYZE l_em; ANALYZE forn; ANALYZE item_valor; ANALYZE linha_valor; ANALYZE ne_pi;

  WITH ne AS (
    SELECT e.id, e.ano_exercicio, ce.contract_key, co.numero AS contrato,
           substring(e.plano_interno from '20[0-9]{2}([0-9]{8})') AS emenda_txt,
           substring(e.plano_interno from '^SP999S?9?([0-9]{4})') AS autor_pi
      FROM public.empenhos e
      JOIN public.contrato_empenhos ce ON ce.empenho_id = e.id AND ce.origem <> 'EMENDA'
      JOIN public.contratos_oficiais co ON co.contract_key = ce.contract_key),
  ic AS (SELECT DISTINCT item_key, contract_key FROM public.arp_item_contract_links),
  -- Migration 244: notas que o Portal da Transparência liga às emendas dos pedidos (UG:número), para a regra FORNECEDOR.
  portal_ne AS (
    SELECT DISTINCT x.emenda, x.ano, e.id AS empenho_id
      FROM public.emenda_execucao_portal x
      CROSS JOIN LATERAL unnest(x.notas_senasp) k
      JOIN public.empenhos e ON e.uasg_emitente = split_part(k, ':', 1) AND e.numero_oficial = split_part(k, ':', 2)
     WHERE x.emenda IN (SELECT numero FROM l_em)),
  -- Migration 235: nota cujo documento de empenho está em outro pedido da mesma emenda, e não neste, é daquele pedido
  -- (um pedido por ofício). As regras CONTRATO, ITEM, AUTOR e FORNECEDOR não a levam para as linhas deste (Gilson
  -- Marques: a 2026NE000339 é das camionetes de Salto Veloso e Canoinhas, autorização 36453579, e ia também para a
  -- camionete de Balneário Piçarras, de outro ofício, pela regra ITEM).
  nota_outro AS (
    SELECT DISTINCT p.id AS pedido_id, e.id AS empenho_id
      FROM public.emenda_pedidos p
      JOIN public.emenda_pedidos p2 ON p2.siop_emenda = p.siop_emenda AND p2.id <> p.id AND p2.etapa <> 'CANCELADO'
      JOIN public.emenda_pedido_documentos_sei d ON d.pedido_id = p2.id AND d.etapa = 'EMPENHO' AND d.nota_empenho IS NOT NULL
      JOIN public.empenhos e ON e.numero_oficial = d.nota_empenho AND e.uasg_emitente IN ('200330', '200331')
     WHERE p.etapa <> 'CANCELADO'
       AND NOT EXISTS (SELECT 1 FROM public.emenda_pedido_documentos_sei d3
                        WHERE d3.pedido_id = p.id AND d3.etapa = 'EMPENHO' AND d3.nota_empenho = d.nota_empenho)),
  -- SEI: notas cujos documentos estão no pedido; uma nota por número (o número se repete nas UGs 200330 e 200331).
  -- Migration 183: só vale a nota cujo plano interno é da emenda (o número da emenda ou o código do autor, SP999S9 + 4
  -- primeiros dígitos). A nota de mesmo número da outra UG é outra despesa e não entra, mesmo quando a certa não chegou.
  ne_sei AS (
    SELECT DISTINCT ON (d.pedido_id, d.nota_empenho) d.pedido_id, e.id AS empenho_id
      FROM public.emenda_pedido_documentos_sei d
      JOIN public.emenda_pedidos p ON p.id = d.pedido_id
      JOIN public.empenhos e ON e.numero_oficial = d.nota_empenho AND e.uasg_emitente IN ('200330', '200331')
     WHERE d.etapa = 'EMPENHO' AND d.nota_empenho IS NOT NULL
       -- nota do ano do pedido (como nas outras regras) e com o plano interno da emenda
       AND e.ano_exercicio = EXTRACT(YEAR FROM COALESCE(p.empenhado_em, (p.criado_em AT TIME ZONE 'America/Sao_Paulo')::DATE))::INTEGER
       AND EXISTS (SELECT 1 FROM public.v_emenda_pedido_emendas pe
                    WHERE pe.pedido_id = p.id
                      AND (substring(e.plano_interno from '20[0-9]{2}([0-9]{8})') = pe.numero
                           OR (substring(e.plano_interno from '20[0-9]{2}([0-9]{8})') IS NULL
                               AND substring(e.plano_interno from '^SP999S?9?([0-9]{4})') = substr(pe.numero, 1, 4))
                           -- Migration 233: o texto do plano interno cita outra emenda, mas o código do autor é o da emenda
                           -- e o Portal da Transparência liga a nota a ela (Léo Prates, 2026NE000083: "SP999S94408 -
                           -- EMENDA 202544740008 - SARGENTO GONCALVES", no Portal da emenda 2026 4408 0002).
                           OR (substring(e.plano_interno from '^SP999S?9?([0-9]{4})') = substr(pe.numero, 1, 4)
                               AND EXISTS (SELECT 1 FROM public.emenda_execucao_portal x
                                            WHERE x.emenda = pe.numero AND (pe.ano IS NULL OR x.ano = pe.ano)
                                              AND (e.uasg_emitente || ':' || e.numero_oficial) = ANY (x.notas_senasp)))))
     ORDER BY d.pedido_id, d.nota_empenho,
              (substring(e.plano_interno from '20[0-9]{2}([0-9]{8})') IS NOT NULL) DESC,
              (e.uasg_emitente = '200330') DESC),
  ne_sei_ctr AS (
    SELECT s.pedido_id, s.empenho_id, ce.contract_key
      FROM ne_sei s LEFT JOIN public.contrato_empenhos ce ON ce.empenho_id = s.empenho_id AND ce.origem <> 'EMENDA'),
  -- Migration 237: com mais de uma nota do contrato do item no pedido, vale a única que fecha com o item (como em s2,
  -- migrations 192, 200 e 236). Antes, a linha ficava sem nota (Diego Garcia: 4 monitores e 1 caixa acústica no mesmo
  -- contrato, 2026NE000247 e 2026NE000248).
  s1c AS (SELECT DISTINCT l.id, x.empenho_id, x.contract_key,
                 COALESCE(abs(e.valor_empenhado - lv.valor_item) <= 0.05, FALSE) AS bate_valor,
                 COALESCE(abs(e.valor_empenhado - lv.valor_linha) <= 0.05 AND lv.linha_unica, FALSE) AS bate_linha_unica,
                 EXISTS (SELECT 1 FROM item_valor iv WHERE iv.pedido_id = l.pedido_id AND iv.item_key <> l.item_key
                                                       AND abs(e.valor_empenhado - iv.valor) <= 0.05) AS de_outro_item
            FROM l JOIN ne_sei_ctr x ON x.pedido_id = l.pedido_id
            JOIN ic ON ic.contract_key = x.contract_key AND ic.item_key = l.item_key
            JOIN public.empenhos e ON e.id = x.empenho_id
            LEFT JOIN linha_valor lv ON lv.id = l.id
           WHERE NOT l.antes),
  s1 AS (SELECT s1c.id,
                CASE WHEN count(DISTINCT s1c.empenho_id) = 1 OR count(DISTINCT s1c.empenho_id) FILTER (WHERE s1c.bate_valor) = 1 OR count(DISTINCT s1c.empenho_id) FILTER (WHERE s1c.bate_linha_unica) = 1
                          OR count(DISTINCT s1c.empenho_id) FILTER (WHERE NOT s1c.de_outro_item) = 1 THEN 1
                     ELSE count(DISTINCT s1c.empenho_id) END AS n,
                CASE WHEN count(DISTINCT s1c.empenho_id) = 1 THEN (array_agg(s1c.empenho_id))[1]
                     WHEN count(DISTINCT s1c.empenho_id) FILTER (WHERE s1c.bate_valor) = 1 THEN (array_agg(s1c.empenho_id) FILTER (WHERE s1c.bate_valor))[1]
                     WHEN count(DISTINCT s1c.empenho_id) FILTER (WHERE s1c.bate_linha_unica) = 1 THEN (array_agg(s1c.empenho_id) FILTER (WHERE s1c.bate_linha_unica))[1]
                     WHEN count(DISTINCT s1c.empenho_id) FILTER (WHERE NOT s1c.de_outro_item) = 1 THEN (array_agg(s1c.empenho_id) FILTER (WHERE NOT s1c.de_outro_item))[1] END AS empenho_id,
                CASE WHEN count(DISTINCT s1c.empenho_id) = 1 THEN (array_agg(s1c.contract_key))[1]
                     WHEN count(DISTINCT s1c.empenho_id) FILTER (WHERE s1c.bate_valor) = 1 THEN (array_agg(s1c.contract_key) FILTER (WHERE s1c.bate_valor))[1]
                     WHEN count(DISTINCT s1c.empenho_id) FILTER (WHERE s1c.bate_linha_unica) = 1 THEN (array_agg(s1c.contract_key) FILTER (WHERE s1c.bate_linha_unica))[1]
                     WHEN count(DISTINCT s1c.empenho_id) FILTER (WHERE NOT s1c.de_outro_item) = 1 THEN (array_agg(s1c.contract_key) FILTER (WHERE NOT s1c.de_outro_item))[1] END AS contract_key
           FROM s1c GROUP BY s1c.id),
  -- Sem o item no contrato da nota: a nota do SEI do pedido que ainda não tem contrato (migration 183). Nota com
  -- contrato de outros itens não explica a linha. Migration 191: e só a nota cujo credor é o fornecedor da ata do item
  -- (raiz do CNPJ). Antes, a nota única do pedido ia para todas as linhas, de todas as atas (pedido 520: uma nota da 3M
  -- em 57 linhas de várias atas).
  -- Migration 192: com mais de uma nota desse fornecedor sem contrato no pedido (duas rodadas da mesma emenda), vale a
  -- única cujo valor é a quantidade do item no pedido × o preço da ata (pedido 468: 2026NE000310 = 8 lanternas ×
  -- R$ 544,28; 2026NE000386 = 7 miras × R$ 751,19).
  s2c AS (SELECT l.id, x.empenho_id, x.contract_key,
                 abs(e.valor_empenhado - lv.valor_item) <= 0.05 AS bate_valor /* migration 316: soma do item lida de linha_valor */,
                 abs(e.valor_empenhado - forn.preco * l.quantidade) <= 0.05 AS bate_linha,
                 abs(e.valor_empenhado - forn.preco * l.quantidade) <= 0.05
                   AND lv.linha_unica AS bate_linha_unica /* (migration 200; 316: lida de linha_valor) */,
                 -- Migration 236: a nota fecha exatamente com outro item do mesmo pedido (quantidade do pedido × preço
                 -- da ata) e é desse item, não deste.
                 EXISTS (SELECT 1 FROM item_valor iv WHERE iv.pedido_id = l.pedido_id AND iv.item_key <> l.item_key
                                                       AND abs(e.valor_empenhado - iv.valor) <= 0.05) AS de_outro_item
            FROM l
            JOIN forn ON forn.id = l.id
            JOIN linha_valor lv ON lv.id = l.id
            JOIN ne_sei_ctr x ON x.pedido_id = l.pedido_id AND x.contract_key IS NULL
            JOIN public.empenhos e ON e.id = x.empenho_id
           WHERE NOT l.antes AND public.credor_e_fornecedor_da_ata(e.credor_cnpj_cpf, e.credor_nome, forn.doc, forn.nome)),
  -- Migration 194: várias linhas iguais do mesmo item (mesma quantidade) e o mesmo número de notas desse fornecedor, cada
  -- uma com o valor de uma linha: uma nota para cada linha, pela ordem (pedido 414: dois drones de 1 unidade, notas
  -- 2026NE000320 e 2026NE000323, de R$ 146.438,13 cada).
  igl AS (SELECT DISTINCT s2c.id, l.pedido_id, l.item_key, l.quantidade, l.assinada_em
            FROM s2c JOIN l ON l.id = s2c.id WHERE s2c.bate_linha),
  igl_n AS (SELECT igl.*, row_number() OVER (PARTITION BY igl.pedido_id, igl.item_key, igl.quantidade ORDER BY igl.assinada_em NULLS LAST, igl.id) AS ordem,
                   count(*) OVER (PARTITION BY igl.pedido_id, igl.item_key, igl.quantidade) AS linhas
              FROM igl),
  ign AS (SELECT DISTINCT igl.pedido_id, igl.item_key, igl.quantidade, s2c.empenho_id, s2c.contract_key
            FROM igl JOIN s2c ON s2c.id = igl.id AND s2c.bate_linha),
  ign_n AS (SELECT ign.*, e.data_emissao,
                   row_number() OVER (PARTITION BY ign.pedido_id, ign.item_key, ign.quantidade ORDER BY e.data_emissao NULLS LAST, e.numero_oficial, ign.empenho_id) AS ordem,
                   count(*) OVER (PARTITION BY ign.pedido_id, ign.item_key, ign.quantidade) AS notas
              FROM ign JOIN public.empenhos e ON e.id = ign.empenho_id),
  -- Linhas de rodadas diferentes (pedido 418: celulares autorizados em 17/04 e em 23/09): a autorizada primeiro fica com
  -- a nota emitida primeiro, e nenhuma nota vai para uma linha autorizada depois da emissão dela.
  par AS (SELECT a.id, b.empenho_id, b.contract_key
            FROM igl_n a JOIN ign_n b ON b.pedido_id = a.pedido_id AND b.item_key = a.item_key AND b.quantidade = a.quantidade AND b.ordem = a.ordem
           WHERE a.linhas > 1 AND a.linhas = b.notas
             AND (a.assinada_em IS NULL OR b.data_emissao IS NULL OR b.data_emissao >= a.assinada_em)),
  s2 AS (SELECT s2c.id,
                CASE WHEN count(DISTINCT s2c.empenho_id) = 1 OR count(DISTINCT s2c.empenho_id) FILTER (WHERE s2c.bate_valor) = 1
                          OR max(par.empenho_id::TEXT) IS NOT NULL
                          OR count(DISTINCT s2c.empenho_id) FILTER (WHERE s2c.bate_linha_unica) = 1 /* valor da própria linha (migration 200) */
                          OR count(DISTINCT s2c.empenho_id) FILTER (WHERE NOT s2c.de_outro_item) = 1 /* (migration 236) */ THEN 1
                     ELSE count(DISTINCT s2c.empenho_id) END AS n,
                CASE WHEN count(DISTINCT s2c.empenho_id) = 1 THEN (array_agg(s2c.empenho_id))[1]
                     WHEN count(DISTINCT s2c.empenho_id) FILTER (WHERE s2c.bate_valor) = 1 THEN (array_agg(s2c.empenho_id) FILTER (WHERE s2c.bate_valor))[1]
                     WHEN count(DISTINCT s2c.empenho_id) FILTER (WHERE s2c.bate_linha_unica) = 1 AND max(par.empenho_id::TEXT) IS NULL
                       THEN (array_agg(s2c.empenho_id) FILTER (WHERE s2c.bate_linha_unica))[1] /* (migration 200) */
                     WHEN count(DISTINCT s2c.empenho_id) FILTER (WHERE NOT s2c.de_outro_item) = 1 AND max(par.empenho_id::TEXT) IS NULL
                       THEN (array_agg(s2c.empenho_id) FILTER (WHERE NOT s2c.de_outro_item))[1] /* (migration 236) */
                     ELSE max(par.empenho_id::TEXT)::UUID END AS empenho_id,
                CASE WHEN count(DISTINCT s2c.empenho_id) = 1 THEN (array_agg(s2c.contract_key))[1]
                     WHEN count(DISTINCT s2c.empenho_id) FILTER (WHERE s2c.bate_valor) = 1 THEN (array_agg(s2c.contract_key) FILTER (WHERE s2c.bate_valor))[1]
                     WHEN count(DISTINCT s2c.empenho_id) FILTER (WHERE s2c.bate_linha_unica) = 1 AND max(par.empenho_id::TEXT) IS NULL
                       THEN (array_agg(s2c.contract_key) FILTER (WHERE s2c.bate_linha_unica))[1] /* (migration 200) */
                     WHEN count(DISTINCT s2c.empenho_id) FILTER (WHERE NOT s2c.de_outro_item) = 1 AND max(par.empenho_id::TEXT) IS NULL
                       THEN (array_agg(s2c.contract_key) FILTER (WHERE NOT s2c.de_outro_item))[1] /* (migration 236) */
                     ELSE max(par.contract_key) END AS contract_key
           FROM s2c LEFT JOIN par ON par.id = s2c.id GROUP BY s2c.id),
  sei AS (SELECT l.id,
                 CASE WHEN s1.n = 1 THEN s1.empenho_id WHEN COALESCE(s1.n, 0) = 0 AND s2.n = 1 THEN s2.empenho_id END AS empenho_id,
                 CASE WHEN s1.n = 1 THEN s1.contract_key WHEN COALESCE(s1.n, 0) = 0 AND s2.n = 1 THEN s2.contract_key END AS contract_key
            FROM l LEFT JOIN s1 ON s1.id = l.id LEFT JOIN s2 ON s2.id = l.id
           WHERE NOT l.antes),
  a AS (SELECT l.id, count(DISTINCT ne.id) n, (array_agg(ne.id))[1] empenho_id, (array_agg(ne.contract_key))[1] contract_key
          FROM l JOIN l_em le ON le.id = l.id
          JOIN ne ON ne.contrato = l.contrato_numero AND ne.emenda_txt = le.numero AND ne.ano_exercicio = l.ano
         WHERE NOT l.antes
           AND NOT EXISTS (SELECT 1 FROM nota_outro o WHERE o.pedido_id = l.pedido_id AND o.empenho_id = ne.id)
         GROUP BY l.id),
  b AS (SELECT l.id, count(DISTINCT ne.id) n, (array_agg(ne.id))[1] empenho_id, (array_agg(ne.contract_key))[1] contract_key
          FROM l JOIN l_em le ON le.id = l.id JOIN ic ON ic.item_key = l.item_key JOIN ne ON ne.contract_key = ic.contract_key
         WHERE ne.emenda_txt = le.numero AND ne.ano_exercicio = l.ano AND NOT l.antes
           AND NOT EXISTS (SELECT 1 FROM nota_outro o WHERE o.pedido_id = l.pedido_id AND o.empenho_id = ne.id)
         GROUP BY l.id),
  c AS (SELECT l.id, count(DISTINCT ne.id) n, (array_agg(ne.id))[1] empenho_id, (array_agg(ne.contract_key))[1] contract_key
          FROM l JOIN l_em le ON le.id = l.id JOIN ic ON ic.item_key = l.item_key JOIN ne ON ne.contract_key = ic.contract_key
         WHERE ne.emenda_txt IS NULL AND ne.autor_pi = substr(le.numero, 1, 4) AND ne.ano_exercicio = l.ano AND NOT l.antes
           AND NOT EXISTS (SELECT 1 FROM nota_outro o WHERE o.pedido_id = l.pedido_id AND o.empenho_id = ne.id)
         GROUP BY l.id),
  -- Migration 188: a nota da emenda que não está em contrato nenhum (trazida pelo Tesouro). Vale a nota com o número
  -- exato da emenda no plano interno (e o ano, quando o pedido sabe) cujo credor é o fornecedor da ata do item, pela raiz
  -- do CNPJ. Medição de 25/10/2026: nas linhas com nota, o credor é o fornecedor da ata em 95% (1.537 de 1.623).
  -- Migration 244: vale também a nota que o Portal da Transparência liga à emenda, quando o plano interno não traz o
  -- número dela: cortado (Luiz Philippe: "... BRAGANCA 202640360", 2026NE000059 e 2026NE000372) ou com o número de
  -- outra emenda (Gutemberg Reis: "202643030004" na 2026NE000131, emenda 4014 0004 no SIOP e no Portal).
  -- Migration 237: com mais de uma nota do fornecedor, vale a única que fecha com o item (Fabio Costa: 2026NE000028 = 1
  -- reboque, 2026NE000312 = 2 reboques; Beto Pereira: 4 celulares, 2026NE000465).
  -- Migration 316: primeiro as candidatas (linha × nota da emenda), depois a conferência do credor uma vez por par
  -- credor × fornecedor (antes, ~45 mil chamadas para ~50 pares) e só então as contas de valor, nas que passaram.
  -- A função trata nulo como texto vazio, então juntar por COALESCE(…, '') dá o mesmo resultado.
  fc_cand AS MATERIALIZED (
    SELECT l.id, l.pedido_id, l.item_key, e.id AS empenho_id, ce.contract_key, e.valor_empenhado,
           COALESCE(e.credor_cnpj_cpf, '') AS cd, COALESCE(e.credor_nome, '') AS cn, COALESCE(forn.doc, '') AS fd, COALESCE(forn.nome, '') AS fnm
      FROM l
      JOIN forn ON forn.id = l.id
      JOIN l_em le ON le.id = l.id
      JOIN ne_pi np ON np.emenda_txt = le.numero AND (le.ano IS NULL OR np.ano_pi = le.ano)
      JOIN public.empenhos e ON e.id = np.id
                            AND (CASE WHEN l.antes THEN l.assinada_em IS NOT NULL AND e.data_emissao >= l.assinada_em
                                      ELSE e.ano_exercicio = l.ano END)
      LEFT JOIN public.contrato_empenhos ce ON ce.empenho_id = e.id AND ce.origem <> 'EMENDA'
     WHERE NOT EXISTS (SELECT 1 FROM nota_outro o WHERE o.pedido_id = l.pedido_id AND o.empenho_id = e.id)
     -- Migration 244: e a nota que o Portal da Transparência liga à emenda, quando o plano interno não traz o número
     -- dela (cortado ou de outra emenda). UNION tira a repetida.
     UNION
    SELECT l.id, l.pedido_id, l.item_key, e.id AS empenho_id, ce.contract_key, e.valor_empenhado,
           COALESCE(e.credor_cnpj_cpf, ''), COALESCE(e.credor_nome, ''), COALESCE(forn.doc, ''), COALESCE(forn.nome, '')
      FROM l
      JOIN forn ON forn.id = l.id
      JOIN l_em le ON le.id = l.id
      JOIN portal_ne pn ON pn.emenda = le.numero AND (le.ano IS NULL OR pn.ano = le.ano)
      JOIN public.empenhos e ON e.id = pn.empenho_id
                            AND (CASE WHEN l.antes THEN l.assinada_em IS NOT NULL AND e.data_emissao >= l.assinada_em
                                      ELSE e.ano_exercicio = l.ano END)
      LEFT JOIN public.contrato_empenhos ce ON ce.empenho_id = e.id AND ce.origem <> 'EMENDA'
     WHERE NOT EXISTS (SELECT 1 FROM nota_outro o WHERE o.pedido_id = l.pedido_id AND o.empenho_id = e.id)),
  -- Pares distintos numa etapa própria: sem ela o banco empurra a conferência para antes do DISTINCT.
  fc_par AS MATERIALIZED (SELECT DISTINCT cd, cn, fd, fnm FROM fc_cand),
  fc_ok AS MATERIALIZED (
    SELECT p.cd, p.cn, p.fd, p.fnm FROM fc_par p WHERE public.credor_e_fornecedor_da_ata(p.cd, p.cn, p.fd, p.fnm)),
  fc AS (SELECT DISTINCT c.id, c.empenho_id, c.contract_key,
                COALESCE(abs(c.valor_empenhado - lv.valor_item) <= 0.05, FALSE) AS bate_valor,
                COALESCE(abs(c.valor_empenhado - lv.valor_linha) <= 0.05 AND lv.linha_unica, FALSE) AS bate_linha_unica,
                EXISTS (SELECT 1 FROM item_valor iv WHERE iv.pedido_id = c.pedido_id AND iv.item_key <> c.item_key
                                                      AND abs(c.valor_empenhado - iv.valor) <= 0.05) AS de_outro_item
           FROM fc_cand c
           JOIN fc_ok o ON o.cd = c.cd AND o.cn = c.cn AND o.fd = c.fd AND o.fnm = c.fnm
           LEFT JOIN linha_valor lv ON lv.id = c.id),
  f AS (SELECT fc.id,
                CASE WHEN count(DISTINCT fc.empenho_id) = 1 OR count(DISTINCT fc.empenho_id) FILTER (WHERE fc.bate_valor) = 1 OR count(DISTINCT fc.empenho_id) FILTER (WHERE fc.bate_linha_unica) = 1
                          OR count(DISTINCT fc.empenho_id) FILTER (WHERE NOT fc.de_outro_item) = 1 THEN 1
                     ELSE count(DISTINCT fc.empenho_id) END AS n,
                CASE WHEN count(DISTINCT fc.empenho_id) = 1 THEN (array_agg(fc.empenho_id))[1]
                     WHEN count(DISTINCT fc.empenho_id) FILTER (WHERE fc.bate_valor) = 1 THEN (array_agg(fc.empenho_id) FILTER (WHERE fc.bate_valor))[1]
                     WHEN count(DISTINCT fc.empenho_id) FILTER (WHERE fc.bate_linha_unica) = 1 THEN (array_agg(fc.empenho_id) FILTER (WHERE fc.bate_linha_unica))[1]
                     WHEN count(DISTINCT fc.empenho_id) FILTER (WHERE NOT fc.de_outro_item) = 1 THEN (array_agg(fc.empenho_id) FILTER (WHERE NOT fc.de_outro_item))[1] END AS empenho_id,
                CASE WHEN count(DISTINCT fc.empenho_id) = 1 THEN (array_agg(fc.contract_key))[1]
                     WHEN count(DISTINCT fc.empenho_id) FILTER (WHERE fc.bate_valor) = 1 THEN (array_agg(fc.contract_key) FILTER (WHERE fc.bate_valor))[1]
                     WHEN count(DISTINCT fc.empenho_id) FILTER (WHERE fc.bate_linha_unica) = 1 THEN (array_agg(fc.contract_key) FILTER (WHERE fc.bate_linha_unica))[1]
                     WHEN count(DISTINCT fc.empenho_id) FILTER (WHERE NOT fc.de_outro_item) = 1 THEN (array_agg(fc.contract_key) FILTER (WHERE NOT fc.de_outro_item))[1] END AS contract_key
          FROM fc GROUP BY fc.id),
  ctr AS (SELECT DISTINCT co.numero, co.contract_key,
                 EXISTS (SELECT 1 FROM public.contrato_empenhos ce WHERE ce.contract_key = co.contract_key AND ce.origem <> 'EMENDA') AS tem_nota
            FROM public.contratos_oficiais co WHERE co.uasg IN ('200330', '200331')),
  r AS (
    SELECT l.id, l.antes, l.emenda, l.contrato_numero, sei.empenho_id AS sei_id, sei.contract_key AS sei_ctr,
           a.n AS an, a.empenho_id AS a_id, a.contract_key AS a_ctr,
           b.n AS bn, b.empenho_id AS b_id, b.contract_key AS b_ctr,
           c.n AS cn, c.empenho_id AS c_id, c.contract_key AS c_ctr,
           f.n AS fn, f.empenho_id AS f_id, f.contract_key AS f_ctr
      FROM l LEFT JOIN sei ON sei.id = l.id LEFT JOIN a ON a.id = l.id LEFT JOIN b ON b.id = l.id LEFT JOIN c ON c.id = l.id
      LEFT JOIN f ON f.id = l.id)
  INSERT INTO tmp_emenda_notas (linha_id, empenho_id, regra, motivo, contract_key)
  SELECT r.id,
         CASE WHEN r.sei_id IS NOT NULL THEN r.sei_id
              WHEN r.an = 1 THEN r.a_id WHEN COALESCE(r.an, 0) = 0 AND r.bn = 1 THEN r.b_id
              WHEN COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND r.fn = 1 THEN r.f_id
              WHEN COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND COALESCE(r.fn, 0) = 0 AND r.cn = 1 THEN r.c_id END,
         CASE WHEN r.sei_id IS NOT NULL THEN 'SEI'
              WHEN r.an = 1 THEN 'CONTRATO' WHEN COALESCE(r.an, 0) = 0 AND r.bn = 1 THEN 'ITEM'
              WHEN COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND r.fn = 1 THEN 'FORNECEDOR'
              WHEN COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND COALESCE(r.fn, 0) = 0 AND r.cn = 1 THEN 'AUTOR' END,
         CASE WHEN r.sei_id IS NOT NULL OR r.an = 1 OR (COALESCE(r.an, 0) = 0 AND r.bn = 1)
                   OR (COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND r.fn = 1)
                   OR (COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND COALESCE(r.fn, 0) = 0 AND r.cn = 1) THEN NULL
              WHEN r.an > 1 OR r.bn > 1 OR r.fn > 1 OR r.cn > 1 THEN 'VARIAS'
              WHEN r.emenda IS NULL THEN 'SEM_EMENDA'
              WHEN r.contrato_numero IS NULL THEN 'SEM_CONTRATO'
              WHEN ctr.contract_key IS NULL THEN 'CONTRATO_FORA'
              WHEN NOT ctr.tem_nota THEN 'CONTRATO_SEM_NOTA'
              ELSE 'OUTRAS_EMENDAS' END,
         CASE WHEN r.sei_id IS NOT NULL THEN COALESCE(r.sei_ctr, ctr.contract_key)
              WHEN r.an = 1 THEN r.a_ctr WHEN COALESCE(r.an, 0) = 0 AND r.bn = 1 THEN r.b_ctr
              WHEN COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND r.fn = 1 THEN COALESCE(r.f_ctr, ctr.contract_key)
              WHEN COALESCE(r.an, 0) = 0 AND COALESCE(r.bn, 0) = 0 AND COALESCE(r.fn, 0) = 0 AND r.cn = 1 THEN r.c_ctr ELSE ctr.contract_key END
    FROM r
    LEFT JOIN LATERAL (SELECT x.contract_key, x.tem_nota FROM ctr x WHERE x.numero = r.contrato_numero
                        ORDER BY (x.contract_key LIKE '200331-%') DESC LIMIT 1) ctr ON TRUE
   -- Antes do empenho registrado, só a linha que já tem a nota (sem motivo de "sem nota").
   WHERE NOT r.antes OR r.fn = 1;

  -- Migration 241: a nota tem a lista de itens lida no SIAFI e nenhum deles é o item da linha (mesmo preço da ata; ou a
  -- mesma descrição, sem acento, nas 40 primeiras letras, com um preço que não é o de outro item do mesmo pedido, como
  -- no reajuste). A nota é do mesmo fornecedor, mas não comprou este item: a linha fica sem nota ("FORA_DA_NOTA").
  -- Caso real: anilhas de 10 e 15 kg da Gleisi (pedido 419) ligadas à 2026NE000230, que só tem as de 2, 5, 20 e 25 kg.
  -- Migration 316: itens SIAFI das notas escolhidas e descrição curta do item da ata, calculados uma vez (antes, a
  -- descrição era simplificada de novo a cada comparação). Linhas e preços vêm das tabelas temporárias l e forn.
  DROP TABLE IF EXISTS pg_temp.eis, pg_temp.item_curta;
  CREATE TEMP TABLE eis ON COMMIT DROP AS
    SELECT s.empenho_id, s.valor_unitario, public.emendas_descricao_curta(s.descricao) AS curta
      FROM public.empenho_itens_siafi s
     WHERE s.empenho_id IN (SELECT t.empenho_id FROM tmp_emenda_notas t WHERE t.empenho_id IS NOT NULL);
  CREATE INDEX ON eis (empenho_id);
  CREATE TEMP TABLE item_curta ON COMMIT DROP AS
    -- Migration 359: aqui a nota já é conhecida; vale o preço do dia em que ela foi emitida.
    SELECT f.id, public.preco_do_item_no_dia(r.id, i.numero_item, i.valor_unitario, n.dia) AS preco,
           public.emendas_descricao_curta(i.descricao_item) AS curta
      FROM forn f
      JOIN l ON l.id = f.id
      JOIN public.atas_registro_preco r ON r.numero_ata = split_part(l.item_key, '-', 1) AND r.codigo_uasg = split_part(l.item_key, '-', 2)
      JOIN public.itens_ata i ON i.ata_id = r.id AND lpad(i.numero_item, 5, '0') = split_part(l.item_key, '-', 3)
      JOIN LATERAL (SELECT e.data_emissao::DATE AS dia FROM tmp_emenda_notas t JOIN public.empenhos e ON e.id = t.empenho_id
                     WHERE t.linha_id = f.id) n ON TRUE
     WHERE f.id IN (SELECT t.linha_id FROM tmp_emenda_notas t JOIN eis ON eis.empenho_id = t.empenho_id);
  CREATE INDEX ON item_curta (id);
  ANALYZE eis; ANALYZE item_curta;

  UPDATE tmp_emenda_notas t SET empenho_id = NULL, regra = NULL, motivo = 'FORA_DA_NOTA'
    FROM l
    JOIN item_curta ic ON ic.id = l.id
   WHERE t.linha_id = l.id AND t.empenho_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM eis s WHERE s.empenho_id = t.empenho_id)
     AND NOT EXISTS (SELECT 1 FROM eis s WHERE s.empenho_id = t.empenho_id AND abs(s.valor_unitario - ic.preco) <= 0.01)
     AND NOT EXISTS (
       SELECT 1 FROM eis s
        WHERE s.empenho_id = t.empenho_id
          AND s.curta = ic.curta
          AND NOT EXISTS (
            SELECT 1 FROM l l2 JOIN forn f2 ON f2.id = l2.id
             WHERE l2.pedido_id = l.pedido_id AND l2.item_key <> l.item_key
               AND abs(f2.preco - s.valor_unitario) <= 0.01));

  -- Migration 251: o item complementar (acrescentado pelo retificador depois do empenho) só fica com nota depois de ter
  -- a sua própria solicitação assinada. Antes disso a nota do pedido é a dos itens de antes (ensaio de 29/10/2026: a
  -- 2026NE000462 ia para o item novo). Com a solicitação assinada vale a nota nova ou o reforço da mesma nota.
  UPDATE tmp_emenda_notas t SET empenho_id = NULL, regra = NULL, motivo = 'COMPLEMENTAR'
    FROM public.emenda_pedido_linhas l
   WHERE t.linha_id = l.id AND l.complementar AND t.empenho_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.emenda_solicitacao_linhas s
         JOIN public.emenda_pedido_documentos_sei d ON d.id = s.documento_id
        WHERE s.linha_id = l.id AND d.assinado_em IS NOT NULL);

  DELETE FROM public.emenda_linha_notas n WHERE NOT EXISTS (SELECT 1 FROM tmp_emenda_notas t WHERE t.linha_id = n.linha_id);

  INSERT INTO public.emenda_linha_notas AS d (linha_id, empenho_id, nota, regra, motivo, contract_key, valor_empenhado, valor_liquidado,
                                              valor_pago, entrega_prevista, entrega_prevista_valor, emitida_em, atualizado_em)
  SELECT t.linha_id, t.empenho_id, e.numero_oficial, t.regra, t.motivo, t.contract_key, e.valor_empenhado, COALESCE(tz.pago_total + tz.exercicio_liquidado_a_pagar + tz.rp_liquidado_a_pagar, e.valor_liquidado), COALESCE(tz.pago_total, e.valor_pago),
         ep.data_prevista, ep.valor, e.data_emissao, NOW()
    FROM tmp_emenda_notas t
    LEFT JOIN public.empenhos e ON e.id = t.empenho_id
    -- Migration 318: liquidado e pago pelo Tesouro (o Contratos.gov.br quase nunca atualiza esses campos).
    LEFT JOIN public.v_empenho_saldo_contabil tz ON tz.empenho_id = t.empenho_id
    -- Próxima entrega da linha pela Fiscalização (migration 307; antes vinha do cadastro manual, que saiu).
    LEFT JOIN LATERAL (
      SELECT f.prevista AS data_prevista, sum(f.quantidade * k.valor_unitario_api) AS valor
        FROM public.fisc_entregas f
        LEFT JOIN public.arp_item_contract_links k ON k.contract_key = f.contract_key AND k.item_key = f.item_key
       WHERE f.emenda_linha_id = t.linha_id AND f.entregue_em IS NULL AND f.encerrada_em IS NULL AND f.prevista >= v_hoje
       GROUP BY f.prevista ORDER BY f.prevista LIMIT 1) ep ON TRUE
  ON CONFLICT (linha_id) DO UPDATE SET
    empenho_id = EXCLUDED.empenho_id, nota = EXCLUDED.nota, regra = EXCLUDED.regra, motivo = EXCLUDED.motivo,
    contract_key = EXCLUDED.contract_key, valor_empenhado = EXCLUDED.valor_empenhado, valor_liquidado = EXCLUDED.valor_liquidado,
    valor_pago = EXCLUDED.valor_pago, entrega_prevista = EXCLUDED.entrega_prevista, entrega_prevista_valor = EXCLUDED.entrega_prevista_valor,
    emitida_em = EXCLUDED.emitida_em,
    atualizado_em = EXCLUDED.atualizado_em
  -- Migration 316: só regrava a linha que mudou (antes, ~2.400 linhas iguais toda hora).
  WHERE (d.empenho_id, d.nota, d.regra, d.motivo, d.contract_key, d.valor_empenhado, d.valor_liquidado, d.valor_pago,
         d.entrega_prevista, d.entrega_prevista_valor, d.emitida_em)
        IS DISTINCT FROM
        (EXCLUDED.empenho_id, EXCLUDED.nota, EXCLUDED.regra, EXCLUDED.motivo, EXCLUDED.contract_key, EXCLUDED.valor_empenhado,
         EXCLUDED.valor_liquidado, EXCLUDED.valor_pago, EXCLUDED.entrega_prevista, EXCLUDED.entrega_prevista_valor, EXCLUDED.emitida_em);

  SELECT jsonb_build_object('linhas', count(*), 'com_nota', count(*) FILTER (WHERE empenho_id IS NOT NULL),
                            'por_regra', (SELECT jsonb_object_agg(regra, n) FROM (SELECT regra, count(*) n FROM public.emenda_linha_notas WHERE regra IS NOT NULL GROUP BY 1) s),
                            'por_motivo', (SELECT jsonb_object_agg(motivo, n) FROM (SELECT motivo, count(*) n FROM public.emenda_linha_notas WHERE motivo IS NOT NULL GROUP BY 1) s))
    INTO v_res FROM public.emenda_linha_notas;
  RETURN v_res;
END;
$function$;
REVOKE ALL ON FUNCTION public.emendas_ligar_notas() FROM PUBLIC, anon;
