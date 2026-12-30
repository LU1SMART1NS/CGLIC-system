-- ==============================================================================
-- MIGRATION 369: FINALIDADE CADASTRADA AO APROVAR O PEDIDO
-- Versão: 20261231000369_finalidade_no_pedido.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisão 50.
--
-- aprovar_pedido_com_ajuste (368) ganha p_tabela, para a CGLIC aprovar já orientando o item: {"nova", "uso", "confirmar"}.
--   - nova: cria a finalidade com o nome que está em p_item.finalidade; sem ela, usa a que já existe com esse nome;
--   - inclui nela o item e a área do pedido; confirmar faz a finalidade valer para as unidades na hora. Sem confirmar, ela
--     fica "a revisar", como em qualquer mudança dos itens na aba Finalidades (364).
-- Sem p_tabela, nada muda: quem chama com três parâmetros continua funcionando. Depende da 364 e da 368.
-- ==============================================================================

DROP FUNCTION IF EXISTS public.aprovar_pedido_com_ajuste(UUID, JSONB, TEXT);

CREATE OR REPLACE FUNCTION public.aprovar_pedido_com_ajuste(p_pedido UUID, p_item JSONB, p_resposta TEXT DEFAULT NULL, p_tabela JSONB DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  p public.demandas_pedidos%ROWTYPE; i public.demandas_itens%ROWTYPE; v_demanda UUID;
  v_tipo TEXT := COALESCE(p_item->>'tipo', ''); v_pdm TEXT := btrim(COALESCE(p_item->>'pdm', '')); v_cod TEXT := btrim(COALESCE(p_item->>'codigo', ''));
  v_desc TEXT := btrim(COALESCE(p_item->>'descricao', '')); v_fin TEXT := btrim(COALESCE(p_item->>'finalidade', '')); v_mudou TEXT[] := '{}'; v_texto TEXT := '';
  v_na_tabela BOOLEAN := COALESCE(jsonb_typeof(p_tabela) = 'object', FALSE); v_nova BOOLEAN; v_confirmar BOOLEAN; v_fin_id UUID; v_item_id UUID; v_area_id UUID;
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
  -- "Outra: ..." é como a unidade escreve a que não está na tabela: oficializar o mesmo nome não é troca.
  IF v_fin <> regexp_replace(i.finalidade, '^Outra:\s*', '') AND v_fin <> i.finalidade THEN
    v_mudou := v_mudou || ('finalidade ' || v_fin || ' no lugar de ' || regexp_replace(i.finalidade, '^Outra:\s*', ''));
  END IF;
  IF cardinality(v_mudou) = 0 AND NOT v_na_tabela AND v_fin = i.finalidade THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Nada mudou no item: aprove sem ajuste.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_mudou) > 0 THEN v_texto := 'Item ajustado pela CGLIC: ' || array_to_string(v_mudou, '; ') || '.'; END IF;

  IF v_na_tabela THEN
    v_nova := COALESCE((p_tabela->>'nova')::BOOLEAN, FALSE);
    v_confirmar := COALESCE((p_tabela->>'confirmar')::BOOLEAN, FALSE);
    SELECT id INTO v_area_id FROM public.demandas_instituicoes WHERE lower(btrim(nome)) = lower(btrim(i.area));
    IF v_area_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A área % não está mais cadastrada na aba Finalidades.', i.area USING ERRCODE = '22023';
    END IF;
    IF v_nova THEN
      IF length(v_fin) > 200 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O nome da finalidade tem até 200 letras.' USING ERRCODE = '22023'; END IF;
      v_fin_id := public.salvar_finalidade(NULL, v_fin, left(btrim(COALESCE(p_tabela->>'uso', '')), 300));
    ELSE
      SELECT id INTO v_fin_id FROM public.demandas_finalidades WHERE lower(btrim(nome)) = lower(v_fin);
      IF v_fin_id IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: A finalidade % não existe mais na tabela.', v_fin USING ERRCODE = '22023'; END IF;
    END IF;
    PERFORM public.finalidade_mudou(v_fin_id);
    SELECT c.id INTO v_item_id FROM public.demandas_catalogo c JOIN public.demandas_finalidades_itens fi ON fi.item_id = c.id AND fi.finalidade_id = v_fin_id
     WHERE c.tipo = v_tipo AND c.codigo = v_cod;
    IF v_item_id IS NULL THEN
      v_item_id := public.incluir_item_finalidade(v_fin_id, jsonb_build_object('tipo', v_tipo, 'codigo', v_cod, 'pdm', v_pdm, 'descricao', v_desc, 'codigoPdm', p_item->'codigoPdm'));
    ELSE
      UPDATE public.demandas_finalidades_itens SET papel = 'Indicado' WHERE finalidade_id = v_fin_id AND item_id = v_item_id AND papel = 'Código em avaliação';
    END IF;
    PERFORM public.mudar_itens_finalidade(v_fin_id, ARRAY[v_item_id], NULL, v_area_id, TRUE);
    IF v_confirmar THEN PERFORM public.confirmar_finalidade(v_fin_id, TRUE); END IF;
    v_texto := concat_ws(' ', NULLIF(v_texto, ''), 'Item incluído na tabela, na finalidade ' || v_fin || '.');
  END IF;

  IF v_texto = '' THEN v_texto := 'Finalidade ' || v_fin || ' confirmada.'; END IF;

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
REVOKE ALL ON FUNCTION public.aprovar_pedido_com_ajuste(UUID, JSONB, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aprovar_pedido_com_ajuste(UUID, JSONB, TEXT, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
