-- Renovação das quantidades na prorrogação do contrato (protótipo aprovado em 14/12/2026).
--
-- Caso real: contrato 00087/2024 (atas 00058 e 00089/2024). O 1º termo aditivo prorrogou o contrato por mais 12 meses
-- e repetiu todas as quantidades, com reajuste; as notas de 2026 empenham esse 2º ano. As atas, por sua vez, foram
-- prorrogadas só no saldo remanescente: a cota da SENASP é a do 1º ano. O sistema conhecia um contratado só (o que
-- consome a ata) e acusava "empenhado acima do contratado" nos 20 itens.
--
-- Decisões aprovadas:
--   D1 registro no Contrato 360, um por termo aditivo, com o nº SEI do termo; gestor do contrato e coordenador;
--   D2 quantidade renovada por item (pode diferir da original: acréscimo ou supressão) e justificativa de 15 a 500;
--   D3 a renovação NÃO entra no consumo da ata, no saldo do item nem na cota da SENASP (nada aqui mexe nessas contas);
--   D4 total do contrato = contratado + renovações: "a empenhar" e o aviso de empenhado acima usam esse total;
--   D5 nas unidades internas a renovação segue a divisão do contrato (cálculo na tela);
--   D6 aviso para registrar quando o contrato foi prorrogado e o empenhado passa do contratado;
--   D7 desfazer com justificativa; a sincronização nunca altera a renovação (só as funções abaixo gravam).

CREATE TABLE IF NOT EXISTS public.contrato_renovacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_key VARCHAR(150) NOT NULL,
  numero_termo INTEGER NOT NULL CHECK (numero_termo > 0),
  numero_sei VARCHAR(20) NOT NULL CHECK (numero_sei ~ '^[0-9]{6,10}$'),
  periodo_inicio DATE NOT NULL,
  periodo_fim DATE NOT NULL,
  justificativa TEXT NOT NULL CHECK (length(btrim(justificativa)) BETWEEN 15 AND 500),
  criado_por_user_id UUID,
  criado_por_nome VARCHAR(150),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  desfeita_em TIMESTAMPTZ,
  desfeita_por_user_id UUID,
  desfeita_por_nome VARCHAR(150),
  motivo_desfazer TEXT,
  CHECK (periodo_fim >= periodo_inicio),
  CHECK (desfeita_em IS NULL OR length(btrim(COALESCE(motivo_desfazer, ''))) BETWEEN 15 AND 500)
);

CREATE INDEX IF NOT EXISTS contrato_renovacoes_contract_idx ON public.contrato_renovacoes (contract_key);
-- Um termo e um documento SEI valem uma renovação ativa por contrato.
CREATE UNIQUE INDEX IF NOT EXISTS contrato_renovacoes_termo_ativo_uidx
  ON public.contrato_renovacoes (contract_key, numero_termo) WHERE desfeita_em IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS contrato_renovacoes_sei_ativo_uidx
  ON public.contrato_renovacoes (contract_key, numero_sei) WHERE desfeita_em IS NULL;

COMMENT ON TABLE public.contrato_renovacoes IS
  'Renovação das quantidades na prorrogação do contrato (termo aditivo). Não consome a ata: só a execução do contrato.';

CREATE TABLE IF NOT EXISTS public.contrato_renovacao_itens (
  renovacao_id UUID NOT NULL REFERENCES public.contrato_renovacoes (id) ON DELETE CASCADE,
  -- Número do item no contrato (itens_contrato.numero_item), o mesmo das parcelas das notas.
  numero_item INTEGER NOT NULL,
  quantidade NUMERIC(18, 4) NOT NULL CHECK (quantidade >= 0),
  PRIMARY KEY (renovacao_id, numero_item)
);

COMMENT ON TABLE public.contrato_renovacao_itens IS 'Quantidade renovada de cada item do contrato num termo aditivo.';

ALTER TABLE public.contrato_renovacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contrato_renovacao_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated Read: contrato_renovacoes" ON public.contrato_renovacoes;
CREATE POLICY "Authenticated Read: contrato_renovacoes"
  ON public.contrato_renovacoes FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Authenticated Read: contrato_renovacao_itens" ON public.contrato_renovacao_itens;
CREATE POLICY "Authenticated Read: contrato_renovacao_itens"
  ON public.contrato_renovacao_itens FOR SELECT TO authenticated USING (true);

REVOKE ALL ON public.contrato_renovacoes, public.contrato_renovacao_itens FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.contrato_renovacoes, public.contrato_renovacao_itens FROM authenticated;
GRANT SELECT ON public.contrato_renovacoes, public.contrato_renovacao_itens TO authenticated;
GRANT ALL ON public.contrato_renovacoes, public.contrato_renovacao_itens TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_contrato_renovacoes ON public.contrato_renovacoes;
    CREATE TRIGGER trg_audit_contrato_renovacoes
      AFTER INSERT OR UPDATE OR DELETE ON public.contrato_renovacoes
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- Quantidade renovada por contrato × item (só renovações ativas).
CREATE OR REPLACE VIEW public.v_contrato_itens_renovado
WITH (security_invoker = true)
AS
SELECT r.contract_key,
       i.numero_item,
       sum(i.quantidade) AS quantidade_renovada,
       jsonb_agg(jsonb_build_object('numero_termo', r.numero_termo, 'numero_sei', r.numero_sei, 'quantidade', i.quantidade)
                 ORDER BY r.numero_termo) AS termos
  FROM public.contrato_renovacoes r
  JOIN public.contrato_renovacao_itens i ON i.renovacao_id = r.id
 WHERE r.desfeita_em IS NULL
 GROUP BY r.contract_key, i.numero_item;

REVOKE ALL ON public.v_contrato_itens_renovado FROM PUBLIC, anon;
GRANT SELECT ON public.v_contrato_itens_renovado TO authenticated, service_role;

-- Registrar: p_itens = [{"numero_item": 3, "quantidade": 98}, ...] (itens do contrato na fonte).
CREATE OR REPLACE FUNCTION public.registrar_renovacao_contrato(
  p_contract_key TEXT,
  p_numero_termo INTEGER,
  p_numero_sei TEXT,
  p_periodo_inicio DATE,
  p_periodo_fim DATE,
  p_itens JSONB,
  p_justificativa TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_contract_key VARCHAR(150) := btrim(COALESCE(p_contract_key, ''));
  v_sei TEXT := regexp_replace(COALESCE(p_numero_sei, ''), '\D', '', 'g');
  v_just TEXT := btrim(COALESCE(p_justificativa, ''));
  v_id UUID;
  v_item JSONB;
  v_numero INTEGER;
  v_qtd NUMERIC;
  v_vistos INTEGER[] := '{}';
  v_algum BOOLEAN := FALSE;
BEGIN
  PERFORM public.exigir_alcance_do_gestor(v_contract_key, NULL);
  IF NOT public.has_permission('contracts.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor e o coordenador registram a renovação do contrato.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.contratos_oficiais WHERE contract_key = v_contract_key) THEN
    RAISE EXCEPTION 'NOT_FOUND: Contrato não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_numero_termo IS NULL OR p_numero_termo < 1 THEN
    RAISE EXCEPTION 'INVALID_TERM: Informe o número do termo aditivo (1, 2, 3...).' USING ERRCODE = '22023';
  END IF;
  IF v_sei !~ '^[0-9]{6,10}$' THEN
    RAISE EXCEPTION 'INVALID_SEI: Informe o número SEI do termo aditivo (só os dígitos).' USING ERRCODE = '22023';
  END IF;
  IF p_periodo_inicio IS NULL OR p_periodo_fim IS NULL OR p_periodo_fim < p_periodo_inicio THEN
    RAISE EXCEPTION 'INVALID_PERIOD: Informe o início e o fim do período renovado (o fim depois do início).' USING ERRCODE = '22023';
  END IF;
  IF length(v_just) < 15 OR length(v_just) > 500 THEN
    RAISE EXCEPTION 'INVALID_JUSTIFICATION: A justificativa é obrigatória, com 15 a 500 caracteres.' USING ERRCODE = '22023';
  END IF;
  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'INVALID_ITEMS: Informe a quantidade renovada dos itens.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.contrato_renovacoes
              WHERE contract_key = v_contract_key AND desfeita_em IS NULL
                AND (numero_termo = p_numero_termo OR numero_sei = v_sei)) THEN
    RAISE EXCEPTION 'DUPLICATE: Este termo aditivo (ou este nº SEI) já tem renovação registrada no contrato.' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.contrato_renovacoes (
    contract_key, numero_termo, numero_sei, periodo_inicio, periodo_fim, justificativa, criado_por_user_id, criado_por_nome
  ) VALUES (
    v_contract_key, p_numero_termo, v_sei, p_periodo_inicio, p_periodo_fim, v_just, auth.uid(),
    COALESCE(public.nome_do_usuario_logado(), 'Usuário')
  ) RETURNING id INTO v_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    BEGIN
      v_numero := (v_item->>'numero_item')::INTEGER;
      v_qtd := (v_item->>'quantidade')::NUMERIC;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'INVALID_ITEMS: Item ou quantidade inválidos (%).', v_item USING ERRCODE = '22023';
    END;
    IF v_numero IS NULL OR v_qtd IS NULL OR v_qtd < 0 THEN
      RAISE EXCEPTION 'INVALID_ITEMS: Quantidade renovada inválida no item %.', COALESCE(v_numero::TEXT, '?') USING ERRCODE = '22023';
    END IF;
    IF v_numero = ANY (v_vistos) THEN
      RAISE EXCEPTION 'INVALID_ITEMS: O item % aparece mais de uma vez.', v_numero USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.itens_contrato WHERE contract_key = v_contract_key AND numero_item = v_numero) THEN
      RAISE EXCEPTION 'INVALID_ITEMS: O item % não existe neste contrato na fonte.', v_numero USING ERRCODE = '22023';
    END IF;
    v_vistos := v_vistos || v_numero;
    IF v_qtd > 0 THEN
      v_algum := TRUE;
      INSERT INTO public.contrato_renovacao_itens (renovacao_id, numero_item, quantidade) VALUES (v_id, v_numero, v_qtd);
    END IF;
  END LOOP;

  IF NOT v_algum THEN
    RAISE EXCEPTION 'INVALID_ITEMS: Informe a quantidade renovada de pelo menos um item.' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('success', true, 'id', v_id, 'itens', (SELECT count(*) FROM public.contrato_renovacao_itens WHERE renovacao_id = v_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.desfazer_renovacao_contrato(p_id UUID, p_motivo TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_ren public.contrato_renovacoes%ROWTYPE;
  v_motivo TEXT := btrim(COALESCE(p_motivo, ''));
BEGIN
  SELECT * INTO v_ren FROM public.contrato_renovacoes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Renovação não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(v_ren.contract_key, NULL);
  IF NOT public.has_permission('contracts.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor e o coordenador desfazem a renovação do contrato.' USING ERRCODE = '42501';
  END IF;
  IF v_ren.desfeita_em IS NOT NULL THEN
    RAISE EXCEPTION 'NO_CHANGE: Esta renovação já foi desfeita.' USING ERRCODE = '22023';
  END IF;
  IF length(v_motivo) < 15 OR length(v_motivo) > 500 THEN
    RAISE EXCEPTION 'INVALID_JUSTIFICATION: Diga por que desfazer, com 15 a 500 caracteres.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.contrato_renovacoes
     SET desfeita_em = NOW(), desfeita_por_user_id = auth.uid(),
         desfeita_por_nome = COALESCE(public.nome_do_usuario_logado(), 'Usuário'), motivo_desfazer = v_motivo
   WHERE id = p_id;
  RETURN jsonb_build_object('success', true, 'id', p_id);
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_renovacao_contrato(TEXT, INTEGER, TEXT, DATE, DATE, JSONB, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.desfazer_renovacao_contrato(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_renovacao_contrato(TEXT, INTEGER, TEXT, DATE, DATE, JSONB, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.desfazer_renovacao_contrato(UUID, TEXT) TO authenticated, service_role;

-- Aviso de empenhado acima (definição anterior: migration 149). O contratado passa a ser o total do contrato
-- (contratado + renovações ativas, D4). Colunas novas no fim: quantidade_renovada e prorrogado (vigência de mais de
-- um ano: o aviso sugere registrar a renovação, D6). Na comparação pelo valor, a renovação entra pelo preço médio do
-- contrato (o preço reajustado do termo não está no banco).
CREATE OR REPLACE VIEW public.v_contrato_itens_empenhado_acima
WITH (security_invoker = true)
AS
WITH parcelas AS (
  SELECT
    d.contract_key,
    p.numero_item,
    COALESCE(p.quantidade_informada, p.quantidade_nota) AS quantidade,
    p.valor,
    p.quantidade_informada IS NOT NULL AS informada,
    d.origem,
    d.distribuido_em,
    ce.empenho_id
    FROM public.contrato_empenho_itens p
    JOIN public.contrato_empenho_distribuicoes d ON d.contrato_empenho_id = p.contrato_empenho_id
    JOIN public.contrato_empenhos ce ON ce.id = p.contrato_empenho_id
   WHERE COALESCE(p.quantidade_informada, p.quantidade_nota) IS NOT NULL
),
itens AS (
  SELECT DISTINCT contract_key, numero_item FROM parcelas
),
contratado_fonte AS (
  SELECT ic.contract_key, ic.numero_item, min(ic.descricao) AS descricao, sum(ic.quantidade) AS quantidade,
         sum(ic.valor_total) AS valor,
         bool_and(ic.tipo ILIKE 'servi%') AS servico,
         abs(sum(ic.quantidade) - round(sum(ic.quantidade))) > 0.0001 AND sum(ic.valor_total) > 0 AS pelo_valor
    FROM public.itens_contrato ic
    JOIN itens s ON s.contract_key = ic.contract_key AND s.numero_item = ic.numero_item
   GROUP BY ic.contract_key, ic.numero_item
),
-- Total do contrato: a quantidade da fonte mais a renovada nos termos aditivos (D4).
contratado AS (
  SELECT c.contract_key, c.numero_item, c.descricao,
         c.quantidade + COALESCE(r.quantidade_renovada, 0) AS quantidade,
         c.valor + CASE WHEN c.quantidade > 0 THEN COALESCE(r.quantidade_renovada, 0) * c.valor / c.quantidade ELSE 0 END AS valor,
         c.servico, c.pelo_valor,
         COALESCE(r.quantidade_renovada, 0) AS renovada
    FROM contratado_fonte c
    LEFT JOIN public.v_contrato_itens_renovado r ON r.contract_key = c.contract_key AND r.numero_item = c.numero_item
),
com_periodo AS (
  SELECT p.*,
         c.servico AND v.inicio IS NOT NULL AND e.data_emissao IS NOT NULL AS por_periodo,
         CASE WHEN c.servico AND v.inicio IS NOT NULL AND e.data_emissao IS NOT NULL
              THEN GREATEST(0, date_part('year', age(e.data_emissao, v.inicio)))::INTEGER
              ELSE 0 END AS periodo,
         v.inicio,
         v.prorrogado,
         c.contract_key AS c_contract_key,
         c.descricao AS c_descricao,
         c.quantidade AS c_quantidade,
         c.valor AS c_valor,
         c.pelo_valor AS c_pelo_valor,
         c.renovada AS c_renovada
    FROM parcelas p
    JOIN contratado c ON c.contract_key = p.contract_key AND c.numero_item = p.numero_item
    LEFT JOIN LATERAL (
      SELECT left(co.registro->>'dataVigenciaInicio', 10)::DATE AS inicio,
             co.data_vigencia_fim IS NOT NULL
               AND co.data_vigencia_fim::DATE > left(co.registro->>'dataVigenciaInicio', 10)::DATE + 380 AS prorrogado
        FROM public.contratos_oficiais co
       WHERE co.contract_key = p.contract_key
         AND co.registro->>'dataVigenciaInicio' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
    ) v ON true
    LEFT JOIN public.empenhos e ON e.id = p.empenho_id
),
soma AS MATERIALIZED (
  SELECT contract_key, numero_item, periodo, bool_or(por_periodo) AS por_periodo, min(inicio) AS inicio,
         bool_or(COALESCE(prorrogado, FALSE)) AS prorrogado,
         sum(quantidade) AS quantidade_real, sum(valor) AS valor_real, count(*) AS notas,
         c_contract_key, c_descricao, c_quantidade, c_valor, c_pelo_valor, c_renovada
    FROM com_periodo
   GROUP BY contract_key, numero_item, periodo, c_contract_key, c_descricao, c_quantidade, c_valor, c_pelo_valor, c_renovada
),
pior AS MATERIALIZED (
  SELECT DISTINCT ON (s.contract_key, s.numero_item) s.*
    FROM soma s
   ORDER BY s.contract_key, s.numero_item,
            CASE WHEN s.c_pelo_valor THEN s.valor_real ELSE s.quantidade_real END DESC, s.periodo DESC
),
ultima AS MATERIALIZED (
  SELECT DISTINCT ON (contract_key, numero_item, periodo)
         contract_key, numero_item, periodo, empenho_id, origem, informada, distribuido_em
    FROM com_periodo
   ORDER BY contract_key, numero_item, periodo, distribuido_em DESC NULLS LAST
)
SELECT
  s.c_contract_key AS contract_key,
  s.numero_item,
  s.c_descricao AS descricao,
  s.c_quantidade AS quantidade_contratada,
  s.quantidade_real AS quantidade_empenhada,
  s.quantidade_real - s.c_quantidade AS quantidade_acima,
  s.notas,
  e.numero_oficial AS ultima_nota,
  CASE WHEN u.informada THEN 'GESTOR' ELSE u.origem END AS ultima_origem,
  u.distribuido_em AS ultima_em,
  COALESCE(s.por_periodo, FALSE) AS por_periodo,
  CASE WHEN s.por_periodo THEN (s.inicio + make_interval(years => s.periodo))::DATE END AS periodo_inicio,
  CASE WHEN s.por_periodo THEN (s.inicio + make_interval(years => s.periodo + 1) - INTERVAL '1 day')::DATE END AS periodo_fim,
  s.c_pelo_valor AS pelo_valor,
  s.c_valor AS valor_contratado,
  s.valor_real AS valor_empenhado,
  s.valor_real - s.c_valor AS valor_acima,
  s.c_renovada AS quantidade_renovada,
  s.prorrogado
FROM pior s
LEFT JOIN ultima u ON u.contract_key = s.contract_key AND u.numero_item = s.numero_item AND u.periodo = s.periodo
LEFT JOIN public.empenhos e ON e.id = u.empenho_id
WHERE s.c_quantidade > 0
  AND CASE WHEN s.c_pelo_valor THEN s.valor_real > s.c_valor + 0.01
           ELSE s.quantidade_real > s.c_quantidade + 0.0001 END;
