-- Fatura liquidada pela situação no Contratos.gov.br (auditoria de 16/12/2026).
--
-- Desde 15/12/2026 as faturas vêm da busca pública do Contratos.gov.br, que não informa a data de liquidação. Toda
-- fatura nova ficava "não liquidada": o ciclo de pagamento parava em "Na CGOFI" (com cobrança à CGOFI no Início), o
-- prazo de liquidação corria sem fim e o Financeiro mostrava "Não liquidada".
--
-- A situação diz o que a data não diz. Nas faturas lidas pela API até 09/12, com a data:
--   Siafi Apropriado: 4.703 de 4.704 liquidadas; Pago: 2.287 de 2.299; Pronto para Pagamento: 5 de 5;
--   Pendente: 13 de 97; Siafi Erro: 0 de 194.
-- Liquidada = data de liquidação, ou situação Siafi Apropriado / Pago / Pronto para Pagamento, ou OB que a pagou.
-- A data continua vazia quando a fonte não a informa (nada inventado).
--
-- 1) v_contrato_faturas ganha a coluna `liquidada` (no fim, sem mudar as outras);
-- 2) v_contrato_faturas_resumo conta o liquidado por ela;
-- 3) conciliar_ciclos_pagamento passa o ciclo a LIQUIDADO por ela; sem data, o evento leva o dia em que o sistema
--    viu (ou a data da OB) e o motivo "Sem data: ..."; o ciclo fica com data_liquidacao vazia;
-- 4) voltar_etapa_ciclo_pagamento não transforma esse dia em data de liquidação ao voltar de PAGO para LIQUIDADO.

CREATE OR REPLACE VIEW public.v_contrato_faturas WITH (security_invoker = true) AS
WITH np_contratos AS (
         SELECT contrato_faturas.ug_np,
            contrato_faturas.np,
            count(DISTINCT contrato_faturas.contract_key) AS contratos
           FROM contrato_faturas
          WHERE contrato_faturas.np IS NOT NULL
          GROUP BY contrato_faturas.ug_np, contrato_faturas.np
        ), nes AS (
         SELECT fe.id_fatura,
            string_agg(COALESCE(fe.numero_empenho, fe.id_empenho_gov), ', '::text ORDER BY fe.numero_empenho) AS empenhos,
            count(*) FILTER (WHERE NOT (EXISTS ( SELECT 1
                   FROM empenhos e
                     JOIN contrato_empenhos ce ON ce.empenho_id = e.id
                  WHERE e.identificador_fonte::text = fe.id_empenho_gov AND ce.contract_key::text = f_1.contract_key::text))) AS empenhos_sem_vinculo,
            string_agg(fe.numero_empenho, ', '::text ORDER BY fe.numero_empenho) FILTER (WHERE NOT (EXISTS ( SELECT 1
                   FROM empenhos e
                     JOIN contrato_empenhos ce ON ce.empenho_id = e.id
                  WHERE e.identificador_fonte::text = fe.id_empenho_gov AND ce.contract_key::text = f_1.contract_key::text))) AS empenhos_sem_vinculo_numeros
           FROM fatura_empenhos fe
             JOIN contrato_faturas f_1 ON f_1.id_fatura = fe.id_fatura
          GROUP BY fe.id_fatura
        )
 SELECT f.id_fatura,
    f.contract_key,
    f.numero,
    f.tipo,
    f.emissao,
    f.vencimento,
    f.valor,
    f.glosa,
    f.valor_liquido,
    f.data_liquidacao,
    f.situacao,
    f.cancelada,
    f.np,
    f.ug_np,
    f.referencia,
    fp.ordens_bancarias,
    fp.ob_emissao,
    fp.ob_valor,
    NOT f.cancelada AND (fp.ordens_bancarias IS NOT NULL OR f.situacao = 'Pago'::text) AS paga,
    COALESCE(npc.contratos, 0::bigint) AS np_contratos,
    n.empenhos,
    COALESCE(n.empenhos_sem_vinculo, 0::bigint) AS empenhos_sem_vinculo,
    n.empenhos_sem_vinculo_numeros,
    f.sincronizado_em,
    fp.obs_a_conferir,
    NOT f.cancelada AND fp.ordens_bancarias IS NULL AND f.situacao IS DISTINCT FROM 'Pago'::text AND fp.obs_a_conferir IS NOT NULL AS pagamento_a_conferir,
    NOT f.cancelada AND (f.data_liquidacao IS NOT NULL
      OR f.situacao = ANY (ARRAY['Siafi Apropriado'::text, 'Pago'::text, 'Pronto para Pagamento'::text])
      OR fp.ordens_bancarias IS NOT NULL) AS liquidada
   FROM contrato_faturas f
     LEFT JOIN fatura_pagamento fp ON fp.id_fatura = f.id_fatura
     LEFT JOIN np_contratos npc ON npc.ug_np::text = f.ug_np::text AND npc.np::text = f.np::text
     LEFT JOIN nes n ON n.id_fatura = f.id_fatura;

CREATE OR REPLACE VIEW public.v_contrato_faturas_resumo WITH (security_invoker = true) AS
SELECT contract_key,
    count(*) FILTER (WHERE NOT cancelada) AS faturas,
    COALESCE(sum(valor) FILTER (WHERE NOT cancelada), 0::numeric) AS valor_faturado,
    COALESCE(sum(valor) FILTER (WHERE liquidada), 0::numeric) AS valor_liquidado,
    COALESCE(sum(valor) FILTER (WHERE paga), 0::numeric) AS valor_pago,
    count(*) FILTER (WHERE liquidada AND NOT paga AND np IS NOT NULL AND NOT pagamento_a_conferir) AS liquidadas_sem_pagamento,
    count(*) FILTER (WHERE empenhos_sem_vinculo > 0) AS faturas_com_ne_sem_vinculo,
    max(data_liquidacao) AS ultima_liquidacao,
    max(ob_emissao) AS ultimo_pagamento,
    count(*) FILTER (WHERE liquidada AND NOT paga AND np IS NULL) AS liquidadas_sem_np,
    count(*) FILTER (WHERE pagamento_a_conferir) AS pagamentos_a_conferir
   FROM v_contrato_faturas
  GROUP BY contract_key;

COMMENT ON COLUMN public.v_contrato_faturas.liquidada IS 'Liquidada: data de liquidação, situação Siafi Apropriado/Pago/Pronto para Pagamento ou OB (migration 353). A busca pública do Contratos.gov.br não informa a data.';

CREATE OR REPLACE FUNCTION public.conciliar_ciclos_pagamento()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- Migration 353: fatura liquidada pela situação, sem a data (busca pública do Contratos.gov.br). O evento precisa
  -- de data: fica a do dia em que o sistema viu (ou a da OB), e o motivo diz que a data da liquidação não veio.
  c_sem_data CONSTANT TEXT := 'Sem data: liquidada no SIAFI segundo o Contratos.gov.br, que não informa a data da liquidação';
  c_sistema CONSTANT VARCHAR(150) := 'Sistema · conciliação';
  v_cycle RECORD;
  v_candidatas BIGINT[];
  v_ligadas INTEGER := 0;
  v_liquidados INTEGER := 0;
  v_pagos INTEGER := 0;
  v_desfeitos INTEGER := 0;
  v_info RECORD;
BEGIN
  IF NOT (public.eh_service_role() OR public.has_role('gestor') OR public.has_role('admin') OR session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito.' USING ERRCODE = '42501';
  END IF;

  -- a) Ciclo enviado sem fatura: liga a única fatura do contrato, não cancelada e sem ciclo, que cite um empenho
  --    do ciclo e tenha o valor do ciclo. Mais de uma candidata: a equipe escolhe na tela.
  FOR v_cycle IN
    SELECT c.* FROM public.contract_payment_cycles c
     WHERE c.status IN ('ENVIADO_CGOFI', 'LIQUIDADO')
       AND NOT EXISTS (SELECT 1 FROM public.contract_payment_cycle_faturas cf WHERE cf.cycle_id = c.id)
     FOR UPDATE
  LOOP
    SELECT array_agg(DISTINCT f.id_fatura) INTO v_candidatas
      FROM public.contrato_faturas f
      JOIN public.fatura_empenhos fe ON fe.id_fatura = f.id_fatura
      JOIN public.empenhos e ON e.identificador_fonte = fe.id_empenho_gov
     WHERE f.contract_key = v_cycle.contract_key
       AND NOT f.cancelada
       AND abs(f.valor_liquido - v_cycle.valor_atesto) < 0.01
       AND NOT EXISTS (SELECT 1 FROM public.contract_payment_cycle_faturas x WHERE x.id_fatura = f.id_fatura)
       AND e.canonical_key IN (
         SELECT i.empenho_canonical_key FROM public.contract_payment_cycle_itens i WHERE i.cycle_id = v_cycle.id
         UNION SELECT v_cycle.empenho_canonical_key WHERE v_cycle.empenho_canonical_key IS NOT NULL
       );
    IF array_length(v_candidatas, 1) = 1 THEN
      INSERT INTO public.contract_payment_cycle_faturas (cycle_id, id_fatura, vinculado_por) VALUES (v_cycle.id, v_candidatas[1], 'SISTEMA');
      INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, motivo, registrado_por_nome, automatico)
      VALUES (v_cycle.id, 'FATURA_VINCULADA', CURRENT_DATE,
              'Fatura ' || (SELECT COALESCE(numero, id_fatura::TEXT) FROM public.contrato_faturas WHERE id_fatura = v_candidatas[1])
              || ' ligada pelo empenho e pelo valor.', c_sistema, TRUE);
      v_ligadas := v_ligadas + 1;
    END IF;
  END LOOP;

  -- b) e c) Situação das faturas de cada ciclo em andamento.
  FOR v_cycle IN
    SELECT c.* FROM public.contract_payment_cycles c
     WHERE c.status IN ('ENVIADO_CGOFI', 'LIQUIDADO', 'PAGO')
       AND EXISTS (SELECT 1 FROM public.contract_payment_cycle_faturas cf WHERE cf.cycle_id = c.id)
     FOR UPDATE
  LOOP
    SELECT COUNT(*) AS total,
           COUNT(*) FILTER (WHERE vf.liquidada) AS liquidadas,
           COUNT(*) FILTER (WHERE vf.paga) AS pagas,
           MAX(vf.data_liquidacao) AS data_liquidacao,
           string_agg(DISTINCT vf.np, ', ') AS nps,
           string_agg(DISTINCT vf.ordens_bancarias, ', ') AS obs,
           MAX(vf.ob_emissao) AS ob_emissao
      INTO v_info
      FROM public.contract_payment_cycle_faturas cf
      JOIN public.v_contrato_faturas vf ON vf.id_fatura = cf.id_fatura
     WHERE cf.cycle_id = v_cycle.id AND NOT vf.cancelada;

    IF v_info.total = 0 THEN
      CONTINUE;
    END IF;

    IF v_cycle.status <> 'PAGO' AND v_info.pagas = v_info.total THEN
      UPDATE public.contract_payment_cycles
         SET status = 'PAGO', data_liquidacao = COALESCE(data_liquidacao, v_info.data_liquidacao), numero_np = COALESCE(numero_np, v_info.nps),
             numero_ordem_bancaria = v_info.obs, data_ordem_bancaria = COALESCE(v_info.ob_emissao, CURRENT_DATE),
             concluido_em = NOW(), concluido_por = c_sistema, atualizado_em = NOW()
       WHERE id = v_cycle.id;
      IF v_cycle.status = 'ENVIADO_CGOFI' THEN
        INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, motivo, registrado_por_nome, automatico)
        VALUES (v_cycle.id, 'LIQUIDADO', COALESCE(v_info.data_liquidacao, COALESCE(v_info.ob_emissao, CURRENT_DATE)),
                CASE WHEN v_info.data_liquidacao IS NULL THEN c_sem_data ELSE 'NP ' || COALESCE(v_info.nps, '—') END,
                c_sistema, TRUE);
      END IF;
      INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, numero_ob, registrado_por_nome, automatico)
      VALUES (v_cycle.id, 'PAGO', COALESCE(v_info.ob_emissao, CURRENT_DATE), v_info.obs, c_sistema, TRUE);
      v_pagos := v_pagos + 1;

    ELSIF v_cycle.status = 'ENVIADO_CGOFI' AND v_info.liquidadas = v_info.total THEN
      UPDATE public.contract_payment_cycles
         SET status = 'LIQUIDADO', data_liquidacao = v_info.data_liquidacao, numero_np = v_info.nps, atualizado_em = NOW()
       WHERE id = v_cycle.id;
      INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, motivo, registrado_por_nome, automatico)
      VALUES (v_cycle.id, 'LIQUIDADO', COALESCE(v_info.data_liquidacao, CURRENT_DATE),
              CASE WHEN v_info.data_liquidacao IS NULL THEN c_sem_data ELSE 'NP ' || COALESCE(v_info.nps, '—') END,
              c_sistema, TRUE);
      v_liquidados := v_liquidados + 1;

    ELSIF v_cycle.status = 'PAGO' AND v_cycle.concluido_por = c_sistema AND v_info.pagas < v_info.total THEN
      -- OB cancelada no Tesouro: o pagamento que o sistema registrou é desfeito e o ciclo volta a esperar a OB.
      UPDATE public.contract_payment_cycles
         SET status = 'LIQUIDADO', numero_ordem_bancaria = NULL, data_ordem_bancaria = NULL,
             concluido_em = NULL, concluido_por = NULL, atualizado_em = NOW()
       WHERE id = v_cycle.id;
      INSERT INTO public.contract_payment_cycle_events (cycle_id, tipo, data_evento, numero_ob, motivo, registrado_por_nome, automatico)
      VALUES (v_cycle.id, 'OB_CANCELADA', CURRENT_DATE, v_cycle.numero_ordem_bancaria,
              'A ordem bancária deixou de ser válida no Tesouro; o ciclo voltou a aguardar o pagamento.', c_sistema, TRUE);
      v_desfeitos := v_desfeitos + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('faturas_ligadas', v_ligadas, 'liquidados', v_liquidados, 'pagos', v_pagos, 'ob_canceladas', v_desfeitos);
END;
$function$;

CREATE OR REPLACE FUNCTION public.voltar_etapa_ciclo_pagamento(p_cycle_key character varying, p_motivo text, p_registrado_por_nome character varying DEFAULT NULL::character varying)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
           -- migration 353: o evento "Sem data:" leva o dia em que o sistema viu, que não é a data da liquidação
           data_liquidacao = CASE WHEN v_liquid.motivo LIKE 'Sem data:%' THEN NULL ELSE v_liquid.data_evento END,
           numero_np = CASE WHEN v_liquid.motivo LIKE 'Sem data:%' THEN NULL
                            ELSE NULLIF(regexp_replace(COALESCE(v_liquid.motivo, ''), '^NP ', ''), '—') END,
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
$function$;
