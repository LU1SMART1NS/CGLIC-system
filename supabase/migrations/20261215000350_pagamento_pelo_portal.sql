-- 350 — Pagamento das faturas sem NP pelo Portal da Transparência (etapa 6 de docs/estudos/contratos-gov-fontes-publicas.md).
--
-- Desde 15/12/2026 as faturas vêm da busca pública do Contratos.gov.br, que não traz a NP (migration 349). Sem NP, a
-- regra da migration 123 não acha a OB que pagou a fatura. O caminho novo:
--   empenho do contrato -> documentos ligados ao empenho no Portal (pagamentos) -> documento da OB (observação).
-- A OB lida no Portal vai para uma tabela própria (o Portal não informa a NP; ordens_bancarias exige NP e continua
-- sendo do Tesouro). O recálculo passa a ligar a fatura sem NP à OB do Portal que:
--   - saiu de um empenho vinculado ao contrato da fatura;
--   - foi emitida entre a emissão da fatura e um ano depois;
--   - cita o número da fatura na observação (ob_cita_fatura_do_contrato).
-- Uma OB só: pagamento confirmado. Mais de uma: "a conferir", como na regra da NP.
--
-- Medido em 15/12/2026 antes de gravar qualquer coisa:
--   - 40 faturas pagas em out–nov/2026, só com dados do Portal: 40 acertos, nenhum erro;
--   - 5.509 faturas pagas desde 2024 (OBs do Tesouro, mesmo texto): 90,7% de acerto, 1,3% a conferir, nenhum erro.
--
-- 1) ordens_bancarias_portal e empenho_portal_consultas (fila de reconsulta por empenho).
-- 2) gravar_pagamentos_do_empenho_portal(): grava as OBs lidas de um empenho e registra a consulta.
-- 3) ob_cita_fatura_do_contrato(): a citação da migration 123 mais números curtos e faixas ("455798 A 455832"),
--    seguro porque as candidatas já são só as OBs dos empenhos do contrato.
-- 4) recalcular_pagamento_faturas(): segundo bloco para as faturas sem NP. O bloco das faturas com NP não muda.

-- -----------------------------------------------------------------------------------------------------------------
-- 1) Tabelas
-- -----------------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ordens_bancarias_portal (
  ug VARCHAR(6) NOT NULL,
  gestao VARCHAR(5) NOT NULL,
  numero VARCHAR(12) NOT NULL,
  emissao DATE NOT NULL,
  valor NUMERIC(17, 2) NOT NULL,
  observacao TEXT,
  favorecido_documento TEXT,
  favorecido_nome TEXT,
  processo TEXT,
  -- Notas (numero_oficial, ex.: 2026NE000243) em cujos documentos o Portal listou esta OB.
  empenhos TEXT[] NOT NULL DEFAULT '{}',
  consultado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ug, gestao, numero)
);
CREATE INDEX IF NOT EXISTS ordens_bancarias_portal_empenhos_idx ON public.ordens_bancarias_portal USING GIN (empenhos);

COMMENT ON TABLE public.ordens_bancarias_portal IS
  'OBs lidas no Portal da Transparência a partir dos empenhos dos contratos (migration 350). Servem ao pagamento das faturas sem NP; as OBs do Tesouro (por NP) ficam em ordens_bancarias.';

ALTER TABLE public.ordens_bancarias_portal ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: ordens_bancarias_portal" ON public.ordens_bancarias_portal;
CREATE POLICY "Authenticated Read: ordens_bancarias_portal" ON public.ordens_bancarias_portal FOR SELECT TO authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ordens_bancarias_portal FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ordens_bancarias_portal TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ordens_bancarias_portal TO service_role;

CREATE TABLE IF NOT EXISTS public.empenho_portal_consultas (
  ug VARCHAR(6) NOT NULL,
  empenho VARCHAR(12) NOT NULL,
  consultado_em TIMESTAMPTZ NOT NULL,
  pagamentos INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ug, empenho)
);
COMMENT ON TABLE public.empenho_portal_consultas IS
  'Quando os pagamentos de cada empenho foram lidos no Portal pela última vez (migration 350): a fila começa pelos mais antigos.';
ALTER TABLE public.empenho_portal_consultas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: empenho_portal_consultas" ON public.empenho_portal_consultas;
CREATE POLICY "Authenticated Read: empenho_portal_consultas" ON public.empenho_portal_consultas FOR SELECT TO authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.empenho_portal_consultas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.empenho_portal_consultas TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.empenho_portal_consultas TO service_role;

-- -----------------------------------------------------------------------------------------------------------------
-- 2) Gravação
-- -----------------------------------------------------------------------------------------------------------------
-- p_obs: OBs lidas agora (documento completo); p_conhecidas: OBs do empenho já gravadas antes (ug||gestao||numero),
-- que só ganham a nota na lista de empenhos. Tudo numa transação: falhou, nada muda e o empenho volta na fila.
CREATE OR REPLACE FUNCTION public.gravar_pagamentos_do_empenho_portal(
  p_ug TEXT, p_empenho TEXT, p_obs JSONB, p_conhecidas TEXT[] DEFAULT '{}'
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_gravadas INTEGER := 0;
BEGIN
  IF NOT public.eh_service_role() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito.' USING ERRCODE = '42501';
  END IF;
  IF p_ug !~ '^[0-9]{6}$' OR p_empenho !~ '^[0-9]{4}NE[0-9]{6}$' THEN
    RAISE EXCEPTION 'Empenho fora do formato: % %', p_ug, p_empenho;
  END IF;

  WITH novas AS (
    SELECT x.ug, x.gestao, x.numero, x.emissao, x.valor, x.observacao, x.favorecido_documento, x.favorecido_nome, x.processo
      FROM jsonb_to_recordset(COALESCE(p_obs, '[]'::jsonb)) AS x(
        ug TEXT, gestao TEXT, numero TEXT, emissao DATE, valor NUMERIC, observacao TEXT,
        favorecido_documento TEXT, favorecido_nome TEXT, processo TEXT)
     WHERE x.ug ~ '^[0-9]{6}$' AND x.gestao ~ '^[0-9]{5}$' AND x.numero ~ '^[0-9]{4}OB[0-9]{6}$'
       AND x.emissao IS NOT NULL AND x.valor IS NOT NULL
  ), gravadas AS (
    INSERT INTO public.ordens_bancarias_portal AS o
      (ug, gestao, numero, emissao, valor, observacao, favorecido_documento, favorecido_nome, processo, empenhos, consultado_em)
    SELECT ug, gestao, numero, emissao, valor, observacao, favorecido_documento, favorecido_nome, processo, ARRAY[p_empenho], NOW()
      FROM novas
    ON CONFLICT (ug, gestao, numero) DO UPDATE SET
      emissao = EXCLUDED.emissao, valor = EXCLUDED.valor, observacao = EXCLUDED.observacao,
      favorecido_documento = EXCLUDED.favorecido_documento, favorecido_nome = EXCLUDED.favorecido_nome,
      processo = EXCLUDED.processo,
      empenhos = CASE WHEN p_empenho = ANY (o.empenhos) THEN o.empenhos ELSE o.empenhos || p_empenho END,
      consultado_em = NOW()
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_gravadas FROM gravadas;

  UPDATE public.ordens_bancarias_portal o
     SET empenhos = o.empenhos || p_empenho
   WHERE (o.ug || o.gestao || o.numero) = ANY (COALESCE(p_conhecidas, '{}'))
     AND NOT (p_empenho = ANY (o.empenhos));

  INSERT INTO public.empenho_portal_consultas (ug, empenho, consultado_em, pagamentos)
  VALUES (p_ug, p_empenho, NOW(), v_gravadas + COALESCE(cardinality(p_conhecidas), 0))
  ON CONFLICT (ug, empenho) DO UPDATE SET consultado_em = NOW(), pagamentos = EXCLUDED.pagamentos;

  RETURN v_gravadas;
END;
$function$;

REVOKE ALL ON FUNCTION public.gravar_pagamentos_do_empenho_portal(TEXT, TEXT, JSONB, TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_pagamentos_do_empenho_portal(TEXT, TEXT, JSONB, TEXT[]) TO service_role;

-- -----------------------------------------------------------------------------------------------------------------
-- 3) Citação da fatura numa OB do próprio contrato
-- -----------------------------------------------------------------------------------------------------------------
-- Além da regra da migration 123 (número inteiro, 4 ou mais caracteres):
--   - número curto só de dígitos ("117", "NF 117", "NF117"), desde que não seja seguido de "/ano" (seria o número
--     do contrato, "117/2026");
--   - faixa de números do mesmo tamanho ("455798 A 455832", no máximo 500 números).
-- Pontos de milhar são ignorados dos dois lados ("4.784").
CREATE OR REPLACE FUNCTION public.ob_cita_fatura_do_contrato(p_observacao TEXT, p_numero TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH a AS (
    -- sem acento dos dois lados ("OFÍCIO Nº 12708" na fatura, "OFICIO Nº 12708" na OB)
    SELECT translate(upper(p_observacao), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC') AS obs,
           translate(upper(p_numero), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC') AS num
  ), n AS (
    SELECT a.obs, a.num,
           regexp_replace(COALESCE(a.num, ''), '[.[:space:]]', '', 'g') AS d,
           replace(COALESCE(a.obs, ''), '.', '') AS texto
      FROM a
  )
  SELECT CASE
    WHEN p_observacao IS NULL OR p_numero IS NULL THEN FALSE
    WHEN public.ob_cita_fatura(n.obs, n.num) THEN TRUE
    WHEN n.d !~ '^[0-9]{1,12}$' THEN FALSE
    WHEN n.texto ~ ('(^|[^0-9A-Z]|NF|NFS|NFE)0*' || COALESCE(NULLIF(ltrim(n.d, '0'), ''), '0')
                    || '(?![0-9])(?![[:space:]]*/[[:space:]]*[0-9]{2,4})') THEN TRUE
    ELSE EXISTS (
      SELECT 1
        FROM regexp_matches(n.texto, '(?:^|[^0-9])([0-9]{3,12})[[:space:]]*A[[:space:]]*([0-9]{3,12})(?![0-9])', 'g') AS m
       WHERE length(m[1]) = length(m[2])
         AND m[1]::NUMERIC <= n.d::NUMERIC AND n.d::NUMERIC <= m[2]::NUMERIC
         AND m[2]::NUMERIC - m[1]::NUMERIC <= 500
    )
  END
  FROM n
$function$;

COMMENT ON FUNCTION public.ob_cita_fatura_do_contrato(TEXT, TEXT) IS
  'A observação da OB cita a fatura (migration 350). Mais larga que ob_cita_fatura: só usar entre OBs dos empenhos do contrato da fatura.';
GRANT EXECUTE ON FUNCTION public.ob_cita_fatura_do_contrato(TEXT, TEXT) TO authenticated, service_role;

-- -----------------------------------------------------------------------------------------------------------------
-- 4) Recálculo: bloco das faturas sem NP
-- -----------------------------------------------------------------------------------------------------------------
-- Igual ao da produção (migrations 123 e 134), com:
--   - a assinatura lendo também ordens_bancarias_portal, os vínculos dos contratos e a função nova;
--   - calc = faturas com NP (sem mudança) + faturas sem NP pelas OBs do Portal.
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
  -- Migration 350: fatura sem NP (busca pública do Contratos.gov.br) pelas OBs lidas no Portal.
  notas_do_contrato AS (
    SELECT ce.contract_key, array_agg(DISTINCT e.numero_oficial::TEXT) AS notas
      FROM public.contrato_empenhos ce JOIN public.empenhos e ON e.id = ce.empenho_id
     GROUP BY ce.contract_key
  ),
  candidatas_portal AS (
    SELECT f.id_fatura, o.ug, o.numero, o.emissao, o.valor, o.favorecido_nome
      FROM public.contrato_faturas f
      JOIN notas_do_contrato nc ON nc.contract_key = f.contract_key
      JOIN public.ordens_bancarias_portal o
        ON o.empenhos && nc.notas
       AND o.emissao BETWEEN f.emissao AND f.emissao + 365
     WHERE f.np IS NULL AND NOT f.cancelada AND f.emissao IS NOT NULL AND f.numero IS NOT NULL
       AND public.ob_cita_fatura_do_contrato(o.observacao, f.numero)
  ),
  calc_portal AS (
    SELECT id_fatura,
           CASE WHEN COUNT(*) = 1 THEN MIN(numero) END AS obs,
           CASE WHEN COUNT(*) = 1 THEN MAX(emissao) END AS ob_emissao,
           CASE WHEN COUNT(*) = 1 THEN SUM(valor) END AS ob_valor,
           CASE WHEN COUNT(*) > 1 THEN
             string_agg(numero || ' (' || COALESCE(favorecido_nome, 'favorecido não informado') || ')', ', ' ORDER BY emissao, numero)
           END AS obs_a_conferir
      FROM candidatas_portal
     GROUP BY id_fatura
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
  'Recalcula fatura_pagamento: faturas com NP pela regra da migration 123; faturas sem NP pelas OBs do Portal (migration 350). Chamada ao fim das sincronizações de faturas e OBs e pelo pg_cron (28 e 58).';
