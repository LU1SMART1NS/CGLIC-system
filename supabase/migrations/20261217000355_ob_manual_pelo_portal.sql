-- Ciclo de pagamento: OB lançada à mão vale também se estiver no Portal da Transparência.
--
-- register_payment_cycle_marco_atomic (marco RESULTADO_CGOFI = PAGO) exigia justificativa para OB fora de
-- ordens_bancarias. Essa tabela vem do Tesouro pela NP; a fatura nova da consulta pública do Contratos.gov.br não tem
-- NP, e o pagamento dela vem do Portal (ordens_bancarias_portal, migrations 350-352). Em 17/12/2026, 57 das 201 OBs
-- do Portal não estavam em ordens_bancarias (11 emitidas desde 10/12): lançá-las no ciclo pedia justificativa.
--
-- Só muda essa conferência; o resto da função é a definição de produção. CREATE OR REPLACE mantém as permissões.

CREATE OR REPLACE FUNCTION public.register_payment_cycle_marco_atomic(p_cycle_key character varying, p_marco character varying, p_data date, p_sei character varying DEFAULT NULL::character varying, p_numero_ob character varying DEFAULT NULL::character varying, p_motivo text DEFAULT NULL::text, p_origem_pendencia character varying DEFAULT NULL::character varying, p_prazo_novo date DEFAULT NULL::date, p_prazo_padrao date DEFAULT NULL::date, p_justificativa text DEFAULT NULL::text, p_registrado_por_nome character varying DEFAULT NULL::character varying, p_checklist jsonb DEFAULT NULL::jsonb, p_faturas bigint[] DEFAULT NULL::bigint[], p_enviar_colog boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_cycle_key VARCHAR(180) := TRIM(COALESCE(p_cycle_key, ''));
  v_marco VARCHAR(30) := TRIM(COALESCE(p_marco, ''));
  v_cycle RECORD;
  v_record RECORD;
  v_sei VARCHAR(100) := NULLIF(TRIM(COALESCE(p_sei, '')), '');
  v_ob VARCHAR(60) := NULLIF(TRIM(COALESCE(p_numero_ob, '')), '');
  v_motivo TEXT := NULLIF(TRIM(COALESCE(p_motivo, '')), '');
  v_justificativa TEXT := NULLIF(TRIM(COALESCE(p_justificativa, '')), '');
  v_nome VARCHAR(150) := NULLIF(TRIM(COALESCE(p_registrado_por_nome, '')), '');
  v_prazo_anterior DATE;
  v_alongado BOOLEAN := FALSE;
  v_item JSONB;
  v_respostas INTEGER;
  v_nao INTEGER;
  v_fatura BIGINT;
  v_soma_faturas NUMERIC(18, 2);
BEGIN
  PERFORM public.exigir_alcance_do_gestor(((SELECT c.contract_key FROM public.contract_payment_cycles c WHERE c.cycle_key = p_cycle_key))::text, NULL);  -- alcance do gestor (migration 126)
  IF NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a gestores e administradores.' USING ERRCODE = '42501';
  END IF;
  IF v_marco NOT IN ('CONFERIDO', 'PENDENCIA', 'RETORNO', 'ENVIADO_CGOFI', 'DEVOLVIDO', 'PAGO', 'CANCELADO',
                     'ENVIADO_COLOG', 'PRORROGACAO_LIQUIDACAO') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Marco inválido ("%").', v_marco USING ERRCODE = '22023';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A data do marco é obrigatória.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_cycle FROM public.contract_payment_cycles WHERE cycle_key = v_cycle_key FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_CYCLE_NOT_FOUND: Ciclo de pagamento "%" não encontrado.', v_cycle_key USING ERRCODE = 'P0002';
  END IF;
  IF v_cycle.status = 'CANCELADO' OR (v_cycle.status = 'PAGO' AND v_marco <> 'ENVIADO_COLOG') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: O ciclo já está encerrado (%).', v_cycle.status USING ERRCODE = '22023';
  END IF;
  IF p_data < v_cycle.data_recebimento THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A data do marco não pode ser anterior à chegada à CGLIC (%).', v_cycle.data_recebimento USING ERRCODE = '22023';
  END IF;

  IF p_prazo_novo IS NOT NULL THEN
    IF p_prazo_novo < p_data THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O prazo novo não pode ser anterior à data do marco.' USING ERRCODE = '22023';
    END IF;
    v_alongado := p_prazo_padrao IS NOT NULL AND p_prazo_novo > p_prazo_padrao;
    IF v_alongado AND v_marco IN ('CONFERIDO', 'ENVIADO_CGOFI', 'RETORNO') AND v_justificativa IS NULL THEN
      RAISE EXCEPTION 'PRAZO_JUSTIFICATIVA_REQUIRED: Prazo além do padrão exige justificativa.' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Checklist do Anexo I: gravado na conferência e na devolução (o "Não" fica registrado).
  IF p_checklist IS NOT NULL THEN
    IF v_marco NOT IN ('CONFERIDO', 'PENDENCIA') OR jsonb_typeof(p_checklist) <> 'array' THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O checklist só se registra na conferência ou na devolução.' USING ERRCODE = '22023';
    END IF;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_checklist) LOOP
      IF NOT (v_item->>'item' = ANY (public.itens_checklist_pagamento())) OR COALESCE(v_item->>'resposta', '') NOT IN ('SIM', 'NAO', 'NA') THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: Item do checklist inválido (%).', v_item USING ERRCODE = '22023';
      END IF;
    END LOOP;
    INSERT INTO public.contract_payment_cycle_checklist (cycle_id, item, resposta, sei, conferido_por_nome)
    SELECT v_cycle.id, i->>'item', i->>'resposta', NULLIF(TRIM(COALESCE(i->>'sei', '')), ''), v_nome
      FROM jsonb_array_elements(p_checklist) i
    ON CONFLICT (cycle_id, item) DO UPDATE
      SET resposta = EXCLUDED.resposta, sei = EXCLUDED.sei, conferido_em = NOW(),
          conferido_por = auth.uid(), conferido_por_nome = EXCLUDED.conferido_por_nome;
  END IF;

  IF v_marco = 'CONFERIDO' THEN
    IF v_cycle.status NOT IN ('RECEBIDO', 'COM_PENDENCIA', 'DEVOLVIDO') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Só é possível conferir um ciclo em conferência (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    SELECT COUNT(*), COUNT(*) FILTER (WHERE resposta = 'NAO') INTO v_respostas, v_nao
      FROM public.contract_payment_cycle_checklist
     WHERE cycle_id = v_cycle.id AND item = ANY (public.itens_checklist_pagamento());
    IF v_respostas < array_length(public.itens_checklist_pagamento(), 1) THEN
      RAISE EXCEPTION 'CHECKLIST_INCOMPLETO: Responda todos os itens do checklist (Portaria 50, Anexo I).' USING ERRCODE = '22023';
    END IF;
    IF v_nao > 0 THEN
      RAISE EXCEPTION 'CHECKLIST_COM_NAO: Há item do checklist marcado "Não": devolva o processo em vez de concluir a conferência.' USING ERRCODE = '22023';
    END IF;
    v_prazo_anterior := v_cycle.prazo_envio_ate;
    UPDATE public.contract_payment_cycles
       SET status = 'CONFERIDO', data_conferencia = p_data, prazo_envio_ate = p_prazo_novo, atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'PENDENCIA' THEN
    IF v_cycle.status NOT IN ('RECEBIDO', 'COM_PENDENCIA', 'DEVOLVIDO') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: A devolução só se registra durante a conferência (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF v_motivo IS NULL OR COALESCE(p_origem_pendencia, '') NOT IN ('FORNECEDOR', 'FISCAL') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A devolução exige o motivo e a quem foi devolvido (contratado ou área).' USING ERRCODE = '22023';
    END IF;
    UPDATE public.contract_payment_cycles
       SET status = 'COM_PENDENCIA', atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'RETORNO' THEN
    IF v_cycle.status <> 'COM_PENDENCIA' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Só um processo devolvido pode ser recebido de volta (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF p_prazo_novo IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o novo prazo de conferência.' USING ERRCODE = '22023';
    END IF;
    v_prazo_anterior := v_cycle.prazo_conferencia_ate;
    UPDATE public.contract_payment_cycles
       SET status = 'RECEBIDO', prazo_conferencia_ate = p_prazo_novo, atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'ENVIADO_CGOFI' THEN
    IF v_cycle.status <> 'CONFERIDO' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: O envio à CGOFI exige o ciclo conferido (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF v_sei IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o número do SEI do despacho.' USING ERRCODE = '22023';
    END IF;
    IF v_cycle.data_conferencia IS NOT NULL AND p_data < v_cycle.data_conferencia THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O envio não pode ser anterior à conferência (%).', v_cycle.data_conferencia USING ERRCODE = '22023';
    END IF;
    IF p_faturas IS NOT NULL AND array_length(p_faturas, 1) > 0 THEN
      FOREACH v_fatura IN ARRAY p_faturas LOOP
        IF NOT EXISTS (SELECT 1 FROM public.contrato_faturas WHERE id_fatura = v_fatura AND contract_key = v_cycle.contract_key AND NOT cancelada) THEN
          RAISE EXCEPTION 'INVALID_PAYLOAD: A fatura % não é deste contrato ou está cancelada.', v_fatura USING ERRCODE = '22023';
        END IF;
        IF EXISTS (SELECT 1 FROM public.contract_payment_cycle_faturas WHERE id_fatura = v_fatura AND cycle_id <> v_cycle.id) THEN
          RAISE EXCEPTION 'FATURA_EM_OUTRO_CICLO: A fatura % já está em outro ciclo de pagamento.', v_fatura USING ERRCODE = '23505';
        END IF;
      END LOOP;
      SELECT COALESCE(SUM(valor_liquido), 0) INTO v_soma_faturas FROM public.contrato_faturas WHERE id_fatura = ANY (p_faturas);
      IF abs(v_soma_faturas - v_cycle.valor_atesto) >= 0.01 AND v_justificativa IS NULL THEN
        RAISE EXCEPTION 'VALOR_DIVERGENTE: As faturas somam % e o ciclo % : justifique a diferença.', v_soma_faturas, v_cycle.valor_atesto USING ERRCODE = '22023';
      END IF;
      DELETE FROM public.contract_payment_cycle_faturas WHERE cycle_id = v_cycle.id;
      INSERT INTO public.contract_payment_cycle_faturas (cycle_id, id_fatura, vinculado_por)
      SELECT v_cycle.id, f, 'USUARIO' FROM unnest(p_faturas) f;
    END IF;
    v_prazo_anterior := v_cycle.cobrar_cgofi_ate;
    UPDATE public.contract_payment_cycles
       SET status = 'ENVIADO_CGOFI', documento_despacho_sei = v_sei, data_envio_cgofi = p_data, cobrar_cgofi_ate = p_prazo_novo,
           colog_enviado_em = CASE WHEN COALESCE(p_enviar_colog, FALSE) THEN p_data ELSE colog_enviado_em END,
           colog_sei = CASE WHEN COALESCE(p_enviar_colog, FALSE) THEN v_sei ELSE colog_sei END,
           atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'DEVOLVIDO' THEN
    IF v_cycle.status NOT IN ('ENVIADO_CGOFI', 'LIQUIDADO') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Só um ciclo enviado à CGOFI pode ser devolvido (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF v_motivo IS NULL OR p_prazo_novo IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A devolução exige o motivo e o novo prazo de conferência.' USING ERRCODE = '22023';
    END IF;
    v_prazo_anterior := v_cycle.prazo_conferencia_ate;
    UPDATE public.contract_payment_cycles
       SET status = 'DEVOLVIDO', documento_despacho_sei = NULL, data_envio_cgofi = NULL, data_conferencia = NULL,
           data_liquidacao = NULL, numero_np = NULL,
           prazo_conferencia_ate = p_prazo_novo, prazo_envio_ate = NULL, cobrar_cgofi_ate = NULL, atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'PAGO' THEN
    -- Lançamento à mão (a conciliação faz sozinha quando a fatura tem OB): a OB tem de existir no Tesouro,
    -- ou o lançamento precisa de justificativa.
    IF v_cycle.status NOT IN ('ENVIADO_CGOFI', 'LIQUIDADO') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: O pagamento só se confirma depois do envio à CGOFI (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF v_ob IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o número da ordem bancária.' USING ERRCODE = '22023';
    END IF;
    -- Migration 355: também a OB do Portal da Transparência (pagamento das faturas sem NP, migrations 350-352), que o
    -- Tesouro não traz porque não há NP para consultar.
    IF NOT EXISTS (SELECT 1 FROM public.ordens_bancarias WHERE numero = UPPER(v_ob) AND NOT cancelada)
       AND NOT EXISTS (SELECT 1 FROM public.ordens_bancarias_portal WHERE numero = UPPER(v_ob))
       AND v_justificativa IS NULL THEN
      RAISE EXCEPTION 'OB_NAO_ENCONTRADA: A ordem bancária % não foi encontrada no Tesouro nem no Portal da Transparência: confira o número ou justifique.', v_ob USING ERRCODE = '22023';
    END IF;
    UPDATE public.contract_payment_cycles
       SET status = 'PAGO', numero_ordem_bancaria = UPPER(v_ob), data_ordem_bancaria = p_data,
           concluido_em = NOW(), concluido_por = COALESCE(v_nome, responsavel_nome), atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'ENVIADO_COLOG' THEN
    IF v_cycle.status NOT IN ('ENVIADO_CGOFI', 'LIQUIDADO', 'PAGO') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: O envio à COLOG é feito junto ou depois do envio à CGOFI (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF v_sei IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o número do SEI do despacho à COLOG.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.contract_payment_cycles
       SET colog_enviado_em = p_data, colog_sei = v_sei, atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSIF v_marco = 'PRORROGACAO_LIQUIDACAO' THEN
    IF v_cycle.status NOT IN ('RECEBIDO', 'COM_PENDENCIA', 'CONFERIDO', 'DEVOLVIDO', 'ENVIADO_CGOFI') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Só se prorroga a liquidação antes de ela acontecer (situação atual: %).', v_cycle.status USING ERRCODE = '22023';
    END IF;
    IF v_cycle.liquidacao_prorrogada THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: O prazo de liquidação já foi prorrogado uma vez (IN 77 art. 7º § 3º).' USING ERRCODE = '22023';
    END IF;
    IF v_justificativa IS NULL THEN
      RAISE EXCEPTION 'PRAZO_JUSTIFICATIVA_REQUIRED: A prorrogação exige justificativa (diligência).' USING ERRCODE = '22023';
    END IF;
    UPDATE public.contract_payment_cycles
       SET liquidacao_prorrogada = TRUE, atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;

  ELSE -- CANCELADO
    IF v_motivo IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O cancelamento exige o motivo.' USING ERRCODE = '22023';
    END IF;
    DELETE FROM public.contract_payment_cycle_faturas WHERE cycle_id = v_cycle.id;
    UPDATE public.contract_payment_cycles
       SET status = 'CANCELADO', concluido_em = NOW(), concluido_por = COALESCE(v_nome, responsavel_nome), atualizado_em = NOW()
     WHERE id = v_cycle.id RETURNING * INTO v_record;
  END IF;

  INSERT INTO public.contract_payment_cycle_events (
    cycle_id, tipo, data_evento, sei, numero_ob, motivo, origem_pendencia, prazo_anterior, prazo_novo, justificativa,
    registrado_por_nome, regularidade_verificada
  ) VALUES (
    v_cycle.id, v_marco, p_data, v_sei, UPPER(v_ob), v_motivo, NULLIF(TRIM(COALESCE(p_origem_pendencia, '')), ''),
    v_prazo_anterior, p_prazo_novo, v_justificativa, v_nome,
    CASE WHEN v_marco = 'CONFERIDO' THEN TRUE ELSE NULL END
  );

  IF v_marco = 'ENVIADO_CGOFI' AND COALESCE(p_enviar_colog, FALSE) THEN
    INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, sei, registrado_por_nome)
    VALUES (v_cycle.id, 'ENVIADO_COLOG', p_data, v_sei, v_nome);
  END IF;

  IF v_alongado AND v_justificativa IS NOT NULL AND v_marco IN ('CONFERIDO', 'ENVIADO_CGOFI', 'RETORNO') THEN
    INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, prazo_anterior, prazo_novo, justificativa, registrado_por_nome)
    VALUES (v_cycle.id, 'PRAZO_ALONGADO', p_data, p_prazo_padrao, p_prazo_novo, v_justificativa, v_nome);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'cycle', jsonb_build_object(
      'id', v_record.id, 'cycle_key', v_record.cycle_key, 'status', v_record.status,
      'data_conferencia', v_record.data_conferencia, 'data_envio_cgofi', v_record.data_envio_cgofi,
      'documento_despacho_sei', v_record.documento_despacho_sei,
      'numero_ordem_bancaria', v_record.numero_ordem_bancaria, 'data_ordem_bancaria', v_record.data_ordem_bancaria,
      'prazo_conferencia_ate', v_record.prazo_conferencia_ate, 'prazo_envio_ate', v_record.prazo_envio_ate,
      'cobrar_cgofi_ate', v_record.cobrar_cgofi_ate, 'colog_enviado_em', v_record.colog_enviado_em,
      'atualizado_em', v_record.atualizado_em
    )
  );
END;
$function$;
