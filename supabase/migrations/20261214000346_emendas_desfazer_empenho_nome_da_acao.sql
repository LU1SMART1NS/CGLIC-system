-- ==============================================================================
-- MIGRATION 346: EMENDAS — CORREÇÃO DO "DESFAZER" DO EMPENHO POR ATA (migration 345)
-- Versão: 20261214000346_emendas_desfazer_empenho_nome_da_acao.sql
--
-- O ensaio da migration 345 já aplicada, como usuário logado, mostrou que desfazer_empenho_da_ata gravava a ação
-- 'EMPENHO_DESFEITO' (16 letras) no histórico, cuja coluna acao tem 14: o Desfazer falharia sempre. Nenhum registro foi
-- gravado em produção com a ação errada. A ação passa a 'DESFEZ_EMPENHO' (14).
-- O mesmo ensaio mostrou que o pedido que estava em "Enviado à CGOFI" com parte dos itens já com nota ligada não voltava
-- para lá ao desfazer o único registro: a volta deixa de exigir "nenhuma nota ligada" (o avanço pela fonte, migration
-- 230, leva o pedido a "Empenhado" quando todos os itens têm nota). O resto da função é igual ao da 345.
-- ==============================================================================

ALTER TABLE public.emenda_pedido_movimentos DROP CONSTRAINT IF EXISTS emenda_pedido_movimentos_acao;
ALTER TABLE public.emenda_pedido_movimentos ADD CONSTRAINT emenda_pedido_movimentos_acao
  CHECK (acao IN ('ENVIO_CCGA', 'DEVOLUCAO_CCGA', 'DESFEITO_CCGA', 'VOLTOU_ETAPA', 'RETIFICADOR', 'EMPENHO_ATA', 'DESFEZ_EMPENHO'));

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

  -- Sem nenhum item registrado e sem SEI do empenho, o pedido volta a "Enviado à CGOFI". Nota já ligada não segura o
  -- pedido em "Empenhado": com todas as notas, o avanço pela fonte (migration 230) o leva de novo.
  IF v_p.etapa = 'EMPENHADO' AND NOT v_p.empenhado_pela_fonte
     AND COALESCE(array_length((SELECT empenhado_documentos_sei FROM public.emenda_pedidos WHERE id = p_id), 1), 0) = 0
     AND NOT EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l WHERE l.pedido_id = p_id AND NOT l.cancelada AND l.empenho_documento_sei IS NOT NULL) THEN
    UPDATE public.emenda_pedidos SET etapa = 'CGOFI', empenhado_em = NULL, empenhado_documentos_sei = NULL WHERE id = p_id;
    v_volta := TRUE;
  END IF;

  INSERT INTO public.emenda_pedido_movimentos (pedido_id, acao, ata_key, linha_ids, etapa_de, etapa_para, documento_sei, data, criado_por, criado_por_nome)
  VALUES (p_id, 'DESFEZ_EMPENHO', p_ata, v_linhas, v_p.etapa, CASE WHEN v_volta THEN 'CGOFI' END, v_seis[1], v_hoje, auth.uid(), v_nome);

  UPDATE public.emenda_pedidos SET versao = versao + 1, atualizado_por = auth.uid(), atualizado_por_nome = v_nome, atualizado_em = NOW()
   WHERE id = p_id RETURNING versao INTO v_versao;
  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'voltou_para_cgofi', v_volta);
END;
$$;
REVOKE ALL ON FUNCTION public.desfazer_empenho_da_ata(UUID, INTEGER, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_empenho_da_ata(UUID, INTEGER, TEXT) TO authenticated;
