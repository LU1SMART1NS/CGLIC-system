-- Fiscalização: incluir itens que não são de emenda (programa, beneficiário e quantidade).
--
-- Fora das emendas, os itens da Fiscalização só entraram pela carga única da planilha da SFC/CGLIC (origem CARGA).
-- Contrato que não estava na planilha (ex.: 00237/2026, 11 drones: 5 de emenda e 6 do Pégasus) ficava só com as
-- entregas das emendas, sem como dizer para quem vão as outras unidades.
--
-- incluir_entregas_contrato(contrato, item da ata, programa, partes, motivo, SEI): o fiscal do contrato ou o
-- coordenador escolhe o item da ata do contrato, o programa (cadastro da Fiscalização) e, para cada beneficiário do
-- cadastro, a quantidade. Cada parte vira um item novo (origem MANUAL) em "Aguardando informações", com o mesmo
-- responsável do contrato (Área requisitante quando a fiscalização é da área). Trava: a soma não passa do que o
-- contrato tem do item menos os itens que a Fiscalização já acompanha (os encerrados não contam). Os itens de emenda
-- continuam nascendo sozinhos pela nota de empenho ligada ao contrato. Motivo e SEI no histórico de cada item.
-- Tudo numa transação: ou inclui tudo, ou nada.

CREATE OR REPLACE FUNCTION public.incluir_entregas_contrato(p_contrato text, p_item_key text, p_programa uuid, p_partes jsonb,
                                                            p_motivo text, p_documento_sei text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_motivo     TEXT := btrim(COALESCE(p_motivo, ''));
  v_sei        TEXT := public.fisc_sei(p_documento_sei, 'Documento SEI');
  v_nome       TEXT := left(public.nome_do_usuario_logado(), 200);
  f            public.fisc_contratos%ROWTYPE;
  v_programa   TEXT;
  v_contratado NUMERIC;
  v_ja         INTEGER;
  v_n          INTEGER;
  v_soma       INTEGER;
  p            RECORD;
  v_novo       UUID;
  v_ids        UUID[] := ARRAY[]::UUID[];
BEGIN
  IF public.has_permission('fiscalizacao.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sem permissão para registrar a fiscalização.' USING ERRCODE = '42501';
  END IF;

  -- Contrato na Fiscalização, travado (duas inclusões ao mesmo tempo não passam juntas da quantidade).
  SELECT * INTO f FROM public.fisc_contratos WHERE contract_key = p_contrato FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Contrato fora da Fiscalização.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.has_role('admin') AND auth.uid() IS DISTINCT FROM f.fiscal_user_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o fiscal ou o coordenador incluem itens neste contrato.' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_motivo) < 10 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o motivo da inclusão (10 letras ou mais).' USING ERRCODE = '22023';
  END IF;
  IF v_sei IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o número SEI do documento que indica os beneficiários.' USING ERRCODE = '22023';
  END IF;

  -- Item da ata ligado ao contrato, com a quantidade contratada.
  SELECT COALESCE(l.quantidade_ajustada, l.quantidade_contratada_api) INTO v_contratado
    FROM public.arp_item_contract_links l
   WHERE l.contract_key = p_contrato AND l.item_key = p_item_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Este item da ata não está ligado ao contrato.' USING ERRCODE = 'P0002';
  END IF;
  IF v_contratado IS NULL OR v_contratado <= 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O contrato não tem quantidade deste item. Confira a quantidade na Vinculação.' USING ERRCODE = '22023';
  END IF;

  SELECT pr.nome INTO v_programa FROM public.fisc_programas pr WHERE pr.id = p_programa AND pr.ativo;
  IF v_programa IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Programa não encontrado (ou desativado).' USING ERRCODE = 'P0002';
  END IF;

  IF p_partes IS NULL OR jsonb_typeof(p_partes) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe os beneficiários e as quantidades.' USING ERRCODE = '22023';
  END IF;
  CREATE TEMP TABLE IF NOT EXISTS fisc_incluir (ordem int, beneficiario_id uuid, quantidade int) ON COMMIT DROP;
  TRUNCATE fisc_incluir;
  BEGIN
    INSERT INTO fisc_incluir
    SELECT x.ordem::int, (x.parte->>'beneficiario_id')::uuid, (x.parte->>'quantidade')::int
      FROM jsonb_array_elements(p_partes) WITH ORDINALITY AS x(parte, ordem);
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Beneficiário ou quantidade inválidos.' USING ERRCODE = '22023';
  END;

  SELECT count(*), COALESCE(sum(quantidade), 0) INTO v_n, v_soma FROM fisc_incluir;
  IF v_n < 1 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe ao menos um beneficiário.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM fisc_incluir WHERE beneficiario_id IS NULL OR quantidade IS NULL OR quantidade < 1) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Cada beneficiário precisa de 1 unidade ou mais.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT beneficiario_id) FROM fisc_incluir) <> v_n THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O mesmo beneficiário aparece mais de uma vez.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM fisc_incluir r LEFT JOIN public.emenda_beneficiarios b ON b.id = r.beneficiario_id WHERE b.id IS NULL OR NOT b.ativo) THEN
    RAISE EXCEPTION 'NOT_FOUND: Beneficiário não encontrado no cadastro (ou desativado).' USING ERRCODE = 'P0002';
  END IF;

  -- O que falta: contratado menos os itens que a Fiscalização já acompanha deste item (encerrados não contam).
  SELECT COALESCE(sum(e.quantidade), 0) INTO v_ja
    FROM public.fisc_entregas e
   WHERE e.contract_key = p_contrato AND e.item_key = p_item_key AND e.encerrada_em IS NULL;
  IF v_soma > v_contratado - v_ja THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O contrato tem % deste item e a Fiscalização já acompanha %: dá para incluir até %, não %.',
      trim_scale(v_contratado), v_ja, trim_scale(GREATEST(v_contratado - v_ja, 0)), v_soma USING ERRCODE = '22023';
  END IF;

  FOR p IN SELECT r.*, COALESCE(b.nome, b.nome_curto) || COALESCE(' · ' || NULLIF(b.sigla, ''), '') AS rotulo
             FROM fisc_incluir r JOIN public.emenda_beneficiarios b ON b.id = r.beneficiario_id ORDER BY r.ordem LOOP
    INSERT INTO public.fisc_entregas (contract_key, item_key, beneficiario_id, quantidade, origem, responsavel, etapa, programa_id, atualizado_por_nome)
    VALUES (p_contrato, p_item_key, p.beneficiario_id, p.quantidade, 'MANUAL',
            CASE WHEN f.fiscalizacao = 'AREA' THEN 'AREA' ELSE 'SFC' END,
            'INFO_PEDIDA', p_programa, v_nome)
    RETURNING id INTO v_novo;
    INSERT INTO public.fisc_entrega_movimentos (entrega_id, tipo, etapa, documento_sei, observacao, criado_por, criado_por_nome)
    VALUES (v_novo, 'CRIADA', 'INFO_PEDIDA', v_sei,
            left(format('Incluído à mão: %s un para %s, programa %s. Motivo: %s', p.quantidade, p.rotulo, v_programa, v_motivo), 1000),
            auth.uid(), v_nome);
    v_ids := v_ids || v_novo;
  END LOOP;

  RETURN jsonb_build_object('ids', to_jsonb(v_ids), 'itens', v_n, 'unidades', v_soma);
END;
$function$;
REVOKE ALL ON FUNCTION public.incluir_entregas_contrato(text, text, uuid, jsonb, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.incluir_entregas_contrato(text, text, uuid, jsonb, text, text) TO authenticated;
