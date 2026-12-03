-- ==============================================================================
-- MIGRATION 327: ADITIVOS DAS ATAS NO PNCP — DOCUMENTO NOVO, CLASSIFICAÇÃO E PREÇO INFORMADO
-- Versão: 20261203000327_aditivos_das_atas_no_pncp.sql
--
-- Contexto (relato de 03/12/2026): as atas 00005/2025 e 00008/2025 da UASG 200342, em que a 200331 é PARTICIPANTE,
-- receberam termos aditivos de reequilíbrio no PNCP (preço do item 1 de R$ 4.257,00 para R$ 7.312,82, por exemplo) e
-- o sistema seguiu com o preço antigo. Duas causas:
--   1. a fila do reajuste (atas_para_reajuste, migration 161) só lê atas GERENCIADORA;
--   2. o parser só reconhece reajuste por índice; reequilíbrio e outros aditivos de valor são marcados como lidos
--      sem registro nenhum. O PNCP marca todos esses arquivos como "Ata de Registro de Preços": só o título livre os
--      distingue, então quem diz o que o documento faz é o usuário.
--
-- Decisões do usuário (03/12/2026):
--   - todo documento novo da ata no PNCP (sequencial maior que 1) vira pendência para o gestor da ata ou o
--     coordenador classificarem; vale para gerenciadora, participante e adesão;
--   - o aditivo pode alterar preço unitário, quantitativo, descrição do item, ou mais de um;
--   - corte da primeira carga: só documentos publicados a partir de 01/01/2025 pedem classificação; os anteriores
--     entram como ANTERIOR_A_CARGA (visíveis, sem aviso) e podem ser classificados depois.
--
-- Fase 1 (esta migration): registro dos documentos, classificação, preço informado pelo documento e tratamento manual
-- dos outros efeitos. Fase 2 (não incluída): campos manuais de quantitativo e descrição, aviso "a fonte alcançou o valor".
--
-- 1) ata_documentos_config: data de corte (uma linha).
-- 2) ata_documentos_pncp: um documento por linha, com a classificação e o que já foi tratado.
-- 3) ata_documentos_leitura: quando cada ata foi conferida no PNCP (fila do servidor).
-- 4) itens_ata_preco_apostilado: SEI deixa de ser obrigatório (o documento do PNCP identifica o aditivo).
-- 5) atas_para_documentos / gravar_documentos_da_ata: leitura pelo servidor (recurso 'documentos_ata').
-- 6) classificar_documento_ata / marcar_efeito_tratado_ata / informar_preco_aditivo: gravações do gestor da ata ou
--    coordenador, no alcance dele.
-- 7) Agendamento: de 3 em 3 horas, no minuto 53.
--
-- Nada é apagado: documento que some da listagem do PNCP continua no banco. O recurso só funciona depois de publicar a
-- função sincronizar-fontes.
-- ==============================================================================

-- 1) Corte -----------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ata_documentos_config (
  id          BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  data_corte  DATE NOT NULL
);
COMMENT ON TABLE public.ata_documentos_config IS
  'Data de corte dos aditivos das atas (migration 327): documento publicado no PNCP antes dela entra como ANTERIOR_A_CARGA, sem aviso.';
INSERT INTO public.ata_documentos_config (id, data_corte) VALUES (TRUE, DATE '2025-01-01') ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.ata_documentos_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: ata_documentos_config" ON public.ata_documentos_config;
CREATE POLICY "Authenticated Read: ata_documentos_config" ON public.ata_documentos_config FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.ata_documentos_config;
CREATE POLICY "Somente usuario ativo" ON public.ata_documentos_config AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.ata_documentos_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ata_documentos_config TO authenticated;
GRANT ALL ON public.ata_documentos_config TO service_role;

-- 2) Documentos ------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ata_documentos_pncp (
  ata_id                 UUID NOT NULL REFERENCES public.atas_registro_preco(id) ON DELETE CASCADE,
  documento_sequencial   INTEGER NOT NULL CHECK (documento_sequencial > 1),
  titulo                 TEXT NOT NULL,
  publicado_em           DATE,
  detectado_em           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  situacao               VARCHAR(16) NOT NULL DEFAULT 'A_CLASSIFICAR'
                         CHECK (situacao IN ('A_CLASSIFICAR', 'CLASSIFICADO', 'ANTERIOR_A_CARGA')),
  -- O que o documento altera. CLASSIFICADO com lista vazia = sem efeito no valor.
  efeitos                TEXT[] NOT NULL DEFAULT '{}'
                         CHECK (efeitos <@ ARRAY['PRECO', 'QUANTIDADE', 'DESCRICAO']::TEXT[]),
  -- O que já foi lançado no sistema. Pendente = efeitos que ainda não estão aqui.
  efeitos_tratados       TEXT[] NOT NULL DEFAULT '{}'
                         CHECK (efeitos_tratados <@ ARRAY['PRECO', 'QUANTIDADE', 'DESCRICAO']::TEXT[]),
  origem_classificacao   VARCHAR(10) CHECK (origem_classificacao IN ('GESTOR', 'AUTOMATICA')),
  classificado_por       UUID,
  classificado_por_nome  TEXT,
  classificado_em        TIMESTAMPTZ,
  observacao             TEXT,
  PRIMARY KEY (ata_id, documento_sequencial),
  CONSTRAINT ata_documentos_classificado_tem_origem CHECK (situacao <> 'CLASSIFICADO' OR origem_classificacao IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ix_ata_documentos_pendentes ON public.ata_documentos_pncp (situacao) WHERE situacao <> 'ANTERIOR_A_CARGA';
COMMENT ON TABLE public.ata_documentos_pncp IS
  'Documentos da ata no PNCP (sequencial maior que 1: aditivos, apostilamentos, termos) e o que cada um altera, classificado pelo gestor da ata (migration 327).';
COMMENT ON COLUMN public.ata_documentos_pncp.efeitos IS 'PRECO, QUANTIDADE e/ou DESCRICAO; vazio depois de classificado = sem efeito no valor.';
COMMENT ON COLUMN public.ata_documentos_pncp.efeitos_tratados IS 'Efeitos já lançados no sistema (o preço, pelo informar_preco_aditivo; os outros, marcados à mão na Fase 1).';

ALTER TABLE public.ata_documentos_pncp ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: ata_documentos_pncp" ON public.ata_documentos_pncp;
CREATE POLICY "Authenticated Read: ata_documentos_pncp" ON public.ata_documentos_pncp FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.ata_documentos_pncp;
CREATE POLICY "Somente usuario ativo" ON public.ata_documentos_pncp AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.ata_documentos_pncp FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ata_documentos_pncp TO authenticated;
GRANT ALL ON public.ata_documentos_pncp TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_ata_documentos_pncp ON public.ata_documentos_pncp;
    CREATE TRIGGER trg_audit_ata_documentos_pncp AFTER INSERT OR UPDATE OR DELETE ON public.ata_documentos_pncp
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- 3) Conferência das atas --------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ata_documentos_leitura (
  ata_id            UUID PRIMARY KEY REFERENCES public.atas_registro_preco(id) ON DELETE CASCADE,
  verificado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  documentos_vistos INTEGER NOT NULL DEFAULT 0
);
COMMENT ON TABLE public.ata_documentos_leitura IS 'Quando o servidor listou os arquivos da ata no PNCP pela última vez (migration 327). Fila de atas_para_documentos.';
ALTER TABLE public.ata_documentos_leitura ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: ata_documentos_leitura" ON public.ata_documentos_leitura;
CREATE POLICY "Authenticated Read: ata_documentos_leitura" ON public.ata_documentos_leitura FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.ata_documentos_leitura;
CREATE POLICY "Somente usuario ativo" ON public.ata_documentos_leitura AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.ata_documentos_leitura FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ata_documentos_leitura TO authenticated;
GRANT ALL ON public.ata_documentos_leitura TO service_role;

-- 4) O preço do aditivo não tem número SEI obrigatório ---------------------------------------------------------
-- O documento do PNCP (ata_documentos_pncp) identifica o aditivo; atas de outros órgãos nem sempre usam SEI.
ALTER TABLE public.itens_ata_preco_apostilado ALTER COLUMN sei_apostilamento DROP NOT NULL;
ALTER TABLE public.itens_ata_preco_apostilado DROP CONSTRAINT IF EXISTS itens_ata_preco_apostilado_sei_apostilamento_check;
ALTER TABLE public.itens_ata_preco_apostilado ADD CONSTRAINT itens_ata_preco_apostilado_sei_apostilamento_check
  CHECK (sei_apostilamento IS NULL OR sei_apostilamento ~ '^\d{7,10}$');
ALTER TABLE public.itens_ata_preco_apostilado ADD COLUMN IF NOT EXISTS documento_pncp_sequencial INTEGER;
COMMENT ON COLUMN public.itens_ata_preco_apostilado.documento_pncp_sequencial IS
  'Documento da ata no PNCP que trouxe o preço (aditivo informado pela migration 327). Nulo nos apostilamentos de reajuste (migration 247).';

-- 5) Leitura pelo servidor --------------------------------------------------------------------------------------
-- Atas vigentes de qualquer papel (gerenciadora, participante e adesão) ainda não conferidas nas últimas 5 horas.
CREATE OR REPLACE FUNCTION public.atas_para_documentos(p_limite INTEGER DEFAULT 60)
RETURNS TABLE (
  ata_id               UUID,
  numero_ata           VARCHAR,
  codigo_uasg          VARCHAR,
  numero_controle_pncp VARCHAR,
  papel_senasp         VARCHAR
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.id, a.numero_ata, a.codigo_uasg, a.numero_controle_pncp, a.papel_senasp
    FROM public.atas_registro_preco a
    LEFT JOIN public.ata_documentos_leitura l ON l.ata_id = a.id
   WHERE a.data_vigencia_final >= CURRENT_DATE
     AND a.numero_controle_pncp ~ '^\d{14}-1-\d{6}/\d{4}-\d{6}$'
     AND (l.verificado_em IS NULL OR l.verificado_em < NOW() - INTERVAL '5 hours')
   ORDER BY l.verificado_em NULLS FIRST, a.numero_controle_pncp
   LIMIT GREATEST(1, LEAST(COALESCE(p_limite, 60), 500));
$$;
REVOKE ALL ON FUNCTION public.atas_para_documentos(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atas_para_documentos(INTEGER) TO service_role;

-- p_payload: {"ata_id": "...", "documentos": [{"sequencial": 2, "titulo": "...", "publicado_em": "2026-09-10"}]}.
-- Devolve quantos documentos são novos. Nunca refaz uma classificação.
CREATE OR REPLACE FUNCTION public.gravar_documentos_da_ata(p_payload JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata   UUID;
  v_corte DATE;
  v_novos INTEGER;
BEGIN
  IF NOT public.eh_service_role() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o servidor grava os documentos das atas.' USING ERRCODE = '42501';
  END IF;
  v_ata := NULLIF(p_payload ->> 'ata_id', '')::UUID;
  IF v_ata IS NULL OR NOT EXISTS (SELECT 1 FROM public.atas_registro_preco WHERE id = v_ata) THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  SELECT data_corte INTO v_corte FROM public.ata_documentos_config;
  v_corte := COALESCE(v_corte, DATE '2025-01-01');

  WITH entrada AS (
    SELECT (e ->> 'sequencial')::INTEGER AS sequencial,
           left(btrim(COALESCE(NULLIF(e ->> 'titulo', ''), 'Documento sem título')), 300) AS titulo,
           NULLIF(e ->> 'publicado_em', '')::DATE AS publicado_em
      FROM jsonb_array_elements(COALESCE(p_payload -> 'documentos', '[]'::JSONB)) e
     WHERE (e ->> 'sequencial') ~ '^\d+$' AND (e ->> 'sequencial')::INTEGER > 1
  ), ins AS (
    INSERT INTO public.ata_documentos_pncp AS d (ata_id, documento_sequencial, titulo, publicado_em, situacao)
    SELECT v_ata, x.sequencial, x.titulo, x.publicado_em,
           CASE WHEN x.publicado_em IS NOT NULL AND x.publicado_em < v_corte THEN 'ANTERIOR_A_CARGA' ELSE 'A_CLASSIFICAR' END
      FROM entrada x
    ON CONFLICT (ata_id, documento_sequencial) DO UPDATE
      SET titulo = EXCLUDED.titulo, publicado_em = EXCLUDED.publicado_em
    RETURNING (xmax = 0) AS novo
  )
  SELECT count(*) FILTER (WHERE novo)::INTEGER INTO v_novos FROM ins;

  -- Documento que já gerou reajuste lido do PNCP (migration 158) é de preço e já segue o fluxo do reajuste
  -- (aviso "Informar o preço do apostilamento"): entra classificado e tratado, para não pedir o mesmo trabalho duas vezes.
  UPDATE public.ata_documentos_pncp d
     SET situacao = 'CLASSIFICADO', efeitos = ARRAY['PRECO']::TEXT[], efeitos_tratados = ARRAY['PRECO']::TEXT[],
         origem_classificacao = 'AUTOMATICA', classificado_em = NOW()
   WHERE d.ata_id = v_ata AND d.situacao = 'A_CLASSIFICAR'
     AND EXISTS (SELECT 1 FROM public.ata_reajustes r WHERE r.ata_id = d.ata_id AND r.documento_pncp_sequencial = d.documento_sequencial);

  INSERT INTO public.ata_documentos_leitura AS l (ata_id, verificado_em, documentos_vistos)
  VALUES (v_ata, NOW(), COALESCE(jsonb_array_length(p_payload -> 'documentos'), 0))
  ON CONFLICT (ata_id) DO UPDATE SET verificado_em = NOW(), documentos_vistos = EXCLUDED.documentos_vistos;

  RETURN COALESCE(v_novos, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_documentos_da_ata(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_documentos_da_ata(JSONB) TO service_role;

-- 6) Gravações do gestor da ata ou coordenador -----------------------------------------------------------------
-- p_efeitos: PRECO, QUANTIDADE e/ou DESCRICAO; lista vazia = o documento não altera valor (prorrogação, por exemplo).
CREATE OR REPLACE FUNCTION public.classificar_documento_ata(
  p_ata_id UUID,
  p_sequencial INTEGER,
  p_efeitos TEXT[],
  p_observacao TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata     public.atas_registro_preco%ROWTYPE;
  v_efeitos TEXT[];
  v_nome    TEXT := public.nome_do_usuario_logado();
BEGIN
  IF NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor da ata ou o coordenador classifica o documento.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ata FROM public.atas_registro_preco WHERE id = p_ata_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, public.chave_gestao_ata(v_ata.numero_ata || '-' || v_ata.codigo_uasg));

  v_efeitos := ARRAY(SELECT DISTINCT x FROM unnest(COALESCE(p_efeitos, '{}'::TEXT[])) AS x ORDER BY x);
  IF NOT (v_efeitos <@ ARRAY['PRECO', 'QUANTIDADE', 'DESCRICAO']::TEXT[]) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Efeito inválido. Use PRECO, QUANTIDADE ou DESCRICAO.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.ata_documentos_pncp d
     SET situacao = 'CLASSIFICADO',
         efeitos = v_efeitos,
         -- Reclassificar mantém só o que já foi tratado e continua valendo.
         efeitos_tratados = ARRAY(SELECT x FROM unnest(d.efeitos_tratados) AS x WHERE x = ANY (v_efeitos)),
         origem_classificacao = 'GESTOR',
         classificado_por = auth.uid(),
         classificado_por_nome = v_nome,
         classificado_em = NOW(),
         observacao = NULLIF(left(btrim(COALESCE(p_observacao, '')), 500), '')
   WHERE d.ata_id = p_ata_id AND d.documento_sequencial = p_sequencial;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DOCUMENTO_NAO_ENCONTRADO: Documento % não encontrado nesta ata.', p_sequencial USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('success', true, 'efeitos', to_jsonb(v_efeitos));
END;
$$;
REVOKE ALL ON FUNCTION public.classificar_documento_ata(UUID, INTEGER, TEXT[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.classificar_documento_ata(UUID, INTEGER, TEXT[], TEXT) TO authenticated, service_role;

-- Quantitativo e descrição ainda não têm campo próprio (Fase 2): o gestor lança onde já faz hoje e marca como tratado.
CREATE OR REPLACE FUNCTION public.marcar_efeito_tratado_ata(p_ata_id UUID, p_sequencial INTEGER, p_efeito TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata public.atas_registro_preco%ROWTYPE;
BEGIN
  IF NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor da ata ou o coordenador marca o efeito como tratado.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ata FROM public.atas_registro_preco WHERE id = p_ata_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, public.chave_gestao_ata(v_ata.numero_ata || '-' || v_ata.codigo_uasg));

  UPDATE public.ata_documentos_pncp d
     SET efeitos_tratados = ARRAY(SELECT DISTINCT x FROM unnest(array_append(d.efeitos_tratados, p_efeito)) AS x ORDER BY x)
   WHERE d.ata_id = p_ata_id AND d.documento_sequencial = p_sequencial
     AND d.situacao = 'CLASSIFICADO' AND p_efeito = ANY (d.efeitos);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'EFEITO_NAO_ENCONTRADO: O documento % não está classificado com o efeito %.', p_sequencial, p_efeito USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.marcar_efeito_tratado_ata(UUID, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_efeito_tratado_ata(UUID, INTEGER, TEXT) TO authenticated, service_role;

-- Preço do aditivo (mesma regra da migration 247): o preço informado vale no lugar do que o Compras.gov.br manda, e o
-- gatilho de itens_ata guarda o preço da fonte em fonte_valor. Vale para ata de qualquer papel.
-- p_precos: {"00001": 7312.82, ...} (número do item → preço unitário do aditivo); só os itens que mudaram.
CREATE OR REPLACE FUNCTION public.informar_preco_aditivo(p_ata_id UUID, p_sequencial INTEGER, p_precos JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata   public.atas_registro_preco%ROWTYPE;
  v_doc   public.ata_documentos_pncp%ROWTYPE;
  v_item  TEXT;
  v_valor TEXT;
  v_preco NUMERIC;
  v_atual NUMERIC;
  v_nome  TEXT := public.nome_do_usuario_logado();
  v_n     INTEGER := 0;
BEGIN
  IF NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor da ata ou o coordenador informa o preço do aditivo.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ata FROM public.atas_registro_preco WHERE id = p_ata_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, public.chave_gestao_ata(v_ata.numero_ata || '-' || v_ata.codigo_uasg));
  SELECT * INTO v_doc FROM public.ata_documentos_pncp WHERE ata_id = p_ata_id AND documento_sequencial = p_sequencial;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DOCUMENTO_NAO_ENCONTRADO: Documento % não encontrado nesta ata.', p_sequencial USING ERRCODE = 'P0002';
  END IF;
  IF v_doc.situacao <> 'CLASSIFICADO' OR NOT ('PRECO' = ANY (v_doc.efeitos)) THEN
    RAISE EXCEPTION 'CLASSIFIQUE_PRIMEIRO: Classifique o documento como "altera o preço" antes de informar os preços.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_precos) <> 'object' OR p_precos = '{}'::JSONB THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o preço de pelo menos um item.' USING ERRCODE = '22023';
  END IF;

  FOR v_item, v_valor IN SELECT key, value #>> '{}' FROM jsonb_each(p_precos) LOOP
    BEGIN
      v_preco := round(v_valor::NUMERIC, 2);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Preço inválido no item %.', v_item USING ERRCODE = '22023';
    END;
    IF v_preco IS NULL OR v_preco <= 0 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o preço do item %.', v_item USING ERRCODE = '22023';
    END IF;
    SELECT valor_unitario INTO v_atual FROM public.itens_ata
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ITEM_NAO_ENCONTRADO: O item % não está nesta ata.', v_item USING ERRCODE = 'P0002';
    END IF;
    -- O preço antes é o da fonte, não um aditivo anterior: guardado só na primeira vez.
    INSERT INTO public.itens_ata_preco_apostilado AS x (ata_id, numero_item, preco, preco_antes, fonte_valor, ata_reajuste_id, sei_apostilamento,
                                                       documento_pncp_sequencial, informado_por, informado_por_nome, informado_em)
    SELECT p_ata_id, i.numero_item, v_preco, v_atual, v_atual, NULL, NULL, p_sequencial, auth.uid(), v_nome, NOW()
      FROM public.itens_ata i WHERE i.ata_id = p_ata_id AND lpad(i.numero_item, 5, '0') = lpad(v_item, 5, '0')
    ON CONFLICT (ata_id, numero_item) DO UPDATE
      SET preco = EXCLUDED.preco, ata_reajuste_id = NULL, sei_apostilamento = NULL,
          documento_pncp_sequencial = EXCLUDED.documento_pncp_sequencial,
          informado_por = EXCLUDED.informado_por, informado_por_nome = EXCLUDED.informado_por_nome, informado_em = EXCLUDED.informado_em;
    UPDATE public.itens_ata SET valor_unitario = v_preco, valor_total = COALESCE(quantidade_homologada, 0) * v_preco
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    v_n := v_n + 1;
  END LOOP;

  UPDATE public.atas_registro_preco a
     SET valor_total = COALESCE((SELECT sum(COALESCE(i.quantidade_senasp, 0) * i.valor_unitario) FROM public.itens_ata i WHERE i.ata_id = a.id), 0)
   WHERE a.id = p_ata_id;
  UPDATE public.ata_documentos_pncp d
     SET efeitos_tratados = ARRAY(SELECT DISTINCT x FROM unnest(array_append(d.efeitos_tratados, 'PRECO')) AS x ORDER BY x)
   WHERE d.ata_id = p_ata_id AND d.documento_sequencial = p_sequencial;
  RETURN jsonb_build_object('success', true, 'itens', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.informar_preco_aditivo(UUID, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.informar_preco_aditivo(UUID, INTEGER, JSONB) TO authenticated, service_role;

-- 7) Agendamento: de 3 em 3 horas, no minuto 53 (livre) -------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'sincronizar-documentos-ata';
    PERFORM cron.schedule('sincronizar-documentos-ata', '53 2-23/3 * * *', $c$SELECT public.disparar_sincronizacao('documentos_ata', '000000')$c$);
  END IF;
END $$;
