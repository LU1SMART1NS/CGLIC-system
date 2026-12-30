-- ==============================================================================
-- MIGRATION 368: PEDIDO À CGLIC APROVADO COM AJUSTE DO ITEM
-- Versão: 20261231000368_pedido_aprovado_com_ajuste.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisão 49.
--
-- aprovar_pedido_com_ajuste: a CGLIC aprova o pedido já trocando o item da demanda pelo certo (item, código, descrição e, se
-- quiser, a finalidade). Quantidade, valor, prazo e área continuam os da unidade. O pedido guarda o que ela pediu, e a resposta e
-- o histórico dizem o que mudou. decidir_pedido_demanda (aprovar como está ou recusar) não muda. Depende da 363.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.aprovar_pedido_com_ajuste(p_pedido UUID, p_item JSONB, p_resposta TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  p public.demandas_pedidos%ROWTYPE; i public.demandas_itens%ROWTYPE; v_demanda UUID;
  v_tipo TEXT := COALESCE(p_item->>'tipo', ''); v_pdm TEXT := btrim(COALESCE(p_item->>'pdm', '')); v_cod TEXT := btrim(COALESCE(p_item->>'codigo', ''));
  v_desc TEXT := btrim(COALESCE(p_item->>'descricao', '')); v_fin TEXT := btrim(COALESCE(p_item->>'finalidade', '')); v_mudou TEXT[] := '{}'; v_texto TEXT;
BEGIN
  IF NOT public.has_permission('pca.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só a CGLIC responde aos pedidos.' USING ERRCODE = '42501';
  END IF;
  -- Trava a demanda antes do pedido, na mesma ordem de quem edita.
  SELECT demanda_id INTO v_demanda FROM public.demandas_pedidos WHERE id = p_pedido;
  PERFORM 1 FROM public.demandas WHERE id = v_demanda FOR UPDATE;
  SELECT * INTO p FROM public.demandas_pedidos WHERE id = p_pedido FOR UPDATE;
  IF p.id IS NULL OR p.situacao <> 'PENDENTE' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O pedido já foi respondido ou cancelado.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO i FROM public.demandas_itens WHERE pedido_id = p.id FOR UPDATE;
  IF i.id IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Este pedido não tem item na demanda para ajustar.' USING ERRCODE = '22023';
  END IF;
  IF v_tipo NOT IN ('Material', 'Serviço') OR v_cod !~ '^\d{3,6}$' OR length(v_pdm) NOT BETWEEN 1 AND 500 OR length(v_desc) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha no catálogo o item e o código certos.' USING ERRCODE = '22023';
  END IF;
  IF length(v_fin) > 500 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A finalidade passa de 500 caracteres.' USING ERRCODE = '22023';
  END IF;
  v_fin := COALESCE(NULLIF(v_fin, ''), i.finalidade);
  IF (v_tipo, v_cod) IS DISTINCT FROM (i.tipo::TEXT, i.codigo::TEXT) THEN
    v_mudou := v_mudou || (left(v_pdm, 200) || ' (código ' || v_cod || ') no lugar de ' || left(i.pdm, 200) || COALESCE(' (código ' || i.codigo || ')', ' (sem código)'));
  END IF;
  IF v_fin <> i.finalidade THEN
    v_mudou := v_mudou || ('finalidade ' || v_fin || ' no lugar de ' || i.finalidade);
  END IF;
  IF cardinality(v_mudou) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Nada mudou no item: aprove sem ajuste.' USING ERRCODE = '22023';
  END IF;
  v_texto := 'Item ajustado pela CGLIC: ' || array_to_string(v_mudou, '; ') || '.';

  -- O aviso da unidade (código fora da indicação) fala do código antigo.
  UPDATE public.demandas_itens
     SET tipo = v_tipo, pdm = v_pdm, codigo = v_cod, descricao = v_desc, finalidade = v_fin,
         aviso = CASE WHEN (v_tipo, v_cod) IS DISTINCT FROM (i.tipo::TEXT, i.codigo::TEXT) THEN NULL ELSE aviso END
   WHERE id = i.id;
  UPDATE public.demandas_pedidos
     SET situacao = 'APROVADO', resposta = concat_ws(' ', v_texto, NULLIF(btrim(p_resposta), '')), decidido_por = auth.uid(), decidido_em = NOW()
   WHERE id = p.id;
  PERFORM public.demandas_registrar(i.demanda_id, 'Pedido ' || p.numero || ' aprovado. ' || v_texto);
END;
$$;
REVOKE ALL ON FUNCTION public.aprovar_pedido_com_ajuste(UUID, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aprovar_pedido_com_ajuste(UUID, JSONB, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
