-- ==============================================================================
-- Beneficiário depois do empenho (protótipo aprovado em 22/12/2026)
--
-- Problema (21/12/2026): depois do empenho ninguém informava nem trocava o beneficiário de um item de emenda.
-- salvar_pedido_emenda recusa pedido empenhado, o retificador só mostrava o órgão e trocar_beneficiario_entrega
-- (Fiscalização, migration 284) recusa item de emenda mandando corrigir no Pedido 360. Medição: 110 itens "a informar"
-- em 21 pedidos em contratação (56 com nota, 106 com Ordem de Fornecimento, 46 com entrega), todos com o retificador
-- travado pela pendência de beneficiário; nenhuma entrega com beneficiário diferente da linha.
--
-- Decisões: a nota de empenho é do MJ com o fornecedor e não cita o órgão, então o beneficiário muda sem anular a nota.
-- A entrega da Fiscalização acompanha (fonte única) e item já entregue (Entregue em diante) não muda.
--
-- 1) emenda_pedido_movimentos.acao ganha BENEFICIARIO (histórico do "Informar").
-- 2) emendas_beneficiario_da_linha (interna): troca o órgão da linha e das entregas dela, com o movimento
--    BENEFICIARIO de cada entrega na Fiscalização.
-- 3) informar_beneficiario_linhas: item "a informar" de pedido empenhado recebe o órgão que já estava no ofício,
--    com o SEI do ofício.
-- 4) registrar_oficio_retificador: p_dados.beneficiarios = [{linha_id, beneficiario_id}] informa ou troca o órgão
--    depois do empenho; antes do empenho a troca já vai nas linhas (salvar_pedido_emenda). Resto igual à produção
--    (migration 356).
-- ==============================================================================

-- 1) Histórico -------------------------------------------------------------------------------------------------------
ALTER TABLE public.emenda_pedido_movimentos DROP CONSTRAINT IF EXISTS emenda_pedido_movimentos_acao_check;
DO $$
DECLARE c TEXT;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.emenda_pedido_movimentos'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%ENVIO_CCGA%' LOOP
    EXECUTE format('ALTER TABLE public.emenda_pedido_movimentos DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.emenda_pedido_movimentos ADD CONSTRAINT emenda_pedido_movimentos_acao_check CHECK (acao IN (
  'ENVIO_CCGA', 'DEVOLUCAO_CCGA', 'DESFEITO_CCGA', 'VOLTOU_ETAPA', 'RETIFICADOR', 'EMPENHO_ATA', 'DESFEZ_EMPENHO', 'BENEFICIARIO'));

-- 2) Troca na linha e nas entregas -----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.emendas_beneficiario_da_linha(p_pedido uuid, p_linha uuid, p_beneficiario uuid, p_sei text, p_origem text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_l     RECORD;
  v_novo  public.emenda_beneficiarios%ROWTYPE;
  v_antes TEXT;
  v_nome  TEXT := left(public.nome_do_usuario_logado(), 200);
  v_etapa TEXT;
BEGIN
  SELECT * INTO v_l FROM public.emenda_pedido_linhas WHERE id = p_linha AND pedido_id = p_pedido AND NOT cancelada FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: item não encontrado neste pedido (ou cancelado).' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_novo FROM public.emenda_beneficiarios WHERE id = p_beneficiario;
  IF NOT FOUND OR NOT v_novo.ativo THEN
    RAISE EXCEPTION 'NOT_FOUND: beneficiário não encontrado no cadastro (ou desativado).' USING ERRCODE = 'P0002';
  END IF;
  IF v_l.beneficiario_id = p_beneficiario THEN
    RETURN NULL;
  END IF;
  SELECT e.etapa INTO v_etapa FROM public.fisc_entregas e
   WHERE e.emenda_linha_id = p_linha
     AND e.etapa IN ('ENTREGUE', 'TRP', 'TRD', 'PAGAMENTO', 'SAL', 'FINALIZADO')
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: o item já foi entregue ao órgão (etapa % na Fiscalização): o beneficiário não muda mais.', v_etapa USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(NULLIF(b.sigla, ''), b.nome_curto, b.nome) INTO v_antes FROM public.emenda_beneficiarios b WHERE b.id = v_l.beneficiario_id;
  UPDATE public.emenda_pedido_linhas SET beneficiario_id = p_beneficiario WHERE id = p_linha;

  -- A entrega na Fiscalização acompanha o item do pedido (fonte única), com o movimento no histórico dela.
  INSERT INTO public.fisc_entrega_movimentos (entrega_id, tipo, documento_sei, observacao, criado_por, criado_por_nome)
  SELECT e.id, 'BENEFICIARIO', p_sei,
         left(CASE WHEN v_antes IS NULL THEN 'Informado: ' ELSE 'Trocado de ' || v_antes || ' para ' END
              || COALESCE(v_novo.nome, v_novo.nome_curto) || COALESCE(' · ' || NULLIF(v_novo.sigla, ''), '')
              || ' (' || p_origem || ', Pedido 360).', 1000),
         auth.uid(), v_nome
    FROM public.fisc_entregas e
   WHERE e.emenda_linha_id = p_linha AND e.beneficiario_id IS DISTINCT FROM p_beneficiario;
  UPDATE public.fisc_entregas
     SET beneficiario_id = p_beneficiario, atualizado_por_nome = v_nome, atualizado_em = NOW()
   WHERE emenda_linha_id = p_linha AND beneficiario_id IS DISTINCT FROM p_beneficiario;

  RETURN COALESCE(v_antes, 'a informar') || ' → ' || COALESCE(NULLIF(v_novo.sigla, ''), v_novo.nome_curto, v_novo.nome);
END;
$function$;
COMMENT ON FUNCTION public.emendas_beneficiario_da_linha(uuid, uuid, uuid, text, text) IS
  'Troca o beneficiário de um item de emenda e das entregas dele na Fiscalização; recusa item já entregue (migration 358). Só para as RPCs.';
REVOKE ALL ON FUNCTION public.emendas_beneficiario_da_linha(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- 3) Informar o órgão do item "a informar" -------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.informar_beneficiario_linhas(p_id uuid, p_versao integer, p_documento_sei text, p_linhas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_p      RECORD;
  v_sei    TEXT := regexp_replace(COALESCE(p_documento_sei, ''), '\D', '', 'g');
  v_x      JSONB;
  v_linha  UUID;
  v_benef  UUID;
  v_txt    TEXT;
  v_ids    UUID[] := '{}';
  v_textos TEXT[] := '{}';
  v_nome   TEXT;
  v_versao INTEGER;
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador informam o beneficiário.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_p FROM public.emenda_pedidos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pedido não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_versao IS DISTINCT FROM v_p.versao THEN
    RAISE EXCEPTION 'CONFLITO: Outra pessoa alterou este pedido. Recarregue e refaça a alteração.' USING ERRCODE = '40001';
  END IF;
  IF v_p.etapa NOT IN ('EMPENHADO', 'CONTRATACAO') THEN
    RAISE EXCEPTION 'ETAPA_INVALIDA: antes do empenho, o beneficiário se informa em "Alterar itens".' USING ERRCODE = '22023';
  END IF;
  IF v_sei !~ '^[0-9]{7,10}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe o documento SEI do ofício onde o órgão consta (só números, 7 a 10 dígitos).' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_linhas) <> 'array' OR jsonb_array_length(p_linhas) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: escolha o órgão de pelo menos um item.' USING ERRCODE = '22023';
  END IF;

  FOR v_x IN SELECT x FROM jsonb_array_elements(p_linhas) AS e(x) LOOP
    v_linha := NULLIF(v_x->>'linha_id', '')::UUID;
    v_benef := NULLIF(v_x->>'beneficiario_id', '')::UUID;
    IF v_linha IS NULL OR v_benef IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: cada item precisa do órgão escolhido.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.emenda_pedido_linhas WHERE id = v_linha AND beneficiario_id IS NOT NULL) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: o item já tem beneficiário. Para trocar, registre o ofício retificador.' USING ERRCODE = '22023';
    END IF;
    v_txt := public.emendas_beneficiario_da_linha(p_id, v_linha, v_benef, v_sei, 'informado pelo ofício SEI ' || v_sei);
    v_ids := v_ids || v_linha;
    v_textos := v_textos || (SELECT COALESCE(c.nome_curto, l.item_key) || ': ' || v_txt
                               FROM public.emenda_pedido_linhas l
                               LEFT JOIN public.v_emendas_itens_caep c ON c.item_key = l.item_key
                              WHERE l.id = v_linha);
  END LOOP;

  v_nome := left(public.nome_do_usuario_logado(), 200);
  UPDATE public.emenda_pedidos
     SET versao = versao + 1, atualizado_por = auth.uid(), atualizado_por_nome = v_nome, atualizado_em = NOW()
   WHERE id = p_id
  RETURNING versao INTO v_versao;
  INSERT INTO public.emenda_pedido_movimentos (pedido_id, acao, linha_ids, etapa_de, etapa_para, documento_sei, motivo, explicacao, data, criado_por, criado_por_nome)
  VALUES (p_id, 'BENEFICIARIO', v_ids, v_p.etapa, v_p.etapa, v_sei,
          'Órgão que já estava no ofício', left(array_to_string(v_textos, '; '), 2000),
          (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE, auth.uid(), v_nome);

  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'informados', cardinality(v_ids));
END;
$function$;
COMMENT ON FUNCTION public.informar_beneficiario_linhas(uuid, integer, text, jsonb) IS
  'Item "a informar" de pedido empenhado recebe o órgão que já estava no ofício, com o SEI do ofício; a entrega na Fiscalização acompanha (migration 358).';
REVOKE ALL ON FUNCTION public.informar_beneficiario_linhas(uuid, integer, text, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.informar_beneficiario_linhas(uuid, integer, text, jsonb) TO authenticated;

-- 4) Retificador -------------------------------------------------------------------------------------------------------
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
  v_b       JSONB;
  v_trocas  INTEGER := 0;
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
  -- Migration 358: depois do empenho, o retificador informa ou troca o órgão do item (a nota não cita o órgão). A
  -- entrega na Fiscalização acompanha; item já entregue não muda. Antes do empenho a troca vai nas linhas.
  IF jsonb_typeof(v_d->'beneficiarios') = 'array' AND jsonb_array_length(v_d->'beneficiarios') > 0 THEN
    IF NOT v_empenhado THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: antes do empenho, o beneficiário muda nas próprias linhas do pedido.' USING ERRCODE = '22023';
    END IF;
    FOR v_b IN SELECT x FROM jsonb_array_elements(v_d->'beneficiarios') AS e(x) LOOP
      IF NULLIF(v_b->>'linha_id', '')::UUID = ANY (v_retirar) THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: o item retirado não muda de beneficiário.' USING ERRCODE = '22023';
      END IF;
      IF public.emendas_beneficiario_da_linha(p_id, NULLIF(v_b->>'linha_id', '')::UUID, NULLIF(v_b->>'beneficiario_id', '')::UUID,
                                              v_sei, 'ofício retificador SEI ' || v_sei) IS NOT NULL THEN
        v_trocas := v_trocas + 1;
      END IF;
    END LOOP;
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
                             'retirados', to_jsonb(v_retirar), 'beneficiarios', v_d->'beneficiarios'),
          v_data, auth.uid(), v_nome);

  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'etapa', v_etapa, 'acrescimos', v_novas, 'reempenhar', cardinality(v_reemp), 'retirados', cardinality(v_retirar), 'beneficiarios', v_trocas);
END;
$function$;
