-- ==============================================================================
-- MIGRATION 370: EDITAR O ITEM DA DEMANDA POR INTEIRO
-- Versão: 20261231000370_editar_item_da_demanda.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisões 51 e 52.
--
--   1) demandas_itens.valor_complementos: a parte dos complementos dentro de valor_unitario, que continua sendo o total por
--      unidade. Nos itens de antes fica 0: o valor inteiro aparece no campo unitário;
--   2) editar_item_demanda: a unidade troca item, código, área, finalidade e complementos sem remover e incluir de novo.
--      Trocar o que identifica o item cancela o pedido pendente dele e, se ainda for preciso, cria outro; mudar só quantidade,
--      valor, prazo ou prioridade mantém o pedido. O item em DFD continua travado (367);
--   3) incluir_item_demanda e demandas_da_coleta: iguais às da 363 e da 367, com o valor dos complementos e o item do catálogo
--      que está no pedido.
-- alterar_item_demanda (363) continua, para as telas que estiverem abertas durante a publicação. Depende da 363 e da 367.
-- ==============================================================================

ALTER TABLE public.demandas_itens ADD COLUMN IF NOT EXISTS valor_complementos NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_complementos >= 0);
COMMENT ON COLUMN public.demandas_itens.valor_complementos IS 'Parte dos complementos dentro de valor_unitario (migration 370).';

CREATE OR REPLACE FUNCTION public.incluir_item_demanda(p_demanda UUID, p_item JSONB, p_pedido JSONB DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_pedido UUID; v_id UUID; v_codigo TEXT := NULLIF(btrim(COALESCE(p_item->>'codigo', '')), ''); v_qtd TEXT := COALESCE(p_item->>'quantidade', '');
  v_compl NUMERIC := COALESCE((p_item->>'valorComplementos')::NUMERIC, 0);
BEGIN
  d := public.demandas_para_editar(p_demanda);
  IF v_codigo IS NULL AND COALESCE(p_pedido->>'tipo', '') NOT IN ('Código no catálogo', 'Classificar item') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Item sem código precisa de um pedido à CGLIC.' USING ERRCODE = '22023';
  END IF;
  IF v_qtd !~ '^\d{1,9}$' OR v_qtd::INTEGER < 1 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade (número inteiro).' USING ERRCODE = '22023';
  END IF;
  IF v_compl < 0 OR v_compl > COALESCE((p_item->>'valorUnitario')::NUMERIC, 0) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O valor não pode ser negativo.' USING ERRCODE = '22023';
  END IF;
  IF p_pedido IS NOT NULL AND jsonb_typeof(p_pedido) = 'object' THEN
    v_pedido := public.demandas_novo_pedido(d, p_pedido, TRUE);
  END IF;
  INSERT INTO public.demandas_itens (demanda_id, tipo, pdm, area, finalidade, codigo, descricao, quantidade, valor_unitario, mes, prioridade, motivo_prioridade, adaptacoes, aviso, pedido_id, valor_complementos)
  VALUES (d.id, COALESCE(p_item->>'tipo', 'Material'), btrim(p_item->>'pdm'), btrim(p_item->>'area'), btrim(p_item->>'finalidade'), v_codigo, btrim(p_item->>'descricao'),
          v_qtd::INTEGER, COALESCE((p_item->>'valorUnitario')::NUMERIC, 0), p_item->>'mes', COALESCE(p_item->>'prioridade', 'Média'),
          CASE WHEN p_item->>'prioridade' = 'Alta' THEN NULLIF(btrim(p_item->>'motivoPrioridade'), '') END,
          ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_item->'adaptacoes', '[]'::JSONB))), NULLIF(btrim(p_item->>'aviso'), ''), v_pedido, v_compl)
  RETURNING id INTO v_id;
  PERFORM public.demandas_registrar(d.id, 'Incluiu o item ' || left(btrim(p_item->>'pdm'), 200));
  RETURN v_id;
END;
$$;

-- p_item: o item como fica, igual ao de incluir_item_demanda, mais "antes" {tipo, pdm, codigo, area, finalidade}: como a tela o
-- abriu. Se a CGLIC ou uma colega o trocou nesse meio tempo, a gravação é recusada. p_pedido só vale quando há troca.
CREATE OR REPLACE FUNCTION public.editar_item_demanda(p_item_id UUID, p_item JSONB, p_pedido JSONB DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  d public.demandas%ROWTYPE; i public.demandas_itens%ROWTYPE; v_demanda UUID; v_antes JSONB := p_item->'antes'; v_pedido UUID; v_cancelado TEXT; v_identidade BOOLEAN; v_troca BOOLEAN;
  v_tipo TEXT := COALESCE(p_item->>'tipo', 'Material'); v_pdm TEXT := btrim(COALESCE(p_item->>'pdm', '')); v_codigo TEXT := NULLIF(btrim(COALESCE(p_item->>'codigo', '')), '');
  v_area TEXT := btrim(COALESCE(p_item->>'area', '')); v_fin TEXT := btrim(COALESCE(p_item->>'finalidade', '')); v_aviso TEXT := NULLIF(btrim(COALESCE(p_item->>'aviso', '')), '');
  v_qtd TEXT := COALESCE(p_item->>'quantidade', ''); v_valor NUMERIC := COALESCE((p_item->>'valorUnitario')::NUMERIC, 0); v_compl NUMERIC := COALESCE((p_item->>'valorComplementos')::NUMERIC, 0);
  v_prioridade TEXT := COALESCE(p_item->>'prioridade', 'Média'); v_motivo TEXT := NULLIF(btrim(COALESCE(p_item->>'motivoPrioridade', '')), ''); v_evento TEXT;
BEGIN
  SELECT demanda_id INTO v_demanda FROM public.demandas_itens WHERE id = p_item_id;
  IF v_demanda IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item já foi removido por outra pessoa.' USING ERRCODE = '22023'; END IF;
  d := public.demandas_para_editar(v_demanda);
  SELECT * INTO i FROM public.demandas_itens WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item já foi removido por outra pessoa.' USING ERRCODE = '22023'; END IF;
  IF (v_antes->>'tipo', v_antes->>'pdm', COALESCE(v_antes->>'codigo', ''), v_antes->>'area', v_antes->>'finalidade')
     IS DISTINCT FROM (i.tipo::TEXT, i.pdm, COALESCE(i.codigo, '')::TEXT, i.area, i.finalidade) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O item mudou enquanto você editava. Feche esta janela e abra o item de novo.' USING ERRCODE = '22023';
  END IF;
  IF v_qtd !~ '^\d{1,9}$' OR v_qtd::INTEGER < 1 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade (número inteiro).' USING ERRCODE = '22023'; END IF;
  IF v_valor < 0 OR v_compl < 0 OR v_compl > v_valor THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O valor não pode ser negativo.' USING ERRCODE = '22023'; END IF;
  IF v_prioridade = 'Alta' AND v_motivo IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Explique por que a prioridade é alta.' USING ERRCODE = '22023'; END IF;

  -- Com código, ele identifica o item; o nome pode vir escrito de outro jeito da tabela da CGLIC.
  v_identidade := (v_tipo, v_codigo) IS DISTINCT FROM (i.tipo::TEXT, i.codigo::TEXT) OR (v_codigo IS NULL AND v_pdm <> i.pdm);
  v_troca := v_identidade OR (v_area, v_fin) IS DISTINCT FROM (i.area, i.finalidade) OR v_aviso IS DISTINCT FROM i.aviso;
  IF v_troca THEN
    IF '' IN (v_pdm, v_area, v_fin) THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha o item, a área e a finalidade.' USING ERRCODE = '22023'; END IF;
    IF v_codigo IS NULL AND COALESCE(p_pedido->>'tipo', '') NOT IN ('Código no catálogo', 'Classificar item') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Item sem código precisa de um pedido à CGLIC.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.demandas_pedidos SET situacao = 'CANCELADO' WHERE id = i.pedido_id AND situacao = 'PENDENTE' RETURNING numero INTO v_cancelado;
    IF jsonb_typeof(p_pedido) = 'object' THEN v_pedido := public.demandas_novo_pedido(d, p_pedido, TRUE); END IF;
  ELSE
    v_pedido := i.pedido_id;
    -- O pedido pendente segue, com a quantidade de agora.
    UPDATE public.demandas_pedidos p
       SET campos = (SELECT jsonb_agg(CASE WHEN c->>0 = 'Quantidade' THEN jsonb_build_array('Quantidade', v_qtd::INTEGER::TEXT) ELSE c END ORDER BY n) FROM jsonb_array_elements(p.campos) WITH ORDINALITY x(c, n))
     WHERE p.id = i.pedido_id AND p.situacao = 'PENDENTE' AND i.quantidade <> v_qtd::INTEGER AND jsonb_array_length(p.campos) > 0;
  END IF;

  UPDATE public.demandas_itens
     SET tipo = v_tipo, codigo = v_codigo, area = v_area, finalidade = v_fin, aviso = v_aviso, pedido_id = v_pedido,
         pdm = CASE WHEN v_identidade THEN v_pdm ELSE pdm END,
         descricao = CASE WHEN v_identidade THEN COALESCE(NULLIF(btrim(p_item->>'descricao'), ''), v_pdm) ELSE descricao END,
         quantidade = v_qtd::INTEGER, valor_unitario = v_valor, valor_complementos = v_compl, mes = p_item->>'mes', prioridade = v_prioridade,
         motivo_prioridade = CASE WHEN v_prioridade = 'Alta' THEN v_motivo END,
         adaptacoes = ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_item->'adaptacoes', '[]'::JSONB)))
   WHERE id = i.id;

  v_evento := CASE WHEN v_identidade THEN 'Trocou o item ' || left(i.pdm, 200) || COALESCE(' (código ' || i.codigo || ')', ' (sem código)') || ' por ' || left(v_pdm, 200) || COALESCE(' (código ' || v_codigo || ')', ' (sem código)')
                   ELSE 'Mudou o item ' || left(i.pdm, 200) END
    || COALESCE(': ' || NULLIF(concat_ws('; ',
         CASE WHEN v_area <> i.area THEN 'área de ' || i.area || ' para ' || v_area END,
         CASE WHEN v_fin <> i.finalidade THEN 'finalidade de ' || regexp_replace(i.finalidade, '^Outra:\s*', '') || ' para ' || regexp_replace(v_fin, '^Outra:\s*', '') END,
         CASE WHEN i.quantidade <> v_qtd::INTEGER THEN 'quantidade de ' || i.quantidade || ' para ' || v_qtd::INTEGER END), ''), '')
    || COALESCE('. Cancelou o pedido ' || v_cancelado, '');
  PERFORM public.demandas_registrar(d.id, v_evento);
END;
$$;
REVOKE ALL ON FUNCTION public.editar_item_demanda(UUID, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.editar_item_demanda(UUID, JSONB, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.demandas_da_coleta(p_ano INTEGER)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_cglic BOOLEAN;
  v_coord VARCHAR;
  v_dir   VARCHAR;
BEGIN
  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito às pessoas da coleta de demandas.' USING ERRCODE = '42501';
  END IF;
  v_cglic := public.has_permission('pca.manage');
  v_coord := public.demandas_minha_unidade(FALSE);
  v_dir := public.demandas_minha_unidade(TRUE);
  RETURN jsonb_build_object(
    'periodo', (SELECT jsonb_build_object('abre', c.abre, 'fecha', c.fecha) FROM public.demandas_ciclos c WHERE c.ano_pca = p_ano),
    'hoje', (now() AT TIME ZONE 'America/Sao_Paulo')::DATE,
    'aberta', public.demandas_coleta_aberta(p_ano),
    'cglic', v_cglic,
    'coordenacao', (SELECT jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome_completo, 'ativa', u.ativo, 'diretoriaId', public.demandas_requisitante_de(u.id))
                      FROM public.internal_departments u WHERE u.id = v_coord),
    'pontoFocalDe', v_dir,
    'pcaPublicado', public.demandas_pca_publicado(p_ano),
    'dfds', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'unidadeId', f.unidade_id, 'dir', u.sigla, 'registrado', f.situacao = 'LANCADO', 'numero', COALESCE(f.numero, ''), 'reaberto', f.reaberto,
               'justificativa', f.justificativa, 'numeros', f.numeros, 'versao', f.versao) ORDER BY f.criado_em DESC, f.id)
        FROM public.demandas_dfds f JOIN public.internal_departments u ON u.id = f.unidade_id
       WHERE f.ano_pca = p_ano AND (v_cglic OR f.unidade_id = v_dir)
    ), '[]'::JSONB),
    'diretorias', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'sigla', x.sigla, 'nome', x.nome_completo,
               'pontoFocal', (SELECT string_agg(COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1)), ', ' ORDER BY u.email)
                                FROM public.demandas_vinculos v JOIN auth.users u ON u.id = v.user_id WHERE v.unidade_id = x.id AND (u.banned_until IS NULL OR u.banned_until <= now())),
               'coordenacoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'sigla', c.sigla, 'nome', c.nome_completo) ORDER BY c.nome_completo)
                                  FROM public.internal_departments c WHERE c.ativo AND c.id <> x.id AND public.demandas_requisitante_de(c.id) = x.id
                                    AND (c.tipo = 'coordenacao' OR EXISTS (SELECT 1 FROM public.demandas_vinculos v WHERE v.unidade_id = c.id))), '[]'::JSONB)
             ) ORDER BY x.sigla)
        FROM public.internal_departments x
       WHERE x.id = v_dir OR x.id = public.demandas_requisitante_de(v_coord)
          OR (v_cglic AND ((x.requisitante AND x.ativo) OR EXISTS (SELECT 1 FROM public.demandas d WHERE d.diretoria_id = x.id AND d.ano_pca = p_ano)))
    ), '[]'::JSONB),
    'demandas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', d.id, 'num', d.numero, 'dirId', d.diretoria_id, 'dir', dd.sigla, 'coordId', d.unidade_id, 'coord', u.nome_completo,
               'porta', d.porta, 'politica', jsonb_build_object('nome', d.politica_nome, 'beneficiarios', d.politica_beneficiarios, 'objetivos', d.politica_objetivos, 'resultados', d.politica_resultados),
               'justificativa', d.justificativa, 'situacao', d.situacao, 'ajuste', d.ajuste, 'versao', d.versao,
               'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'tipo', i.tipo, 'pdm', i.pdm, 'area', i.area, 'finalidade', i.finalidade, 'codigo', COALESCE(i.codigo, ''),
                                    'descricao', i.descricao, 'quantidade', i.quantidade, 'valorUnitario', i.valor_unitario, 'valorComplementos', LEAST(i.valor_complementos, i.valor_unitario), 'pedidoCatalogo', p.catalogo, 'mes', i.mes, 'prioridade', i.prioridade,
                                    'motivoPrioridade', i.motivo_prioridade, 'adaptacoes', i.adaptacoes, 'aviso', i.aviso, 'pedido', p.numero, 'pedidoSituacao', p.situacao,
                                    'dfd', i.dfd_id, 'dfdNumero', CASE WHEN f.situacao = 'LANCADO' THEN f.numero END) ORDER BY i.ordem)
                                   FROM public.demandas_itens i LEFT JOIN public.demandas_pedidos p ON p.id = i.pedido_id LEFT JOIN public.demandas_dfds f ON f.id = i.dfd_id
                                  WHERE i.demanda_id = d.id), '[]'::JSONB)
             ) ORDER BY d.numero DESC)
        FROM public.demandas d
        JOIN public.internal_departments u ON u.id = d.unidade_id
        JOIN public.internal_departments dd ON dd.id = d.diretoria_id
       WHERE d.ano_pca = p_ano AND (v_cglic OR d.unidade_id = v_coord OR (d.situacao <> 'RASCUNHO' AND d.diretoria_id = v_dir))
    ), '[]'::JSONB),
    'pedidos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'num', p.numero, 'tipo', p.tipo, 'item', p.item, 'catalogo', p.catalogo, 'dir', dd.sigla, 'coordId', p.unidade_id, 'coord', u.nome_completo,
               'demanda', COALESCE(d.numero, ''), 'pedido', p.pedido, 'uso', p.uso, 'campos', p.campos, 'situacao', p.situacao, 'resposta', p.resposta) ORDER BY p.numero DESC)
        FROM public.demandas_pedidos p
        JOIN public.internal_departments u ON u.id = p.unidade_id
        JOIN public.internal_departments dd ON dd.id = p.diretoria_id
        LEFT JOIN public.demandas d ON d.id = p.demanda_id
       WHERE p.ano_pca = p_ano AND (v_cglic OR p.unidade_id = v_coord)
    ), '[]'::JSONB)
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
