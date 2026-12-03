-- ==============================================================================
-- MIGRATION 328: ADITIVOS DAS ATAS — QUANTITATIVO E DESCRIÇÃO MANUAIS E AVISO "A FONTE ALCANÇOU O VALOR"
-- Versão: 20261203000328_aditivos_quantitativo_descricao_e_fonte_alcancou.sql
--
-- Fase 2 da migration 327. Decisões do usuário (03/12/2026): o aditivo pode alterar preço, quantitativo e descrição do
-- item; o sistema cadastra a atualização manual e avisa quando a fonte (Compras.gov.br) passar a trazer o valor; se o
-- aditivo muda a descrição do material, o usuário preenche no sistema.
--
-- Como o valor entra: igual ao preço informado (migration 247), um gatilho em itens_ata troca o que a fonte manda pelo
-- valor informado e guarda o da fonte. Os dois campos vêm de itens_ata e alimentam todo o sistema:
--   - quantidade: itens_ata.quantidade_senasp é a base de toda régua e saldo (v_item_quantitativos, cota própria,
--     v_arp_item_saldo_detalhado); o gatilho cobre as seis gravações que a escrevem (cópia dos órgãos, participante,
--     adesão, relatório da ata, informar à mão e upsert);
--   - descrição: itens_ata.descricao_item; o nome lido da ata assinada (itens_nome_na_ata) deixa de valer no item
--     que teve a descrição informada, porque o nome é da descrição antiga (ver nomeCurtoItemService).
--
-- O que NÃO muda: a quantidade informada é a registrada da SENASP no item (a cota própria e o consumo seguem as regras
-- de sempre). A quantidade dos outros órgãos da ata, que um aditivo de ata gerenciada também pode mexer, continua vindo
-- da fonte e da ata assinada (Quantitativos).
--
-- 1) itens_ata_aditivo_manual: quantidade e descrição informadas pelo documento (uma linha por item e campo).
-- 2) itens_ata_preco_apostilado.fonte_alcancou_em: o preço informado por aditivo e a data em que a fonte o alcançou.
-- 3) Gatilhos de quantidade e descrição; o do preço (247) passa a marcar quando a fonte alcança o valor.
-- 4) informar_preco_aditivo (refeita), informar_quantidade_aditivo, informar_descricao_aditivo.
-- 5) encerrar_ajuste_aditivo: devolve o valor da fonte e apaga o ajuste (a auditoria guarda a linha).
-- 6) v_ata_aditivo_ajustes: os três campos numa lista só, com "a fonte alcançou" e "fonte diferente".
-- ==============================================================================

-- 1) Quantidade e descrição informadas -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.itens_ata_aditivo_manual (
  ata_id                    UUID NOT NULL REFERENCES public.atas_registro_preco(id) ON DELETE CASCADE,
  numero_item               VARCHAR(10) NOT NULL,
  campo                     VARCHAR(10) NOT NULL CHECK (campo IN ('QUANTIDADE', 'DESCRICAO')),
  quantidade                NUMERIC(18, 4) CHECK (quantidade IS NULL OR (quantidade >= 0 AND quantidade = trunc(quantidade))),
  descricao                 TEXT CHECK (descricao IS NULL OR length(btrim(descricao)) BETWEEN 5 AND 2000),
  -- Valor da fonte antes do ajuste e o último que a fonte mandou depois dele.
  quantidade_antes          NUMERIC(18, 4),
  descricao_antes           TEXT,
  fonte_quantidade          NUMERIC(18, 4),
  fonte_descricao           TEXT,
  documento_pncp_sequencial INTEGER NOT NULL,
  informado_por             UUID,
  informado_por_nome        TEXT,
  informado_em              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Quando a fonte passou a trazer o valor informado (o gestor então encerra o ajuste).
  fonte_alcancou_em         TIMESTAMPTZ,
  PRIMARY KEY (ata_id, numero_item, campo),
  CONSTRAINT itens_ata_aditivo_manual_valor CHECK (
    (campo = 'QUANTIDADE' AND quantidade IS NOT NULL AND descricao IS NULL)
    OR (campo = 'DESCRICAO' AND descricao IS NOT NULL AND quantidade IS NULL))
);
COMMENT ON TABLE public.itens_ata_aditivo_manual IS
  'Quantidade registrada da SENASP ou descrição do item informadas pelo gestor da ata a partir de um aditivo do PNCP (migration 328). Valem no lugar do que a fonte manda; fonte_* guarda o último valor da fonte.';

ALTER TABLE public.itens_ata_aditivo_manual ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated Read: itens_ata_aditivo_manual" ON public.itens_ata_aditivo_manual;
CREATE POLICY "Authenticated Read: itens_ata_aditivo_manual" ON public.itens_ata_aditivo_manual FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.itens_ata_aditivo_manual;
CREATE POLICY "Somente usuario ativo" ON public.itens_ata_aditivo_manual AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.itens_ata_aditivo_manual FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.itens_ata_aditivo_manual TO authenticated;
GRANT ALL ON public.itens_ata_aditivo_manual TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_itens_ata_aditivo_manual ON public.itens_ata_aditivo_manual;
    CREATE TRIGGER trg_audit_itens_ata_aditivo_manual AFTER INSERT OR UPDATE OR DELETE ON public.itens_ata_aditivo_manual
      FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- 2) Preço informado por aditivo: quando a fonte o alcançou ----------------------------------------------------
ALTER TABLE public.itens_ata_preco_apostilado ADD COLUMN IF NOT EXISTS fonte_alcancou_em TIMESTAMPTZ;
COMMENT ON COLUMN public.itens_ata_preco_apostilado.fonte_alcancou_em IS
  'Só nos preços informados por aditivo (documento_pncp_sequencial): quando o Compras.gov.br passou a trazer o preço informado (migration 328).';

-- 3) Gatilhos ----------------------------------------------------------------------------------------------------
-- O próprio informar_* grava o valor em itens_ata com o gatilho avisado (app.informando_aditivo): gravar o valor
-- informado não é a fonte alcançando o valor.
--
-- Upsert da sincronização (INSERT ... ON CONFLICT DO UPDATE SET coluna = EXCLUDED.coluna, o caminho de participante,
-- adesão e relatório da ata): o gatilho roda duas vezes na mesma linha. No INSERT ele troca o valor da fonte pelo
-- informado; no UPDATE seguinte o valor já é o informado e pareceria que a fonte o alcançou. Por isso o INSERT deixa uma
-- marca de transação (app.aditivo_upsert_p, _q e _d, uma por campo, com a chave do item) e o UPDATE que a encontra só a apaga e segue:
-- quem decide se a fonte alcançou o valor é o INSERT, que vê o que a fonte realmente mandou.

-- Preço (migration 247, com a marca "a fonte alcançou" nos preços de aditivo).
CREATE OR REPLACE FUNCTION public.trg_itens_ata_preco_apostilado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_preco NUMERIC;
  v_chave TEXT := 'P:' || NEW.ata_id || ':' || NEW.numero_item;
BEGIN
  SELECT preco INTO v_preco FROM public.itens_ata_preco_apostilado
   WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item;
  IF v_preco IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM set_config('app.aditivo_upsert_p', v_chave, true);
  ELSIF current_setting('app.aditivo_upsert_p', true) = v_chave THEN
    PERFORM set_config('app.aditivo_upsert_p', '', true);
    RETURN NEW;
  END IF;
  IF round(NEW.valor_unitario, 2) = v_preco THEN
    IF COALESCE(current_setting('app.informando_aditivo', true), '') <> 'on' THEN
      UPDATE public.itens_ata_preco_apostilado
         SET fonte_alcancou_em = NOW(), fonte_valor = NEW.valor_unitario
       WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item
         AND documento_pncp_sequencial IS NOT NULL AND fonte_alcancou_em IS NULL;
    END IF;
    RETURN NEW;
  END IF;
  UPDATE public.itens_ata_preco_apostilado SET fonte_valor = NEW.valor_unitario
   WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND fonte_valor IS DISTINCT FROM NEW.valor_unitario;
  NEW.valor_unitario := v_preco;
  NEW.valor_total := COALESCE(NEW.quantidade_homologada, 0) * v_preco;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_itens_ata_preco_apostilado() FROM PUBLIC, anon, authenticated;

-- Quantidade registrada da SENASP.
CREATE OR REPLACE FUNCTION public.trg_itens_ata_quantidade_aditivo()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_qtd   NUMERIC;
  v_chave TEXT := 'Q:' || NEW.ata_id || ':' || NEW.numero_item;
BEGIN
  SELECT quantidade INTO v_qtd FROM public.itens_ata_aditivo_manual
   WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND campo = 'QUANTIDADE';
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM set_config('app.aditivo_upsert_q', v_chave, true);
  ELSIF current_setting('app.aditivo_upsert_q', true) = v_chave THEN
    PERFORM set_config('app.aditivo_upsert_q', '', true);
    RETURN NEW;
  END IF;
  IF NEW.quantidade_senasp IS NOT DISTINCT FROM v_qtd THEN
    IF COALESCE(current_setting('app.informando_aditivo', true), '') <> 'on' THEN
      UPDATE public.itens_ata_aditivo_manual
         SET fonte_alcancou_em = NOW(), fonte_quantidade = NEW.quantidade_senasp
       WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND campo = 'QUANTIDADE' AND fonte_alcancou_em IS NULL;
    END IF;
    RETURN NEW;
  END IF;
  UPDATE public.itens_ata_aditivo_manual SET fonte_quantidade = NEW.quantidade_senasp
   WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND campo = 'QUANTIDADE'
     AND fonte_quantidade IS DISTINCT FROM NEW.quantidade_senasp;
  NEW.quantidade_senasp := v_qtd;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_itens_ata_quantidade_aditivo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_itens_ata_quantidade_aditivo ON public.itens_ata;
CREATE TRIGGER trg_itens_ata_quantidade_aditivo
  BEFORE INSERT OR UPDATE OF quantidade_senasp ON public.itens_ata
  FOR EACH ROW EXECUTE FUNCTION public.trg_itens_ata_quantidade_aditivo();

-- Descrição do item: a fonte "alcança" quando traz o mesmo texto (sem diferença de espaço ou de maiúsculas).
CREATE OR REPLACE FUNCTION public.texto_de_descricao_normalizado(p_texto TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$ SELECT lower(regexp_replace(btrim(COALESCE(p_texto, '')), '\s+', ' ', 'g')) $$;

CREATE OR REPLACE FUNCTION public.trg_itens_ata_descricao_aditivo()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_desc  TEXT;
  v_chave TEXT := 'D:' || NEW.ata_id || ':' || NEW.numero_item;
BEGIN
  SELECT descricao INTO v_desc FROM public.itens_ata_aditivo_manual
   WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND campo = 'DESCRICAO';
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM set_config('app.aditivo_upsert_d', v_chave, true);
  ELSIF current_setting('app.aditivo_upsert_d', true) = v_chave THEN
    PERFORM set_config('app.aditivo_upsert_d', '', true);
    RETURN NEW;
  END IF;
  IF public.texto_de_descricao_normalizado(NEW.descricao_item) = public.texto_de_descricao_normalizado(v_desc) THEN
    IF COALESCE(current_setting('app.informando_aditivo', true), '') <> 'on' THEN
      UPDATE public.itens_ata_aditivo_manual
         SET fonte_alcancou_em = NOW(), fonte_descricao = NEW.descricao_item
       WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND campo = 'DESCRICAO' AND fonte_alcancou_em IS NULL;
    END IF;
    RETURN NEW;
  END IF;
  UPDATE public.itens_ata_aditivo_manual SET fonte_descricao = NEW.descricao_item
   WHERE ata_id = NEW.ata_id AND numero_item = NEW.numero_item AND campo = 'DESCRICAO'
     AND fonte_descricao IS DISTINCT FROM NEW.descricao_item;
  NEW.descricao_item := v_desc;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trg_itens_ata_descricao_aditivo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_itens_ata_descricao_aditivo ON public.itens_ata;
CREATE TRIGGER trg_itens_ata_descricao_aditivo
  BEFORE INSERT OR UPDATE OF descricao_item ON public.itens_ata
  FOR EACH ROW EXECUTE FUNCTION public.trg_itens_ata_descricao_aditivo();

-- 4) Gravações do gestor da ata ou coordenador -----------------------------------------------------------------
-- Confere perfil, alcance e que o documento está classificado com o efeito. Devolve a ata.
CREATE OR REPLACE FUNCTION public._exigir_documento_com_efeito(p_ata_id UUID, p_sequencial INTEGER, p_efeito TEXT, p_o_que TEXT)
RETURNS public.atas_registro_preco
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata public.atas_registro_preco%ROWTYPE;
  v_doc public.ata_documentos_pncp%ROWTYPE;
BEGIN
  IF NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor da ata ou o coordenador informa %.', p_o_que USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ata FROM public.atas_registro_preco WHERE id = p_ata_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, public.chave_gestao_ata(v_ata.numero_ata || '-' || v_ata.codigo_uasg));
  SELECT * INTO v_doc FROM public.ata_documentos_pncp WHERE ata_id = p_ata_id AND documento_sequencial = p_sequencial;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DOCUMENTO_NAO_ENCONTRADO: Documento % não encontrado nesta ata.', p_sequencial USING ERRCODE = 'P0002';
  END IF;
  IF v_doc.situacao <> 'CLASSIFICADO' OR NOT (p_efeito = ANY (v_doc.efeitos)) THEN
    RAISE EXCEPTION 'CLASSIFIQUE_PRIMEIRO: Classifique o documento como "altera %" antes de informar.', p_o_que USING ERRCODE = '22023';
  END IF;
  RETURN v_ata;
END;
$$;
REVOKE ALL ON FUNCTION public._exigir_documento_com_efeito(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Valor da ata para a SENASP (o registrado de cada item × preço), como nas migrations 247 e 269.
CREATE OR REPLACE FUNCTION public._recalcular_valor_da_ata(p_ata_id UUID)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.atas_registro_preco a
     SET valor_total = COALESCE((SELECT sum(COALESCE(i.quantidade_senasp, 0) * i.valor_unitario) FROM public.itens_ata i WHERE i.ata_id = a.id), 0)
   WHERE a.id = p_ata_id;
$$;
REVOKE ALL ON FUNCTION public._recalcular_valor_da_ata(UUID) FROM PUBLIC, anon, authenticated;

-- Preço (migration 327), agora com o gatilho avisado e a marca "a fonte alcançou".
CREATE OR REPLACE FUNCTION public.informar_preco_aditivo(p_ata_id UUID, p_sequencial INTEGER, p_precos JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata   public.atas_registro_preco%ROWTYPE;
  v_item  TEXT;
  v_valor TEXT;
  v_preco NUMERIC;
  v_atual NUMERIC;
  v_nome  TEXT := public.nome_do_usuario_logado();
  v_n     INTEGER := 0;
BEGIN
  v_ata := public._exigir_documento_com_efeito(p_ata_id, p_sequencial, 'PRECO', 'o preço do aditivo');
  IF jsonb_typeof(p_precos) <> 'object' OR p_precos = '{}'::JSONB THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o preço de pelo menos um item.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.informando_aditivo', 'on', true);
  FOR v_item, v_valor IN SELECT key, value #>> '{}' FROM jsonb_each(p_precos) LOOP
    BEGIN
      v_preco := round(v_valor::NUMERIC, 2);
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Preço inválido no item %.', v_item USING ERRCODE = '22023';
    END;
    IF v_preco IS NULL OR v_preco <= 0 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o preço do item %.', v_item USING ERRCODE = '22023';
    END IF;
    SELECT valor_unitario INTO v_atual FROM public.itens_ata
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ITEM_NAO_ENCONTRADO: O item % não está nesta ata.', v_item USING ERRCODE = 'P0002';
    END IF;
    -- O preço antes é o da fonte, não um aditivo anterior: guardado só na primeira vez. Se a fonte já traz o preço
    -- informado, o ajuste nasce com "a fonte alcançou".
    INSERT INTO public.itens_ata_preco_apostilado AS x (ata_id, numero_item, preco, preco_antes, fonte_valor, ata_reajuste_id, sei_apostilamento,
                                                       documento_pncp_sequencial, informado_por, informado_por_nome, informado_em, fonte_alcancou_em)
    SELECT p_ata_id, i.numero_item, v_preco, v_atual, v_atual, NULL, NULL, p_sequencial, auth.uid(), v_nome, NOW(),
           CASE WHEN round(v_atual, 2) = v_preco THEN NOW() END
      FROM public.itens_ata i WHERE i.ata_id = p_ata_id AND lpad(i.numero_item, 5, '0') = lpad(v_item, 5, '0')
    ON CONFLICT (ata_id, numero_item) DO UPDATE
      SET preco = EXCLUDED.preco, ata_reajuste_id = NULL, sei_apostilamento = NULL,
          documento_pncp_sequencial = EXCLUDED.documento_pncp_sequencial,
          informado_por = EXCLUDED.informado_por, informado_por_nome = EXCLUDED.informado_por_nome, informado_em = EXCLUDED.informado_em,
          fonte_alcancou_em = CASE WHEN round(x.fonte_valor, 2) = EXCLUDED.preco THEN NOW() END;
    UPDATE public.itens_ata SET valor_unitario = v_preco, valor_total = COALESCE(quantidade_homologada, 0) * v_preco
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    v_n := v_n + 1;
  END LOOP;
  PERFORM set_config('app.informando_aditivo', '', true);

  PERFORM public._recalcular_valor_da_ata(p_ata_id);
  UPDATE public.ata_documentos_pncp d
     SET efeitos_tratados = ARRAY(SELECT DISTINCT x FROM unnest(array_append(d.efeitos_tratados, 'PRECO')) AS x ORDER BY x)
   WHERE d.ata_id = p_ata_id AND d.documento_sequencial = p_sequencial;
  RETURN jsonb_build_object('success', true, 'itens', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.informar_preco_aditivo(UUID, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.informar_preco_aditivo(UUID, INTEGER, JSONB) TO authenticated, service_role;

-- p_quantidades: {"00001": 4500, ...} (número do item → nova quantidade registrada da SENASP no item).
CREATE OR REPLACE FUNCTION public.informar_quantidade_aditivo(p_ata_id UUID, p_sequencial INTEGER, p_quantidades JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata   public.atas_registro_preco%ROWTYPE;
  v_item  TEXT;
  v_valor TEXT;
  v_qtd   NUMERIC;
  v_atual NUMERIC;
  v_nome  TEXT := public.nome_do_usuario_logado();
  v_n     INTEGER := 0;
BEGIN
  v_ata := public._exigir_documento_com_efeito(p_ata_id, p_sequencial, 'QUANTIDADE', 'o quantitativo do aditivo');
  IF jsonb_typeof(p_quantidades) <> 'object' OR p_quantidades = '{}'::JSONB THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade de pelo menos um item.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.informando_aditivo', 'on', true);
  FOR v_item, v_valor IN SELECT key, value #>> '{}' FROM jsonb_each(p_quantidades) LOOP
    BEGIN
      v_qtd := v_valor::NUMERIC;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Quantidade inválida no item %.', v_item USING ERRCODE = '22023';
    END;
    IF v_qtd IS NULL OR v_qtd < 0 OR v_qtd <> trunc(v_qtd) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A quantidade do item % deve ser um número inteiro, zero ou maior.', v_item USING ERRCODE = '22023';
    END IF;
    SELECT quantidade_senasp INTO v_atual FROM public.itens_ata
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ITEM_NAO_ENCONTRADO: O item % não está nesta ata.', v_item USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.itens_ata_aditivo_manual AS x (ata_id, numero_item, campo, quantidade, quantidade_antes, fonte_quantidade,
                                                     documento_pncp_sequencial, informado_por, informado_por_nome, informado_em, fonte_alcancou_em)
    SELECT p_ata_id, i.numero_item, 'QUANTIDADE', v_qtd, v_atual, v_atual, p_sequencial, auth.uid(), v_nome, NOW(),
           CASE WHEN v_atual IS NOT DISTINCT FROM v_qtd THEN NOW() END
      FROM public.itens_ata i WHERE i.ata_id = p_ata_id AND lpad(i.numero_item, 5, '0') = lpad(v_item, 5, '0')
    ON CONFLICT (ata_id, numero_item, campo) DO UPDATE
      SET quantidade = EXCLUDED.quantidade, documento_pncp_sequencial = EXCLUDED.documento_pncp_sequencial,
          informado_por = EXCLUDED.informado_por, informado_por_nome = EXCLUDED.informado_por_nome, informado_em = EXCLUDED.informado_em,
          fonte_alcancou_em = CASE WHEN x.fonte_quantidade IS NOT DISTINCT FROM EXCLUDED.quantidade THEN NOW() END;
    UPDATE public.itens_ata SET quantidade_senasp = v_qtd
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    v_n := v_n + 1;
  END LOOP;
  PERFORM set_config('app.informando_aditivo', '', true);

  PERFORM public._recalcular_valor_da_ata(p_ata_id);
  UPDATE public.ata_documentos_pncp d
     SET efeitos_tratados = ARRAY(SELECT DISTINCT x FROM unnest(array_append(d.efeitos_tratados, 'QUANTIDADE')) AS x ORDER BY x)
   WHERE d.ata_id = p_ata_id AND d.documento_sequencial = p_sequencial;
  RETURN jsonb_build_object('success', true, 'itens', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.informar_quantidade_aditivo(UUID, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.informar_quantidade_aditivo(UUID, INTEGER, JSONB) TO authenticated, service_role;

-- p_descricoes: {"00001": "MICROCOMPUTADOR, ...", ...} (número do item → descrição como está no aditivo).
CREATE OR REPLACE FUNCTION public.informar_descricao_aditivo(p_ata_id UUID, p_sequencial INTEGER, p_descricoes JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata   public.atas_registro_preco%ROWTYPE;
  v_item  TEXT;
  v_texto TEXT;
  v_atual TEXT;
  v_nome  TEXT := public.nome_do_usuario_logado();
  v_n     INTEGER := 0;
BEGIN
  v_ata := public._exigir_documento_com_efeito(p_ata_id, p_sequencial, 'DESCRICAO', 'a descrição do aditivo');
  IF jsonb_typeof(p_descricoes) <> 'object' OR p_descricoes = '{}'::JSONB THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a descrição de pelo menos um item.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.informando_aditivo', 'on', true);
  FOR v_item, v_texto IN SELECT key, btrim(regexp_replace(value #>> '{}', '[\x01-\x1f]+', ' ', 'g')) FROM jsonb_each(p_descricoes) LOOP
    IF v_texto IS NULL OR length(v_texto) < 5 OR length(v_texto) > 2000 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A descrição do item % deve ter de 5 a 2000 caracteres.', v_item USING ERRCODE = '22023';
    END IF;
    SELECT descricao_item INTO v_atual FROM public.itens_ata
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ITEM_NAO_ENCONTRADO: O item % não está nesta ata.', v_item USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.itens_ata_aditivo_manual AS x (ata_id, numero_item, campo, descricao, descricao_antes, fonte_descricao,
                                                     documento_pncp_sequencial, informado_por, informado_por_nome, informado_em, fonte_alcancou_em)
    SELECT p_ata_id, i.numero_item, 'DESCRICAO', v_texto, v_atual, v_atual, p_sequencial, auth.uid(), v_nome, NOW(),
           CASE WHEN public.texto_de_descricao_normalizado(v_atual) = public.texto_de_descricao_normalizado(v_texto) THEN NOW() END
      FROM public.itens_ata i WHERE i.ata_id = p_ata_id AND lpad(i.numero_item, 5, '0') = lpad(v_item, 5, '0')
    ON CONFLICT (ata_id, numero_item, campo) DO UPDATE
      SET descricao = EXCLUDED.descricao, documento_pncp_sequencial = EXCLUDED.documento_pncp_sequencial,
          informado_por = EXCLUDED.informado_por, informado_por_nome = EXCLUDED.informado_por_nome, informado_em = EXCLUDED.informado_em,
          fonte_alcancou_em = CASE WHEN public.texto_de_descricao_normalizado(x.fonte_descricao) = public.texto_de_descricao_normalizado(EXCLUDED.descricao) THEN NOW() END;
    UPDATE public.itens_ata SET descricao_item = v_texto
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(v_item, 5, '0');
    v_n := v_n + 1;
  END LOOP;
  PERFORM set_config('app.informando_aditivo', '', true);

  UPDATE public.ata_documentos_pncp d
     SET efeitos_tratados = ARRAY(SELECT DISTINCT x FROM unnest(array_append(d.efeitos_tratados, 'DESCRICAO')) AS x ORDER BY x)
   WHERE d.ata_id = p_ata_id AND d.documento_sequencial = p_sequencial;
  RETURN jsonb_build_object('success', true, 'itens', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.informar_descricao_aditivo(UUID, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.informar_descricao_aditivo(UUID, INTEGER, JSONB) TO authenticated, service_role;

-- 5) Encerrar o ajuste -------------------------------------------------------------------------------------------
-- Devolve ao item o último valor que a fonte mandou e apaga o ajuste (a auditoria guarda a linha). Só ajustes de
-- aditivo: o preço informado pelo apostilamento de reajuste (migration 247) segue o fluxo do reajuste.
CREATE OR REPLACE FUNCTION public.encerrar_ajuste_aditivo(p_ata_id UUID, p_numero_item TEXT, p_campo TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ata   public.atas_registro_preco%ROWTYPE;
  v_num   NUMERIC;
  v_txt   TEXT;
  v_achou BOOLEAN := FALSE;
BEGIN
  IF NOT public.has_role('gestor') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor da ata ou o coordenador encerra o ajuste.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ata FROM public.atas_registro_preco WHERE id = p_ata_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATA_NAO_ENCONTRADA: Ata não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.exigir_alcance_do_gestor(NULL, public.chave_gestao_ata(v_ata.numero_ata || '-' || v_ata.codigo_uasg));

  IF p_campo = 'PRECO' THEN
    DELETE FROM public.itens_ata_preco_apostilado
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(p_numero_item, 5, '0') AND documento_pncp_sequencial IS NOT NULL
    RETURNING fonte_valor INTO v_num;
    v_achou := FOUND;
    IF v_achou AND v_num IS NOT NULL THEN
      UPDATE public.itens_ata SET valor_unitario = v_num, valor_total = COALESCE(quantidade_homologada, 0) * v_num
       WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(p_numero_item, 5, '0');
    END IF;
  ELSIF p_campo = 'QUANTIDADE' THEN
    DELETE FROM public.itens_ata_aditivo_manual
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(p_numero_item, 5, '0') AND campo = 'QUANTIDADE'
    RETURNING fonte_quantidade INTO v_num;
    v_achou := FOUND;
    IF v_achou AND v_num IS NOT NULL THEN
      UPDATE public.itens_ata SET quantidade_senasp = v_num
       WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(p_numero_item, 5, '0');
    END IF;
  ELSIF p_campo = 'DESCRICAO' THEN
    DELETE FROM public.itens_ata_aditivo_manual
     WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(p_numero_item, 5, '0') AND campo = 'DESCRICAO'
    RETURNING fonte_descricao INTO v_txt;
    v_achou := FOUND;
    IF v_achou AND v_txt IS NOT NULL THEN
      UPDATE public.itens_ata SET descricao_item = v_txt
       WHERE ata_id = p_ata_id AND lpad(numero_item, 5, '0') = lpad(p_numero_item, 5, '0');
    END IF;
  ELSE
    RAISE EXCEPTION 'INVALID_PAYLOAD: Campo inválido. Use PRECO, QUANTIDADE ou DESCRICAO.' USING ERRCODE = '22023';
  END IF;

  IF NOT v_achou THEN
    RAISE EXCEPTION 'AJUSTE_NAO_ENCONTRADO: O item % não tem ajuste de aditivo em %.', p_numero_item, p_campo USING ERRCODE = 'P0002';
  END IF;
  IF p_campo IN ('PRECO', 'QUANTIDADE') THEN
    PERFORM public._recalcular_valor_da_ata(p_ata_id);
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.encerrar_ajuste_aditivo(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.encerrar_ajuste_aditivo(UUID, TEXT, TEXT) TO authenticated, service_role;

-- 6) Os três ajustes numa lista só -------------------------------------------------------------------------------
-- fonte_diferente: a fonte trouxe um valor novo, diferente do que havia antes do ajuste e do informado: o gestor confere.
CREATE OR REPLACE VIEW public.v_ata_aditivo_ajustes
WITH (security_invoker = true) AS
SELECT p.ata_id,
       a.numero_ata,
       a.codigo_uasg,
       a.numero_ata || '-' || a.codigo_uasg || '-' || lpad(p.numero_item, 5, '0') AS item_key,
       p.numero_item,
       'PRECO'::VARCHAR(10) AS campo,
       p.preco::NUMERIC AS valor_numero,
       NULL::TEXT AS valor_texto,
       p.preco_antes::NUMERIC AS antes_numero,
       NULL::TEXT AS antes_texto,
       p.fonte_valor::NUMERIC AS fonte_numero,
       NULL::TEXT AS fonte_texto,
       p.documento_pncp_sequencial,
       p.informado_por_nome,
       p.informado_em,
       p.fonte_alcancou_em,
       (p.fonte_alcancou_em IS NULL AND p.fonte_valor IS NOT NULL
         AND abs(p.fonte_valor - p.preco) > 0.004 AND abs(p.fonte_valor - COALESCE(p.preco_antes, p.fonte_valor)) > 0.004) AS fonte_diferente
  FROM public.itens_ata_preco_apostilado p
  JOIN public.atas_registro_preco a ON a.id = p.ata_id
 WHERE p.documento_pncp_sequencial IS NOT NULL
UNION ALL
SELECT m.ata_id,
       a.numero_ata,
       a.codigo_uasg,
       a.numero_ata || '-' || a.codigo_uasg || '-' || lpad(m.numero_item, 5, '0'),
       m.numero_item,
       m.campo,
       m.quantidade,
       m.descricao,
       m.quantidade_antes,
       m.descricao_antes,
       m.fonte_quantidade,
       m.fonte_descricao,
       m.documento_pncp_sequencial,
       m.informado_por_nome,
       m.informado_em,
       m.fonte_alcancou_em,
       CASE m.campo
         WHEN 'QUANTIDADE' THEN (m.fonte_alcancou_em IS NULL AND m.fonte_quantidade IS NOT NULL
                                  AND m.fonte_quantidade <> m.quantidade AND m.fonte_quantidade IS DISTINCT FROM m.quantidade_antes)
         ELSE (m.fonte_alcancou_em IS NULL AND m.fonte_descricao IS NOT NULL
                AND public.texto_de_descricao_normalizado(m.fonte_descricao) <> public.texto_de_descricao_normalizado(m.descricao)
                AND public.texto_de_descricao_normalizado(m.fonte_descricao) IS DISTINCT FROM public.texto_de_descricao_normalizado(m.descricao_antes))
       END
  FROM public.itens_ata_aditivo_manual m
  JOIN public.atas_registro_preco a ON a.id = m.ata_id;
COMMENT ON VIEW public.v_ata_aditivo_ajustes IS
  'Preço, quantidade e descrição informados por aditivo do PNCP, com "a fonte alcançou o valor" e "fonte diferente" (migration 328).';
GRANT SELECT ON public.v_ata_aditivo_ajustes TO authenticated;
