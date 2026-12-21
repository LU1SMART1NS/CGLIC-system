-- ==============================================================================
-- Ofício retificador: item fora da nota pode ser retirado (21/12/2026)
--
-- Caso do usuário (pedido 1/2026 da GM Londrina, ata 00092/2024): a nota 2026NE000230 da ata traz 5 itens; as anilhas de
-- 10 kg e 15 kg não estão nela (emenda_linha_notas.motivo = FORA_DA_NOTA), mas o retificador as mostrava como
-- "empenhado" e não deixava retirá-las. Medição de 21/12/2026 nos pedidos empenhados: 5 linhas FORA_DA_NOTA (a nota da
-- mesma ata existe e não tem o item) e 70 de atas sem nota achada (SEM_CONTRATO, VARIAS), que continuam como empenhadas.
--
-- registrar_oficio_retificador: p_dados.retirar = [linha_id] cancela, depois do empenho, os itens que não estão
-- empenhados: fora da nota da ata ou complementares ainda sem nota. A quantidade volta ao saldo da CAEP (linha
-- cancelada não conta) e o item retirado fica no histórico do retificador. O resto é igual à produção (migration 337).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.registrar_oficio_retificador(p_id uuid, p_versao integer, p_dados jsonb, p_linhas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_p       RECORD;
  v_d       JSONB := COALESCE(p_dados, '{}'::jsonb);
  v_nome    TEXT;
  v_data    DATE;
  v_sei     TEXT;
  v_valor   NUMERIC;
  v_anterior TEXT;
  v_antes   JSONB;
  v_ajustes TEXT;
  v_salvo   JSONB;
  v_etapa   TEXT;
  v_versao  INTEGER;
  v_empenhado BOOLEAN;
  v_a       JSONB;
  v_item    TEXT;
  v_qtd     INTEGER;
  v_ben     UUID;
  v_ordem   INTEGER;
  v_novas   INTEGER := 0;
  v_reemp   UUID[] := '{}';
  v_retirar UUID[] := '{}';
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador registram o ofício retificador.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_p FROM public.emenda_pedidos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pedido não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_versao IS DISTINCT FROM v_p.versao THEN
    RAISE EXCEPTION 'CONFLITO: Outra pessoa alterou este pedido. Recarregue e refaça a alteração.' USING ERRCODE = '40001';
  END IF;
  IF v_p.etapa NOT IN ('CONFERIDO', 'SOLICITADO', 'AUTORIZADO', 'CGOFI', 'EMPENHADO', 'CONTRATACAO') THEN
    RAISE EXCEPTION 'ETAPA_INVALIDA: %', CASE
      WHEN v_p.etapa = 'CANCELADO' THEN 'O pedido está cancelado.'
      ELSE 'Antes da conferência, o ofício mais novo é o que se confere.' END USING ERRCODE = '22023';
  END IF;
  -- Migration 251: depois do empenho os itens empenhados não mudam (para baixar, anula-se a nota antes); o que o
  -- retificador acrescenta entra como item novo, complementar, e o pedido fica na etapa.
  v_empenhado := v_p.etapa IN ('EMPENHADO', 'CONTRATACAO');
  IF v_empenhado AND p_linhas IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: depois do empenho os itens empenhados não mudam. Para diminuir, registre a anulação antes; para aumentar, acrescente.' USING ERRCODE = '22023';
  END IF;
  IF NOT v_empenhado AND jsonb_typeof(v_d->'acrescimos') = 'array' AND jsonb_array_length(v_d->'acrescimos') > 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: antes do empenho, o retificador ajusta as próprias linhas do pedido.' USING ERRCODE = '22023';
  END IF;

  v_sei := regexp_replace(COALESCE(v_d->>'documento_sei', ''), '\D', '', 'g');
  IF v_sei !~ '^[0-9]{7,10}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe o documento SEI do retificador (só números, 7 a 10 dígitos).' USING ERRCODE = '22023';
  END IF;
  v_anterior := COALESCE(v_p.oficio_valor_documento_sei, v_p.oficio_documento_sei);
  IF v_sei = v_anterior THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: o SEI % já é o do ofício que vale. Informe o SEI do retificador.', v_sei USING ERRCODE = '22023';
  END IF;
  v_data := COALESCE(NULLIF(v_d->>'data', '')::DATE, (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE);
  IF v_data > (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a data do retificador não pode ser futura.' USING ERRCODE = '22023';
  END IF;
  v_valor := NULLIF(v_d->>'valor_oficio', '')::NUMERIC;
  IF v_valor IS NULL OR v_valor <= 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: confira a soma dos itens com o retificador.' USING ERRCODE = '22023';
  END IF;

  -- O que o retificador substitui: o ofício, o valor e os itens de antes.
  SELECT jsonb_agg(jsonb_build_object('id', l.id, 'tipo', l.tipo, 'item_key', l.item_key, 'kit_id', l.kit_id,
                                      'quantidade', l.quantidade, 'beneficiario_id', l.beneficiario_id,
                                      'reempenhar_preco_de_hoje', l.reempenhar_preco_de_hoje) ORDER BY l.ordem)
    INTO v_antes
    FROM public.emenda_pedido_linhas l
   WHERE l.pedido_id = p_id AND NOT l.cancelada;
  IF jsonb_typeof(v_d->'ajustes') = 'array' THEN
    SELECT string_agg(x, '; ') INTO v_ajustes FROM jsonb_array_elements_text(v_d->'ajustes') x WHERE btrim(x) <> '';
  END IF;

  -- Migration 337 (D2 de 10/12/2026): itens empenhados que o retificador passa ao preço de hoje. A regra é anular a
  -- nota e empenhar de novo: aqui só se marcam; a anulação "Anular e empenhar de novo" os devolve como complementares.
  IF jsonb_typeof(v_d->'reempenhar') = 'array' AND jsonb_array_length(v_d->'reempenhar') > 0 THEN
    IF NOT v_empenhado THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: antes do empenho o retificador já usa o preço de hoje; não há nota a anular.' USING ERRCODE = '22023';
    END IF;
    SELECT array_agg(DISTINCT x::UUID) INTO v_reemp FROM jsonb_array_elements_text(v_d->'reempenhar') x;
    IF EXISTS (
      SELECT 1 FROM unnest(v_reemp) x
       WHERE NOT EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l
                          WHERE l.id = x AND l.pedido_id = p_id AND NOT l.cancelada AND l.tipo = 'ITEM' AND NOT l.complementar)
    ) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: só item empenhado deste pedido (não kit nem complementar) passa ao preço de hoje.' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Migration 356: itens que não estão empenhados (fora da nota da ata ou complementares sem nota) saem do pedido.
  IF jsonb_typeof(v_d->'retirar') = 'array' AND jsonb_array_length(v_d->'retirar') > 0 THEN
    IF NOT v_empenhado THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: antes do empenho, o retificador ajusta as próprias linhas do pedido.' USING ERRCODE = '22023';
    END IF;
    SELECT array_agg(DISTINCT x::UUID) INTO v_retirar FROM jsonb_array_elements_text(v_d->'retirar') x;
    IF EXISTS (
      SELECT 1 FROM unnest(v_retirar) x
       WHERE NOT EXISTS (
         SELECT 1 FROM public.emenda_pedido_linhas l
           LEFT JOIN public.emenda_linha_notas n ON n.linha_id = l.id
          WHERE l.id = x AND l.pedido_id = p_id AND NOT l.cancelada
            AND n.nota IS NULL AND n.empenho_id IS NULL
            AND (n.motivo = 'FORA_DA_NOTA' OR l.complementar))
    ) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: só sai o item que não está empenhado (fora da nota da ata ou complementar sem nota). Para tirar item empenhado, registre a anulação antes.' USING ERRCODE = '22023';
    END IF;
    IF v_retirar && v_reemp THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: o item retirado não passa ao preço de hoje.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.emenda_pedido_linhas WHERE pedido_id = p_id AND NOT cancelada AND NOT (id = ANY (v_retirar))) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: o pedido precisa de pelo menos um item.' USING ERRCODE = '22023';
    END IF;
  END IF;

  PERFORM set_config('emendas.retificador', 'sim', true);
  IF cardinality(v_retirar) > 0 THEN
    UPDATE public.emenda_pedido_linhas
       SET cancelada = TRUE, reempenhar_preco_de_hoje = FALSE,
           cancelada_motivo = left('Retirado pelo ofício retificador SEI ' || v_sei || ': o item não estava empenhado.', 500)
     WHERE id = ANY (v_retirar);
  END IF;
  IF v_empenhado THEN
    UPDATE public.emenda_pedido_linhas
       SET reempenhar_preco_de_hoje = (id = ANY (v_reemp))
     WHERE pedido_id = p_id AND NOT cancelada AND reempenhar_preco_de_hoje IS DISTINCT FROM (id = ANY (v_reemp));
  END IF;
  v_versao := p_versao;
  -- Acréscimos depois do empenho: um item da ata por linha, com o beneficiário. O saldo da CAEP e o prazo de indicação
  -- são conferidos pelos gatilhos das linhas, como em qualquer pedido.
  IF v_empenhado AND jsonb_typeof(v_d->'acrescimos') = 'array' THEN
    SELECT COALESCE(max(ordem), 0) INTO v_ordem FROM public.emenda_pedido_linhas WHERE pedido_id = p_id;
    FOR v_a IN SELECT x FROM jsonb_array_elements(v_d->'acrescimos') AS e(x) LOOP
      IF upper(COALESCE(v_a->>'tipo', 'ITEM')) <> 'ITEM' THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: depois do empenho só se acrescenta item da ata (kit não).' USING ERRCODE = '22023';
      END IF;
      v_item := btrim(COALESCE(v_a->>'item_key', ''));
      v_qtd := (v_a->>'quantidade')::INTEGER;
      v_ben := NULLIF(v_a->>'beneficiario_id', '')::UUID;
      IF v_qtd IS NULL OR v_qtd <= 0 THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: cada acréscimo precisa de quantidade inteira maior que zero.' USING ERRCODE = '22023';
      END IF;
      IF v_ben IS NULL OR NOT EXISTS (SELECT 1 FROM public.emenda_beneficiarios WHERE id = v_ben AND ativo) THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: cada acréscimo precisa do beneficiário (ativo).' USING ERRCODE = '22023';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.v_emendas_itens_caep c WHERE c.item_key = v_item AND NOT c.ata_encerrada) THEN
        RAISE EXCEPTION 'ITEM_INVALIDO: O item % não tem alocação da CAEP em ata vigente.', v_item USING ERRCODE = '22023';
      END IF;
      v_ordem := v_ordem + 1;
      INSERT INTO public.emenda_pedido_linhas (pedido_id, ordem, tipo, item_key, quantidade, beneficiario_id, complementar)
      VALUES (p_id, v_ordem, 'ITEM', v_item, v_qtd, v_ben, TRUE);
      v_novas := v_novas + 1;
    END LOOP;
  END IF;
  IF p_linhas IS NOT NULL THEN
    v_salvo := public.salvar_pedido_emenda(jsonb_build_object(
      'id', p_id, 'versao', p_versao, 'autor_id', v_p.autor_id, 'observacao', v_p.observacao,
      'contato_nome', v_p.contato_nome, 'contato_telefone', v_p.contato_telefone, 'contato_email', v_p.contato_email,
      'motivo', 'Ajustado ao ofício retificador SEI ' || v_sei, 'linhas', p_linhas));
    v_versao := (v_salvo->>'versao')::INTEGER;
  END IF;

  -- Itens mudados: salvar_pedido_emenda voltou o pedido ao ofício; a conferência no SIOP continua valendo, então ele
  -- volta para "Conferido no SIOP" e a solicitação de empenho é refeita.
  SELECT etapa INTO v_etapa FROM public.emenda_pedidos WHERE id = p_id;
  v_nome := left(public.nome_do_usuario_logado(), 200);
  UPDATE public.emenda_pedidos SET
    etapa = CASE WHEN etapa = 'OFICIO' THEN 'CONFERIDO' ELSE etapa END,
    siop_conferencia = CASE WHEN etapa = 'OFICIO' THEN v_p.siop_conferencia ELSE siop_conferencia END,
    conferido_em = CASE WHEN etapa = 'OFICIO' THEN v_p.conferido_em ELSE conferido_em END,
    oficio_valor = v_valor, oficio_valor_documento_sei = v_sei, oficio_valor_retificador = TRUE,
    versao = versao + 1, atualizado_por = auth.uid(), atualizado_por_nome = v_nome, atualizado_em = NOW()
  WHERE id = p_id AND versao = v_versao
  RETURNING etapa, versao INTO v_etapa, v_versao;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFLITO: Outra pessoa alterou este pedido. Recarregue e refaça a alteração.' USING ERRCODE = '40001';
  END IF;
  PERFORM set_config('emendas.retificador', '', true);

  INSERT INTO public.emenda_pedido_movimentos (pedido_id, acao, etapa_de, etapa_para, documento_sei, motivo, explicacao, apagado, data, criado_por, criado_por_nome)
  VALUES (p_id, 'RETIFICADOR', v_p.etapa, v_etapa, v_sei,
          left('Substitui o ofício' || COALESCE(' SEI ' || v_anterior, '') || COALESCE(' (R$ ' || replace(to_char(v_p.oficio_valor, 'FM999999999990.00'), '.', ',') || ')', ''), 200),
          v_ajustes,
          jsonb_build_object('oficio_documento_sei', v_anterior, 'oficio_valor', v_p.oficio_valor,
                             'oficio_valor_retificador', v_p.oficio_valor_retificador, 'etapa', v_p.etapa, 'linhas', COALESCE(v_antes, '[]'::jsonb),
                             'precos_do_empenho', v_d->'precos_do_empenho', 'reempenhar', to_jsonb(v_reemp),
                             'retirados', to_jsonb(v_retirar)),
          v_data, auth.uid(), v_nome);

  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'etapa', v_etapa, 'acrescimos', v_novas, 'reempenhar', cardinality(v_reemp), 'retirados', cardinality(v_retirar));
END;
$function$;
