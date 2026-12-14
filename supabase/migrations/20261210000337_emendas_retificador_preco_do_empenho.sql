-- ==============================================================================
-- Ofício retificador pelo preço do empenho (protótipo aprovado em 10/12/2026) — entrega 1
--
-- Decisões do usuário (10/12/2026): D1 o item empenhado vale pelo preço do empenho (o da nota), não pelo preço de hoje;
-- D2 o retificador pode vir pelo preço do empenho ou pelo reajustado e a CAEP decide, item a item, se mantém o valor do
-- empenho; para passar ao preço de hoje a regra é anular a nota e empenhar de novo.
-- Medição de 10/12/2026: 2.254 das 2.378 linhas empenhadas têm o preço unitário do item na nota lida no Portal; só 1 dos
-- 91 pedidos empenhados guardou o preço da minuta.
--
-- 1) v_emenda_linha_preco_nota: o preço unitário do item na nota ligada à linha (empenho_itens_siafi, um preço só).
-- 2) emenda_pedido_linhas.reempenhar_preco_de_hoje: item empenhado que o retificador passou ao preço de hoje e espera a
--    anulação da nota.
-- 3) registrar_oficio_retificador: p_dados.reempenhar = [linha_id] marca esses itens (os outros empenhados ficam
--    desmarcados); p_dados.precos_do_empenho fica no histórico. O valor do ofício continua vindo da tela (a soma das
--    linhas: empenhado pela nota, reempenhar e acréscimos pelo preço de hoje). Resto igual à produção (migration 251).
-- 4) registrar_anulacao_empenho: destino REEMPENHAR cancela os itens anulados e os acrescenta de novo ao mesmo pedido
--    como complementares (nova solicitação e nova nota, como os acréscimos da migration 251). Resto igual à produção
--    (migration 208).
-- ==============================================================================

-- 1) Preço do item na nota ------------------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_emenda_linha_preco_nota
WITH (security_invoker = true) AS
SELECT n.linha_id, l.pedido_id, n.nota, min(s.valor_unitario)::NUMERIC(18, 4) AS preco_unitario
  FROM public.emenda_linha_notas n
  JOIN public.emenda_pedido_linhas l ON l.id = n.linha_id AND l.tipo = 'ITEM' AND NOT l.cancelada
  JOIN public.empenho_itens_siafi s
    ON s.empenho_id = n.empenho_id
   AND s.numero_item = NULLIF(substring(l.item_key FROM '-(\d+)$'), '')::INTEGER
   AND s.valor_unitario > 0
 WHERE n.empenho_id IS NOT NULL
 GROUP BY n.linha_id, l.pedido_id, n.nota
HAVING count(DISTINCT s.valor_unitario) = 1;
COMMENT ON VIEW public.v_emenda_linha_preco_nota IS
  'Preço unitário do item na nota de empenho ligada à linha do pedido de emenda (migration 337): o do Portal, quando a nota tem um preço só para o item.';
REVOKE ALL ON public.v_emenda_linha_preco_nota FROM PUBLIC, anon;
GRANT SELECT ON public.v_emenda_linha_preco_nota TO authenticated;

-- 2) Item a empenhar de novo ----------------------------------------------------------------------------------------
ALTER TABLE public.emenda_pedido_linhas ADD COLUMN IF NOT EXISTS reempenhar_preco_de_hoje BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.emenda_pedido_linhas.reempenhar_preco_de_hoje IS
  'O ofício retificador passou este item empenhado ao preço de hoje (migration 337): a nota tem de ser anulada e o item empenhado de novo.';

-- Destino novo da anulação.
ALTER TABLE public.emenda_pedido_anulacoes DROP CONSTRAINT IF EXISTS emenda_pedido_anulacoes_destino;
ALTER TABLE public.emenda_pedido_anulacoes
  ADD CONSTRAINT emenda_pedido_anulacoes_destino CHECK (destino IN ('INTERLOCUCAO', 'CANCELAR', 'REEMPENHAR'));
COMMENT ON COLUMN public.emenda_pedido_anulacoes.destino IS
  'O que aconteceu com os itens: INTERLOCUCAO (voltaram a "Itens reservados"), CANCELAR (só cancelados, migration 208) ou REEMPENHAR (voltaram ao mesmo pedido como complementares, pelo preço de hoje, migration 337).';

-- 3) Retificador ------------------------------------------------------------------------------------------------------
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

  PERFORM set_config('emendas.retificador', 'sim', true);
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
                             'precos_do_empenho', v_d->'precos_do_empenho', 'reempenhar', to_jsonb(v_reemp)),
          v_data, auth.uid(), v_nome);

  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'etapa', v_etapa, 'acrescimos', v_novas, 'reempenhar', cardinality(v_reemp));
END;
$function$;

-- 4) Anulação --------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_anulacao_empenho(p_id uuid, p_versao integer, p_dados jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_p        RECORD;
  v_l        RECORD;
  v_d        JSONB := COALESCE(p_dados, '{}'::jsonb);
  v_nome     TEXT;
  v_linhas   UUID[];
  v_ativas   INTEGER;
  v_total    BOOLEAN;
  v_sei      TEXT;
  v_data     DATE;
  v_motivo   TEXT;
  v_notas    TEXT[];
  v_novo     UUID;
  v_numero   INTEGER;
  v_ordem    INTEGER := 0;
  v_nova     UUID;
  v_registro JSONB := '[]'::jsonb;
  v_antes    JSONB;
  v_versao   INTEGER;
  v_anulacao UUID;
  v_destino  TEXT := COALESCE(NULLIF(btrim(v_d->>'destino'), ''), 'INTERLOCUCAO');
  v_texto    TEXT;
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador registram a anulação.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_p FROM public.emenda_pedidos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Pedido não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_versao IS DISTINCT FROM v_p.versao THEN
    RAISE EXCEPTION 'CONFLITO: Outra pessoa alterou este pedido. Recarregue e refaça a alteração.' USING ERRCODE = '40001';
  END IF;
  IF v_p.etapa NOT IN ('CGOFI', 'EMPENHADO', 'CONTRATACAO') THEN
    RAISE EXCEPTION 'ETAPA_INVALIDA: Só há empenho a anular depois do envio à CGOFI.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_d->'linhas') <> 'array' OR jsonb_array_length(v_d->'linhas') = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: marque pelo menos um item cujo empenho foi anulado.' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(DISTINCT x::UUID) INTO v_linhas FROM jsonb_array_elements_text(v_d->'linhas') x;
  IF EXISTS (
    SELECT 1 FROM unnest(v_linhas) x
     WHERE NOT EXISTS (SELECT 1 FROM public.emenda_pedido_linhas l WHERE l.id = x AND l.pedido_id = p_id AND NOT l.cancelada)
  ) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: algum item marcado não é deste pedido ou já saiu dele.' USING ERRCODE = '22023';
  END IF;
  v_sei := regexp_replace(COALESCE(v_d->>'documento_sei', ''), '\D', '', 'g');
  IF v_sei !~ '^[0-9]{7,10}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe o documento SEI da anulação (só números, 7 a 10 dígitos).' USING ERRCODE = '22023';
  END IF;
  v_data := NULLIF(v_d->>'data', '')::DATE;
  IF v_data IS NULL OR v_data > (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe a data da anulação (hoje ou antes).' USING ERRCODE = '22023';
  END IF;
  v_motivo := btrim(COALESCE(v_d->>'motivo', ''));
  IF v_motivo = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe o motivo da anulação.' USING ERRCODE = '22023';
  END IF;

  IF v_destino NOT IN ('INTERLOCUCAO', 'CANCELAR', 'REEMPENHAR') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: escolha se os itens voltam à interlocução, são empenhados de novo ou só cancelados.' USING ERRCODE = '22023';
  END IF;
  -- Migration 337: anular e empenhar de novo pelo preço de hoje (retificador depois de reajuste da ata).
  IF v_destino = 'REEMPENHAR' THEN
    IF v_p.etapa NOT IN ('EMPENHADO', 'CONTRATACAO') THEN
      RAISE EXCEPTION 'ETAPA_INVALIDA: só se empenha de novo depois do empenho.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.emenda_pedido_linhas WHERE id = ANY (v_linhas) AND tipo <> 'ITEM') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: kit não se empenha de novo por aqui: volte à interlocução e refaça com os itens da ata.' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_nome := left(public.nome_do_usuario_logado(), 200);
  SELECT count(*) INTO v_ativas FROM public.emenda_pedido_linhas WHERE pedido_id = p_id AND NOT cancelada;
  v_total := cardinality(v_linhas) = v_ativas;
  SELECT COALESCE(array_agg(DISTINCT n.nota ORDER BY n.nota), '{}') INTO v_notas
    FROM public.emenda_linha_notas n WHERE n.linha_id = ANY (v_linhas) AND n.nota IS NOT NULL;

  PERFORM set_config('emendas.volta_da_anulacao', 'on', TRUE);
  v_texto := format('Empenho anulado em %s%s', to_char(v_data, 'DD/MM/YYYY'),
                    CASE WHEN cardinality(v_notas) > 0 THEN ' (' || array_to_string(v_notas, ', ') || ')' ELSE '' END);

  IF v_destino = 'REEMPENHAR' THEN
    -- Os itens anulados saem e voltam ao mesmo pedido como complementares (pedem nova solicitação e nova nota, pelo preço
    -- de hoje). O pedido fica na etapa. Primeiro cancela, depois acrescenta: o saldo da CAEP não conta duas vezes.
    SELECT COALESCE(max(ordem), 0) INTO v_ordem FROM public.emenda_pedido_linhas WHERE pedido_id = p_id;
    FOR v_l IN SELECT * FROM public.emenda_pedido_linhas WHERE id = ANY (v_linhas) ORDER BY ordem LOOP
      UPDATE public.emenda_pedido_linhas
         SET cancelada = TRUE, reempenhar_preco_de_hoje = FALSE,
             cancelada_motivo = left(v_texto || ': empenhado de novo pelo preço de hoje.', 500)
       WHERE id = v_l.id;
      v_ordem := v_ordem + 1;
      INSERT INTO public.emenda_pedido_linhas (pedido_id, ordem, tipo, item_key, quantidade, beneficiario_id, beneficiario_nome, complementar)
      VALUES (p_id, v_ordem, 'ITEM', v_l.item_key, v_l.quantidade, v_l.beneficiario_id, v_l.beneficiario_nome, TRUE)
      RETURNING id INTO v_nova;
      v_registro := v_registro || jsonb_build_object('linha_id', v_l.id, 'nova_linha_id', v_nova, 'tipo', v_l.tipo,
        'item_key', v_l.item_key, 'kit_nome', v_l.kit_nome, 'quantidade', v_l.quantidade,
        'empenho_documento_sei', v_l.empenho_documento_sei, 'despacho_documento_sei', v_l.despacho_documento_sei,
        'contrato_numero', v_l.contrato_numero);
    END LOOP;
    v_total := FALSE;
  ELSIF v_destino = 'CANCELAR' THEN
    -- Só cancelar: a compra foi refeita em outra nota ou não vai acontecer. Nada volta à interlocução e a quantidade
    -- volta ao saldo da CAEP. Todas as linhas: o pedido inteiro é cancelado (as etapas e os documentos ficam nele).
    FOR v_l IN SELECT * FROM public.emenda_pedido_linhas WHERE id = ANY (v_linhas) ORDER BY ordem LOOP
      v_registro := v_registro || jsonb_build_object('linha_id', v_l.id, 'nova_linha_id', NULL, 'tipo', v_l.tipo,
        'item_key', v_l.item_key, 'kit_nome', v_l.kit_nome, 'quantidade', v_l.quantidade,
        'empenho_documento_sei', v_l.empenho_documento_sei, 'despacho_documento_sei', v_l.despacho_documento_sei,
        'contrato_numero', v_l.contrato_numero);
    END LOOP;
    IF v_total THEN
      UPDATE public.emenda_pedidos
         SET etapa = 'CANCELADO', cancelado_em = (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE,
             cancelado_motivo = left(v_texto || ': ' || v_motivo, 500)
       WHERE id = p_id;
    ELSE
      UPDATE public.emenda_pedido_linhas
         SET cancelada = TRUE, cancelada_motivo = left(v_texto || ': item cancelado, sem volta à interlocução.', 500)
       WHERE id = ANY (v_linhas);
    END IF;
  ELSIF v_total THEN
    -- O próprio pedido volta a "Itens reservados"; o que sai do pedido fica guardado no registro.
    SELECT jsonb_build_object(
             'etapa', v_p.etapa, 'minuta_em', v_p.minuta_em, 'oficio_documento_sei', v_p.oficio_documento_sei,
             'oficio_processo_sei', v_p.oficio_processo_sei, 'oficio_em', v_p.oficio_em, 'siop_emenda', v_p.siop_emenda,
             'siop_emenda_ano', v_p.siop_emenda_ano, 'siop_valor', v_p.siop_valor, 'siop_gnd', v_p.siop_gnd,
             'siop_conferencia', v_p.siop_conferencia, 'conferido_em', v_p.conferido_em, 'solicitado_em', v_p.solicitado_em,
             'solicitado_documento_sei', v_p.solicitado_documento_sei, 'autorizado_em', v_p.autorizado_em,
             'autorizado_documento_sei', v_p.autorizado_documento_sei, 'cgofi_em', v_p.cgofi_em,
             'cgofi_documento_sei', v_p.cgofi_documento_sei, 'empenhado_em', v_p.empenhado_em,
             'empenhado_documentos_sei', v_p.empenhado_documentos_sei, 'contratacao_em', v_p.contratacao_em,
             'contratacao_documentos_sei', v_p.contratacao_documentos_sei,
             'documentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('etapa', d.etapa, 'documento_sei', d.documento_sei,
                                     'processo_sei', d.processo_sei, 'data', d.data_documento, 'ata_key', d.ata_key,
                                     'nota_empenho', d.nota_empenho) ORDER BY d.data_documento, d.documento_sei), '[]'::jsonb)
                              FROM public.emenda_pedido_documentos_sei d WHERE d.pedido_id = p_id))
      INTO v_antes;
    FOR v_l IN SELECT * FROM public.emenda_pedido_linhas WHERE pedido_id = p_id AND NOT cancelada ORDER BY ordem LOOP
      v_registro := v_registro || jsonb_build_object('linha_id', v_l.id, 'nova_linha_id', v_l.id, 'tipo', v_l.tipo,
        'item_key', v_l.item_key, 'kit_nome', v_l.kit_nome, 'quantidade', v_l.quantidade,
        'empenho_documento_sei', v_l.empenho_documento_sei, 'despacho_documento_sei', v_l.despacho_documento_sei,
        'contrato_numero', v_l.contrato_numero);
    END LOOP;
    -- Documentos SEI das etapas (as solicitações levam junto as linhas cobertas e os envios à CGOFI).
    DELETE FROM public.emenda_pedido_documentos_sei WHERE pedido_id = p_id;
    DELETE FROM public.emenda_linha_notas WHERE linha_id = ANY (v_linhas);
    UPDATE public.emenda_pedido_linhas SET empenho_documento_sei = NULL, despacho_documento_sei = NULL, contrato_numero = NULL
     WHERE id = ANY (v_linhas);
    -- O aviso "sem ofício" conta da volta (devolvido_em), não da reserva antiga.
    UPDATE public.emenda_pedidos SET
      etapa = 'RESERVADO', minuta_em = NULL, minuta_documento_sei = NULL, oficio_numero = NULL, oficio_documento_sei = NULL,
      oficio_processo_sei = NULL, oficio_em = NULL, divergencia = NULL,
      siop_valor = NULL, siop_gnd = NULL, siop_conferencia = NULL, conferido_em = NULL, solicitado_em = NULL,
      solicitado_documento_sei = NULL, autorizado_em = NULL, autorizado_documento_sei = NULL, cgofi_em = NULL,
      cgofi_documento_sei = NULL, empenhado_em = NULL, empenhado_documentos_sei = NULL, contratacao_em = NULL,
      contratacao_documentos_sei = NULL, devolvido_em = v_data
     WHERE id = p_id;
  ELSE
    -- Pedido novo com as linhas anuladas, ligado a este.
    INSERT INTO public.emenda_pedidos (autor_id, emenda_id, siop_emenda, siop_emenda_ano, observacao, contato_nome, contato_telefone,
                                       contato_email, pedido_origem_id, criado_por, criado_por_nome, atualizado_por, atualizado_por_nome)
    VALUES (v_p.autor_id, v_p.emenda_id, v_p.siop_emenda, v_p.siop_emenda_ano,
            format('Itens do pedido %s cujo empenho foi anulado em %s%s.', v_p.numero, to_char(v_data, 'DD/MM/YYYY'),
                   CASE WHEN cardinality(v_notas) > 0 THEN ' (' || array_to_string(v_notas, ', ') || ')' ELSE '' END),
            v_p.contato_nome, v_p.contato_telefone, v_p.contato_email, p_id, auth.uid(), v_nome, auth.uid(), v_nome)
    RETURNING id, numero INTO v_novo, v_numero;
    FOR v_l IN SELECT * FROM public.emenda_pedido_linhas WHERE id = ANY (v_linhas) ORDER BY ordem LOOP
      v_ordem := v_ordem + 1;
      INSERT INTO public.emenda_pedido_linhas (pedido_id, ordem, tipo, item_key, kit_id, kit_nome, kit_versao, kit_composicao,
                                               quantidade, beneficiario_id, beneficiario_nome)
      VALUES (v_novo, v_ordem, v_l.tipo, v_l.item_key, v_l.kit_id, v_l.kit_nome, v_l.kit_versao, v_l.kit_composicao,
              v_l.quantidade, v_l.beneficiario_id, v_l.beneficiario_nome)
      RETURNING id INTO v_nova;
      UPDATE public.emenda_pedido_linhas
         SET cancelada = TRUE,
             cancelada_motivo = format('Empenho anulado em %s: voltou à interlocução no pedido %s.', to_char(v_data, 'DD/MM/YYYY'), v_numero)
       WHERE id = v_l.id;
      v_registro := v_registro || jsonb_build_object('linha_id', v_l.id, 'nova_linha_id', v_nova, 'tipo', v_l.tipo,
        'item_key', v_l.item_key, 'kit_nome', v_l.kit_nome, 'quantidade', v_l.quantidade,
        'empenho_documento_sei', v_l.empenho_documento_sei, 'despacho_documento_sei', v_l.despacho_documento_sei,
        'contrato_numero', v_l.contrato_numero);
    END LOOP;
  END IF;

  INSERT INTO public.emenda_pedido_anulacoes (pedido_id, novo_pedido_id, total, notas, linhas, documento_sei, anulado_em, motivo,
                                              etapas_anteriores, destino, criado_por, criado_por_nome)
  VALUES (p_id, v_novo, v_total, v_notas, v_registro, v_sei, v_data, left(v_motivo, 1000), v_antes, v_destino, auth.uid(), v_nome)
  RETURNING id INTO v_anulacao;

  UPDATE public.emenda_pedidos SET versao = versao + 1, atualizado_por = auth.uid(), atualizado_por_nome = v_nome, atualizado_em = NOW()
   WHERE id = p_id RETURNING versao INTO v_versao;
  PERFORM set_config('emendas.volta_da_anulacao', 'off', TRUE);
  RETURN jsonb_build_object('id', p_id, 'versao', v_versao, 'anulacao_id', v_anulacao, 'total', v_total, 'destino', v_destino,
                            'novo_pedido_id', v_novo, 'novo_numero', v_numero);
END;
$function$;

-- Mesmas permissões de antes (CREATE OR REPLACE as mantém; reforço explícito).
REVOKE ALL ON FUNCTION public.registrar_oficio_retificador(UUID, INTEGER, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_anulacao_empenho(UUID, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_oficio_retificador(UUID, INTEGER, JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_anulacao_empenho(UUID, INTEGER, JSONB) TO authenticated;
