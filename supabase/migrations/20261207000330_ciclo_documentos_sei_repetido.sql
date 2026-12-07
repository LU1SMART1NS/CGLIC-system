-- Abrir ciclo com várias notas que compartilham o mesmo SEI (atesto ou NF) falhava com
-- "duplicate key ... contract_payment_cycle_documents_cycle_id_sei_key".
-- Um documento SEI é registrado uma vez por ciclo; repetições nos itens são ignoradas.
CREATE OR REPLACE FUNCTION public.create_payment_cycle_atomic(
  p_contract_key VARCHAR(150),
  p_data_assinatura_atesto DATE,
  p_data_recebimento DATE,
  p_data_vencimento_fatura DATE,
  p_numero_processo_pagamento_sei VARCHAR(50),
  p_itens JSONB,
  p_prazo_conferencia_ate DATE DEFAULT NULL,
  p_prazo_padrao DATE DEFAULT NULL,
  p_justificativa_prazo TEXT DEFAULT NULL,
  p_responsavel_nome VARCHAR(150) DEFAULT NULL,
  p_responsavel_user_id UUID DEFAULT NULL,
  p_observacoes TEXT DEFAULT NULL,
  p_registrado_por_nome VARCHAR(150) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_contract_key VARCHAR(150) := TRIM(COALESCE(p_contract_key, ''));
  v_processo VARCHAR(50) := NULLIF(TRIM(COALESCE(p_numero_processo_pagamento_sei, '')), '');
  v_competencia VARCHAR(7);
  v_item JSONB;
  v_ordem INTEGER := 0;
  v_atesto_sei VARCHAR(100);
  v_empenho VARCHAR(150);
  v_total NUMERIC(18, 2) := 0;
  v_cycle_key VARCHAR(180);
  v_record RECORD;
  v_justificativa TEXT := NULLIF(TRIM(COALESCE(p_justificativa_prazo, '')), '');
  v_nome VARCHAR(150) := NULLIF(TRIM(COALESCE(p_registrado_por_nome, '')), '');
  v_alongado BOOLEAN := FALSE;
BEGIN
  IF NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a gestores e administradores.' USING ERRCODE = '42501';
  END IF;
  IF v_contract_key = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha o contrato.' USING ERRCODE = '22023';
  END IF;
  IF p_data_assinatura_atesto IS NULL OR p_data_recebimento IS NULL OR p_data_vencimento_fatura IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A data do atesto, a chegada à CGLIC e o vencimento são obrigatórios.' USING ERRCODE = '22023';
  END IF;
  IF p_data_recebimento < p_data_assinatura_atesto THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A chegada à CGLIC não pode ser anterior ao atesto.' USING ERRCODE = '22023';
  END IF;
  IF v_processo IS NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o processo SEI de pagamento (um processo por pagamento, Portaria 50 art. 5º § 1º).' USING ERRCODE = '22023';
  END IF;
  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe ao menos uma nota fiscal no item "DO PAGAMENTO".' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_itens) > 50 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: No máximo 50 notas fiscais por ciclo.' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    IF NULLIF(TRIM(COALESCE(v_item->>'nota_fiscal', '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(v_item->>'atesto_sei', '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(v_item->>'empenho_canonical_key', '')), '') IS NULL
       OR NULLIF(v_item->>'valor_bruto', '') IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Cada nota fiscal precisa do número, do SEI do atesto, do empenho e do valor bruto.' USING ERRCODE = '22023';
    END IF;
    IF COALESCE(NULLIF(v_item->>'juros_multa', '')::NUMERIC, 0) > 0 AND NULLIF(TRIM(COALESCE(v_item->>'justificativa_juros', '')), '') IS NULL THEN
      RAISE EXCEPTION 'JUROS_JUSTIFICATIVA_REQUIRED: Pagamento com juros ou multa exige justificativa (Portaria 50 art. 5º § 7º).' USING ERRCODE = '22023';
    END IF;
    v_atesto_sei := COALESCE(v_atesto_sei, TRIM(v_item->>'atesto_sei'));
    v_empenho := COALESCE(v_empenho, TRIM(v_item->>'empenho_canonical_key'));
    v_total := v_total + (v_item->>'valor_bruto')::NUMERIC + COALESCE(NULLIF(v_item->>'juros_multa', '')::NUMERIC, 0)
             - COALESCE(NULLIF(v_item->>'glosa', '')::NUMERIC, 0) - COALESCE(NULLIF(v_item->>'desconto', '')::NUMERIC, 0);
  END LOOP;

  IF p_prazo_conferencia_ate IS NOT NULL THEN
    IF p_prazo_conferencia_ate < p_data_recebimento THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O prazo de conferência não pode ser anterior à chegada.' USING ERRCODE = '22023';
    END IF;
    v_alongado := p_prazo_padrao IS NOT NULL AND p_prazo_conferencia_ate > p_prazo_padrao;
    IF v_alongado AND v_justificativa IS NULL THEN
      RAISE EXCEPTION 'PRAZO_JUSTIFICATIVA_REQUIRED: Prazo além do padrão exige justificativa.' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- O processo SEI de pagamento entra no cadastro de processos se ainda não estiver lá.
  INSERT INTO public.processos_sei (id, numero_processo_sei, descricao_objeto)
  VALUES (v_processo, v_processo, 'Processo de pagamento')
  ON CONFLICT (numero_processo_sei) DO NOTHING;

  v_competencia := to_char(p_data_assinatura_atesto, 'YYYY-MM');
  v_cycle_key := public.build_payment_cycle_key(v_contract_key, v_competencia, v_atesto_sei);
  IF EXISTS (SELECT 1 FROM public.contract_payment_cycles WHERE cycle_key = v_cycle_key) THEN
    RAISE EXCEPTION 'PAYMENT_CYCLE_ALREADY_EXISTS: Já existe um ciclo deste contrato com este atesto ("%").', v_cycle_key USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.contract_payment_cycles (
    cycle_key, contract_key, competencia, empenho_canonical_key, numero_processo_pagamento_sei,
    documento_atesto_sei, numero_notas_fiscais, valor_atesto,
    data_assinatura_atesto, data_recebimento, data_vencimento_fatura, prazo_conferencia_ate,
    responsavel_nome, responsavel_user_id, observacoes, origem_dado, status
  ) VALUES (
    v_cycle_key, v_contract_key, v_competencia, v_empenho, v_processo,
    v_atesto_sei, jsonb_array_length(p_itens), v_total,
    p_data_assinatura_atesto, p_data_recebimento, p_data_vencimento_fatura, p_prazo_conferencia_ate,
    NULLIF(TRIM(COALESCE(p_responsavel_nome, '')), ''), p_responsavel_user_id, NULLIF(TRIM(COALESCE(p_observacoes, '')), ''), 'MANUAL', 'RECEBIDO'
  )
  RETURNING * INTO v_record;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    v_ordem := v_ordem + 1;
    INSERT INTO public.contract_payment_cycle_itens (
      cycle_id, ordem, nota_fiscal, nota_fiscal_sei, atesto_sei, empenho_canonical_key, subelemento,
      valor_bruto, juros_multa, glosa, desconto, justificativa_juros
    ) VALUES (
      v_record.id, v_ordem, TRIM(v_item->>'nota_fiscal'), NULLIF(TRIM(COALESCE(v_item->>'nota_fiscal_sei', '')), ''),
      TRIM(v_item->>'atesto_sei'), TRIM(v_item->>'empenho_canonical_key'), NULLIF(TRIM(COALESCE(v_item->>'subelemento', '')), ''),
      (v_item->>'valor_bruto')::NUMERIC, COALESCE(NULLIF(v_item->>'juros_multa', '')::NUMERIC, 0),
      COALESCE(NULLIF(v_item->>'glosa', '')::NUMERIC, 0), COALESCE(NULLIF(v_item->>'desconto', '')::NUMERIC, 0),
      NULLIF(TRIM(COALESCE(v_item->>'justificativa_juros', '')), '')
    );
    -- Os documentos do ciclo continuam sendo a NF e o atesto de cada item.
    INSERT INTO public.contract_payment_cycle_documents (cycle_id, tipo, numero, sei, valor, data_recebimento)
    VALUES (v_record.id, 'Termo de Atesto', NULL, TRIM(v_item->>'atesto_sei'), NULL, p_data_recebimento)
    ON CONFLICT (cycle_id, sei) DO NOTHING;
    IF NULLIF(TRIM(COALESCE(v_item->>'nota_fiscal_sei', '')), '') IS NOT NULL THEN
      INSERT INTO public.contract_payment_cycle_documents (cycle_id, tipo, numero, sei, valor, data_recebimento)
      VALUES (v_record.id, 'Nota Fiscal Eletrônica', TRIM(v_item->>'nota_fiscal'), TRIM(v_item->>'nota_fiscal_sei'),
              (v_item->>'valor_bruto')::NUMERIC, p_data_recebimento)
      ON CONFLICT (cycle_id, sei) DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, sei, registrado_por_nome)
  VALUES (v_record.id, 'RECEBIDO', p_data_recebimento, v_atesto_sei, v_nome);

  IF v_alongado THEN
    INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, prazo_anterior, prazo_novo, justificativa, registrado_por_nome)
    VALUES (v_record.id, 'PRAZO_ALONGADO', p_data_recebimento, p_prazo_padrao, p_prazo_conferencia_ate, v_justificativa, v_nome);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'cycle', jsonb_build_object(
      'id', v_record.id, 'cycle_key', v_record.cycle_key, 'contract_key', v_record.contract_key,
      'competencia', v_record.competencia, 'status', v_record.status, 'valor_atesto', v_record.valor_atesto,
      'criado_em', v_record.criado_em
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_payment_cycle_atomic(
  VARCHAR, DATE, DATE, DATE, VARCHAR, JSONB, DATE, DATE, TEXT, VARCHAR, UUID, TEXT, VARCHAR
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_payment_cycle_atomic(
  VARCHAR, DATE, DATE, DATE, VARCHAR, JSONB, DATE, DATE, TEXT, VARCHAR, UUID, TEXT, VARCHAR
) TO authenticated;
