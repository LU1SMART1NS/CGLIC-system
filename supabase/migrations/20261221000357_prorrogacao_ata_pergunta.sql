-- ==============================================================================
-- Prorrogação da ata: perguntar antes de pôr as tarefas (D1–D5 aprovadas em 21/12/2026)
--
-- Estudo docs/estudos/prorrogacao-atas-avisos.md: 59 de 87 atas recebiam lembrete de prorrogação
-- sem caber (já prorrogadas ou de adesão), e o plano automático pôs 32 módulos com 13 tarefas cada
-- sem perguntar (382 pendentes; 25 módulos nunca tocados).
--
--   D2. O plano automático não põe mais o módulo "Prorrogação e reajuste" (ccga-ata-prorrog). A
--       pergunta "Vai prorrogar?" sai da view v_ata_prorrogacao; a resposta fica em
--       ata_prorrogacao_respostas (Sim aplica o módulo; Não com motivo e justificativa; Ainda não
--       sei pergunta de novo em 30 dias, ou continua depois de D−120).
--   D3. A RPC responde várias atas de uma vez (as do mesmo pregão, marcadas na janela).
--   D4. Vigência maior que o ciclo do módulo (ata prorrogada) fecha pela fonte as tarefas da
--       prorrogação; ficam as duas do reajuste, com prazo contado do fim antigo.
--   D5. Os módulos postos sozinhos e nunca tocados saem; a ata volta a ter só a pergunta.
-- ==============================================================================

-- 1. Respostas -----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ata_prorrogacao_respostas (
  ata_key TEXT NOT NULL,
  ciclo DATE NOT NULL,
  resposta VARCHAR(6) NOT NULL CHECK (resposta IN ('SIM', 'NAO', 'DEPOIS')),
  motivo TEXT,
  justificativa TEXT,
  processo_sei VARCHAR(60),
  perguntar_em DATE,
  modulo_id VARCHAR(60),
  respondido_por_user_id UUID,
  respondido_por_nome VARCHAR(150),
  respondido_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ata_key, ciclo)
);
COMMENT ON TABLE public.ata_prorrogacao_respostas IS 'Resposta do gestor à pergunta "Vai prorrogar?" (migration 357): uma por ata (chave_gestao_ata) e por fim de vigência (ciclo).';
COMMENT ON COLUMN public.ata_prorrogacao_respostas.perguntar_em IS 'Ainda não sei: quando a pergunta volta (30 dias). Depois de D−120 ela continua aparecendo.';
COMMENT ON COLUMN public.ata_prorrogacao_respostas.modulo_id IS 'Sim: o módulo Prorrogação e reajuste que a resposta pôs no plano.';

ALTER TABLE public.ata_prorrogacao_respostas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura autenticada: ata_prorrogacao_respostas" ON public.ata_prorrogacao_respostas;
CREATE POLICY "Leitura autenticada: ata_prorrogacao_respostas" ON public.ata_prorrogacao_respostas FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.ata_prorrogacao_respostas FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.ata_prorrogacao_respostas FROM authenticated;
GRANT SELECT ON public.ata_prorrogacao_respostas TO authenticated;
GRANT ALL ON public.ata_prorrogacao_respostas TO service_role;

DROP TRIGGER IF EXISTS trg_audit_ata_prorrogacao_respostas ON public.ata_prorrogacao_respostas;
CREATE TRIGGER trg_audit_ata_prorrogacao_respostas AFTER INSERT OR UPDATE OR DELETE ON public.ata_prorrogacao_respostas
  FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();

-- 2. Situação da prorrogação de cada ata gerenciada vigente ---------------------------
-- estado:
--   NAO_PRORROGAVEL  vigência acima de 1 ano ou termo de prorrogação no PNCP (já prorrogada)
--   SIM / NAO        respondida para este fim de vigência
--   MODULO           já tem o módulo de prorrogação deste ciclo (posto antes da pergunta ou à mão)
--   DISPENSADO       o módulo deste ciclo foi dispensado com justificativa
--   FORA_DA_JANELA   prorrogável, mas faltam mais de 180 dias
--   AGUARDANDO       "Ainda não sei" e a data de perguntar de novo não chegou (antes de D−120)
--   PERGUNTAR        a pergunta aparece
CREATE OR REPLACE VIEW public.v_ata_prorrogacao
WITH (security_invoker = true) AS
WITH a AS (
  SELECT DISTINCT ON (public.chave_gestao_ata(a.numero_ata || '-' || a.codigo_uasg))
         public.chave_gestao_ata(a.numero_ata || '-' || a.codigo_uasg) AS ata_key,
         a.id AS ata_id, a.numero_ata, a.codigo_uasg, a.numero_compra, a.ano_compra,
         a.data_vigencia_inicial::date AS inicio, a.data_vigencia_final::date AS fim
    FROM public.atas_registro_preco a
   WHERE a.papel_senasp = 'GERENCIADORA'
     AND a.data_vigencia_final IS NOT NULL
     AND a.data_vigencia_final::date >= public.hoje_brasilia()
   ORDER BY public.chave_gestao_ata(a.numero_ata || '-' || a.codigo_uasg), (a.codigo_uasg = '200331') DESC, a.data_vigencia_final DESC
), b AS (
  SELECT a.*,
         (a.inicio IS NOT NULL AND a.fim - a.inicio <= 370
          AND NOT EXISTS (SELECT 1 FROM public.ata_termos_prorrogacao t WHERE t.ata_id = a.ata_id)) AS prorrogavel,
         r.resposta, r.motivo, r.justificativa, r.processo_sei, r.perguntar_em, r.respondido_por_nome, r.respondido_em,
         COALESCE(r.modulo_id, mo.modulo_id) AS modulo_id, mo.dispensado_em,
         public.hoje_brasilia() AS hoje
    FROM a
    LEFT JOIN public.ata_prorrogacao_respostas r ON r.ata_key = a.ata_key AND r.ciclo = a.fim
    LEFT JOIN LATERAL (
      SELECT m.modulo_id, m.dispensado_em
        FROM public.ata_task_plans p JOIN public.ata_task_modulos m ON m.plan_id = p.id
       WHERE p.ata_key = a.ata_key AND m.template_id = 'ccga-ata-prorrog'
         AND (m.ciclo IS NULL OR m.ciclo = a.fim::text OR m.aplicado_em >= a.fim - 240)
       ORDER BY m.aplicado_em DESC
       LIMIT 1
    ) mo ON TRUE
)
SELECT b.ata_key, b.numero_ata, b.codigo_uasg, b.numero_compra, b.ano_compra, b.inicio, b.fim,
       b.fim - 120 AS consulta_fornecedor_em,
       CASE
         WHEN NOT b.prorrogavel THEN 'NAO_PRORROGAVEL'
         WHEN b.resposta = 'SIM' THEN 'SIM'
         WHEN b.resposta = 'NAO' THEN 'NAO'
         WHEN b.modulo_id IS NOT NULL AND b.dispensado_em IS NOT NULL THEN 'DISPENSADO'
         WHEN b.modulo_id IS NOT NULL THEN 'MODULO'
         WHEN b.fim > b.hoje + 180 THEN 'FORA_DA_JANELA'
         WHEN b.resposta = 'DEPOIS' AND b.perguntar_em > b.hoje AND b.fim - 120 > b.hoje THEN 'AGUARDANDO'
         ELSE 'PERGUNTAR'
       END AS estado,
       b.resposta, b.motivo, b.justificativa, b.processo_sei, b.perguntar_em, b.respondido_por_nome, b.respondido_em, b.modulo_id
  FROM b;
COMMENT ON VIEW public.v_ata_prorrogacao IS 'Pergunta "Vai prorrogar?" das atas gerenciadas vigentes (migration 357). PERGUNTAR aparece no Início e na Ata 360.';
REVOKE ALL ON public.v_ata_prorrogacao FROM PUBLIC, anon;
GRANT SELECT ON public.v_ata_prorrogacao TO authenticated, service_role;

-- 3. Responder (uma ou várias atas do mesmo pregão) -----------------------------------
CREATE OR REPLACE FUNCTION public.responder_prorrogacao_ata(
  p_atas TEXT[],
  p_resposta TEXT,
  p_motivo TEXT DEFAULT NULL,
  p_justificativa TEXT DEFAULT NULL,
  p_processo_sei TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_resp TEXT := upper(btrim(COALESCE(p_resposta, '')));
  v_motivo TEXT := NULLIF(btrim(COALESCE(p_motivo, '')), '');
  v_just TEXT := NULLIF(btrim(COALESCE(p_justificativa, '')), '');
  v_sei TEXT := NULLIF(btrim(COALESCE(p_processo_sei, '')), '');
  v_nome TEXT := public.nome_do_usuario_logado();
  v_chave TEXT;
  v_p RECORD;
  v_res JSONB;
  v_mod TEXT;
  v_feitas JSONB := '[]'::jsonb;
BEGIN
  IF NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a gestores e administradores do SaldoARP.' USING ERRCODE = '42501';
  END IF;
  IF v_resp NOT IN ('SIM', 'NAO', 'DEPOIS') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Responda Sim, Não ou Ainda não sei.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(array_length(p_atas, 1), 0) = 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Marque pelo menos uma ata.' USING ERRCODE = '22023';
  END IF;
  IF v_resp = 'NAO' THEN
    IF v_motivo IS NULL OR v_motivo NOT IN ('Nova licitação já planejada ou em andamento', 'Saldo da ata esgotado', 'Fornecedor não aceita prorrogar',
                                            'Preço registrado deixou de ser vantajoso', 'Não há mais demanda', 'Outro motivo') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha o motivo.' USING ERRCODE = '22023';
    END IF;
    IF char_length(COALESCE(v_just, '')) < 10 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva a justificativa com pelo menos 10 letras.' USING ERRCODE = '22023';
    END IF;
  END IF;

  FOREACH v_chave IN ARRAY p_atas LOOP
    v_chave := btrim(COALESCE(v_chave, ''));
    PERFORM public.exigir_alcance_do_gestor(NULL, v_chave);
    SELECT * INTO v_p FROM public.v_ata_prorrogacao WHERE ata_key = v_chave;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A ata % não está vigente ou não é gerenciada pela SENASP.', v_chave USING ERRCODE = '22023';
    END IF;
    IF v_p.estado NOT IN ('PERGUNTAR', 'AGUARDANDO', 'FORA_DA_JANELA') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A ata % não tem a pergunta aberta (%).', v_p.numero_ata, v_p.estado USING ERRCODE = '22023';
    END IF;

    v_mod := NULL;
    IF v_resp = 'SIM' THEN
      v_res := public.aplicar_modulo_ata(v_chave, 'ccga-ata-prorrog', NULL, 'MANUAL',
                                         'Vai prorrogar: resposta de ' || COALESCE(v_nome, 'gestor') || ' em ' || to_char(public.hoje_brasilia(), 'DD/MM/YYYY'),
                                         v_p.fim::text, NULL);
      v_mod := v_res->>'modulo_id';
      IF v_sei IS NOT NULL THEN
        UPDATE public.ata_task_modulos SET processo_sei = left(v_sei, 60) WHERE modulo_id = v_mod;
      END IF;
    END IF;

    INSERT INTO public.ata_prorrogacao_respostas (ata_key, ciclo, resposta, motivo, justificativa, processo_sei, perguntar_em, modulo_id,
                                                  respondido_por_user_id, respondido_por_nome, respondido_em)
    VALUES (v_chave, v_p.fim, v_resp,
            CASE WHEN v_resp = 'NAO' THEN v_motivo END,
            CASE WHEN v_resp = 'NAO' THEN left(v_just, 1000) END,
            CASE WHEN v_resp = 'SIM' THEN left(v_sei, 60) END,
            CASE WHEN v_resp = 'DEPOIS' THEN public.hoje_brasilia() + 30 END,
            v_mod, auth.uid(), v_nome, NOW())
    ON CONFLICT (ata_key, ciclo) DO UPDATE
      SET resposta = EXCLUDED.resposta, motivo = EXCLUDED.motivo, justificativa = EXCLUDED.justificativa,
          processo_sei = EXCLUDED.processo_sei, perguntar_em = EXCLUDED.perguntar_em, modulo_id = EXCLUDED.modulo_id,
          respondido_por_user_id = EXCLUDED.respondido_por_user_id, respondido_por_nome = EXCLUDED.respondido_por_nome,
          respondido_em = EXCLUDED.respondido_em;

    v_feitas := v_feitas || jsonb_build_object('ata_key', v_chave, 'numero_ata', v_p.numero_ata, 'modulo_id', v_mod);
  END LOOP;

  RETURN jsonb_build_object('success', true, 'resposta', v_resp, 'atas', v_feitas);
END;
$$;

-- 4. Desfazer a resposta (Sim só sem trabalho feito no módulo) ------------------------
CREATE OR REPLACE FUNCTION public.desfazer_resposta_prorrogacao_ata(p_ata_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_chave TEXT := btrim(COALESCE(p_ata_key, ''));
  v_p RECORD;
  v_r public.ata_prorrogacao_respostas%ROWTYPE;
BEGIN
  IF NOT (public.has_role('gestor') OR public.has_role('admin')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito a gestores e administradores do SaldoARP.' USING ERRCODE = '42501';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, v_chave);
  SELECT * INTO v_p FROM public.v_ata_prorrogacao WHERE ata_key = v_chave;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A ata % não está vigente ou não é gerenciada pela SENASP.', v_chave USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_r FROM public.ata_prorrogacao_respostas WHERE ata_key = v_chave AND ciclo = v_p.fim;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A ata % não tem resposta para desfazer.', v_p.numero_ata USING ERRCODE = '22023';
  END IF;

  IF v_r.resposta = 'SIM' AND v_r.modulo_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.ata_task_macrotasks m JOIN public.ata_tasks t ON t.macrotask_id = m.id
       WHERE m.modulo_id = v_r.modulo_id
         AND (t.status <> 'PENDENTE' OR t.pedido_enviado_em IS NOT NULL OR NULLIF(btrim(COALESCE(t.sei_numero, '')), '') IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O módulo de prorrogação já tem trabalho feito. Para desistir, dispense o módulo no plano, com justificativa.' USING ERRCODE = '22023';
    END IF;
    DELETE FROM public.ata_task_macrotasks WHERE modulo_id = v_r.modulo_id;
  END IF;

  DELETE FROM public.ata_prorrogacao_respostas WHERE ata_key = v_chave AND ciclo = v_p.fim;
  RETURN jsonb_build_object('success', true, 'ata_key', v_chave, 'resposta_desfeita', v_r.resposta);
END;
$$;

-- 5. Ata prorrogada fecha a prorrogação (D4) ------------------------------------------
CREATE OR REPLACE FUNCTION public.fechar_prorrogacao_pela_vigencia(p_ata_key TEXT DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_n INTEGER;
BEGIN
  WITH alvo AS (
    SELECT mo.modulo_id, v.fim
      FROM public.ata_task_modulos mo
      JOIN public.ata_task_plans p ON p.id = mo.plan_id
      CROSS JOIN LATERAL public.vigencia_da_ata(p.ata_key) v
     WHERE mo.template_id = 'ccga-ata-prorrog'
       AND mo.dispensado_em IS NULL
       AND mo.ciclo ~ '^\d{4}-\d{2}-\d{2}$'
       AND (p_ata_key IS NULL OR p.ata_key = p_ata_key)
       AND v.fim > mo.ciclo::date
  )
  UPDATE public.ata_tasks t
     SET status = 'CONCLUIDA', concluido_em = NOW(), concluido_por = NULL,
         fechada_pela_fonte = 'Ata prorrogada: vigência até ' || to_char(a.fim, 'DD/MM/YYYY'),
         atualizado_em = NOW()
    FROM public.ata_task_macrotasks m, alvo a
   WHERE m.id = t.macrotask_id AND m.modulo_id = a.modulo_id
     AND t.status IN ('PENDENTE', 'EM_ANDAMENTO') AND NOT t.fonte_bloqueada
     AND COALESCE(t.template_task_id, '') NOT IN ('ccga-ata-prorrog-e4-t4', 'ccga-ata-prorrog-e4-t5');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- A sincronização que muda a vigência fecha na hora (antes de reprojetar os prazos).
CREATE OR REPLACE FUNCTION public.trg_ata_vigencia_reprojetar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan RECORD;
BEGIN
  FOR v_plan IN
    SELECT id, ata_key FROM public.ata_task_plans
     WHERE ata_key = NEW.numero_ata || '-' || NEW.codigo_uasg
        OR (NEW.codigo_uasg IN ('200331', '200330') AND ata_key = NEW.numero_ata)
  LOOP
    PERFORM public.fechar_prorrogacao_pela_vigencia(v_plan.ata_key);
    PERFORM public.projetar_prazos_ata(v_plan.id, NULL, FALSE);
  END LOOP;
  RETURN NULL;
END;
$function$;

-- 6. Prazos do módulo de prorrogação contados do ciclo -------------------------------
CREATE OR REPLACE FUNCTION public.projetar_prazos_ata(p_plan_id text, p_modulo_id text DEFAULT NULL::text, p_entrada boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_key TEXT;
  v_ini DATE;
  v_fim DATE;
  v_mod RECORD;
  v_fim_mod DATE;
  v_res JSONB;
  v_min DATE;
  v_n INTEGER;
  v_total INTEGER := 0;
  v_flag TEXT := COALESCE(current_setting('cglic.projetando', true), '');
BEGIN
  SELECT ata_key INTO v_key FROM public.ata_task_plans WHERE id = p_plan_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  SELECT v.inicio, v.fim INTO v_ini, v_fim FROM public.vigencia_da_ata(v_key) v;

  PERFORM set_config('cglic.projetando', '1', true);
  FOR v_mod IN
    SELECT mo.modulo_id, mo.ancora_data, mo.template_id, mo.ciclo FROM public.ata_task_modulos mo
     WHERE mo.plan_id = p_plan_id AND (p_modulo_id IS NULL OR mo.modulo_id = p_modulo_id)
  LOOP
    -- Prorrogação da ata conta do fim que motivou o módulo (ciclo): a vigência nova depois do termo não
    -- empurra as tarefas do reajuste para o ano seguinte (migration 357).
    v_fim_mod := CASE WHEN v_mod.template_id = 'ccga-ata-prorrog' AND v_mod.ciclo ~ '^\d{4}-\d{2}-\d{2}$' THEN v_mod.ciclo::date ELSE v_fim END;
    v_res := public.calcular_prazos_modulo(public.tarefas_do_modulo_ata(v_mod.modulo_id), v_fim_mod, v_ini, v_mod.ancora_data);
    IF p_entrada THEN
      v_min := public.somar_dias_uteis(public.hoje_brasilia(), 5);
      UPDATE public.ata_tasks t
         SET prazo_minimo = v_min
        FROM jsonb_array_elements(v_res) AS x(v)
       WHERE t.id = x.v->>'id'
         AND (x.v->>'prazo')::DATE < public.hoje_brasilia()
         AND t.status IN ('PENDENTE', 'EM_ANDAMENTO')
         AND NOT t.prazo_ajustado;
      v_res := public.calcular_prazos_modulo(public.tarefas_do_modulo_ata(v_mod.modulo_id), v_fim_mod, v_ini, v_mod.ancora_data);
    END IF;
    UPDATE public.ata_tasks t
       SET prazo = (x.v->>'prazo')::DATE,
           prazo_resposta = (x.v->>'prazo_resposta')::DATE
      FROM jsonb_array_elements(v_res) AS x(v)
     WHERE t.id = x.v->>'id'
       AND (t.prazo IS DISTINCT FROM (x.v->>'prazo')::DATE
            OR t.prazo_resposta IS DISTINCT FROM (x.v->>'prazo_resposta')::DATE);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total := v_total + v_n;
  END LOOP;
  PERFORM set_config('cglic.projetando', v_flag, true);
  RETURN v_total;
END;
$function$;

-- 7. Plano automático: sem o módulo de prorrogação da ata (D2) ----------------------
CREATE OR REPLACE FUNCTION public.candidatos_plano_automatico()
 RETURNS TABLE(tipo text, chave text, uasg text, numero text, ano integer, template_id text, ciclo text, variante text, motivo text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH cfg AS (
    SELECT c.implantado_em AS impl, public.hoje_brasilia() AS hoje FROM public.plano_automatico_config c WHERE c.id
  ),
  ct AS (
    SELECT o.contract_key, o.uasg, o.numero, o.ano::int AS ano, o.data_vigencia_fim::date AS fim,
           CASE WHEN o.registro->>'dataAssinatura' ~ '^\d{4}-\d{2}-\d{2}' THEN left(o.registro->>'dataAssinatura', 10)::date END AS assinatura,
           COALESCE(o.registro->'raw'->>'categoria', '') AS categoria,
           COALESCE(o.registro->'raw'->>'prorrogavel', '') AS prorrogavel,
           COALESCE(o.registro->'raw'->>'situacao', 'Ativo') AS situacao,
           CASE WHEN o.registro->>'valorGlobal' ~ '^\d+(\.\d+)?$' THEN (o.registro->>'valorGlobal')::numeric END AS valor,
           f.faturado, f.ultima
      FROM public.contratos_oficiais o
      LEFT JOIN LATERAL (
        SELECT SUM(cf.valor) AS faturado, MAX(cf.emissao) AS ultima
          FROM public.contrato_faturas cf
         WHERE cf.contract_key = o.contract_key AND NOT COALESCE(cf.cancelada, FALSE)
      ) f ON TRUE
     WHERE o.ano ~ '^\d{4}$'
  ),
  cand AS (
    -- Contrato assinado: lido do Contratos.gov.br, assinado depois da implantação.
    SELECT 'CONTRATO'::text AS tipo, ct.contract_key AS chave, ct.uasg, ct.numero, ct.ano, 'ccga-ct-assinado'::text AS template_id, ''::text AS ciclo, NULL::text AS variante,
           'Contrato lido do Contratos.gov.br (assinado em ' || to_char(ct.assinatura, 'DD/MM/YYYY') || ')' AS motivo, NULL::date AS fim_ciclo
      FROM ct, cfg WHERE ct.assinatura >= cfg.impl AND ct.situacao = 'Ativo'
    UNION ALL
    -- Prorrogação de serviços e TIC: 180 dias antes do fim (na implantação, só com 45 dias ou mais).
    SELECT 'CONTRATO', ct.contract_key, ct.uasg, ct.numero, ct.ano, 'ccga-ct-aditivo', ct.fim::text,
           'Serviço contínuo (NT 13 · Parecer Referencial 4/2024)',
           'Faltam ' || (ct.fim - cfg.hoje) || ' dias para o fim da vigência (' || to_char(ct.fim, 'DD/MM/YYYY') || ')', ct.fim
      FROM ct, cfg
     WHERE ct.categoria <> 'Compras' AND ct.categoria <> '' AND ct.prorrogavel = 'Sim' AND ct.situacao = 'Ativo'
       AND ct.fim BETWEEN cfg.hoje AND cfg.hoje + 180
       AND (ct.fim - 180 >= cfg.impl OR ct.fim - cfg.impl >= 45)
    UNION ALL
    -- Prorrogação de compras: 60 dias antes do fim, se as faturas somam menos de 80% do valor.
    SELECT 'CONTRATO', ct.contract_key, ct.uasg, ct.numero, ct.ano, 'ccga-ct-aditivo', ct.fim::text,
           'A termo ou por escopo (NT 126 · Parecer Referencial 7/2025)',
           CASE WHEN COALESCE(ct.faturado, 0) = 0 THEN 'Sem fatura' ELSE 'Faturas somam ' || floor(100 * ct.faturado / ct.valor) || '% do valor' END
             || ' a ' || (ct.fim - cfg.hoje) || ' dias do fim da vigência (' || to_char(ct.fim, 'DD/MM/YYYY') || ')', ct.fim
      FROM ct, cfg
     WHERE ct.categoria = 'Compras' AND ct.situacao = 'Ativo' AND ct.valor > 0
       AND ct.fim BETWEEN cfg.hoje AND cfg.hoje + 60
       AND COALESCE(ct.faturado, 0) < 0.8 * ct.valor
    UNION ALL
    -- Encerramento: faturas somam o valor (depois da implantação) ou a vigência acabou sem prorrogação.
    SELECT 'CONTRATO', ct.contract_key, ct.uasg, ct.numero, ct.ano, 'ccga-ct-encerra', ct.fim::text, NULL,
           CASE WHEN ct.fim < cfg.hoje THEN 'Vigência terminou em ' || to_char(ct.fim, 'DD/MM/YYYY')
                ELSE 'Faturas somam o valor do contrato (última em ' || to_char(ct.ultima, 'DD/MM/YYYY') || ')' END, ct.fim
      FROM ct, cfg
     WHERE ct.fim IS NOT NULL
       AND ((ct.fim < cfg.hoje AND ct.fim >= cfg.impl)
            OR (ct.fim >= cfg.hoje AND ct.valor > 0 AND COALESCE(ct.faturado, 0) >= 0.999 * ct.valor AND ct.ultima >= cfg.impl))
    UNION ALL
    -- Ata publicada (SENASP gerenciadora), vigência iniciada depois da implantação.
    SELECT 'ATA', public.chave_gestao_ata(a.numero_ata || '-' || a.codigo_uasg), a.codigo_uasg, a.numero_ata, NULL, 'ccga-ata-publicada', '', NULL,
           'Ata lida do PNCP (vigência desde ' || to_char(a.data_vigencia_inicial, 'DD/MM/YYYY') || ')', NULL
      FROM public.atas_registro_preco a, cfg
     WHERE a.papel_senasp = 'GERENCIADORA' AND a.data_vigencia_inicial >= cfg.impl
  )
  SELECT DISTINCT ON (c.tipo, c.chave, c.template_id, c.ciclo)
         c.tipo, c.chave, c.uasg, c.numero, c.ano, c.template_id, c.ciclo, c.variante, c.motivo
    FROM cand c
   WHERE c.chave IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.plano_automatico_registros r
                      WHERE r.tipo = c.tipo AND r.chave = c.chave AND r.template_id = c.template_id AND r.ciclo = c.ciclo)
     AND NOT EXISTS (
       SELECT 1 FROM public.contract_task_plans p JOIN public.contract_task_modulos mo ON mo.plan_id = p.id
        WHERE c.tipo = 'CONTRATO' AND p.contract_key = c.chave AND mo.template_id = c.template_id
          AND (c.fim_ciclo IS NULL OR mo.ciclo = c.ciclo OR mo.aplicado_em >= c.fim_ciclo - 240))
     AND NOT EXISTS (
       SELECT 1 FROM public.ata_task_plans p JOIN public.ata_task_modulos mo ON mo.plan_id = p.id
        WHERE c.tipo = 'ATA' AND p.ata_key = c.chave AND mo.template_id = c.template_id
          AND (c.fim_ciclo IS NULL OR mo.ciclo = c.ciclo OR mo.aplicado_em >= c.fim_ciclo - 240))
   ORDER BY c.tipo, c.chave, c.template_id, c.ciclo;
$function$;

CREATE OR REPLACE FUNCTION public.executar_plano_automatico()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_c RECORD;
  v_res JSONB;
  v_mod TEXT;
  v_aplicados INTEGER := 0;
  v_fechadas INTEGER := 0;
  v_erros JSONB := '[]'::jsonb;
BEGIN
  FOR v_c IN SELECT * FROM public.candidatos_plano_automatico() LOOP
    BEGIN
      IF v_c.tipo = 'CONTRATO' THEN
        v_res := public.aplicar_modulo_contrato(v_c.uasg, v_c.numero, v_c.ano, v_c.template_id, NULL, 'AUTO', v_c.motivo, v_c.ciclo, v_c.variante);
        v_mod := v_res->>'modulo_id';
        -- Prorrogação a termo (compra): pesquisa de preços e vantajosidade não se aplicam (art. 107).
        IF v_c.template_id = 'ccga-ct-aditivo' AND v_c.variante LIKE 'A termo%' THEN
          UPDATE public.contract_tasks t
             SET status = 'NAO_APLICAVEL', observacao = 'Não se aplica à prorrogação a termo (compra).', atualizado_em = NOW()
            FROM public.contract_task_macrotasks m
           WHERE m.id = t.macrotask_id AND m.modulo_id = v_mod
             AND t.template_task_id IN ('ccga-ct-aditivo-e2-t1', 'ccga-ct-aditivo-e2-t2');
        END IF;
      ELSE
        v_res := public.aplicar_modulo_ata(v_c.chave, v_c.template_id, NULL, 'AUTO', v_c.motivo, v_c.ciclo, v_c.variante);
        v_mod := v_res->>'modulo_id';
      END IF;
      INSERT INTO public.plano_automatico_registros (tipo, chave, template_id, ciclo, modulo_id, motivo)
      VALUES (v_c.tipo, v_c.chave, v_c.template_id, v_c.ciclo, v_mod, v_c.motivo)
      ON CONFLICT DO NOTHING;
      v_aplicados := v_aplicados + 1;
    EXCEPTION WHEN OTHERS THEN
      v_erros := v_erros || jsonb_build_object('chave', v_c.chave, 'template_id', v_c.template_id, 'erro', SQLERRM);
    END;
  END LOOP;

  BEGIN
    v_fechadas := public.fechar_tarefas_pela_fonte();
    -- Ata prorrogada (vigência maior que o ciclo do módulo): fecha a prorrogação, ficam as do reajuste (migration 357).
    v_fechadas := v_fechadas + public.fechar_prorrogacao_pela_vigencia(NULL);
  EXCEPTION WHEN OTHERS THEN
    v_erros := v_erros || jsonb_build_object('etapa', 'fonte', 'erro', SQLERRM);
  END;

  INSERT INTO public.plano_automatico_execucoes (modulos_aplicados, tarefas_fechadas, erros)
  VALUES (v_aplicados, v_fechadas, v_erros);
  RETURN jsonb_build_object('modulos_aplicados', v_aplicados, 'tarefas_fechadas', v_fechadas, 'erros', v_erros);
END;
$function$;

-- 8. Limpeza (D5): módulos postos sozinhos e nunca tocados ----------------------------
DO $$
DECLARE
  v_mods TEXT[];
  v_planos TEXT[];
  v_tarefas INTEGER;
  v_vazios INTEGER;
BEGIN
  SELECT array_agg(mo.modulo_id), array_agg(DISTINCT mo.plan_id) INTO v_mods, v_planos
    FROM public.ata_task_modulos mo
   WHERE mo.template_id = 'ccga-ata-prorrog' AND mo.origem = 'AUTO' AND mo.dispensado_em IS NULL
     AND NULLIF(btrim(COALESCE(mo.processo_sei, '')), '') IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.ata_task_macrotasks m JOIN public.ata_tasks t ON t.macrotask_id = m.id
        WHERE m.modulo_id = mo.modulo_id
          AND (t.status <> 'PENDENTE' OR t.pedido_enviado_em IS NOT NULL OR t.resposta_em IS NOT NULL
               OR NULLIF(btrim(COALESCE(t.sei_numero, '')), '') IS NOT NULL
               OR NULLIF(btrim(COALESCE(t.observacao, '')), '') IS NOT NULL
               OR t.prazo_ajustado OR t.responsavel_user_id IS NOT NULL OR t.fechada_pela_fonte IS NOT NULL));

  SELECT count(*) INTO v_tarefas
    FROM public.ata_task_macrotasks m JOIN public.ata_tasks t ON t.macrotask_id = m.id
   WHERE m.modulo_id = ANY (COALESCE(v_mods, ARRAY[]::TEXT[]));

  DELETE FROM public.ata_task_macrotasks WHERE modulo_id = ANY (COALESCE(v_mods, ARRAY[]::TEXT[]));
  -- Plano que ficou vazio (só tinha esse módulo): sai, e a ata volta a "sem plano".
  DELETE FROM public.ata_task_plans p
   WHERE p.id = ANY (COALESCE(v_planos, ARRAY[]::TEXT[]))
     AND NOT EXISTS (SELECT 1 FROM public.ata_task_macrotasks m WHERE m.plan_id = p.id)
     AND NOT EXISTS (SELECT 1 FROM public.ata_task_modulos mo WHERE mo.plan_id = p.id);
  GET DIAGNOSTICS v_vazios = ROW_COUNT;

  RAISE NOTICE 'Prorrogação: % módulos nunca tocados retirados (% tarefas), % planos vazios retirados.',
    COALESCE(array_length(v_mods, 1), 0), v_tarefas, v_vazios;
END $$;

-- D4 para o que já está no banco: atas prorrogadas com tarefas da prorrogação abertas.
SELECT public.fechar_prorrogacao_pela_vigencia(NULL);
-- Prazos do reajuste voltam a contar do ciclo (fim antigo) nos módulos de prorrogação existentes.
SELECT public.projetar_prazos_ata(p.id, mo.modulo_id, FALSE)
  FROM public.ata_task_modulos mo JOIN public.ata_task_plans p ON p.id = mo.plan_id
 WHERE mo.template_id = 'ccga-ata-prorrog';

-- 9. Permissões ------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.responder_prorrogacao_ata(TEXT[], TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.desfazer_resposta_prorrogacao_ata(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fechar_prorrogacao_pela_vigencia(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.responder_prorrogacao_ata(TEXT[], TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_resposta_prorrogacao_ata(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fechar_prorrogacao_pela_vigencia(TEXT) TO service_role;
