-- 346 — PCA, entrega 6b: compras da UASG e contratação fora do PCA (Q11; docs/pca/plano-do-modulo.md, seção 8).
--
-- A fonte de compras da Lei 14.133 (/modulo-contratacoes/1_consultarContratacoes_PNCP_14133) não traz campo que ligue a
-- compra à contratação do PCA (lacuna 7). Decisão de 14/12/2026: o servidor lê todo dia as compras publicadas pelas
-- UASGs da CGLIC no ano corrente (de janeiro a março, também no anterior; recurso 'pca_compras' da sincronizar-fontes), e a gestora de PCA liga
-- cada compra a uma contratação do PCA ou a marca como fora do PCA, com justificativa (exceções do art. 7º do Decreto
-- 10.947/2022). A compra sem ligação é o aviso da Q11.
--
--   - pca_compras: a compra como veio da fonte (grava só gravar_pca_compras, pelo servidor). Não se apaga: a compra que a
--     fonte marca como excluída fica com excluida = true.
--   - pca_compra_vinculos: a ligação feita pela gestora (ligar_compra_pca, pca.manage).
-- Nenhum UPDATE ou DELETE sem WHERE (pg_safeupdate nas chamadas pela API; ver migration 342).

CREATE TABLE IF NOT EXISTS public.pca_compras (
  id_compra             VARCHAR(30)    PRIMARY KEY,
  uasg                  VARCHAR(6)     NOT NULL,
  ano                   INTEGER        NOT NULL,
  numero_compra         VARCHAR(20),
  ano_compra            INTEGER,
  modalidade_codigo     INTEGER,
  modalidade            VARCHAR(80),
  amparo_legal          VARCHAR(200),
  processo              VARCHAR(60),
  objeto                TEXT,
  srp                   BOOLEAN,
  valor_estimado        NUMERIC(18, 2),
  valor_homologado      NUMERIC(18, 2),
  existe_resultado      BOOLEAN,
  situacao              VARCHAR(80),
  numero_controle_pncp  VARCHAR(60),
  publicada_em          DATE,
  excluida              BOOLEAN        NOT NULL DEFAULT FALSE,
  lida_primeiro_em      TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  lida_em               TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_compras_ano CHECK (ano BETWEEN 2020 AND 2100)
);
CREATE INDEX IF NOT EXISTS ix_pca_compras_uasg_ano ON public.pca_compras (uasg, ano);
COMMENT ON TABLE public.pca_compras IS
  'Compras (Lei 14.133) publicadas pelas UASGs da CGLIC, lidas todo dia pelo servidor nos dados abertos do '
  'Compras.gov.br (recurso pca_compras). ano = ano da publicação no PNCP. Migration 346.';

CREATE TABLE IF NOT EXISTS public.pca_compra_vinculos (
  id_compra             VARCHAR(30)    PRIMARY KEY,
  uasg_pca              VARCHAR(6),
  numero_contratacao    VARCHAR(20),
  fora_do_pca           BOOLEAN        NOT NULL DEFAULT FALSE,
  justificativa         TEXT,
  definido_por          UUID,
  definido_por_nome     VARCHAR(200),
  definido_em           TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  CONSTRAINT pca_compra_vinculo_forma CHECK (
    (fora_do_pca AND numero_contratacao IS NULL AND uasg_pca IS NULL AND char_length(btrim(COALESCE(justificativa, ''))) BETWEEN 5 AND 1000)
    OR (NOT fora_do_pca AND numero_contratacao ~ '^[0-9]+/[0-9]{4}$' AND uasg_pca IS NOT NULL
        AND (justificativa IS NULL OR char_length(justificativa) <= 1000))
  )
);
CREATE INDEX IF NOT EXISTS ix_pca_compra_vinculos_contratacao ON public.pca_compra_vinculos (uasg_pca, numero_contratacao);
COMMENT ON TABLE public.pca_compra_vinculos IS
  'Compra da UASG ligada pela gestora de PCA a uma contratação do PCA, ou marcada como fora do PCA com justificativa '
  '(Q11). Sem chave estrangeira, como na 340 e na 343: a contratação volta com a carga do CSV. Migration 346.';

DO $$
DECLARE v_tabela TEXT;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['pca_compras', 'pca_compra_vinculos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tabela);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Leitura do PCA: ' || v_tabela, v_tabela);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.has_permission(''pca.view'')))',
      'Leitura do PCA: ' || v_tabela, v_tabela);
    EXECUTE format('DROP POLICY IF EXISTS "Somente usuario ativo" ON public.%I', v_tabela);
    EXECUTE format('CREATE POLICY "Somente usuario ativo" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()))', v_tabela);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_tabela);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', v_tabela);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', v_tabela);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_pca_compra_vinculos ON public.pca_compra_vinculos;
    CREATE TRIGGER trg_audit_pca_compra_vinculos AFTER INSERT OR UPDATE OR DELETE ON public.pca_compra_vinculos
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- Grava as compras de uma UASG e ano lidas pelo servidor. Payload: {"uasg": "200331", "ano": 2026, "compras": [{...}]}.
-- Só o servidor (service_role). Devolve {"compras": n, "novas": n}.
CREATE OR REPLACE FUNCTION public.gravar_pca_compras(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uasg TEXT := btrim(COALESCE(p_payload->>'uasg', ''));
  v_ano INTEGER;
  v_total INTEGER;
  v_novas INTEGER;
BEGIN
  IF v_uasg !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: UASG inválida.' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_ano := (p_payload->>'ano')::INTEGER;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ano inválido.' USING ERRCODE = '22023';
  END;
  IF v_ano IS NULL OR v_ano NOT BETWEEN 2020 AND 2100 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: ano inválido.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_payload->'compras') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: compras deve ser uma lista.' USING ERRCODE = '22023';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _pca_compras_lidas (LIKE public.pca_compras INCLUDING DEFAULTS) ON COMMIT DROP;
  DELETE FROM _pca_compras_lidas WHERE TRUE;
  INSERT INTO _pca_compras_lidas (id_compra, uasg, ano, numero_compra, ano_compra, modalidade_codigo, modalidade, amparo_legal, processo, objeto,
    srp, valor_estimado, valor_homologado, existe_resultado, situacao, numero_controle_pncp, publicada_em, excluida)
  SELECT DISTINCT ON (btrim(c->>'id_compra'))
    btrim(c->>'id_compra'), v_uasg, v_ano,
    left(NULLIF(btrim(c->>'numero_compra'), ''), 20), NULLIF(c->>'ano_compra', '')::INTEGER,
    NULLIF(c->>'modalidade_codigo', '')::INTEGER, left(NULLIF(btrim(c->>'modalidade'), ''), 80), left(NULLIF(btrim(c->>'amparo_legal'), ''), 200),
    left(NULLIF(btrim(c->>'processo'), ''), 60), NULLIF(btrim(c->>'objeto'), ''),
    (c->>'srp')::BOOLEAN, round(NULLIF(c->>'valor_estimado', '')::NUMERIC, 2), round(NULLIF(c->>'valor_homologado', '')::NUMERIC, 2),
    (c->>'existe_resultado')::BOOLEAN, left(NULLIF(btrim(c->>'situacao'), ''), 80),
    left(NULLIF(btrim(c->>'numero_controle_pncp'), ''), 60), NULLIF(left(c->>'publicada_em', 10), '')::DATE,
    COALESCE((c->>'excluida')::BOOLEAN, FALSE)
  FROM jsonb_array_elements(p_payload->'compras') c
  WHERE NULLIF(btrim(c->>'id_compra'), '') IS NOT NULL;

  SELECT count(*) INTO v_total FROM _pca_compras_lidas;
  SELECT count(*) INTO v_novas FROM _pca_compras_lidas n WHERE NOT EXISTS (SELECT 1 FROM public.pca_compras p WHERE p.id_compra = n.id_compra);

  INSERT INTO public.pca_compras AS t (id_compra, uasg, ano, numero_compra, ano_compra, modalidade_codigo, modalidade, amparo_legal, processo, objeto,
    srp, valor_estimado, valor_homologado, existe_resultado, situacao, numero_controle_pncp, publicada_em, excluida, lida_em)
  SELECT id_compra, uasg, ano, numero_compra, ano_compra, modalidade_codigo, modalidade, amparo_legal, processo, objeto,
    srp, valor_estimado, valor_homologado, existe_resultado, situacao, numero_controle_pncp, publicada_em, excluida, NOW()
  FROM _pca_compras_lidas
  ON CONFLICT (id_compra) DO UPDATE SET
    uasg = EXCLUDED.uasg, ano = EXCLUDED.ano, numero_compra = EXCLUDED.numero_compra, ano_compra = EXCLUDED.ano_compra,
    modalidade_codigo = EXCLUDED.modalidade_codigo, modalidade = EXCLUDED.modalidade, amparo_legal = EXCLUDED.amparo_legal,
    processo = EXCLUDED.processo,
    objeto = EXCLUDED.objeto, srp = EXCLUDED.srp, valor_estimado = EXCLUDED.valor_estimado,
    valor_homologado = EXCLUDED.valor_homologado, existe_resultado = EXCLUDED.existe_resultado, situacao = EXCLUDED.situacao,
    numero_controle_pncp = EXCLUDED.numero_controle_pncp, publicada_em = EXCLUDED.publicada_em, excluida = EXCLUDED.excluida,
    lida_em = EXCLUDED.lida_em;

  DROP TABLE IF EXISTS _pca_compras_lidas;
  RETURN jsonb_build_object('compras', v_total, 'novas', v_novas);
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_pca_compras(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gravar_pca_compras(JSONB) TO service_role;
COMMENT ON FUNCTION public.gravar_pca_compras(JSONB) IS
  'Grava as compras de uma UASG e ano lidas pelo servidor (recurso pca_compras, migration 346). Só service_role.';

-- Liga a compra a uma contratação do PCA (p_numero), ou a marca como fora do PCA (p_fora + justificativa). Sem número e
-- sem "fora", apaga a ligação.
CREATE OR REPLACE FUNCTION public.ligar_compra_pca(p_id_compra TEXT, p_uasg_pca TEXT, p_numero TEXT, p_fora BOOLEAN, p_justificativa TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id TEXT := btrim(COALESCE(p_id_compra, ''));
  v_uasg TEXT := NULLIF(btrim(COALESCE(p_uasg_pca, '')), '');
  v_numero TEXT := NULLIF(btrim(COALESCE(p_numero, '')), '');
  v_fora BOOLEAN := COALESCE(p_fora, FALSE);
  v_just TEXT := NULLIF(btrim(COALESCE(p_justificativa, '')), '');
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador ligam a compra ao PCA.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_compras WHERE id_compra = v_id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: compra não encontrada.' USING ERRCODE = '22023';
  END IF;

  IF NOT v_fora AND v_numero IS NULL THEN
    DELETE FROM public.pca_compra_vinculos WHERE id_compra = v_id;
    RETURN;
  END IF;
  IF v_fora THEN
    IF v_numero IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: a compra fora do PCA não se liga a uma contratação.' USING ERRCODE = '22023';
    END IF;
    IF v_just IS NULL OR char_length(v_just) < 5 OR char_length(v_just) > 1000 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: escreva a justificativa (de 5 a 1.000 caracteres).' USING ERRCODE = '22023';
    END IF;
    v_uasg := NULL;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.pca_contratacoes WHERE uasg = v_uasg AND numero = v_numero) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: a contratação % não está em nenhum PCA carregado da UASG %.', v_numero, v_uasg
        USING ERRCODE = '22023';
    END IF;
    IF v_just IS NOT NULL AND char_length(v_just) > 1000 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: a observação pode ter no máximo 1.000 caracteres.' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.pca_compra_vinculos AS t (id_compra, uasg_pca, numero_contratacao, fora_do_pca, justificativa,
    definido_por, definido_por_nome, definido_em)
  VALUES (v_id, v_uasg, v_numero, v_fora, v_just, auth.uid(), left(public.nome_do_usuario_logado(), 200), NOW())
  ON CONFLICT (id_compra) DO UPDATE SET
    uasg_pca = EXCLUDED.uasg_pca, numero_contratacao = EXCLUDED.numero_contratacao, fora_do_pca = EXCLUDED.fora_do_pca,
    justificativa = EXCLUDED.justificativa, definido_por = EXCLUDED.definido_por,
    definido_por_nome = EXCLUDED.definido_por_nome, definido_em = EXCLUDED.definido_em
  WHERE (t.uasg_pca, t.numero_contratacao, t.fora_do_pca, t.justificativa)
    IS DISTINCT FROM (EXCLUDED.uasg_pca, EXCLUDED.numero_contratacao, EXCLUDED.fora_do_pca, EXCLUDED.justificativa);
END;
$$;
REVOKE ALL ON FUNCTION public.ligar_compra_pca(TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.ligar_compra_pca(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;
COMMENT ON FUNCTION public.ligar_compra_pca(TEXT, TEXT, TEXT, BOOLEAN, TEXT) IS
  'Liga a compra da UASG a uma contratação do PCA ou a marca como fora do PCA, com justificativa (Q11, migration 346). pca.manage.';

-- Botão "Ler as compras agora" (pca.manage). Devolve false quando o agendamento ainda não está ativo no banco.
CREATE OR REPLACE FUNCTION public.pedir_leitura_pca_compras()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador pedem a leitura das compras.' USING ERRCODE = '42501';
  END IF;
  RETURN public.disparar_sincronizacao('pca_compras', '000000') IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.pedir_leitura_pca_compras() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pedir_leitura_pca_compras() TO authenticated;

-- Uma vez por dia, dez minutos depois da leitura do PCA publicado.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'sincronizar-pca-compras';
    PERFORM cron.schedule('sincronizar-pca-compras', '27 6 * * *', $cron$SELECT public.disparar_sincronizacao('pca_compras', '000000')$cron$);
  END IF;
END $$;
