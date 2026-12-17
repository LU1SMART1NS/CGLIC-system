-- Pagamento das faturas sem NP pelo Portal: travas contra a OB errada (auditoria de 16/12/2026).
--
-- O que a auditoria achou: no contrato 00145/2025 a OB 2026OB002533 (R$ 102.435,20) pagou as NFs 2516, 2518, 2522 e
-- 2524 de abril (com NP). O contrato tem outras quatro faturas com os mesmos números, de junho, sem NP e "Pendente",
-- de R$ 2.094.400,00 cada; a regra da migration 350 as deu como pagas pela mesma OB (R$ 8,4 milhões).
--
-- Muda só o bloco das faturas sem NP de recalcular_pagamento_faturas() (ver o comentário no bloco). O bloco das
-- faturas com NP não muda. E ob_cita_fatura_do_contrato deixa de ser executável por anon (a 350 só deu GRANT).

REVOKE ALL ON FUNCTION public.ob_cita_fatura_do_contrato(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ob_cita_fatura_do_contrato(TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.recalcular_pagamento_faturas()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_faturas INTEGER;
  v_pelo_portal INTEGER;
  v_alteradas INTEGER;
  v_removidas INTEGER;
  v_resultado JSONB;
  v_assinatura TEXT;
  v_detalhes JSONB;
  v_anterior public.rotinas_controle%ROWTYPE;
BEGIN
  -- pg_has_role: o db push entra com um papel de login membro de postgres (cli_login_postgres); o authenticator do app não é.
  IF NOT (public.eh_service_role() OR public.has_role('gestor') OR public.has_role('admin')
          OR session_user IN ('postgres', 'supabase_admin') OR pg_has_role(session_user, 'postgres', 'MEMBER')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito.' USING ERRCODE = '42501';
  END IF;
  -- um recálculo por vez (as duas UGs e o pg_cron podem chamar juntos)
  PERFORM pg_advisory_xact_lock(hashtext('recalcular_pagamento_faturas'));

  -- Assinatura do que a regra lê (migration 134): só as colunas usadas no cálculo, mais o corpo das funções da
  -- regra (mudou a regra, muda a assinatura). Uma passada por tabela: bem mais barato que o cálculo em si.
  WITH f AS (
    SELECT count(*) AS n, max(sincronizado_em) AS ultimo,
           md5(coalesce(string_agg(md5(concat_ws('|', id_fatura, contract_key, numero, valor_liquido, cancelada, np, ug_np, emissao)), '' ORDER BY id_fatura), '')) AS h
      FROM public.contrato_faturas
  ), o AS (
    SELECT count(*) AS n, max(consultado_em) AS ultimo,
           md5(coalesce(string_agg(md5(concat_ws('|', ug, gestao, numero, np, emissao, valor, cancelada, favorecido_documento, favorecido_nome, observacao)), '' ORDER BY ug, gestao, numero), '')) AS h
      FROM public.ordens_bancarias
  ), p AS (
    SELECT count(*) AS n, max(consultado_em) AS ultimo,
           md5(coalesce(string_agg(md5(concat_ws('|', ug, gestao, numero, emissao, valor, favorecido_nome, observacao, array_to_string(empenhos, ','))), '' ORDER BY ug, gestao, numero), '')) AS h
      FROM public.ordens_bancarias_portal
  ), v AS (
    SELECT md5(coalesce(string_agg(md5(concat_ws('|', ce.contract_key, e.numero_oficial)), '' ORDER BY ce.contract_key, e.numero_oficial), '')) AS h
      FROM public.contrato_empenhos ce JOIN public.empenhos e ON e.id = ce.empenho_id
  ), c AS (
    SELECT count(*) AS n, max(sincronizado_em) AS ultimo,
           md5(coalesce(string_agg(md5(concat_ws('|', uasg, contract_key, fornecedor_cnpj_cpf)), '' ORDER BY uasg, contract_key), '')) AS h
      FROM public.contratos_oficiais
  ), r AS (
    SELECT md5(string_agg(p.prosrc, '' ORDER BY p.proname)) AS h
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('recalcular_pagamento_faturas', 'ob_cita_fatura', 'ob_cita_fatura_do_contrato', 'raiz_documento')
  )
  SELECT md5(f.h || o.h || p.h || v.h || c.h || r.h),
         jsonb_build_object(
           'faturas', jsonb_build_object('linhas', f.n, 'ultima_sincronizacao', f.ultimo),
           'ordens_bancarias', jsonb_build_object('linhas', o.n, 'ultima_consulta', o.ultimo),
           'ordens_bancarias_portal', jsonb_build_object('linhas', p.n, 'ultima_consulta', p.ultimo),
           'contratos', jsonb_build_object('linhas', c.n, 'ultima_sincronizacao', c.ultimo))
    INTO v_assinatura, v_detalhes
    FROM f, o, p, v, c, r;

  SELECT * INTO v_anterior FROM public.rotinas_controle WHERE rotina = 'recalcular_pagamento_faturas';
  IF FOUND AND v_anterior.assinatura = v_assinatura THEN
    UPDATE public.rotinas_controle SET conferido_em = NOW(), detalhes = v_detalhes WHERE rotina = 'recalcular_pagamento_faturas';
    RETURN COALESCE(v_anterior.resultado, '{}'::jsonb)
           || jsonb_build_object('alteradas', 0, 'removidas', 0, 'pulado', TRUE,
                                 'motivo', 'nada mudou desde ' || to_char(v_anterior.executado_em AT TIME ZONE 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC');
  END IF;

  WITH np_valores AS (
    -- quanto as faturas da NP somam e quanto as OBs válidas da NP na mesma UG pagaram
    SELECT fx.ug_np, fx.np, SUM(fx.valor_liquido) AS faturas,
           (SELECT COALESCE(SUM(o.valor), 0) FROM public.ordens_bancarias o
             WHERE o.ug = fx.ug_np AND o.np = fx.np AND NOT o.cancelada) AS obs
      FROM public.contrato_faturas fx
     WHERE fx.np IS NOT NULL AND NOT fx.cancelada
     GROUP BY fx.ug_np, fx.np
  ),
  fornecedor AS (
    SELECT DISTINCT ON (contract_key) contract_key, raiz
      FROM (SELECT contract_key, public.raiz_documento(fornecedor_cnpj_cpf) AS raiz FROM public.contratos_oficiais) c
     WHERE raiz IS NOT NULL
     ORDER BY contract_key
  ),
  calc_np AS (
    SELECT f.id_fatura, ob.obs, ob.ob_emissao, ob.ob_valor, ob.obs_a_conferir
      FROM public.contrato_faturas f
      LEFT JOIN fornecedor forn ON forn.contract_key = f.contract_key
      LEFT JOIN np_valores npv ON npv.ug_np = f.ug_np AND npv.np = f.np
      CROSS JOIN LATERAL (
        SELECT string_agg(x.numero, ', ' ORDER BY x.emissao, x.numero) FILTER (WHERE x.aceita) AS obs,
               MAX(x.emissao) FILTER (WHERE x.aceita) AS ob_emissao,
               SUM(x.valor) FILTER (WHERE x.aceita) AS ob_valor,
               string_agg(x.numero || ' (' || COALESCE(x.favorecido_nome, 'favorecido não informado') || ')', ', '
                          ORDER BY x.emissao, x.numero) FILTER (WHERE NOT x.aceita) AS obs_a_conferir
          FROM (
            SELECT o.numero, o.emissao, o.valor, o.favorecido_nome,
                   -- a citação (expressão regular) só é avaliada quando o favorecido não confirma sozinho
                   CASE
                     WHEN o.ug = f.ug_np
                      AND (
                        forn.raiz IS NULL
                        OR public.raiz_documento(o.favorecido_documento) = forn.raiz
                        OR (
                          -- intermediário: Banco do Brasil ou Caixa pela raiz do CNPJ, ou "credor sem cadastro" sem
                          -- CNPJ/CPF (estrangeiro). "Credor sem cadastro" com CNPJ é outra empresa (ex.: SERPRO).
                          (public.raiz_documento(o.favorecido_documento) IN ('00000000', '00360305')
                           OR (o.favorecido_nome ~* '^CREDOR SEM CADASTRO'
                               AND COALESCE(length(public.raiz_documento(o.favorecido_documento)), 0) NOT IN (8, 11)))
                          AND COALESCE(npv.obs, 0) >= 0.5 * COALESCE(npv.faturas, 0)
                        )
                      ) THEN TRUE
                     ELSE public.ob_cita_fatura(o.observacao, f.numero)
                   END AS aceita
              FROM public.ordens_bancarias o
             WHERE NOT o.cancelada
               AND o.np = f.np
               AND (o.ug = f.ug_np OR public.ob_cita_fatura(o.observacao, f.numero))
          ) x
      ) ob
     WHERE f.np IS NOT NULL AND (ob.obs IS NOT NULL OR ob.obs_a_conferir IS NOT NULL)
  ),
  -- Fatura sem NP (busca pública do Contratos.gov.br) pelas OBs lidas no Portal (migration 350), com as travas da
  -- migration 352:
  --   a) OB que o bloco da NP já deu a uma fatura do contrato com o mesmo número não paga outra fatura com esse
  --      número (contrato 00145/2025: as NFs 2516 a 2524 de abril, com NP, e outras quatro de junho com os mesmos
  --      números e sem NP; a OB de R$ 102 mil das de abril pagava também as de junho, R$ 8,4 milhões);
  --   b) faturas sem NP do contrato com o mesmo número: a OB fica com a emitida por último antes dela;
  --   c) a OB precisa cobrir as faturas que paga: pago abaixo de 60% do líquido delas (descontadas as retenções)
  --      deixa a ligação a conferir.
  notas_do_contrato AS (
    SELECT ce.contract_key, array_agg(DISTINCT e.numero_oficial::TEXT) AS notas
      FROM public.contrato_empenhos ce JOIN public.empenhos e ON e.id = ce.empenho_id
     GROUP BY ce.contract_key
  ),
  ob_da_np AS (
    SELECT f.contract_key,
           ltrim(regexp_replace(upper(COALESCE(f.numero, '')), '[^0-9A-Z]', '', 'g'), '0') AS num,
           ob.numero AS ob, f.valor_liquido
      FROM calc_np c
      JOIN public.contrato_faturas f ON f.id_fatura = c.id_fatura
      CROSS JOIN LATERAL unnest(string_to_array(c.obs, ', ')) AS ob(numero)
     WHERE c.obs IS NOT NULL
  ),
  candidatas_portal AS (
    SELECT f.id_fatura, f.contract_key, f.valor_liquido, f.emissao AS fatura_emissao,
           ltrim(regexp_replace(upper(f.numero), '[^0-9A-Z]', '', 'g'), '0') AS num,
           o.ug, o.numero, o.emissao, o.valor, o.favorecido_nome
      FROM public.contrato_faturas f
      JOIN notas_do_contrato nc ON nc.contract_key = f.contract_key
      JOIN public.ordens_bancarias_portal o
        ON o.empenhos && nc.notas
       AND o.emissao BETWEEN f.emissao AND f.emissao + 365
     WHERE f.np IS NULL AND NOT f.cancelada AND f.emissao IS NOT NULL AND f.numero IS NOT NULL
       AND public.ob_cita_fatura_do_contrato(o.observacao, f.numero)
  ),
  candidatas_validas AS (
    SELECT c.*,
           rank() OVER (PARTITION BY c.contract_key, c.num, c.ug, c.numero ORDER BY c.fatura_emissao DESC) AS ordem
      FROM candidatas_portal c
     WHERE NOT EXISTS (SELECT 1 FROM ob_da_np d
                        WHERE d.contract_key = c.contract_key AND d.num = c.num AND d.ob = c.numero)
  ),
  por_fatura AS (
    SELECT id_fatura, contract_key, valor_liquido, COUNT(*) AS n,
           MIN(numero) AS numero, MAX(emissao) AS emissao, SUM(valor) AS valor,
           string_agg(numero || ' (' || COALESCE(favorecido_nome, 'favorecido não informado') || ')', ', ' ORDER BY emissao, numero) AS lista
      FROM candidatas_validas
     WHERE ordem = 1
     GROUP BY id_fatura, contract_key, valor_liquido
  ),
  cobertura AS (
    SELECT contract_key, ob, SUM(valor_liquido) AS faturas
      FROM (SELECT contract_key, numero AS ob, valor_liquido FROM por_fatura WHERE n = 1
            UNION ALL
            SELECT contract_key, ob, valor_liquido FROM ob_da_np) x
     GROUP BY contract_key, ob
  ),
  calc_portal AS (
    SELECT p.id_fatura,
           CASE WHEN p.n = 1 AND NOT v.insuficiente THEN p.numero END AS obs,
           CASE WHEN p.n = 1 AND NOT v.insuficiente THEN p.emissao END AS ob_emissao,
           CASE WHEN p.n = 1 AND NOT v.insuficiente THEN p.valor END AS ob_valor,
           CASE
             WHEN p.n > 1 THEN 'mais de uma OB cita a fatura: ' || p.lista
             WHEN v.insuficiente THEN
               p.lista || ' cita a fatura, mas pagou R$ ' || translate(to_char(p.valor, 'FM999,999,999,990.00'), ',.', '.,')
               || ', menos que as faturas que a citam (R$ ' || translate(to_char(cb.faturas, 'FM999,999,999,990.00'), ',.', '.,') || ')'
           END AS obs_a_conferir
      FROM por_fatura p
      LEFT JOIN cobertura cb ON p.n = 1 AND cb.contract_key = p.contract_key AND cb.ob = p.numero
      CROSS JOIN LATERAL (SELECT COALESCE(p.n = 1 AND p.valor < 0.6 * cb.faturas, FALSE) AS insuficiente) v
  ),
  calc AS (
    SELECT * FROM calc_np
    UNION ALL
    SELECT * FROM calc_portal
  ),
  removidas AS (
    DELETE FROM public.fatura_pagamento fp
     WHERE NOT EXISTS (SELECT 1 FROM calc c WHERE c.id_fatura = fp.id_fatura)
    RETURNING 1
  ),
  alteradas AS (
    INSERT INTO public.fatura_pagamento AS fp (id_fatura, ordens_bancarias, ob_emissao, ob_valor, obs_a_conferir, calculado_em)
    SELECT id_fatura, obs, ob_emissao, ob_valor, obs_a_conferir, NOW() FROM calc
    ON CONFLICT (id_fatura) DO UPDATE SET
      ordens_bancarias = EXCLUDED.ordens_bancarias, ob_emissao = EXCLUDED.ob_emissao, ob_valor = EXCLUDED.ob_valor,
      obs_a_conferir = EXCLUDED.obs_a_conferir, calculado_em = NOW()
    WHERE (fp.ordens_bancarias, fp.ob_emissao, fp.ob_valor, fp.obs_a_conferir)
          IS DISTINCT FROM (EXCLUDED.ordens_bancarias, EXCLUDED.ob_emissao, EXCLUDED.ob_valor, EXCLUDED.obs_a_conferir)
    RETURNING 1
  )
  SELECT (SELECT COUNT(*) FROM calc), (SELECT COUNT(*) FROM calc_portal WHERE obs IS NOT NULL),
         (SELECT COUNT(*) FROM alteradas), (SELECT COUNT(*) FROM removidas)
    INTO v_faturas, v_pelo_portal, v_alteradas, v_removidas;

  v_resultado := jsonb_build_object('faturas_com_ob', v_faturas, 'pelo_portal', v_pelo_portal,
                                    'alteradas', v_alteradas, 'removidas', v_removidas);

  INSERT INTO public.rotinas_controle AS rc (rotina, assinatura, detalhes, conferido_em, executado_em, resultado)
  VALUES ('recalcular_pagamento_faturas', v_assinatura, v_detalhes, NOW(), NOW(), v_resultado)
  ON CONFLICT (rotina) DO UPDATE SET
    assinatura = EXCLUDED.assinatura, detalhes = EXCLUDED.detalhes, conferido_em = NOW(), executado_em = NOW(),
    resultado = EXCLUDED.resultado;

  RETURN v_resultado || jsonb_build_object('pulado', FALSE);
END;
$function$;

COMMENT ON FUNCTION public.recalcular_pagamento_faturas() IS
  'Recalcula fatura_pagamento: faturas com NP pela regra da migration 123; faturas sem NP pelas OBs do Portal (migrations 350 e 352). Chamada ao fim das sincronizações de faturas e OBs e pelo pg_cron (28 e 58).';

