-- ==============================================================================
-- MIGRATION 345: EMENDAS PARLAMENTARES — O EMPENHO SE REGISTRA POR ATA, COM A CONFERÊNCIA DA NOTA
-- Versão: 20261214000345_emendas_empenho_por_ata.sql
--
-- Protótipo aprovado em 14/12/2026 (entrega 2 do estudo "preço do empenhado no retificador"). Medição de 10/12/2026:
-- nenhuma nota mistura atas, 395 de 399 atas têm uma nota só e 78 de 91 pedidos têm mais de uma ata, com as notas
-- chegando em dias diferentes (mediana de 4 dias, máximo de 209). Até aqui o empenho era registrado no pedido inteiro,
-- com uma data e vários SEI soltos.
--
-- 1) emenda_pedido_linhas: o registro do empenho fica em cada item, como o envio à CCGA (migration 248). O SEI da nota
--    vai em empenho_documento_sei (a coluna que a carga das planilhas já usava e que a anulação já limpa) e ganha a
--    data, a justificativa da diferença com o pedido, "registrada antes de o Portal trazer a nota" e quem registrou.
--    Item novo de um "empenhar de novo" (migration 337) nasce sem registro e volta a pedir o empenho da ata. Quando o
--    SEI do item é apagado (anulação), um gatilho apaga o resto do registro.
-- 2) v_emenda_linha_quantidade_nota: a quantidade do item na nota ligada à linha (empenho_itens_siafi), para conferir
--    com o pedido. O preço já vem de v_emenda_linha_preco_nota (migration 337).
-- 3) registrar_empenho_das_atas(pedido, versão, atas): cada ata com o SEI da sua nota (uma nota, um documento), a data,
--    a nota quando já lida e a justificativa quando há diferença. Marca os itens ativos da ata ainda sem registro,
--    grava o documento da etapa EMPENHO com o número da nota (a ligação das notas pelo SEI, migration 177, passa a
--    usá-lo) e, na primeira ata, leva o pedido de "Enviado à CGOFI" a "Empenhado" (D4: empenho parcial).
-- 4) desfazer_empenho_da_ata(pedido, versão, ata): corrige um registro errado. Tira o registro dos itens da ata e o SEI
--    do pedido; sem nenhum item registrado e sem nota ligada, o pedido volta a "Enviado à CGOFI".
-- 5) emenda_pedido_movimentos ganha EMPENHO_ATA e EMPENHO_DESFEITO, para o histórico.
-- ==============================================================================

-- 1) Registro do empenho no item ----------------------------------------------------------------------------------------
ALTER TABLE public.emenda_pedido_linhas
  ADD COLUMN IF NOT EXISTS empenho_em             DATE,
  ADD COLUMN IF NOT EXISTS empenho_justificativa  TEXT,
  ADD COLUMN IF NOT EXISTS empenho_sem_nota_lida  BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS empenho_por_nome       VARCHAR(200);
COMMENT ON COLUMN public.emenda_pedido_linhas.empenho_em IS
  'Dia do empenho registrado pela CAEP na ata deste item (migration 345); o SEI da nota fica em empenho_documento_sei.';
COMMENT ON COLUMN public.emenda_pedido_linhas.empenho_justificativa IS
  'Por que a nota difere do pedido em quantidade ou preço, informado ao registrar o empenho da ata (migration 345).';
COMMENT ON COLUMN public.emenda_pedido_linhas.empenho_sem_nota_lida IS
  'O empenho da ata foi registrado antes de o Portal trazer a nota: a conferência fica para quando ela chegar (migration 345).';
COMMENT ON COLUMN public.emenda_pedido_linhas.empenho_por_nome IS 'Quem registrou o empenho da ata deste item (migration 345).';

CREATE OR REPLACE FUNCTION public.emendas_limpar_registro_do_empenho()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.empenho_documento_sei IS NULL THEN
    NEW.empenho_em := NULL;
    NEW.empenho_justificativa := NULL;
    NEW.empenho_sem_nota_lida := FALSE;
    NEW.empenho_por_nome := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.emendas_limpar_registro_do_empenho() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_emendas_limpar_registro_do_empenho ON public.emenda_pedido_linhas;
CREATE TRIGGER trg_emendas_limpar_registro_do_empenho
  BEFORE UPDATE OF empenho_documento_sei ON public.emenda_pedido_linhas
  FOR EACH ROW WHEN (OLD.empenho_documento_sei IS NOT NULL AND NEW.empenho_documento_sei IS NULL)
  EXECUTE FUNCTION public.emendas_limpar_registro_do_empenho();

-- 2) Quantidade do item na nota -----------------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_emenda_linha_quantidade_nota
WITH (security_invoker = true) AS
SELECT n.linha_id, l.pedido_id, n.nota, sum(s.quantidade)::NUMERIC(18, 4) AS quantidade
  FROM public.emenda_linha_notas n
  JOIN public.emenda_pedido_linhas l ON l.id = n.linha_id AND l.tipo = 'ITEM' AND NOT l.cancelada
  JOIN public.empenho_itens_siafi s
    ON s.empenho_id = n.empenho_id
   AND s.numero_item = NULLIF(substring(l.item_key FROM '-(\d+)$'), '')::INTEGER
 WHERE n.empenho_id IS NOT NULL
 GROUP BY n.linha_id, l.pedido_id, n.nota;
COMMENT ON VIEW public.v_emenda_linha_quantidade_nota IS
  'Quantidade do item na nota de empenho ligada à linha do pedido de emenda (migration 345): a líquida do Portal (inclusão, reforço e anulação).';
REVOKE ALL ON public.v_emenda_linha_quantidade_nota FROM PUBLIC, anon;
GRANT SELECT ON public.v_emenda_linha_quantidade_nota TO authenticated;

-- 5) Histórico --------------------------------------------------------------------------------------------------------
ALTER TABLE public.emenda_pedido_movimentos DROP CONSTRAINT IF EXISTS emenda_pedido_movimentos_acao;
ALTER TABLE public.emenda_pedido_movimentos ADD CONSTRAINT emenda_pedido_movimentos_acao
  CHECK (acao IN ('ENVIO_CCGA', 'DEVOLUCAO_CCGA', 'DESFEITO_CCGA', 'VOLTOU_ETAPA', 'RETIFICADOR', 'EMPENHO_ATA', 'EMPENHO_DESFEITO'));

-- 3) Registrar o empenho de uma ou mais atas ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_empenho_das_atas(p_id UUID, p_versao INTEGER, p_atas JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_p        RECORD;
  v_nome     TEXT;
  v_hoje     DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_a        JSONB;
  v_ata      TEXT;
  v_sei      TEXT;
  v_nota     TEXT;
  v_data     DATE;
  v_just     TEXT;
  v_semnota  BOOLEAN;
  v_linhas   UUID[];
  v_n        INTEGER;
  v_seis     TEXT[] := '{}';
  v_primeira DATE;
  v_versao   INTEGER;
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador registram o empenho.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_p FROM public.emenda_pedidos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pedido não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_versao IS DISTINCT FROM v_p.versao THEN
    RAISE EXCEPTION 'CONFLITO: Outra pessoa alterou este pedido. Recarregue e refaça a alteração.' USING ERRCODE = '40001';
  END IF;
  IF v_p.etapa NOT IN ('CGOFI', 'EMPENHADO', 'CONTRATACAO') THEN
    RAISE EXCEPTION 'ETAPA_INVALIDA: O empenho vem depois do envio à CGOFI.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_atas) <> 'array' OR jsonb_array_length(p_atas) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: escolha pelo menos uma ata.' USING ERRCODE = '22023';
  END IF;
  v_nome := left(public.nome_do_usuario_logado(), 200);

  FOR v_a IN SELECT * FROM jsonb_array_elements(p_atas) LOOP
    v_ata := v_a->>'ata_key';
    v_sei := regexp_replace(COALESCE(v_a->>'documento_sei', ''), '\D', '', 'g');
    v_nota := NULLIF(upper(trim(COALESCE(v_a->>'nota_empenho', ''))), '');
    v_data := NULLIF(v_a->>'data', '')::DATE;
    v_just := NULLIF(trim(COALESCE(v_a->>'justificativa', '')), '');
    v_semnota := COALESCE((v_a->>'sem_nota_lida')::BOOLEAN, FALSE);
    IF v_ata IS NULL OR v_ata !~ '^[^-]+-[0-9]+$' THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: ata inválida.' USING ERRCODE = '22023';
    END IF;
    IF v_sei !~ '^[0-9]{7,10}$' THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: o SEI da nota da ata % tem de ter 7 a 10 dígitos.', split_part(v_ata, '-', 1) USING ERRCODE = '22023';
    END IF;
    IF v_nota IS NOT NULL AND v_nota !~ '^[0-9]{4}NE[0-9]{6}$' THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: nota de empenho inválida: %.', v_nota USING ERRCODE = '22023';
    END IF;
    IF v_data IS NULL OR v_data > v_hoje THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: informe a data do empenho da ata % (não pode ser futura).', split_part(v_ata, '-', 1) USING ERRCODE = '22023';
    END IF;
    -- Um SEI é o documento de uma nota só: não serve para duas atas do pedido.
    IF EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l
                WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_documento_sei = v_sei AND l.empenho_em IS NOT NULL
                  AND public.emendas_ata_da_linha(l.item_key) <> v_ata) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: o SEI % já está no empenho de outra ata deste pedido (cada nota tem o seu documento).', v_sei USING ERRCODE = '22023';
    END IF;

    UPDATE public.emenda_pedido_linhas l
       SET empenho_documento_sei = v_sei, empenho_em = v_data, empenho_justificativa = left(v_just, 1000),
           empenho_sem_nota_lida = v_semnota, empenho_por_nome = v_nome
     WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.tipo = 'ITEM' AND l.empenho_documento_sei IS NULL
       AND public.emendas_ata_da_linha(l.item_key) = v_ata;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: a ata % não tem item à espera do registro do empenho.', split_part(v_ata, '-', 1) USING ERRCODE = '22023';
    END IF;
    SELECT array_agg(l.id) INTO v_linhas FROM public.emenda_pedido_linhas l
     WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_documento_sei = v_sei AND l.empenho_em = v_data
       AND public.emendas_ata_da_linha(l.item_key) = v_ata;

    -- O documento da nota (etapa EMPENHO), com o número da nota quando já lida.
    INSERT INTO public.emenda_pedido_documentos_sei (pedido_id, etapa, documento_sei, data_documento, nota_empenho, origem)
    VALUES (p_id, 'EMPENHO', v_sei, v_data, v_nota, 'SISTEMA')
    ON CONFLICT (pedido_id, etapa, documento_sei) DO UPDATE
       SET nota_empenho = COALESCE(emenda_pedido_documentos_sei.nota_empenho, EXCLUDED.nota_empenho),
           data_documento = COALESCE(emenda_pedido_documentos_sei.data_documento, EXCLUDED.data_documento);

    INSERT INTO public.emenda_pedido_movimentos (pedido_id, acao, ata_key, linha_ids, etapa_de, documento_sei, explicacao, data, criado_por, criado_por_nome)
    VALUES (p_id, 'EMPENHO_ATA', v_ata, v_linhas, v_p.etapa, v_sei,
            concat_ws(' · ', CASE WHEN v_nota IS NOT NULL THEN 'Nota ' || v_nota END,
                      CASE WHEN v_semnota THEN 'registrada antes de o Portal trazer a nota' END,
                      CASE WHEN v_just IS NOT NULL THEN 'Diferença: ' || left(v_just, 900) END),
            v_data, auth.uid(), v_nome);
    v_seis := v_seis || v_sei;
    v_primeira := LEAST(COALESCE(v_primeira, v_data), v_data);
  END LOOP;

  -- D4: a primeira ata registrada leva o pedido a "Empenhado"; as outras só acrescentam o SEI.
  IF v_p.etapa = 'CGOFI' THEN
    UPDATE public.emenda_pedidos
       SET etapa = 'EMPENHADO', empenhado_em = v_primeira,
           empenhado_documentos_sei = ARRAY(SELECT DISTINCT n FROM unnest(v_seis) n ORDER BY n)
     WHERE id = p_id;
  ELSE
    UPDATE public.emenda_pedidos
       SET empenhado_documentos_sei = ARRAY(SELECT DISTINCT n FROM unnest(COALESCE(empenhado_documentos_sei, '{}') || v_seis) n ORDER BY n),
           empenhado_em = LEAST(COALESCE(empenhado_em, v_primeira), v_primeira)
     WHERE id = p_id;
  END IF;

  UPDATE public.emenda_pedidos SET versao = versao + 1, atualizado_por = auth.uid(), atualizado_por_nome = v_nome, atualizado_em = NOW()
   WHERE id = p_id RETURNING versao INTO v_versao;
  RETURN jsonb_build_object('id', p_id, 'versao', v_versao);
END;
$$;
REVOKE ALL ON FUNCTION public.registrar_empenho_das_atas(UUID, INTEGER, JSONB) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.registrar_empenho_das_atas(UUID, INTEGER, JSONB) TO authenticated;

-- 4) Desfazer o registro de uma ata ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.desfazer_empenho_da_ata(p_id UUID, p_versao INTEGER, p_ata TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_p      RECORD;
  v_nome   TEXT;
  v_hoje   DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_linhas UUID[];
  v_seis   TEXT[];
  v_volta  BOOLEAN := FALSE;
  v_versao INTEGER;
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador registram o empenho.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_p FROM public.emenda_pedidos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pedido não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_versao IS DISTINCT FROM v_p.versao THEN
    RAISE EXCEPTION 'CONFLITO: Outra pessoa alterou este pedido. Recarregue e refaça a alteração.' USING ERRCODE = '40001';
  END IF;
  v_nome := left(public.nome_do_usuario_logado(), 200);

  SELECT array_agg(l.id), array_agg(DISTINCT l.empenho_documento_sei) INTO v_linhas, v_seis
    FROM public.emenda_pedido_linhas l
   WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_em IS NOT NULL AND public.emendas_ata_da_linha(l.item_key) = p_ata;
  IF v_linhas IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a ata não tem empenho registrado nesta tela.' USING ERRCODE = '22023';
  END IF;
  -- O envio à CCGA vem depois do empenho: item já enviado não perde o registro.
  IF EXISTS (SELECT 1 FROM public.emenda_pedido_linhas WHERE id = ANY (v_linhas) AND ccga_situacao IS NOT NULL) THEN
    RAISE EXCEPTION 'ETAPA_INVALIDA: itens desta ata já foram à CCGA: desfaça o envio antes.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.emenda_pedido_linhas SET empenho_documento_sei = NULL WHERE id = ANY (v_linhas);

  -- O SEI sai do pedido quando nenhum outro item o usa; o documento gravado por esta tela também.
  UPDATE public.emenda_pedidos p
     SET empenhado_documentos_sei = ARRAY(
           SELECT n FROM unnest(COALESCE(p.empenhado_documentos_sei, '{}')) n
            WHERE n <> ALL (v_seis)
               OR EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_documento_sei = n))
   WHERE p.id = p_id;
  DELETE FROM public.emenda_pedido_documentos_sei d
   WHERE d.pedido_id = p_id AND d.etapa = 'EMPENHO' AND d.origem = 'SISTEMA' AND d.documento_sei = ANY (v_seis)
     AND NOT EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_documento_sei = d.documento_sei)
     AND NOT (d.documento_sei = ANY (COALESCE((SELECT empenhado_documentos_sei FROM public.emenda_pedidos WHERE id = p_id), '{}')));

  -- Sem nenhum item registrado, sem SEI do empenho e sem nota ligada, o pedido volta a "Enviado à CGOFI".
  IF v_p.etapa = 'EMPENHADO' AND NOT v_p.empenhado_pela_fonte
     AND COALESCE(array_length((SELECT empenhado_documentos_sei FROM public.emenda_pedidos WHERE id = p_id), 1), 0) = 0
     AND NOT EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_documento_sei IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.emenda_linha_notas n JOIN public.emenda_pedido_linhas l ON l.id = n.linha_id
                      WHERE l.pedido_id = p_id AND NOT l.cancelada AND n.nota IS NOT NULL) THEN
    UPDATE public.emenda_pedidos SET etapa = 'CGOFI', empenhado_em = NULL, empenhado_documentos_sei = NULL WHERE id = p_id;
    v_volta := TRUE;
  END IF;

  INSERT INTO public.emenda_pedido_movimentos (pedido_id, acao, ata_key, linha_ids, etapa_de, etapa_para, documento_sei, data, criado_por, criado_por_nome)
  VALUES (p_id, 'EMPENHO_DESFEITO', p_ata, v_linhas, v_p.etapa, CASE WHEN v_volta THEN 'CGOFI' END, v_seis[1], v_hoje, auth.uid(), v_nome);

  UPDATE public.emenda_pedidos SET versao = versao + 1, atualizado_por = auth.uid(), atualizado_por_nome = v_nome, atualizado_em = NOW()
   WHERE id = p_id RETURNING versao INTO v_versao;
  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'voltou_para_cgofi', v_volta);
END;
$$;
REVOKE ALL ON FUNCTION public.desfazer_empenho_da_ata(UUID, INTEGER, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_empenho_da_ata(UUID, INTEGER, TEXT) TO authenticated;
