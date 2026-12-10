-- ==============================================================================
-- Ciclo de pagamento: Voltar etapa (10/12/2026)
-- ==============================================================================
-- O ciclo só andava para a frente (register_payment_cycle_marco_atomic): um marco registrado por engano, com SEI ou
-- data errados, não tinha como ser corrigido. Mesmo padrão da Fiscalização e do pedido de emenda (migration 273):
-- desfaz só o último passo, com motivo de 10 letras ou mais; o passo desfeito continua no histórico (riscado) e entra
-- um registro VOLTA com o motivo.
--
-- Não volta: o primeiro marco (Recebido: se foi aberto por engano, cancela-se), e o que o sistema registrou sozinho
-- (Liquidado, Pago e OB cancelada pela conciliação com o SIAFI/Tesouro), porque a conciliação registraria de novo.
-- Pago lançado à mão volta (OB digitada errada).
--
-- 1) contract_payment_cycle_events ganha desfeito e o tipo VOLTA.
-- 2) ciclo_status_apos_evento: a situação que cada marco deixa.
-- 3) voltar_etapa_ciclo_pagamento: desfaz o último marco.
-- ==============================================================================

-- 1) Histórico ---------------------------------------------------------------------------------------------------
ALTER TABLE public.contract_payment_cycle_events
  ADD COLUMN IF NOT EXISTS desfeito BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.contract_payment_cycle_events.desfeito IS
  'Passo desfeito pelo Voltar etapa (migration 335): fica no histórico, riscado, e não conta para a situação do ciclo.';

ALTER TABLE public.contract_payment_cycle_events DROP CONSTRAINT IF EXISTS contract_payment_cycle_events_tipo_check;
ALTER TABLE public.contract_payment_cycle_events
  ADD CONSTRAINT contract_payment_cycle_events_tipo_check
  CHECK (tipo IN (
    'RECEBIDO', 'CONFERIDO', 'PENDENCIA', 'RETORNO', 'ENVIADO_CGOFI', 'DEVOLVIDO', 'LIQUIDADO', 'PAGO', 'OB_CANCELADA',
    'CANCELADO', 'PRAZO_ALONGADO', 'PRORROGACAO_LIQUIDACAO', 'ENVIADO_COLOG', 'FATURA_VINCULADA', 'VOLTA'
  ));

-- 2) Situação que cada marco deixa -------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ciclo_status_apos_evento(p_tipo TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_tipo
    WHEN 'RECEBIDO' THEN 'RECEBIDO'
    WHEN 'CONFERIDO' THEN 'CONFERIDO'
    WHEN 'PENDENCIA' THEN 'COM_PENDENCIA'
    WHEN 'RETORNO' THEN 'RECEBIDO'
    WHEN 'ENVIADO_CGOFI' THEN 'ENVIADO_CGOFI'
    WHEN 'DEVOLVIDO' THEN 'DEVOLVIDO'
    WHEN 'LIQUIDADO' THEN 'LIQUIDADO'
    WHEN 'PAGO' THEN 'PAGO'
    WHEN 'OB_CANCELADA' THEN 'LIQUIDADO'
    WHEN 'CANCELADO' THEN 'CANCELADO'
  END
$$;
REVOKE ALL ON FUNCTION public.ciclo_status_apos_evento(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ciclo_status_apos_evento(TEXT) TO authenticated, service_role;

-- 3) Voltar um passo ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voltar_etapa_ciclo_pagamento(
  p_cycle_key VARCHAR(180),
  p_motivo TEXT,
  p_registrado_por_nome VARCHAR(150) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_marcos CONSTANT TEXT[] := ARRAY['RECEBIDO', 'CONFERIDO', 'PENDENCIA', 'RETORNO', 'ENVIADO_CGOFI', 'DEVOLVIDO',
                                    'LIQUIDADO', 'PAGO', 'OB_CANCELADA', 'CANCELADO'];
  v_motivo   TEXT := btrim(COALESCE(p_motivo, ''));
  v_nome     VARCHAR(150) := left(COALESCE(NULLIF(btrim(COALESCE(p_registrado_por_nome, '')), ''), public.nome_do_usuario_logado()), 150);
  v_hoje     DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
  v_cycle    public.contract_payment_cycles%ROWTYPE;
  v_ultimo   public.contract_payment_cycle_events%ROWTYPE;
  v_anterior public.contract_payment_cycle_events%ROWTYPE;
  v_envio    public.contract_payment_cycle_events%ROWTYPE;
  v_confer   public.contract_payment_cycle_events%ROWTYPE;
  v_liquid   public.contract_payment_cycle_events%ROWTYPE;
  v_status   TEXT;
  v_colog    BOOLEAN;
BEGIN
  IF NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a gestores e administradores.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cycle FROM public.contract_payment_cycles WHERE cycle_key = btrim(COALESCE(p_cycle_key, '')) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_CYCLE_NOT_FOUND: Ciclo de pagamento "%" não encontrado.', p_cycle_key USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(v_cycle.contract_key, NULL);

  IF char_length(v_motivo) < 10 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o motivo (10 letras ou mais).' USING ERRCODE = '22023';
  END IF;

  -- O passo em vigor: o marco mais novo ainda não desfeito.
  SELECT * INTO v_ultimo FROM public.contract_payment_cycle_events
   WHERE cycle_id = v_cycle.id AND NOT desfeito AND tipo = ANY (c_marcos)
   ORDER BY created_at DESC, id DESC LIMIT 1;
  IF NOT FOUND OR v_ultimo.tipo = 'RECEBIDO' THEN
    RAISE EXCEPTION 'SEM_PASSO_ANTERIOR: O ciclo está no primeiro marco (Recebido): não há etapa para voltar. Se foi aberto por engano, cancele o ciclo.' USING ERRCODE = '22023';
  END IF;
  IF v_ultimo.automatico THEN
    RAISE EXCEPTION 'PASSO_DO_SISTEMA: "%" foi registrado pelo sistema a partir do SIAFI/Tesouro e não volta por aqui. Se a CGOFI devolveu o processo, use Registrar resultado da CGOFI.', v_ultimo.tipo USING ERRCODE = '22023';
  END IF;
  IF public.ciclo_status_apos_evento(v_ultimo.tipo) IS DISTINCT FROM v_cycle.status THEN
    RAISE EXCEPTION 'HISTORICO_DIVERGENTE: O histórico do ciclo (último passo %) não bate com a situação (%). Peça ao coordenador para conferir.', v_ultimo.tipo, v_cycle.status USING ERRCODE = '22023';
  END IF;

  -- A situação antes dele: a do marco anterior (sem nenhum, o ciclo estava recebido).
  SELECT * INTO v_anterior FROM public.contract_payment_cycle_events
   WHERE cycle_id = v_cycle.id AND NOT desfeito AND tipo = ANY (c_marcos) AND created_at < v_ultimo.created_at
   ORDER BY created_at DESC, id DESC LIMIT 1;
  v_status := COALESCE(public.ciclo_status_apos_evento(v_anterior.tipo), 'RECEBIDO');

  IF v_ultimo.tipo = 'CONFERIDO' THEN
    UPDATE public.contract_payment_cycles
       SET status = v_status, data_conferencia = NULL, prazo_envio_ate = v_ultimo.prazo_anterior, atualizado_em = NOW()
     WHERE id = v_cycle.id;

  ELSIF v_ultimo.tipo = 'PENDENCIA' THEN
    UPDATE public.contract_payment_cycles SET status = v_status, atualizado_em = NOW() WHERE id = v_cycle.id;

  ELSIF v_ultimo.tipo = 'RETORNO' THEN
    UPDATE public.contract_payment_cycles
       SET status = v_status, prazo_conferencia_ate = COALESCE(v_ultimo.prazo_anterior, prazo_conferencia_ate), atualizado_em = NOW()
     WHERE id = v_cycle.id;

  ELSIF v_ultimo.tipo = 'ENVIADO_CGOFI' THEN
    -- O envio à COLOG feito junto (mesmo registro) sai com ele; um envio à COLOG feito depois fica.
    v_colog := EXISTS (SELECT 1 FROM public.contract_payment_cycle_events
                        WHERE cycle_id = v_cycle.id AND tipo = 'ENVIADO_COLOG' AND NOT desfeito AND created_at = v_ultimo.created_at);
    DELETE FROM public.contract_payment_cycle_faturas WHERE cycle_id = v_cycle.id;
    UPDATE public.contract_payment_cycle_events
       SET desfeito = TRUE
     WHERE cycle_id = v_cycle.id AND tipo = 'FATURA_VINCULADA' AND NOT desfeito AND created_at >= v_ultimo.created_at;
    UPDATE public.contract_payment_cycles
       SET status = v_status, documento_despacho_sei = NULL, data_envio_cgofi = NULL, cobrar_cgofi_ate = v_ultimo.prazo_anterior,
           colog_enviado_em = CASE WHEN v_colog THEN NULL ELSE colog_enviado_em END,
           colog_sei = CASE WHEN v_colog THEN NULL ELSE colog_sei END,
           atualizado_em = NOW()
     WHERE id = v_cycle.id;

  ELSIF v_ultimo.tipo = 'DEVOLVIDO' THEN
    -- A devolução da CGOFI apagou o envio e a conferência; voltam do histórico.
    SELECT * INTO v_envio FROM public.contract_payment_cycle_events
     WHERE cycle_id = v_cycle.id AND NOT desfeito AND tipo = 'ENVIADO_CGOFI' AND created_at < v_ultimo.created_at
     ORDER BY created_at DESC, id DESC LIMIT 1;
    SELECT * INTO v_confer FROM public.contract_payment_cycle_events
     WHERE cycle_id = v_cycle.id AND NOT desfeito AND tipo = 'CONFERIDO' AND created_at < v_ultimo.created_at
     ORDER BY created_at DESC, id DESC LIMIT 1;
    IF v_status = 'LIQUIDADO' THEN
      SELECT * INTO v_liquid FROM public.contract_payment_cycle_events
       WHERE cycle_id = v_cycle.id AND NOT desfeito AND tipo = 'LIQUIDADO' AND created_at < v_ultimo.created_at
       ORDER BY created_at DESC, id DESC LIMIT 1;
    END IF;
    UPDATE public.contract_payment_cycles
       SET status = v_status,
           documento_despacho_sei = v_envio.sei, data_envio_cgofi = v_envio.data_evento, cobrar_cgofi_ate = v_envio.prazo_novo,
           data_conferencia = v_confer.data_evento, prazo_envio_ate = v_confer.prazo_novo,
           prazo_conferencia_ate = COALESCE(v_ultimo.prazo_anterior, prazo_conferencia_ate),
           data_liquidacao = v_liquid.data_evento,
           numero_np = NULLIF(regexp_replace(COALESCE(v_liquid.motivo, ''), '^NP ', ''), '—'),
           atualizado_em = NOW()
     WHERE id = v_cycle.id;

  ELSIF v_ultimo.tipo = 'PAGO' THEN
    UPDATE public.contract_payment_cycles
       SET status = v_status, numero_ordem_bancaria = NULL, data_ordem_bancaria = NULL,
           concluido_em = NULL, concluido_por = NULL, atualizado_em = NOW()
     WHERE id = v_cycle.id;

  ELSIF v_ultimo.tipo = 'CANCELADO' THEN
    -- As faturas ligadas saíram no cancelamento: a conciliação liga de novo a única candidata, ou a equipe escolhe.
    UPDATE public.contract_payment_cycles
       SET status = v_status, concluido_em = NULL, concluido_por = NULL, atualizado_em = NOW()
     WHERE id = v_cycle.id;

  ELSE
    RAISE EXCEPTION 'SEM_PASSO_ANTERIOR: "%" não volta por aqui.', v_ultimo.tipo USING ERRCODE = '22023';
  END IF;

  -- O passo e o que entrou junto com ele (prazo alongado, envio à COLOG) ficam riscados no histórico.
  UPDATE public.contract_payment_cycle_events
     SET desfeito = TRUE
   WHERE cycle_id = v_cycle.id AND NOT desfeito
     AND (id = v_ultimo.id OR (tipo IN ('PRAZO_ALONGADO', 'ENVIADO_COLOG') AND created_at = v_ultimo.created_at));

  INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, motivo, registrado_por_nome)
  VALUES (v_cycle.id, 'VOLTA', v_hoje, left(v_motivo, 1000), v_nome);

  RETURN jsonb_build_object('success', true, 'cycle_key', v_cycle.cycle_key, 'status', v_status, 'desfeito', v_ultimo.tipo);
END;
$$;

REVOKE ALL ON FUNCTION public.voltar_etapa_ciclo_pagamento(VARCHAR, TEXT, VARCHAR) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.voltar_etapa_ciclo_pagamento(VARCHAR, TEXT, VARCHAR) TO authenticated;
