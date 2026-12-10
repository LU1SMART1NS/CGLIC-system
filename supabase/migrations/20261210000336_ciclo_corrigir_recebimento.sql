-- ==============================================================================
-- Ciclo de pagamento: Corrigir dados do recebimento (10/12/2026)
-- ==============================================================================
-- Depois de aberto, o ciclo não deixava corrigir o que foi informado na abertura (processo SEI, datas do atesto e
-- da chegada, vencimento, prazo de conferência, notas do "Do pagamento"). O primeiro uso do Voltar etapa (10/12/2026)
-- foi justamente para corrigir o prazo de conferência. O Voltar etapa (migration 335) leva o ciclo até o Recebido, mas
-- ali não havia o que corrigir: só cancelar e abrir outro.
--
-- corrigir_recebimento_ciclo: enquanto o ciclo está em conferência (Em conferência, Devolvido para correção ou
-- Devolvido pela CGOFI), troca esses dados com motivo de 10 letras ou mais e registra CORRECAO no histórico com o
-- que mudou. A identidade do ciclo (cycle_key) não muda; responsável e checklist ficam como estão. Prazo de
-- conferência além do padrão exige justificativa, como na abertura (registro PRAZO_ALONGADO).
-- ==============================================================================

ALTER TABLE public.contract_payment_cycle_events DROP CONSTRAINT IF EXISTS contract_payment_cycle_events_tipo_check;
ALTER TABLE public.contract_payment_cycle_events
  ADD CONSTRAINT contract_payment_cycle_events_tipo_check
  CHECK (tipo IN (
    'RECEBIDO', 'CONFERIDO', 'PENDENCIA', 'RETORNO', 'ENVIADO_CGOFI', 'DEVOLVIDO', 'LIQUIDADO', 'PAGO', 'OB_CANCELADA',
    'CANCELADO', 'PRAZO_ALONGADO', 'PRORROGACAO_LIQUIDACAO', 'ENVIADO_COLOG', 'FATURA_VINCULADA', 'VOLTA', 'CORRECAO'
  ));

CREATE OR REPLACE FUNCTION public.corrigir_recebimento_ciclo(
  p_cycle_key VARCHAR(180),
  p_data_assinatura_atesto DATE,
  p_data_recebimento DATE,
  p_data_vencimento_fatura DATE,
  p_numero_processo_pagamento_sei VARCHAR(50),
  p_itens JSONB,
  p_motivo TEXT,
  p_registrado_por_nome VARCHAR(150) DEFAULT NULL,
  p_prazo_conferencia_ate DATE DEFAULT NULL,
  p_prazo_padrao DATE DEFAULT NULL,
  p_justificativa_prazo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_processo VARCHAR(50) := NULLIF(TRIM(COALESCE(p_numero_processo_pagamento_sei, '')), '');
  v_motivo   TEXT := btrim(COALESCE(p_motivo, ''));
  v_nome     VARCHAR(150) := left(COALESCE(NULLIF(btrim(COALESCE(p_registrado_por_nome, '')), ''), public.nome_do_usuario_logado()), 150);
  v_hoje     DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_cycle    public.contract_payment_cycles%ROWTYPE;
  v_item     JSONB;
  v_ordem    INTEGER := 0;
  v_atesto_sei VARCHAR(100);
  v_empenho  VARCHAR(150);
  v_total    NUMERIC(18, 2) := 0;
  v_primeiro_passo DATE;
  v_itens_antes TEXT;
  v_itens_depois TEXT;
  v_mudou    TEXT[] := ARRAY[]::TEXT[];
  v_sei_antigos TEXT[];
  v_prazo    DATE;
  v_just_prazo TEXT := NULLIF(btrim(COALESCE(p_justificativa_prazo, '')), '');
  v_alongado BOOLEAN := FALSE;
BEGIN
  IF NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a gestores e administradores.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cycle FROM public.contract_payment_cycles WHERE cycle_key = btrim(COALESCE(p_cycle_key, '')) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_CYCLE_NOT_FOUND: Ciclo de pagamento "%" não encontrado.', p_cycle_key USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(v_cycle.contract_key, NULL);

  IF v_cycle.status NOT IN ('RECEBIDO', 'COM_PENDENCIA', 'DEVOLVIDO') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Os dados do recebimento só se corrigem com o ciclo em conferência (situação atual: %). Use Voltar etapa antes.', v_cycle.status USING ERRCODE = '22023';
  END IF;
  IF char_length(v_motivo) < 10 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o motivo da correção (10 letras ou mais).' USING ERRCODE = '22023';
  END IF;

  -- As mesmas regras da abertura (create_payment_cycle_atomic, migration 330).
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
  IF v_total < 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Glosa e desconto não podem passar do valor bruto mais juros.' USING ERRCODE = '22023';
  END IF;

  -- Prazo de conferência: sem valor novo, fica o que está.
  v_prazo := COALESCE(p_prazo_conferencia_ate, v_cycle.prazo_conferencia_ate);
  IF v_prazo IS NOT NULL AND v_prazo < p_data_recebimento THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O prazo de conferência não pode ser anterior à chegada.' USING ERRCODE = '22023';
  END IF;
  IF v_prazo IS DISTINCT FROM v_cycle.prazo_conferencia_ate THEN
    v_alongado := p_prazo_padrao IS NOT NULL AND v_prazo > p_prazo_padrao;
    IF v_alongado AND v_just_prazo IS NULL THEN
      RAISE EXCEPTION 'PRAZO_JUSTIFICATIVA_REQUIRED: Prazo além do padrão exige justificativa.' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- A chegada não pode ficar depois de um passo já registrado (conferência, devolução...).
  SELECT MIN(data_evento) INTO v_primeiro_passo FROM public.contract_payment_cycle_events
   WHERE cycle_id = v_cycle.id AND NOT desfeito AND tipo NOT IN ('RECEBIDO', 'PRAZO_ALONGADO', 'VOLTA', 'CORRECAO');
  IF v_primeiro_passo IS NOT NULL AND p_data_recebimento > v_primeiro_passo THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A chegada à CGLIC não pode ser depois de um passo já registrado no ciclo (%).', to_char(v_primeiro_passo, 'DD/MM/YYYY') USING ERRCODE = '22023';
  END IF;

  -- O que mudou, para o histórico.
  SELECT string_agg(i.nota_fiscal || ' ' || i.valor_a_pagar::TEXT || ' ' || i.empenho_canonical_key || ' ' || i.atesto_sei, '; ' ORDER BY i.ordem)
    INTO v_itens_antes FROM public.contract_payment_cycle_itens i WHERE i.cycle_id = v_cycle.id;
  SELECT string_agg(TRIM(x->>'nota_fiscal') || ' ' ||
           ((x->>'valor_bruto')::NUMERIC + COALESCE(NULLIF(x->>'juros_multa', '')::NUMERIC, 0)
            - COALESCE(NULLIF(x->>'glosa', '')::NUMERIC, 0) - COALESCE(NULLIF(x->>'desconto', '')::NUMERIC, 0))::NUMERIC(18, 2)::TEXT
           || ' ' || TRIM(x->>'empenho_canonical_key') || ' ' || TRIM(x->>'atesto_sei'), '; ' ORDER BY n)
    INTO v_itens_depois FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS t(x, n);
  IF v_cycle.numero_processo_pagamento_sei IS DISTINCT FROM v_processo THEN
    v_mudou := v_mudou || format('processo %s → %s', COALESCE(v_cycle.numero_processo_pagamento_sei, '—'), v_processo);
  END IF;
  IF v_cycle.data_assinatura_atesto IS DISTINCT FROM p_data_assinatura_atesto THEN
    v_mudou := v_mudou || format('atesto %s → %s', to_char(v_cycle.data_assinatura_atesto, 'DD/MM/YYYY'), to_char(p_data_assinatura_atesto, 'DD/MM/YYYY'));
  END IF;
  IF v_cycle.data_recebimento IS DISTINCT FROM p_data_recebimento THEN
    v_mudou := v_mudou || format('chegada %s → %s', to_char(v_cycle.data_recebimento, 'DD/MM/YYYY'), to_char(p_data_recebimento, 'DD/MM/YYYY'));
  END IF;
  IF v_cycle.data_vencimento_fatura IS DISTINCT FROM p_data_vencimento_fatura THEN
    v_mudou := v_mudou || format('vencimento %s → %s', to_char(v_cycle.data_vencimento_fatura, 'DD/MM/YYYY'), to_char(p_data_vencimento_fatura, 'DD/MM/YYYY'));
  END IF;
  IF v_cycle.prazo_conferencia_ate IS DISTINCT FROM v_prazo THEN
    v_mudou := v_mudou || format('prazo de conferência %s → %s', COALESCE(to_char(v_cycle.prazo_conferencia_ate, 'DD/MM/YYYY'), '—'), to_char(v_prazo, 'DD/MM/YYYY'));
  END IF;
  IF v_cycle.valor_atesto IS DISTINCT FROM v_total THEN
    v_mudou := v_mudou || format('valor R$ %s → R$ %s',
      replace(replace(replace(to_char(v_cycle.valor_atesto, 'FM999G999G999G990D00'), ',', '#'), '.', ','), '#', '.'),
      replace(replace(replace(to_char(v_total, 'FM999G999G999G990D00'), ',', '#'), '.', ','), '#', '.'));
  END IF;
  IF v_itens_antes IS DISTINCT FROM v_itens_depois THEN
    v_mudou := v_mudou || 'notas do "Do pagamento"'::TEXT;
  END IF;
  IF cardinality(v_mudou) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Nada mudou nos dados do recebimento.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.processos_sei (id, numero_processo_sei, descricao_objeto)
  VALUES (v_processo, v_processo, 'Processo de pagamento')
  ON CONFLICT (numero_processo_sei) DO NOTHING;

  -- Documentos que vinham das notas antigas saem; os incluídos à mão ficam.
  SELECT array_agg(DISTINCT s) INTO v_sei_antigos FROM (
    SELECT atesto_sei AS s FROM public.contract_payment_cycle_itens WHERE cycle_id = v_cycle.id
    UNION SELECT nota_fiscal_sei FROM public.contract_payment_cycle_itens WHERE cycle_id = v_cycle.id AND nota_fiscal_sei IS NOT NULL
  ) x;
  DELETE FROM public.contract_payment_cycle_documents
   WHERE cycle_id = v_cycle.id AND sei = ANY (COALESCE(v_sei_antigos, ARRAY[]::TEXT[]))
     AND tipo IN ('Termo de Atesto', 'Nota Fiscal Eletrônica');
  DELETE FROM public.contract_payment_cycle_itens WHERE cycle_id = v_cycle.id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    v_ordem := v_ordem + 1;
    INSERT INTO public.contract_payment_cycle_itens (
      cycle_id, ordem, nota_fiscal, nota_fiscal_sei, atesto_sei, empenho_canonical_key, subelemento,
      valor_bruto, juros_multa, glosa, desconto, justificativa_juros
    ) VALUES (
      v_cycle.id, v_ordem, TRIM(v_item->>'nota_fiscal'), NULLIF(TRIM(COALESCE(v_item->>'nota_fiscal_sei', '')), ''),
      TRIM(v_item->>'atesto_sei'), TRIM(v_item->>'empenho_canonical_key'), NULLIF(TRIM(COALESCE(v_item->>'subelemento', '')), ''),
      (v_item->>'valor_bruto')::NUMERIC, COALESCE(NULLIF(v_item->>'juros_multa', '')::NUMERIC, 0),
      COALESCE(NULLIF(v_item->>'glosa', '')::NUMERIC, 0), COALESCE(NULLIF(v_item->>'desconto', '')::NUMERIC, 0),
      NULLIF(TRIM(COALESCE(v_item->>'justificativa_juros', '')), '')
    );
    INSERT INTO public.contract_payment_cycle_documents (cycle_id, tipo, numero, sei, valor, data_recebimento)
    VALUES (v_cycle.id, 'Termo de Atesto', NULL, TRIM(v_item->>'atesto_sei'), NULL, p_data_recebimento)
    ON CONFLICT (cycle_id, sei) DO NOTHING;
    IF NULLIF(TRIM(COALESCE(v_item->>'nota_fiscal_sei', '')), '') IS NOT NULL THEN
      INSERT INTO public.contract_payment_cycle_documents (cycle_id, tipo, numero, sei, valor, data_recebimento)
      VALUES (v_cycle.id, 'Nota Fiscal Eletrônica', TRIM(v_item->>'nota_fiscal'), TRIM(v_item->>'nota_fiscal_sei'),
              (v_item->>'valor_bruto')::NUMERIC, p_data_recebimento)
      ON CONFLICT (cycle_id, sei) DO NOTHING;
    END IF;
  END LOOP;

  UPDATE public.contract_payment_cycles
     SET numero_processo_pagamento_sei = v_processo, data_assinatura_atesto = p_data_assinatura_atesto,
         data_recebimento = p_data_recebimento, data_vencimento_fatura = p_data_vencimento_fatura,
         documento_atesto_sei = v_atesto_sei, empenho_canonical_key = v_empenho,
         numero_notas_fiscais = jsonb_array_length(p_itens), valor_atesto = v_total, prazo_conferencia_ate = v_prazo,
         atualizado_em = NOW()
   WHERE id = v_cycle.id;

  -- O marco Recebido acompanha a chegada e o atesto corrigidos.
  UPDATE public.contract_payment_cycle_events
     SET data_evento = p_data_recebimento, sei = v_atesto_sei
   WHERE cycle_id = v_cycle.id AND tipo = 'RECEBIDO';

  INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, motivo, justificativa, registrado_por_nome)
  VALUES (v_cycle.id, 'CORRECAO', v_hoje, left(v_motivo, 1000), array_to_string(v_mudou, '; '), v_nome);

  IF v_alongado THEN
    INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, prazo_anterior, prazo_novo, justificativa, registrado_por_nome)
    VALUES (v_cycle.id, 'PRAZO_ALONGADO', v_hoje, v_cycle.prazo_conferencia_ate, v_prazo, v_just_prazo, v_nome);
  END IF;

  RETURN jsonb_build_object('success', true, 'cycle_key', v_cycle.cycle_key, 'valor_atesto', v_total, 'mudou', to_jsonb(v_mudou));
END;
$$;

REVOKE ALL ON FUNCTION public.corrigir_recebimento_ciclo(VARCHAR, DATE, DATE, DATE, VARCHAR, JSONB, TEXT, VARCHAR, DATE, DATE, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.corrigir_recebimento_ciclo(VARCHAR, DATE, DATE, DATE, VARCHAR, JSONB, TEXT, VARCHAR, DATE, DATE, TEXT) TO authenticated;
