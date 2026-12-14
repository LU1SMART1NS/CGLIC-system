-- 343 — PCA, entrega 5: execução e relatório de riscos (docs/pca/plano-do-modulo.md, seções 7.1 e 8; Decreto
-- 10.947/2022, art. 19).
--
-- A situação de cada contratação do PCA é calculada na tela (src/utils/pcaExecucao.ts) pela fase que o CSV do PGC traz
-- (situacao_execucao) e pelas datas. O banco grava só o que a gestora de PCA decide (decisões de 14/12/2026):
--   - pca_contratacao_execucao: a situação ajustada à mão, sempre com motivo (o motivo vai para o relatório);
--   - pca_contratacao_vinculos: a ata ou o contrato do sistema que executou a contratação. Os dados públicos não ligam a
--     compra à contratação do PCA (lacuna 7 da base de conhecimento), e a ligação pelo código do item não funciona
--     (medição de 14/12/2026: as compras não trazem o código, e só 11 de 1.200 itens de contrato da 200331 o têm).
--
-- Sem chave estrangeira para pca_contratacoes, como na 340: a carga do CSV apaga a contratação que saiu do PCA, e o que
-- a gestora gravou volta com ela numa carga seguinte. Gravam só as RPCs, com pca.manage. Nenhum UPDATE ou DELETE sem
-- WHERE (pg_safeupdate nas chamadas pela API; ver migration 342).

CREATE TABLE IF NOT EXISTS public.pca_contratacao_execucao (
  uasg                VARCHAR(6)    NOT NULL,
  numero              VARCHAR(20)   NOT NULL,
  situacao            VARCHAR(14)   NOT NULL,
  motivo              TEXT          NOT NULL,
  definido_por        UUID,
  definido_por_nome   VARCHAR(200),
  definido_em         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  PRIMARY KEY (uasg, numero),
  CONSTRAINT pca_execucao_numero CHECK (numero ~ '^[0-9]+/[0-9]{4}$'),
  CONSTRAINT pca_execucao_situacao CHECK (situacao IN ('CONCLUIDA', 'EM_DIA', 'EM_RISCO', 'NAO_REALIZADA')),
  CONSTRAINT pca_execucao_motivo CHECK (char_length(btrim(motivo)) BETWEEN 5 AND 1000)
);
COMMENT ON TABLE public.pca_contratacao_execucao IS
  'Situação da contratação do PCA na execução ajustada pela gestora de PCA, com motivo (art. 19 do Decreto '
  '10.947/2022). Sem linha, vale a situação calculada pela fase do PGC e pelas datas. Migration 343.';

CREATE TABLE IF NOT EXISTS public.pca_contratacao_vinculos (
  id                  BIGSERIAL     PRIMARY KEY,
  uasg                VARCHAR(6)    NOT NULL,
  numero              VARCHAR(20)   NOT NULL,
  tipo                VARCHAR(8)    NOT NULL,
  -- ATA: atas_registro_preco.id; CONTRATO: contratos_oficiais.contract_key.
  referencia          TEXT          NOT NULL,
  vinculado_por       UUID,
  vinculado_por_nome  VARCHAR(200),
  vinculado_em        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_vinculo_numero CHECK (numero ~ '^[0-9]+/[0-9]{4}$'),
  CONSTRAINT pca_vinculo_tipo CHECK (tipo IN ('ATA', 'CONTRATO')),
  CONSTRAINT pca_vinculo_unico UNIQUE (uasg, numero, tipo, referencia)
);
COMMENT ON TABLE public.pca_contratacao_vinculos IS
  'Ata ou contrato do sistema que executou a contratação do PCA, ligado pela gestora de PCA (os dados públicos não '
  'trazem essa ligação: lacuna 7). Migration 343.';

DO $$
DECLARE v_tabela TEXT;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['pca_contratacao_execucao', 'pca_contratacao_vinculos'] LOOP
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
    IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_audit_' || v_tabela, v_tabela);
      EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW '
        'EXECUTE FUNCTION public.trg_audit_log_capture()', 'trg_audit_' || v_tabela, v_tabela);
    END IF;
  END LOOP;
END $$;
GRANT USAGE ON SEQUENCE public.pca_contratacao_vinculos_id_seq TO service_role;

-- Ata ou contrato ligado, com o que a tela mostra (rótulo, objeto, vigência, valor e faturado do contrato).
CREATE OR REPLACE VIEW public.v_pca_contratacao_vinculos
WITH (security_invoker = true) AS
SELECT
  v.id, v.uasg, v.numero, v.tipo, v.referencia, v.vinculado_por_nome, v.vinculado_em,
  COALESCE(a.numero_ata, c.numero) AS numero_instrumento,
  COALESCE(a.codigo_uasg, c.uasg) AS uasg_instrumento,
  COALESCE(a.objeto, NULLIF(c.registro->>'objeto', '')) AS objeto,
  NULLIF(c.registro->>'fornecedorNome', '') AS fornecedor,
  COALESCE(a.data_vigencia_final::DATE, c.data_vigencia_fim::DATE) AS vigencia_fim,
  CASE WHEN v.tipo = 'ATA' THEN a.valor_total ELSE COALESCE(e.valor_global, NULLIF(c.registro->>'valorGlobal', '')::NUMERIC) END AS valor,
  e.faturado,
  (a.id IS NOT NULL OR c.contract_key IS NOT NULL) AS encontrado
FROM public.pca_contratacao_vinculos v
LEFT JOIN public.atas_registro_preco a ON v.tipo = 'ATA' AND a.id::TEXT = v.referencia
LEFT JOIN public.contratos_oficiais c ON v.tipo = 'CONTRATO' AND c.contract_key = v.referencia
LEFT JOIN public.v_contrato_execucao e ON v.tipo = 'CONTRATO' AND e.contract_key = v.referencia;
REVOKE ALL ON public.v_pca_contratacao_vinculos FROM PUBLIC, anon;
GRANT SELECT ON public.v_pca_contratacao_vinculos TO authenticated;
COMMENT ON VIEW public.v_pca_contratacao_vinculos IS
  'Vínculos contratação do PCA → ata ou contrato, com rótulo, objeto, vigência e valores (migration 343).';

-- Ajusta (ou, com p_situacao nula, volta ao calculado) a situação de uma contratação na execução.
CREATE OR REPLACE FUNCTION public.ajustar_execucao_pca(p_uasg TEXT, p_numero TEXT, p_situacao TEXT, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uasg TEXT := btrim(COALESCE(p_uasg, ''));
  v_numero TEXT := btrim(COALESCE(p_numero, ''));
  v_situacao TEXT := NULLIF(upper(btrim(COALESCE(p_situacao, ''))), '');
  v_motivo TEXT := NULLIF(btrim(COALESCE(p_motivo, '')), '');
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador ajustam a execução do PCA.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_contratacoes WHERE uasg = v_uasg AND numero = v_numero) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a contratação % não está em nenhum PCA carregado da UASG %.', v_numero, v_uasg
      USING ERRCODE = '22023';
  END IF;

  IF v_situacao IS NULL THEN
    DELETE FROM public.pca_contratacao_execucao WHERE uasg = v_uasg AND numero = v_numero;
    RETURN;
  END IF;
  IF v_situacao NOT IN ('CONCLUIDA', 'EM_DIA', 'EM_RISCO', 'NAO_REALIZADA') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: situação inválida.' USING ERRCODE = '22023';
  END IF;
  IF v_motivo IS NULL OR char_length(v_motivo) < 5 OR char_length(v_motivo) > 1000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: escreva o motivo (de 5 a 1.000 caracteres): ele vai para o relatório.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pca_contratacao_execucao AS t (uasg, numero, situacao, motivo, definido_por, definido_por_nome, definido_em)
  VALUES (v_uasg, v_numero, v_situacao, v_motivo, auth.uid(), left(public.nome_do_usuario_logado(), 200), NOW())
  ON CONFLICT (uasg, numero) DO UPDATE
    SET situacao = EXCLUDED.situacao, motivo = EXCLUDED.motivo, definido_por = EXCLUDED.definido_por,
        definido_por_nome = EXCLUDED.definido_por_nome, definido_em = EXCLUDED.definido_em
    WHERE (t.situacao, t.motivo) IS DISTINCT FROM (EXCLUDED.situacao, EXCLUDED.motivo);
END;
$$;
REVOKE ALL ON FUNCTION public.ajustar_execucao_pca(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ajustar_execucao_pca(TEXT, TEXT, TEXT, TEXT) TO authenticated;
COMMENT ON FUNCTION public.ajustar_execucao_pca(TEXT, TEXT, TEXT, TEXT) IS
  'Ajusta, com motivo, a situação da contratação do PCA na execução; situação nula volta ao calculado (migration 343). pca.manage.';

-- Liga a contratação à ata (id) ou ao contrato (contract_key). Ligar de novo o mesmo não repete. Devolve o id.
CREATE OR REPLACE FUNCTION public.vincular_contratacao_pca(p_uasg TEXT, p_numero TEXT, p_tipo TEXT, p_referencia TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uasg TEXT := btrim(COALESCE(p_uasg, ''));
  v_numero TEXT := btrim(COALESCE(p_numero, ''));
  v_tipo TEXT := upper(btrim(COALESCE(p_tipo, '')));
  v_ref TEXT := btrim(COALESCE(p_referencia, ''));
  v_id BIGINT;
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador ligam a contratação à ata ou ao contrato.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_contratacoes WHERE uasg = v_uasg AND numero = v_numero) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a contratação % não está em nenhum PCA carregado da UASG %.', v_numero, v_uasg
      USING ERRCODE = '22023';
  END IF;
  IF v_tipo = 'ATA' THEN
    IF NOT EXISTS (SELECT 1 FROM public.atas_registro_preco WHERE id::TEXT = v_ref) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: ata não encontrada.' USING ERRCODE = '22023';
    END IF;
  ELSIF v_tipo = 'CONTRATO' THEN
    IF NOT EXISTS (SELECT 1 FROM public.contratos_oficiais WHERE contract_key = v_ref) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: contrato não encontrado.' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'INVALID_PAYLOAD: tipo inválido (ATA ou CONTRATO).' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pca_contratacao_vinculos (uasg, numero, tipo, referencia, vinculado_por, vinculado_por_nome)
  VALUES (v_uasg, v_numero, v_tipo, v_ref, auth.uid(), left(public.nome_do_usuario_logado(), 200))
  ON CONFLICT (uasg, numero, tipo, referencia) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.pca_contratacao_vinculos
    WHERE uasg = v_uasg AND numero = v_numero AND tipo = v_tipo AND referencia = v_ref;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.vincular_contratacao_pca(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vincular_contratacao_pca(TEXT, TEXT, TEXT, TEXT) TO authenticated;
COMMENT ON FUNCTION public.vincular_contratacao_pca(TEXT, TEXT, TEXT, TEXT) IS
  'Liga a contratação do PCA à ata ou ao contrato que a executou (migration 343). pca.manage.';

CREATE OR REPLACE FUNCTION public.desvincular_contratacao_pca(p_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador desfazem o vínculo.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.pca_contratacao_vinculos WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.desvincular_contratacao_pca(BIGINT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.desvincular_contratacao_pca(BIGINT) TO authenticated;
COMMENT ON FUNCTION public.desvincular_contratacao_pca(BIGINT) IS
  'Desfaz o vínculo contratação do PCA → ata ou contrato (migration 343). pca.manage.';
