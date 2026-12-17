-- Emendas e Fiscalização: fatura nova (sem empenhos) ligada à nota pela OB do Portal da Transparência.
--
-- Desde 09/12/2026 as faturas vêm da consulta pública do Contratos.gov.br, que não traz os empenhos da fatura
-- (fatura_empenhos). emendas_avancar_pela_fonte só ligava a fatura à nota por essa lista: a fatura nova não chegava
-- à nota da emenda (faturas, faturado_em, pago_em), e a Fiscalização não deixa uma entrega de emenda ir a SAL ou
-- FINALIZADO sem pago_em.
--
-- O pagamento da fatura sem NP já vem do Portal (migrations 350-352), e a OB do Portal lista os empenhos que pagou.
-- Medição de 17/12/2026 nas 507 faturas que têm os dois: quando a OB, entre os empenhos do contrato, aponta um só,
-- ele é o mesmo da fatura em 300 de 301. Quando aponta vários (pagamento de várias faturas), não há como saber de
-- qual nota é a fatura, e ela fica sem nota, como hoje.
--
-- Fatura nova ainda não paga continua sem nota: a fonte pública não diz de qual empenho ela é.

CREATE OR REPLACE FUNCTION public.emendas_avancar_pela_fonte()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_r          RECORD;
  v_para       TEXT;
  v_empenhados INTEGER := 0;
  v_contratos  INTEGER := 0;
  v_datas      INTEGER := 0;
  v_faturas    INTEGER := 0;
BEGIN
  IF auth.uid() IS NOT NULL AND public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador atualizam as etapas.' USING ERRCODE = '42501';
  END IF;

  -- Data de assinatura do contrato de cada nota (o registro do Contratos.gov.br traz dataAssinatura).
  WITH c AS (
    SELECT contract_key,
           CASE WHEN registro->>'dataAssinatura' ~ '^\d{4}-\d{2}-\d{2}' THEN left(registro->>'dataAssinatura', 10)::DATE END AS assinado
      FROM public.contratos_oficiais)
  UPDATE public.emenda_linha_notas n SET contrato_assinado_em = c.assinado
    FROM c
   WHERE c.contract_key = n.contract_key AND n.contrato_assinado_em IS DISTINCT FROM c.assinado;
  GET DIAGNOSTICS v_datas = ROW_COUNT;
  UPDATE public.emenda_linha_notas SET contrato_assinado_em = NULL WHERE contract_key IS NULL AND contrato_assinado_em IS NOT NULL;

  -- Faturas que citam a nota, no mesmo contrato: quantas, a primeira emissão, a última liquidação e o último pagamento.
  -- Os valores liquidado e pago continuam os da nota no Tesouro.
  --   - migration 231: a fatura diz os empenhos dela (fatura_empenhos, API do Contratos.gov.br até 09/12/2026);
  --   - migration 354: fatura sem empenhos (consulta pública) paga por OB do Portal da Transparência que cita a fatura
  --     e que, entre os empenhos do contrato, aponta um só (medido: 300 de 301 iguais ao fatura_empenhos). OB que paga
  --     vários empenhos do contrato não diz de qual é a fatura: ela fica sem nota.
  WITH pelo_portal AS (
    SELECT cf.id_fatura, min(x.nota) AS nota
      FROM public.contrato_faturas cf
      JOIN public.fatura_pagamento p ON p.id_fatura = cf.id_fatura AND p.ordens_bancarias IS NOT NULL
      CROSS JOIN LATERAL unnest(string_to_array(p.ordens_bancarias, ',')) AS o(ob)
      JOIN public.ordens_bancarias_portal obp
        ON obp.numero = btrim(o.ob) AND public.ob_cita_fatura_do_contrato(obp.observacao, cf.numero)
      CROSS JOIN LATERAL unnest(obp.empenhos) AS x(nota)
     WHERE NOT cf.cancelada
       AND NOT EXISTS (SELECT 1 FROM public.fatura_empenhos fe WHERE fe.id_fatura = cf.id_fatura)
       AND EXISTS (SELECT 1 FROM public.contrato_empenhos ce JOIN public.empenhos e ON e.id = ce.empenho_id
                    WHERE ce.contract_key = cf.contract_key AND e.numero_oficial::TEXT = x.nota)
     GROUP BY cf.id_fatura
    HAVING count(DISTINCT x.nota) = 1),
  ligacao AS (
    SELECT fe.id_fatura, fe.numero_empenho::TEXT AS nota FROM public.fatura_empenhos fe
    UNION
    SELECT id_fatura, nota FROM pelo_portal),
  f AS (
    SELECT n.linha_id, count(DISTINCT cf.id_fatura) AS faturas, min(cf.emissao) AS faturado_em,
           max(cf.data_liquidacao) AS liquidado_em, max(fp.ob_emissao) AS pago_em
      FROM public.emenda_linha_notas n
      JOIN ligacao lg ON lg.nota = n.nota
      JOIN public.contrato_faturas cf ON cf.id_fatura = lg.id_fatura AND cf.contract_key = n.contract_key AND NOT cf.cancelada
      LEFT JOIN public.fatura_pagamento fp ON fp.id_fatura = cf.id_fatura
     WHERE n.contract_key IS NOT NULL AND n.nota IS NOT NULL
     GROUP BY n.linha_id)
  UPDATE public.emenda_linha_notas n
     SET faturas = COALESCE(f.faturas, 0), faturado_em = f.faturado_em, liquidado_em = f.liquidado_em, pago_em = f.pago_em
    FROM public.emenda_linha_notas x
    LEFT JOIN f ON f.linha_id = x.linha_id
   WHERE n.linha_id = x.linha_id
     AND (n.faturas IS DISTINCT FROM COALESCE(f.faturas, 0) OR n.faturado_em IS DISTINCT FROM f.faturado_em
          OR n.liquidado_em IS DISTINCT FROM f.liquidado_em OR n.pago_em IS DISTINCT FROM f.pago_em);
  GET DIAGNOSTICS v_faturas = ROW_COUNT;

  FOR v_r IN
    WITH l AS (
      SELECT p.id AS pedido_id, p.etapa, n.empenho_id, n.emitida_em, n.contract_key,
             (n.empenho_id IS NOT NULL AND COALESCE(n.valor_empenhado, 0) > 0) AS valida
        FROM public.emenda_pedidos p
        JOIN public.emenda_pedido_linhas l ON l.pedido_id = p.id AND NOT l.cancelada
        LEFT JOIN public.emenda_linha_notas n ON n.linha_id = l.id
       WHERE p.etapa IN ('CONFERIDO', 'SOLICITADO', 'AUTORIZADO', 'CGOFI', 'EMPENHADO'))
    SELECT pedido_id, etapa,
           count(*) AS itens,
           count(*) FILTER (WHERE valida) AS com_nota,
           count(*) FILTER (WHERE valida AND contract_key IS NOT NULL) AS com_contrato,
           max(emitida_em) FILTER (WHERE valida) AS ultima_nota,
           COALESCE(array_agg(DISTINCT empenho_id ORDER BY empenho_id) FILTER (WHERE valida), '{}') AS notas
      FROM l
     GROUP BY pedido_id, etapa
  LOOP
    IF v_r.com_contrato > 0 THEN
      v_para := 'CONTRATACAO';
    ELSIF v_r.com_nota = v_r.itens AND v_r.etapa <> 'EMPENHADO' THEN
      v_para := 'EMPENHADO';
    ELSE
      CONTINUE;
    END IF;
    -- As mesmas notas não avançam o pedido de novo para a mesma etapa (a CAEP pode ter voltado o pedido).
    IF EXISTS (SELECT 1 FROM public.emenda_avancos_pela_fonte a
                WHERE a.pedido_id = v_r.pedido_id AND a.para_etapa = v_para AND a.notas = v_r.notas) THEN
      CONTINUE;
    END IF;

    UPDATE public.emenda_pedidos SET
           etapa = v_para,
           empenhado_em = CASE WHEN etapa = 'EMPENHADO' THEN empenhado_em ELSE COALESCE(empenhado_em, v_r.ultima_nota) END,
           empenhado_pela_fonte = empenhado_pela_fonte OR etapa <> 'EMPENHADO',
           contratacao_pela_fonte = (v_para = 'CONTRATACAO'),
           versao = versao + 1, atualizado_por = NULL, atualizado_por_nome = 'Sistema (pela fonte)', atualizado_em = NOW()
     WHERE id = v_r.pedido_id AND etapa = v_r.etapa;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    INSERT INTO public.emenda_avancos_pela_fonte (pedido_id, de_etapa, para_etapa, notas, data)
    VALUES (v_r.pedido_id, v_r.etapa, v_para, v_r.notas, v_r.ultima_nota);
    IF v_para = 'CONTRATACAO' THEN v_contratos := v_contratos + 1; ELSE v_empenhados := v_empenhados + 1; END IF;
  END LOOP;

  RETURN jsonb_build_object('empenhados', v_empenhados, 'contratacao', v_contratos, 'datas_de_contrato', v_datas, 'faturas', v_faturas);
END;
$function$;
