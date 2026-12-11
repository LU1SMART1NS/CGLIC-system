-- 338 — PCA, entrega 2: triagem e devolução dos DFDs (docs/pca/plano-do-modulo.md, seções 4, 6 e 7).
--
-- 1) pca_devolucoes: devolução feita no PGC e registrada aqui (data, prazo de reenvio, despacho, achados). O reenvio
--    não se grava: v_pca_devolucoes o reconhece pela primeira carga que mudou itens do DFD depois do registro.
--    RPCs registrar_devolucao_pca e desfazer_devolucao_pca (pca.manage).
-- 2) Achado aceito com motivo: avisos_resolvidos com o tipo novo PCA, resolvido e reexibido por pca.manage
--    (como o EMPENHO por emendas.manage). Chave: PCA::<uasg>::<dfd>::<regra>[::<classificação>-<item>]::<assinatura>.
-- 3) v_pca_itens_com_ata (Q8): item do PCA com o mesmo código (CATMAT/CATSER, migration 334) ou, no item de PDM,
--    o mesmo PDM de item de ata vigente da SENASP com saldo.
--
-- Os achados (Q1–Q3, Q7–Q9) são calculados na tela, em função pura (src/utils/pcaDetector.ts), como os avisos do
-- sistema: não há tabela de achados nem situação do DFD gravada (a situação sai dos achados e das devoluções).

-- 1) Devoluções ------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pca_devolucoes (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  uasg                 VARCHAR(6)    NOT NULL,
  numero_dfd           VARCHAR(20)   NOT NULL,
  devolvido_em         DATE          NOT NULL,
  prazo_reenvio        DATE,
  despacho             TEXT          NOT NULL,
  achados              JSONB         NOT NULL DEFAULT '[]'::jsonb,
  registrado_por       UUID,
  registrado_por_nome  VARCHAR(200),
  registrado_em        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_devolucoes_dfd CHECK (numero_dfd ~ '^[0-9]+/[0-9]{4}$'),
  CONSTRAINT pca_devolucoes_prazo CHECK (prazo_reenvio IS NULL OR prazo_reenvio >= devolvido_em),
  CONSTRAINT pca_devolucoes_achados CHECK (jsonb_typeof(achados) = 'array')
);
CREATE INDEX IF NOT EXISTS ix_pca_devolucoes_dfd ON public.pca_devolucoes (uasg, numero_dfd, registrado_em DESC);
COMMENT ON TABLE public.pca_devolucoes IS
  'Devolução de DFD feita no PGC e registrada pela gestora de PCA: data, prazo de reenvio, despacho e achados '
  '(regras e itens). O reenvio é calculado em v_pca_devolucoes. Grava só registrar_devolucao_pca e desfazer_devolucao_pca.';

ALTER TABLE public.pca_devolucoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura do PCA: pca_devolucoes" ON public.pca_devolucoes;
CREATE POLICY "Leitura do PCA: pca_devolucoes" ON public.pca_devolucoes
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('pca.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.pca_devolucoes;
CREATE POLICY "Somente usuario ativo" ON public.pca_devolucoes AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.pca_devolucoes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pca_devolucoes TO authenticated;
GRANT ALL ON public.pca_devolucoes TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_pca_devolucoes ON public.pca_devolucoes;
    CREATE TRIGGER trg_audit_pca_devolucoes AFTER INSERT OR UPDATE OR DELETE ON public.pca_devolucoes
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- Reenvio: a primeira carga, depois do registro da devolução, que incluiu, alterou ou excluiu item do DFD.
CREATE OR REPLACE VIEW public.v_pca_devolucoes
WITH (security_invoker = true) AS
SELECT
  d.id, d.uasg, d.numero_dfd, d.devolvido_em, d.prazo_reenvio, d.despacho, d.achados,
  d.registrado_por_nome, d.registrado_em,
  r.reenviado_em,
  r.carga_id AS reenvio_carga_id
FROM public.pca_devolucoes d
LEFT JOIN LATERAL (
  SELECT c.importado_em AS reenviado_em, c.id AS carga_id
    FROM public.pca_alteracoes a
    JOIN public.pca_cargas c ON c.id = a.carga_id
   WHERE a.uasg = d.uasg AND a.numero_dfd = d.numero_dfd AND c.importado_em > d.registrado_em
   ORDER BY c.importado_em
   LIMIT 1
) r ON TRUE;
REVOKE ALL ON public.v_pca_devolucoes FROM PUBLIC, anon;
GRANT SELECT ON public.v_pca_devolucoes TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_devolucao_pca(
  p_uasg TEXT,
  p_numero_dfd TEXT,
  p_devolvido_em DATE,
  p_prazo_reenvio DATE,
  p_despacho TEXT,
  p_achados JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uasg TEXT := btrim(COALESCE(p_uasg, ''));
  v_dfd TEXT := btrim(COALESCE(p_numero_dfd, ''));
  v_despacho TEXT := btrim(COALESCE(p_despacho, ''));
  v_achados JSONB := COALESCE(p_achados, '[]'::jsonb);
  v_id UUID;
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador registram a devolução.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_itens WHERE uasg = v_uasg AND numero_dfd = v_dfd) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: o DFD % não está em nenhum PCA carregado da UASG %.', v_dfd, v_uasg USING ERRCODE = '22023';
  END IF;
  IF p_devolvido_em IS NULL OR p_devolvido_em > (NOW() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe a data em que o DFD foi devolvido no PGC (hoje ou antes).' USING ERRCODE = '22023';
  END IF;
  IF p_prazo_reenvio IS NOT NULL AND p_prazo_reenvio < p_devolvido_em THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: o prazo de reenvio não pode ser anterior à devolução.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_despacho) < 10 OR char_length(v_despacho) > 5000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: o despacho deve ter de 10 a 5.000 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_achados) <> 'array' OR jsonb_array_length(v_achados) > 500 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: lista de achados inválida.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pca_devolucoes (uasg, numero_dfd, devolvido_em, prazo_reenvio, despacho, achados,
                                     registrado_por, registrado_por_nome)
  VALUES (v_uasg, v_dfd, p_devolvido_em, p_prazo_reenvio, v_despacho, v_achados,
          auth.uid(), left(public.nome_do_usuario_logado(), 200))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_devolucao_pca(TEXT, TEXT, DATE, DATE, TEXT, JSONB) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_devolucao_pca(TEXT, TEXT, DATE, DATE, TEXT, JSONB) TO authenticated;

-- Desfazer: registro feito por engano. Só a devolução ainda sem reenvio.
CREATE OR REPLACE FUNCTION public.desfazer_devolucao_pca(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador desfazem a devolução.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_devolucoes WHERE id = p_id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: devolução não encontrada.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.v_pca_devolucoes WHERE id = p_id AND reenviado_em IS NOT NULL) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: o DFD já foi reenviado; a devolução fica no histórico.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.pca_devolucoes WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.desfazer_devolucao_pca(UUID) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_devolucao_pca(UUID) TO authenticated;

-- 2) Achado aceito com motivo: tipo PCA em avisos_resolvidos -------------------------------------
ALTER TABLE public.avisos_resolvidos DROP CONSTRAINT IF EXISTS avisos_resolvidos_tipo_check;
ALTER TABLE public.avisos_resolvidos ADD CONSTRAINT avisos_resolvidos_tipo_check
  CHECK (tipo IN ('SALDO', 'REAJUSTE', 'LEMBRETE', 'FONTE', 'EMPENHO', 'PCA'));

-- resolver_aviso e reexibir_aviso: as da migration 199, com o tipo PCA (pca.manage, sem alcance por gestor).
CREATE OR REPLACE FUNCTION public.resolver_aviso(p_chave text, p_tipo text, p_justificativa text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_chave TEXT := btrim(COALESCE(p_chave, ''));
  v_tipo TEXT := upper(btrim(COALESCE(p_tipo, '')));
  v_just TEXT := btrim(COALESCE(p_justificativa, ''));
BEGIN
  -- Migration 187: empenhado × pedido das emendas é resolvido por quem gere as emendas.
  IF v_tipo = 'EMPENHO' THEN
    IF public.has_permission('emendas.manage') IS NOT TRUE THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador marcam este aviso como resolvido.'
        USING ERRCODE = '42501';
    END IF;
  -- Migration 338: achado do PCA aceito com motivo, por quem gere o PCA.
  ELSIF v_tipo = 'PCA' THEN
    IF public.has_permission('pca.manage') IS NOT TRUE THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador aceitam achado do PCA.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NOT (public.has_role('gestor') OR public.has_role('admin') OR public.has_role('gestor_saldos')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só gestor, coordenador ou gestor de saldo marcam aviso como resolvido.'
      USING ERRCODE = '42501';
  END IF;
  -- Migration 199: o gestor de saldo só vê os avisos de saldo (has_role('gestor') vale também para o coordenador).
  IF v_tipo NOT IN ('SALDO', 'EMPENHO', 'PCA') AND NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: O gestor de saldo só marca como resolvidos os avisos de saldo.'
      USING ERRCODE = '42501';
  END IF;
  -- Migration 142: registrado acima do homologado é conferido e corrigido pelo gestor da ata.
  IF v_chave LIKE '%::REGISTRADO-ACIMA-%' AND NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Este aviso é resolvido pelo gestor da ata ou pelo coordenador.'
      USING ERRCODE = '42501';
  END IF;

  IF v_tipo NOT IN ('SALDO', 'REAJUSTE', 'LEMBRETE', 'FONTE', 'EMPENHO', 'PCA') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Este tipo de aviso não pode ser marcado como resolvido.' USING ERRCODE = '22023';
  END IF;
  IF v_chave = '' OR length(v_chave) > 300 OR v_chave NOT LIKE v_tipo || '::%' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Aviso não identificado.' USING ERRCODE = '22023';
  END IF;
  -- Migration 199: o gestor só resolve os avisos dos contratos e atas dele.
  IF v_tipo NOT IN ('EMPENHO', 'PCA') THEN
    PERFORM public.exigir_alcance_do_aviso(v_chave);
  END IF;
  IF char_length(v_just) < 10 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva a justificativa com pelo menos 10 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_just) > 500 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A justificativa pode ter no máximo 500 caracteres.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.avisos_resolvidos (chave, tipo, justificativa, resolvido_por, resolvido_por_nome, resolvido_em)
  VALUES (v_chave, v_tipo, v_just, auth.uid(), public.nome_do_usuario_logado(), NOW())
  ON CONFLICT (chave) DO UPDATE
    SET justificativa = EXCLUDED.justificativa,
        resolvido_por = EXCLUDED.resolvido_por,
        resolvido_por_nome = EXCLUDED.resolvido_por_nome,
        resolvido_em = EXCLUDED.resolvido_em;

  RETURN jsonb_build_object('success', true, 'chave', v_chave);
END;
$function$;

CREATE OR REPLACE FUNCTION public.reexibir_aviso(p_chave text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_chave TEXT := btrim(COALESCE(p_chave, ''));
BEGIN
  IF v_chave LIKE 'EMPENHO::%' THEN
    IF public.has_permission('emendas.manage') IS NOT TRUE THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador reexibem este aviso.'
        USING ERRCODE = '42501';
    END IF;
  -- Migration 338: achado do PCA aceito com motivo.
  ELSIF v_chave LIKE 'PCA::%' THEN
    IF public.has_permission('pca.manage') IS NOT TRUE THEN
      RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador reexibem achado do PCA.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NOT (public.has_role('gestor') OR public.has_role('admin') OR public.has_role('gestor_saldos')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só gestor, coordenador ou gestor de saldo reexibem aviso.'
      USING ERRCODE = '42501';
  END IF;
  -- Migration 199: o gestor de saldo só vê os avisos de saldo.
  IF v_chave NOT LIKE 'SALDO::%' AND v_chave NOT LIKE 'EMPENHO::%' AND v_chave NOT LIKE 'PCA::%' AND NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: O gestor de saldo só reexibe os avisos de saldo.'
      USING ERRCODE = '42501';
  END IF;
  IF v_chave LIKE '%::REGISTRADO-ACIMA-%' AND NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Este aviso é reexibido pelo gestor da ata ou pelo coordenador.'
      USING ERRCODE = '42501';
  END IF;
  -- Migration 199: o gestor só reexibe os avisos dos contratos e atas dele.
  IF v_chave NOT LIKE 'EMPENHO::%' AND v_chave NOT LIKE 'PCA::%' THEN
    PERFORM public.exigir_alcance_do_aviso(v_chave);
  END IF;

  DELETE FROM public.avisos_resolvidos WHERE chave = v_chave;

  RETURN jsonb_build_object('success', true, 'chave', v_chave);
END;
$function$;

-- 3) Q8: item do PCA com ata vigente e saldo ------------------------------------------------------
-- Pelo código (item no nível do item) ou pelo PDM (item no nível do PDM, só material). A ata conta se está vigente,
-- não cancelada e com saldo da SENASP (v_arp_item_saldo_detalhado).
CREATE OR REPLACE VIEW public.v_pca_itens_com_ata
WITH (security_invoker = true) AS
SELECT
  p.uasg, p.ano_pca, p.numero_dfd, p.classificacao, p.numero_item,
  CASE WHEN p.nivel = 'ITEM' THEN 'CODIGO' ELSE 'PDM' END AS comparado_por,
  a.numero_ata, a.codigo_uasg AS uasg_ata, i.numero_item AS numero_item_ata,
  i.descricao_item AS descricao_item_ata, s.saldo_disponivel, a.data_vigencia_final
FROM public.pca_itens p
JOIN public.itens_ata i
  ON (p.nivel = 'ITEM'
      AND i.codigo_item IS NOT NULL
      AND i.codigo_item::text = p.codigo_item
      AND i.tipo_item = CASE p.classificacao WHEN 'MATERIAL' THEN 'Material' ELSE 'Serviço' END)
  OR (p.nivel = 'PDM'
      AND p.classificacao = 'MATERIAL'
      AND COALESCE(i.codigo_pdm, 0) > 0
      AND i.codigo_pdm::text = p.codigo_pdm)
JOIN public.atas_registro_preco a ON a.id = i.ata_id
JOIN public.v_arp_item_saldo_detalhado s ON s.item_ata_id = i.id
WHERE a.data_vigencia_final >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date
  AND COALESCE(a.status_ata, '') <> 'Cancelada'
  AND s.saldo_disponivel > 0;
REVOKE ALL ON public.v_pca_itens_com_ata FROM PUBLIC, anon;
GRANT SELECT ON public.v_pca_itens_com_ata TO authenticated;
COMMENT ON VIEW public.v_pca_itens_com_ata IS
  'Q8 do PCA: item de DFD com ata vigente da SENASP com saldo, pelo código CATMAT/CATSER (migration 334) ou, no item '
  'de PDM de material, pelo PDM. Lê com as permissões de quem consulta (atas e PCA).';
