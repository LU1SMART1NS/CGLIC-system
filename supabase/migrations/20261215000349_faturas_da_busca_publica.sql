-- 349 — Faturas lidas da busca pública do Contratos.gov.br (docs/estudos/contratos-gov-fontes-publicas.md, caminho 1).
--
-- Desde 09/12/2026 a rota aberta das faturas (/api/contrato/{id}/faturas) responde 404. As faturas passam a vir da
-- busca pública (/transparencia/faturas/search, todas as situações), que traz número, emissão, vencimento (data limite
-- de pagamento), valores, glosa, processo, referência e situação — conferidos com o banco em 15/12/2026 —, mas não
-- traz a NP, a data de liquidação, o tipo do documento nem os empenhos da fatura.
--
-- sync_contrato_faturas_atomic: a fatura que chega com "parcial": true (lida da busca pública) mantém o que já estava
-- gravado nesses campos — NP, data de liquidação, tipo, UG da NP e os empenhos (fatura_empenhos) — em vez de
-- apagá-los. A fatura nova entra sem eles. O resto é igual à função em produção (migration 113 com a verificação de
-- alcance da migration 126), conferida com o banco em 15/12/2026. A remoção das faturas que a fonte deixou de listar
-- não muda: quem chama só manda a lista quando a leitura foi completa (a busca chegou ao total e trouxe ao menos as
-- faturas que a página do contrato lista).

CREATE OR REPLACE FUNCTION public.sync_contrato_faturas_atomic(p_contract_key character varying, p_faturas jsonb, p_remover_ausentes boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_key VARCHAR(150) := TRIM(COALESCE(p_contract_key, ''));
  v_elem JSONB;
  v_emp JSONB;
  v_id BIGINT;
  v_seen BIGINT[] := ARRAY[]::BIGINT[];
  v_gravadas INTEGER := 0;
  v_removidas INTEGER := 0;
  v_existentes INTEGER;
  v_bloqueada INTEGER := 0;
  v_a_conferir INTEGER := 0;
  v_parcial BOOLEAN;
BEGIN
  PERFORM public.exigir_alcance_do_gestor((p_contract_key)::text, NULL);  -- alcance do gestor (migration 126)
  IF NOT (public.eh_service_role() OR public.has_role('gestor')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só gestor ou coordenador sincroniza as faturas.' USING ERRCODE = '42501';
  END IF;
  IF NOT (v_key ~ '^[0-9]{6}-(NE)?[0-9]{5}-[0-9]{4}$') THEN
    RAISE EXCEPTION 'INVALID_CONTRACT_KEY: Chave do contrato fora do formato canônico. Valor: "%"', v_key USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.contratos_oficiais WHERE contract_key = v_key) THEN
    RAISE EXCEPTION 'CONTRATO_DESCONHECIDO: O contrato "%" não está na carteira de contratos oficiais.', v_key USING ERRCODE = 'P0002';
  END IF;
  IF p_faturas IS NULL OR jsonb_typeof(p_faturas) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A lista de faturas deve ser um array.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_faturas) > 2000 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Limite de 2000 faturas por contrato.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('sync_contrato_faturas:' || v_key));

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_faturas)
  LOOP
    BEGIN
      v_id := (v_elem->>'id_fatura')::BIGINT;
    EXCEPTION WHEN OTHERS THEN
      v_id := NULL;
    END;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Fatura sem id na lista.' USING ERRCODE = '22023';
    END IF;
    IF v_id = ANY (v_seen) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Fatura repetida na operação: %', v_id USING ERRCODE = '22023';
    END IF;
    v_seen := array_append(v_seen, v_id);
    -- Migration 349: fatura lida da busca pública (sem NP, data de liquidação, tipo e empenhos).
    v_parcial := COALESCE((v_elem->>'parcial')::BOOLEAN, FALSE);

    INSERT INTO public.contrato_faturas AS f (
      id_fatura, contract_key, contrato_id_gov, numero, tipo, emissao, vencimento, valor, glosa, valor_liquido,
      data_liquidacao, situacao, cancelada, np, ug_np, referencia, processo, sincronizado_em
    ) VALUES (
      v_id, v_key, v_elem->>'contrato_id_gov', v_elem->>'numero', v_elem->>'tipo',
      public.texto_para_data(v_elem->>'emissao'), public.texto_para_data(v_elem->>'vencimento'),
      COALESCE((v_elem->>'valor')::NUMERIC, 0), COALESCE((v_elem->>'glosa')::NUMERIC, 0), COALESCE((v_elem->>'valor_liquido')::NUMERIC, 0),
      public.texto_para_data(v_elem->>'data_liquidacao'), v_elem->>'situacao', COALESCE((v_elem->>'cancelada')::BOOLEAN, FALSE),
      NULLIF(TRIM(COALESCE(v_elem->>'np', '')), ''), NULLIF(TRIM(COALESCE(v_elem->>'ug_np', '')), ''),
      v_elem->>'referencia', v_elem->>'processo', NOW()
    )
    ON CONFLICT (id_fatura) DO UPDATE SET
      contract_key = EXCLUDED.contract_key, contrato_id_gov = EXCLUDED.contrato_id_gov, numero = EXCLUDED.numero,
      tipo = CASE WHEN v_parcial THEN COALESCE(EXCLUDED.tipo, f.tipo) ELSE EXCLUDED.tipo END,
      emissao = EXCLUDED.emissao, vencimento = EXCLUDED.vencimento, valor = EXCLUDED.valor,
      glosa = EXCLUDED.glosa, valor_liquido = EXCLUDED.valor_liquido,
      data_liquidacao = CASE WHEN v_parcial THEN COALESCE(EXCLUDED.data_liquidacao, f.data_liquidacao) ELSE EXCLUDED.data_liquidacao END,
      situacao = EXCLUDED.situacao,
      cancelada = CASE WHEN v_parcial THEN EXCLUDED.cancelada OR f.cancelada ELSE EXCLUDED.cancelada END,
      np = CASE WHEN v_parcial THEN COALESCE(EXCLUDED.np, f.np) ELSE EXCLUDED.np END,
      ug_np = CASE WHEN v_parcial THEN COALESCE(f.ug_np, EXCLUDED.ug_np) ELSE EXCLUDED.ug_np END,
      referencia = EXCLUDED.referencia, processo = EXCLUDED.processo, sincronizado_em = NOW();

    -- A busca pública não lista os empenhos da fatura: os já gravados ficam.
    IF NOT v_parcial THEN
      DELETE FROM public.fatura_empenhos WHERE id_fatura = v_id;
    END IF;
    IF NOT v_parcial AND jsonb_typeof(v_elem->'empenhos') = 'array' THEN
      FOR v_emp IN SELECT * FROM jsonb_array_elements(v_elem->'empenhos')
      LOOP
        IF NULLIF(TRIM(COALESCE(v_emp->>'id_empenho_gov', '')), '') IS NOT NULL THEN
          INSERT INTO public.fatura_empenhos (id_fatura, id_empenho_gov, numero_empenho, valor)
          VALUES (v_id, TRIM(v_emp->>'id_empenho_gov'), v_emp->>'numero_empenho', COALESCE((v_emp->>'valor')::NUMERIC, 0))
          ON CONFLICT (id_fatura, id_empenho_gov) DO UPDATE
            SET valor = public.fatura_empenhos.valor + EXCLUDED.valor;
        END IF;
      END LOOP;
    END IF;
    v_gravadas := v_gravadas + 1;
  END LOOP;

  -- A fonte voltou a listar a fatura: deixa de estar a conferir, mesmo a mantida (migration 113).
  IF cardinality(v_seen) > 0 THEN
    DELETE FROM public.fatura_ausente_da_fonte WHERE id_fatura = ANY (v_seen);
  END IF;

  IF COALESCE(p_remover_ausentes, TRUE) THEN
    SELECT COUNT(*) INTO v_existentes
      FROM public.contrato_faturas WHERE contract_key = v_key AND NOT (id_fatura = ANY (v_seen));
    IF cardinality(v_seen) = 0 AND v_existentes > 0 THEN
      v_bloqueada := v_existentes;   -- lista vazia não apaga faturas conhecidas (mesma regra da migration 81)
    ELSE
      -- Fatura que está num ciclo de pagamento não é apagada (migration 113): a exclusão levaria junto a
      -- ligação com o ciclo. Fica a conferir; o coordenador decide. A que ele mandou manter não volta a avisar.
      INSERT INTO public.fatura_ausente_da_fonte (id_fatura, contract_key, detectado_em, visto_em)
      SELECT f.id_fatura, f.contract_key, NOW(), NOW()
        FROM public.contrato_faturas f
       WHERE f.contract_key = v_key AND NOT (f.id_fatura = ANY (v_seen))
         AND EXISTS (SELECT 1 FROM public.contract_payment_cycle_faturas cf WHERE cf.id_fatura = f.id_fatura)
      ON CONFLICT (id_fatura) DO UPDATE SET visto_em = NOW();

      SELECT count(*) INTO v_a_conferir
        FROM public.fatura_ausente_da_fonte a
       WHERE a.contract_key = v_key AND a.mantida_em IS NULL;

      DELETE FROM public.contrato_faturas f
       WHERE f.contract_key = v_key AND NOT (f.id_fatura = ANY (v_seen))
         AND NOT EXISTS (SELECT 1 FROM public.contract_payment_cycle_faturas cf WHERE cf.id_fatura = f.id_fatura)
         AND NOT EXISTS (SELECT 1 FROM public.fatura_ausente_da_fonte a WHERE a.id_fatura = f.id_fatura AND a.mantida_em IS NOT NULL);
      GET DIAGNOSTICS v_removidas = ROW_COUNT;
    END IF;
  END IF;

  -- Lista vazia bloqueada não conta como sincronização: o contrato volta para a frente da fila.
  IF v_bloqueada = 0 THEN
    INSERT INTO public.contrato_faturas_sincronizacao AS s (contract_key, faturas, sincronizado_em)
    VALUES (v_key, cardinality(v_seen), NOW())
    ON CONFLICT (contract_key) DO UPDATE SET faturas = EXCLUDED.faturas, sincronizado_em = NOW();
  END IF;

  RETURN jsonb_build_object('success', true, 'contract_key', v_key, 'gravadas', v_gravadas,
                            'removidas', v_removidas, 'remocao_bloqueada', v_bloqueada,
                            'a_conferir', v_a_conferir);
END;
$$;
