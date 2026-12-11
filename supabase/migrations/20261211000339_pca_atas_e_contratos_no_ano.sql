-- 339 — PCA, entrega 2b: contratos ao lado das atas na triagem, e atas e contratos vigentes no ano do PCA
-- (docs/pca/plano-do-modulo.md, seções 4 e 7).
--
-- 1) itens_contrato.codigo_item: código CATMAT/CATSER do item do contrato. O Contratos.gov.br, primeira fonte dos
--    itens, não traz o código (catmatseritem_id é a descrição); o Compras.gov.br (dados abertos,
--    2.1_consultarContratosItem_Id) traz em codigoItem. Medição de 11/12/2026: 14 de 15 contratos vigentes sorteados
--    com o código em todos os itens; o outro ainda não estava publicado. A sincronização junta as duas leituras pelo
--    número do item. Os vigentes são relidos a cada 24 horas: a coluna se completa sozinha.
-- 2) gravar_itens_contratos (migration 78) grava o código e, quando a leitura vem sem ele, mantém o já gravado para o
--    mesmo número e tipo de item (a função apaga e regrava os itens do contrato a cada leitura). O resto é igual ao da
--    migration 78, conferido com o banco em 11/12/2026.
-- 3) v_pca_itens_com_ata: a ata conta se estiver vigente em algum dia do ano do PCA (antes: vigente hoje). Decisão de
--    11/12/2026: atas e contratos vigentes no ano do PCA, de qualquer UASG.
-- 4) v_pca_itens_com_contrato: item do PCA com contrato vigente no ano do PCA, pelo tipo + código do item. Só informa
--    (não muda a situação do DFD): muitos DFDs são a nova contratação de um contrato que está acabando.

ALTER TABLE public.itens_contrato
  ADD COLUMN IF NOT EXISTS codigo_item INTEGER;

COMMENT ON COLUMN public.itens_contrato.codigo_item IS
  'Código do item no catálogo (CATMAT para material, CATSER para serviço; o catálogo é a coluna tipo), lido do Compras.gov.br. Nulo enquanto a fonte não publicar.';

CREATE INDEX IF NOT EXISTS ix_itens_contrato_codigo_item
  ON public.itens_contrato (tipo, codigo_item)
  WHERE codigo_item IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2) Gravação dos itens com o código
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gravar_itens_contratos(
  p_uasg VARCHAR(6),
  p_contratos JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_contrato JSONB;
  v_key      TEXT;
  v_itens    JSONB;
  v_fonte    TEXT;
  v_total    INTEGER := 0;
  v_codigos  JSONB;
BEGIN
  IF NOT (public.eh_service_role() OR public.has_role('gestor')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só gestor ou coordenador sincroniza com as fontes oficiais.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sincronizacao_fontes
     WHERE recurso = 'itens_contratos'
       AND uasg = p_uasg
       AND em_andamento_por IS NOT DISTINCT FROM auth.uid()
       AND em_andamento_desde >= NOW() - INTERVAL '10 minutes'
  ) THEN
    RAISE EXCEPTION 'SYNC_NOT_RESERVED: Sincronização dos itens dos contratos da UASG % não reservada por este usuário.', p_uasg
      USING ERRCODE = '55000';
  END IF;

  IF p_contratos IS NULL OR jsonb_typeof(p_contratos) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: p_contratos deve ser um array JSON.'
      USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_contratos) > 100 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: no máximo 100 contratos por chamada.'
      USING ERRCODE = '22023';
  END IF;

  FOR v_contrato IN SELECT valor FROM jsonb_array_elements(p_contratos) AS e(valor) LOOP
    IF jsonb_typeof(v_contrato) <> 'object' THEN CONTINUE; END IF;
    v_key := left(btrim(COALESCE(v_contrato->>'contract_key', '')), 100);
    IF v_key = '' THEN CONTINUE; END IF;

    v_itens := CASE WHEN jsonb_typeof(v_contrato->'itens') = 'array' THEN v_contrato->'itens' ELSE '[]'::jsonb END;
    IF jsonb_array_length(v_itens) > 500 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: no máximo 500 itens por contrato (%).', v_key
        USING ERRCODE = '22023';
    END IF;
    v_fonte := v_contrato->>'fonte';
    IF v_fonte IS NOT NULL AND v_fonte NOT IN ('CONTRATOS_GOV', 'COMPRAS_GOV') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: fonte inválida (%).', v_fonte
        USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(v_itens) > 0 THEN
      IF v_fonte IS NULL THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: contrato % com itens precisa informar a fonte.', v_key
          USING ERRCODE = '22023';
      END IF;

      -- Código já gravado de cada item (número + tipo): a leitura sem código (Contratos.gov.br sem o Compras.gov.br)
      -- não o apaga.
      SELECT COALESCE(jsonb_object_agg(c.numero_item || '|' || COALESCE(c.tipo, ''), c.codigo_item), '{}'::jsonb)
        INTO v_codigos
        FROM public.itens_contrato c
       WHERE c.contract_key = v_key AND c.numero_item IS NOT NULL AND c.codigo_item IS NOT NULL;

      DELETE FROM public.itens_contrato WHERE contract_key = v_key;

      INSERT INTO public.itens_contrato (
        contract_key, posicao, numero_item, descricao, tipo, codigo_item, quantidade, valor_unitario, valor_total, fonte,
        sincronizado_em
      )
      SELECT v_key,
             i.ordem::INTEGER,
             CASE WHEN jsonb_typeof(i.item->'numero_item') = 'number' THEN trunc((i.item->>'numero_item')::NUMERIC)::INTEGER END,
             NULLIF(btrim(i.item->>'descricao'), ''),
             NULLIF(btrim(i.item->>'tipo'), ''),
             COALESCE(
               CASE WHEN jsonb_typeof(i.item->'codigo_item') = 'number' AND (i.item->>'codigo_item')::NUMERIC BETWEEN 1 AND 2147483647
                    THEN trunc((i.item->>'codigo_item')::NUMERIC)::INTEGER END,
               (v_codigos->>(
                 CASE WHEN jsonb_typeof(i.item->'numero_item') = 'number' THEN trunc((i.item->>'numero_item')::NUMERIC)::INTEGER END
                 || '|' || COALESCE(NULLIF(btrim(i.item->>'tipo'), ''), '')))::INTEGER
             ),
             CASE WHEN jsonb_typeof(i.item->'quantidade') = 'number' THEN (i.item->>'quantidade')::NUMERIC END,
             CASE WHEN jsonb_typeof(i.item->'valor_unitario') = 'number' THEN (i.item->>'valor_unitario')::NUMERIC END,
             CASE WHEN jsonb_typeof(i.item->'valor_total') = 'number' THEN (i.item->>'valor_total')::NUMERIC END,
             v_fonte,
             NOW()
        FROM jsonb_array_elements(v_itens) WITH ORDINALITY AS i(item, ordem)
       WHERE jsonb_typeof(i.item) = 'object';

      INSERT INTO public.itens_contrato_leituras AS l (contract_key, lido_em, total_itens, fonte)
      VALUES (v_key, NOW(), (SELECT count(*) FROM public.itens_contrato WHERE contract_key = v_key), v_fonte)
      ON CONFLICT (contract_key) DO UPDATE
        SET lido_em = EXCLUDED.lido_em, total_itens = EXCLUDED.total_itens, fonte = EXCLUDED.fonte;
      v_total := v_total + 1;

    ELSIF NOT EXISTS (SELECT 1 FROM public.itens_contrato WHERE contract_key = v_key) THEN
      INSERT INTO public.itens_contrato_leituras AS l (contract_key, lido_em, total_itens, fonte)
      VALUES (v_key, NOW(), 0, NULL)
      ON CONFLICT (contract_key) DO UPDATE
        SET lido_em = EXCLUDED.lido_em, total_itens = 0, fonte = NULL;
      v_total := v_total + 1;
    END IF;
  END LOOP;

  RETURN v_total;
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_itens_contratos(VARCHAR, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gravar_itens_contratos(VARCHAR, JSONB) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3) Atas vigentes no ano do PCA (Q8)
-- ------------------------------------------------------------------------------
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
WHERE a.data_vigencia_final >= make_date(p.ano_pca, 1, 1)
  AND (a.data_vigencia_inicial IS NULL OR a.data_vigencia_inicial <= make_date(p.ano_pca, 12, 31))
  AND COALESCE(a.status_ata, '') <> 'Cancelada'
  AND s.saldo_disponivel > 0;
REVOKE ALL ON public.v_pca_itens_com_ata FROM PUBLIC, anon;
GRANT SELECT ON public.v_pca_itens_com_ata TO authenticated;
COMMENT ON VIEW public.v_pca_itens_com_ata IS
  'Q8 do PCA: item de DFD com ata da SENASP (qualquer UASG) vigente em algum dia do ano do PCA e com saldo, pelo '
  'código CATMAT/CATSER (migration 334) ou, no item de PDM de material, pelo PDM (item parecido). Migration 339.';

-- ------------------------------------------------------------------------------
-- 4) Contratos vigentes no ano do PCA
-- ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_pca_itens_com_contrato
WITH (security_invoker = true) AS
SELECT
  p.uasg, p.ano_pca, p.numero_dfd, p.classificacao, p.numero_item,
  c.contract_key, c.uasg AS uasg_contrato,
  c.numero AS numero_contrato,
  NULLIF(c.registro->>'fornecedorNome', '') AS fornecedor,
  ic.numero_item AS numero_item_contrato, ic.descricao AS descricao_item_contrato,
  c.data_vigencia_fim
FROM public.pca_itens p
JOIN public.itens_contrato ic
  ON ic.codigo_item::text = p.codigo_item
 AND ic.tipo = CASE p.classificacao WHEN 'MATERIAL' THEN 'Material' ELSE 'Serviço' END
JOIN public.contratos_oficiais c ON c.contract_key = ic.contract_key
WHERE p.nivel = 'ITEM'
  AND ic.codigo_item IS NOT NULL
  AND c.data_vigencia_fim >= make_date(p.ano_pca, 1, 1)
  AND (NULLIF(c.registro->>'dataVigenciaInicio', '') IS NULL
       OR left(c.registro->>'dataVigenciaInicio', 10) <= to_char(make_date(p.ano_pca, 12, 31), 'YYYY-MM-DD'));
REVOKE ALL ON public.v_pca_itens_com_contrato FROM PUBLIC, anon;
GRANT SELECT ON public.v_pca_itens_com_contrato TO authenticated;
COMMENT ON VIEW public.v_pca_itens_com_contrato IS
  'Item de DFD do PCA com contrato (qualquer UASG) vigente em algum dia do ano do PCA, pelo tipo + código CATMAT/CATSER '
  '(itens_contrato.codigo_item). Só informa: não muda a situação do DFD. Migration 339.';
