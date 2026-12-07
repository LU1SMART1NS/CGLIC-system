-- ==============================================================================
-- Órgão que some da consulta 3 do Compras.gov.br mantém o último número (07/12/2026).
--
-- A consulta 3 (3_consultarUnidadesItem) é instável: órgãos somem e voltam com o mesmo número (migration 292),
-- e entre 02 e 07/12/2026 deixou de devolver participantes ativos (SSP/PI 927119, SSP/TO 925957, CBM/AC 462428)
-- que o relatório do Contratos.gov.br de 07/12 ainda mostra (ex.: 00052/2024 item 1, SSP/PI com 3.000). A
-- quantidade deles virava "gerenciada pela SENASP" e saía da cota própria dela (item 1: −2.005).
--
-- Decisão do usuário (07/12/2026): participante não some do registrado; é instabilidade da fonte. O último
-- número fica valendo e a ausência vai para um log.
--
-- 1. itens_ata_unidades_ausencias: uma linha por ausência (item, órgão, número mantido, desde quando, última
--    leitura sem o órgão, quantas leituras); fechada quando o órgão volta (com o número que voltou) ou quando a
--    fonte o traz com dataHoraExclusao (exclusão de verdade).
-- 2. registrado_efetivo: Compras.gov.br + ausências abertas (origem ULTIMO_CONHECIDO) + relatório importado, que
--    continua valendo quando é mais novo. Mesmas colunas.
-- 3. gravar_unidades_itens: abre, conta e fecha as ausências antes de comparar o registrado; o histórico deixa
--    de receber "sumiu" para esses órgãos (o número não mudou).
-- 4. Retroativo: órgão cuja última linha do histórico é "sumiu" volta com o número de antes. O histórico ganha a
--    linha de volta (origem ULTIMO_CONHECIDO) para a view tratar como "sumiu e voltou com o mesmo número".
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.itens_ata_unidades_ausencias (
  id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_key              VARCHAR(100) NOT NULL,
  uasg                  VARCHAR(6)   NOT NULL,
  nome_orgao            TEXT,
  tipo_unidade          TEXT,
  quantidade            NUMERIC      NOT NULL,
  incluido_em           TIMESTAMP,
  atualizado_em         TIMESTAMP,
  ausente_desde         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  ultima_leitura_sem    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  leituras_sem          INTEGER      NOT NULL DEFAULT 1,
  voltou_em             TIMESTAMPTZ,
  quantidade_ao_voltar  NUMERIC,
  excluido_na_fonte     BOOLEAN      NOT NULL DEFAULT FALSE,
  aberta_por            TEXT         NOT NULL DEFAULT 'LEITURA' CHECK (aberta_por IN ('LEITURA', 'HISTORICO'))
);
CREATE UNIQUE INDEX IF NOT EXISTS itens_ata_unidades_ausencias_aberta_uk
  ON public.itens_ata_unidades_ausencias (item_key, uasg) WHERE voltou_em IS NULL;
CREATE INDEX IF NOT EXISTS itens_ata_unidades_ausencias_item_idx ON public.itens_ata_unidades_ausencias (item_key);
COMMENT ON TABLE public.itens_ata_unidades_ausencias IS
  'Órgãos que deixaram de vir na consulta 3 do Compras.gov.br (migration 329). Enquanto a ausência está aberta (voltou_em nulo) o registrado do órgão é o último número conhecido. Grava só por gravar_unidades_itens.';

ALTER TABLE public.itens_ata_unidades_ausencias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: itens_ata_unidades_ausencias" ON public.itens_ata_unidades_ausencias;
CREATE POLICY "Authenticated Read: itens_ata_unidades_ausencias"
  ON public.itens_ata_unidades_ausencias FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.itens_ata_unidades_ausencias FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.itens_ata_unidades_ausencias TO authenticated;
GRANT ALL ON public.itens_ata_unidades_ausencias TO service_role;

-- Linha do histórico gravada pela migration 329 (volta pelo último número, não pela fonte).
ALTER TABLE public.itens_ata_unidades_historico ADD COLUMN IF NOT EXISTS origem TEXT;
COMMENT ON COLUMN public.itens_ata_unidades_historico.origem IS
  'Nulo = leitura do Compras.gov.br. ULTIMO_CONHECIDO = o órgão sumiu da fonte e o sistema manteve o último número (migration 329).';

-- Registrado do item, órgão a órgão: Compras.gov.br, o último número de quem sumiu dela, ou o relatório quando
-- ele é mais novo.
CREATE OR REPLACE FUNCTION public.registrado_efetivo(p_item_key text, p_unidades jsonb)
RETURNS TABLE(uasg character varying, nome_orgao text, tipo_unidade text, quantidade numeric,
              incluido_em timestamp without time zone, atualizado_em timestamp without time zone, origem text)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  WITH fonte AS (
    SELECT f.uasg, f.nome_orgao, f.tipo_unidade, f.quantidade, f.incluido_em, f.atualizado_em, 'COMPRAS'::text AS origem
      FROM public.registrado_por_uasg(p_unidades) f
  ), b AS (
    SELECT * FROM fonte
    UNION ALL
    SELECT a.uasg, a.nome_orgao, a.tipo_unidade, a.quantidade, a.incluido_em, a.atualizado_em, 'ULTIMO_CONHECIDO'::text
      FROM public.itens_ata_unidades_ausencias a
     WHERE a.item_key = p_item_key AND a.voltou_em IS NULL
       AND NOT EXISTS (SELECT 1 FROM fonte f WHERE f.uasg = a.uasg)
  )
  SELECT COALESCE(b.uasg, r.uasg)::VARCHAR,
         COALESCE(b.nome_orgao, r.nome_orgao),
         COALESCE(b.tipo_unidade, upper(r.tipo_unidade)),
         CASE WHEN x.usa THEN r.quantidade ELSE b.quantidade END,
         b.incluido_em,
         CASE WHEN x.usa THEN r.gerado_em ELSE b.atualizado_em END,
         CASE WHEN x.usa THEN 'RELATORIO' ELSE b.origem END
    FROM b
    FULL JOIN (SELECT * FROM public.itens_ata_relatorio_unidades WHERE item_key = p_item_key) r ON r.uasg = b.uasg
   CROSS JOIN LATERAL (
     SELECT r.uasg IS NOT NULL
            AND (b.uasg IS NULL OR b.atualizado_em IS NULL OR b.atualizado_em < r.gerado_em) AS usa
   ) x;
$$;
REVOKE ALL ON FUNCTION public.registrado_efetivo(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrado_efetivo(text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gravar_unidades_itens(p_uasg character varying, p_itens jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
DECLARE
  v_item     JSONB;
  v_key      TEXT;
  v_unidades JSONB;
  v_adesoes  JSONB;
  v_total    INTEGER := 0;
  v_anteriores JSONB;
BEGIN
  IF NOT (public.eh_service_role() OR public.has_role('gestor')) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só gestor ou coordenador sincroniza com as fontes oficiais.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sincronizacao_fontes
     WHERE recurso = 'unidades_itens'
       AND uasg = p_uasg
       AND em_andamento_por IS NOT DISTINCT FROM auth.uid()
       AND em_andamento_desde >= NOW() - INTERVAL '10 minutes'
  ) THEN
    RAISE EXCEPTION 'SYNC_NOT_RESERVED: Sincronização dos órgãos dos itens da UASG % não reservada por este usuário.', p_uasg
      USING ERRCODE = '55000';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: p_itens deve ser um array JSON.'
      USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_itens) > 100 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: no máximo 100 itens por chamada.'
      USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT valor FROM jsonb_array_elements(p_itens) AS e(valor) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN CONTINUE; END IF;
    v_key := left(btrim(COALESCE(v_item->>'item_key', '')), 100);
    IF v_key = '' THEN CONTINUE; END IF;

    -- Só objetos entram nas listas; o resto é descartado sem derrubar o lote.
    SELECT COALESCE(jsonb_agg(u.valor ORDER BY u.ordem), '[]'::jsonb)
      INTO v_unidades
      FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(v_item->'unidades') = 'array' THEN v_item->'unidades' ELSE '[]'::jsonb END
           ) WITH ORDINALITY AS u(valor, ordem)
     WHERE jsonb_typeof(u.valor) = 'object';

    IF jsonb_array_length(v_unidades) > 500 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: no máximo 500 unidades por item (%).', v_key
        USING ERRCODE = '22023';
    END IF;

    v_adesoes := NULL;
    IF jsonb_typeof(v_item->'adesoes') = 'array' THEN
      SELECT COALESCE(jsonb_agg(a.valor ORDER BY a.ordem), '[]'::jsonb)
        INTO v_adesoes
        FROM jsonb_array_elements(v_item->'adesoes') WITH ORDINALITY AS a(valor, ordem)
       WHERE jsonb_typeof(a.valor) = 'object';
      IF jsonb_array_length(v_adesoes) > 1000 THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: no máximo 1000 adesões por item (%).', v_key
          USING ERRCODE = '22023';
      END IF;
    END IF;

    -- Migration 143: a lista não pode ter o mesmo órgão duas vezes para o mesmo fornecedor (a fonte repetia
    -- cada órgão desde 09/10/2026; o servidor tira as cópias antes de gravar). Lista assim fica de fora: a
    -- cópia anterior e o histórico não mudam.
    IF EXISTS (
      SELECT 1
        FROM jsonb_array_elements(v_unidades) u
       GROUP BY regexp_replace(COALESCE(u->>'codigoUnidade', ''), '\D', '', 'g'), btrim(COALESCE(u->>'fornecedor', ''))
      HAVING count(*) > 1
    ) THEN
      RAISE WARNING 'gravar_unidades_itens: item % com órgão repetido na lista; não gravado.', v_key;
      CONTINUE;
    END IF;

    IF jsonb_array_length(v_unidades) > 0 THEN
      -- Migration 329: órgão que estava no registrado e não veio nesta leitura não sai do item. A consulta 3 é
      -- instável (some e volta com o mesmo número); o último número fica valendo e a ausência vai para o log
      -- itens_ata_unidades_ausencias. Linha com dataHoraExclusao é exclusão de verdade e encerra a ausência.
      -- 1) Voltou (ou foi excluído na fonte): fecha a ausência.
      UPDATE public.itens_ata_unidades_ausencias a
         SET voltou_em = NOW(),
             quantidade_ao_voltar = p.quantidade,
             excluido_na_fonte = (p.uasg IS NULL)
        FROM (SELECT au.id, rp.uasg, rp.quantidade
                FROM public.itens_ata_unidades_ausencias au
                LEFT JOIN public.registrado_por_uasg(v_unidades) rp ON rp.uasg = au.uasg
               WHERE au.item_key = v_key AND au.voltou_em IS NULL
                 AND (rp.uasg IS NOT NULL OR EXISTS (
                       SELECT 1 FROM jsonb_array_elements(v_unidades) u
                        WHERE regexp_replace(COALESCE(u->>'codigoUnidade', ''), '\D', '', 'g') = au.uasg
                          AND COALESCE(u->>'dataHoraExclusao', '') <> ''))) p
       WHERE a.id = p.id;
      -- 2) Continua fora: conta mais uma leitura sem o órgão.
      UPDATE public.itens_ata_unidades_ausencias a
         SET ultima_leitura_sem = NOW(), leituras_sem = a.leituras_sem + 1
       WHERE a.item_key = v_key AND a.voltou_em IS NULL;
      -- 3) Saiu agora: abre a ausência com o último número (só o que veio do Compras.gov.br; o do relatório
      --    importado continua valendo pelo próprio relatório).
      INSERT INTO public.itens_ata_unidades_ausencias
        (item_key, uasg, nome_orgao, tipo_unidade, quantidade, incluido_em, atualizado_em)
      SELECT v_key, x.uasg, x.nome_orgao, x.tipo_unidade, x.quantidade, x.incluido_em, x.atualizado_em
        FROM public.itens_ata_unidades_copia c,
             jsonb_to_recordset(c.registrado) x(uasg character varying, nome_orgao text, tipo_unidade text, quantidade numeric,
                                               incluido_em timestamp without time zone, atualizado_em timestamp without time zone, origem text)
       WHERE c.item_key = v_key
         AND COALESCE(x.origem, 'COMPRAS') = 'COMPRAS'
         AND x.quantidade IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.registrado_por_uasg(v_unidades) rp WHERE rp.uasg = x.uasg)
         AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_unidades) u
                          WHERE regexp_replace(COALESCE(u->>'codigoUnidade', ''), '\D', '', 'g') = x.uasg
                            AND COALESCE(u->>'dataHoraExclusao', '') <> '')
         AND NOT EXISTS (SELECT 1 FROM public.itens_ata_unidades_ausencias au
                          WHERE au.item_key = v_key AND au.uasg = x.uasg AND au.voltou_em IS NULL);

      -- Migration 325: compara o registrado gravado com o novo, os dois já com o relatório do Contratos.gov.br.
      -- Migration 109: histórico do registrado. Compara com a cópia anterior, órgão a órgão, e grava cada
      -- quantidade que mudou (a primeira cópia do item é só o ponto de partida).
      v_anteriores := NULL;
      SELECT c.unidades INTO v_anteriores FROM public.itens_ata_unidades_copia c WHERE c.item_key = v_key;

      -- Migration 317: a mesma lista de antes não é regravada. Só as datas avançam (a fila de leitura usa lido_em),
      -- os gatilhos de "unidades" não rodam, e a quantidade SENASP do item é conferida como o gatilho faria.
      IF v_anteriores IS NOT DISTINCT FROM v_unidades THEN
        UPDATE public.itens_ata_unidades_copia
           SET copiado_em = NOW(), lido_em = NOW(), ultima_leitura_vazia = FALSE
         WHERE item_key = v_key;
        PERFORM public.acertar_senasp_do_item(v_key, v_unidades, NOW());
        v_total := v_total + 1;
      ELSE
        IF v_anteriores IS NOT NULL AND jsonb_typeof(v_anteriores) = 'array' AND jsonb_array_length(v_anteriores) > 0 THEN
          INSERT INTO public.itens_ata_unidades_historico (item_key, uasg, quantidade_anterior, quantidade_nova, atualizado_na_fonte)
          SELECT v_key, COALESCE(n.uasg, a.uasg), a.quantidade, n.quantidade, COALESCE(n.atualizado_em, a.atualizado_em)
            FROM (SELECT x.uasg, x.quantidade, x.atualizado_em
                    FROM public.itens_ata_unidades_copia c,
                         jsonb_to_recordset(c.registrado) x(uasg character varying, quantidade numeric, atualizado_em timestamp without time zone)
                   WHERE c.item_key = v_key) a
            FULL JOIN public.registrado_efetivo(v_key, v_unidades) n ON n.uasg = a.uasg
           WHERE a.quantidade IS DISTINCT FROM n.quantidade;
        END IF;

        INSERT INTO public.itens_ata_unidades_copia AS c
          (item_key, unidades, total_unidades, copiado_em, lido_em, ultima_leitura_vazia)
        VALUES (v_key, v_unidades, jsonb_array_length(v_unidades), NOW(), NOW(), FALSE)
        ON CONFLICT (item_key) DO UPDATE
          SET unidades = EXCLUDED.unidades,
              total_unidades = EXCLUDED.total_unidades,
              copiado_em = EXCLUDED.copiado_em,
              lido_em = EXCLUDED.lido_em,
              ultima_leitura_vazia = FALSE;
        v_total := v_total + 1;
      END IF;
    ELSE
      INSERT INTO public.itens_ata_unidades_copia AS c (item_key, lido_em, ultima_leitura_vazia)
      VALUES (v_key, NOW(), TRUE)
      ON CONFLICT (item_key) DO UPDATE
        SET lido_em = EXCLUDED.lido_em, ultima_leitura_vazia = TRUE;
    END IF;

    IF v_adesoes IS NOT NULL THEN
      -- Migration 317: mesma lista de adesões, só a data avança.
      UPDATE public.itens_ata_unidades_copia
         SET adesoes = v_adesoes,
             total_adesoes = jsonb_array_length(v_adesoes),
             adesoes_copiado_em = NOW()
       WHERE item_key = v_key AND adesoes IS DISTINCT FROM v_adesoes;
      IF NOT FOUND THEN
        UPDATE public.itens_ata_unidades_copia SET adesoes_copiado_em = NOW() WHERE item_key = v_key;
      END IF;
    END IF;
  END LOOP;

  RETURN v_total;
END;
$fn$
;
REVOKE ALL ON FUNCTION public.gravar_unidades_itens(character varying, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gravar_unidades_itens(character varying, jsonb) TO authenticated, service_role;

-- Retroativo: quem tem "sumiu" como última linha do histórico e segue fora da cópia volta com o número de antes.
CREATE TEMP TABLE _volta_329 AS
SELECT u.item_key, u.uasg, u.quantidade_anterior AS quantidade, u.atualizado_na_fonte, u.lido_em
  FROM (SELECT DISTINCT ON (h.item_key, h.uasg) h.*
          FROM public.itens_ata_unidades_historico h
         ORDER BY h.item_key, h.uasg, h.lido_em DESC, h.id DESC) u
  JOIN public.itens_ata_unidades_copia c ON c.item_key = u.item_key
 WHERE u.quantidade_anterior IS NOT NULL AND u.quantidade_nova IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.registrado_por_uasg(c.unidades) rp WHERE rp.uasg = u.uasg)
   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.unidades) = 'array' THEN c.unidades ELSE '[]'::jsonb END) x
                    WHERE regexp_replace(COALESCE(x->>'codigoUnidade', ''), '\D', '', 'g') = u.uasg
                      AND COALESCE(x->>'dataHoraExclusao', '') <> '')
   AND NOT EXISTS (SELECT 1 FROM public.itens_ata_relatorio_unidades r WHERE r.item_key = u.item_key AND r.uasg = u.uasg);

INSERT INTO public.itens_ata_unidades_ausencias
  (item_key, uasg, nome_orgao, tipo_unidade, quantidade, atualizado_em, ausente_desde, ultima_leitura_sem, leituras_sem, aberta_por)
SELECT v.item_key, v.uasg,
       COALESCE(q.nome_orgao, cad.nome),
       CASE WHEN split_part(v.item_key, '-', 2) = v.uasg THEN 'GERENCIADORA' ELSE 'PARTICIPANTE' END,
       v.quantidade, v.atualizado_na_fonte, v.lido_em, COALESCE(c.lido_em, v.lido_em), 1, 'HISTORICO'
  FROM _volta_329 v
  JOIN public.itens_ata_unidades_copia c ON c.item_key = v.item_key
  LEFT JOIN public.ata_item_quantidade_assinada q ON q.item_key = v.item_key AND q.uasg = v.uasg
  LEFT JOIN public.uasgs_cadastro cad ON cad.codigo_uasg = v.uasg
ON CONFLICT DO NOTHING;

INSERT INTO public.itens_ata_unidades_historico (item_key, uasg, quantidade_anterior, quantidade_nova, atualizado_na_fonte, origem)
SELECT v.item_key, v.uasg, NULL, v.quantidade, v.atualizado_na_fonte, 'ULTIMO_CONHECIDO' FROM _volta_329 v;

UPDATE public.itens_ata_unidades_copia c
   SET registrado = public.registrado_efetivo_json(c.item_key, c.unidades)
 WHERE c.item_key IN (SELECT DISTINCT item_key FROM _volta_329);

SELECT public.acertar_senasp_do_item(c.item_key, c.unidades, NOW())
  FROM public.itens_ata_unidades_copia c
 WHERE c.item_key IN (SELECT DISTINCT item_key FROM _volta_329);

DROP TABLE _volta_329;
