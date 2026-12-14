-- 340 — PCA, entrega 3: consolidação (docs/pca/plano-do-modulo.md, seções 6 e 8; manual, seção 9.3).
--
-- pca_contratacao_planejamento: o que a gestora de PCA define para cada contratação do PCA e o PGC não guarda:
--   - complexidade (Portaria MJSP 405/2020, art. 12, por analogia à Lei 14.133): ALTA, MEDIA ou BAIXA;
--   - prazo para a área mandar o ETP e o TR à CGLIC (Decreto 10.947/2022, art. 11, III e §§ 1º e 2º): o calendário
--     de contratação;
--   - observação.
-- A tela sugere os dois primeiros (src/utils/pcaConsolidacao.ts); a gestora confirma ou muda. A prioridade da
-- contratação não é gravada aqui: terá método próprio (decisão de 14/12/2026).
--
-- Sem chave estrangeira para pca_contratacoes: a carga do CSV apaga a contratação que saiu do PCA, e o que a gestora
-- definiu não se perde se ela voltar numa carga seguinte. A tela só mostra o planejamento das contratações presentes.
-- Grava só gravar_planejamento_pca (pca.manage), em lote: uma contratação ou várias ("Aplicar sugestões").

CREATE TABLE IF NOT EXISTS public.pca_contratacao_planejamento (
  uasg                VARCHAR(6)    NOT NULL,
  numero              VARCHAR(20)   NOT NULL,
  complexidade        VARCHAR(5),
  prazo_etp_tr        DATE,
  observacao          TEXT,
  definido_por        UUID,
  definido_por_nome   VARCHAR(200),
  definido_em         TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  PRIMARY KEY (uasg, numero),
  CONSTRAINT pca_planejamento_numero CHECK (numero ~ '^[0-9]+/[0-9]{4}$'),
  CONSTRAINT pca_planejamento_complexidade CHECK (complexidade IS NULL OR complexidade IN ('ALTA', 'MEDIA', 'BAIXA')),
  CONSTRAINT pca_planejamento_observacao CHECK (observacao IS NULL OR char_length(observacao) <= 1000)
);
COMMENT ON TABLE public.pca_contratacao_planejamento IS
  'Complexidade (Portaria 405/2020, art. 12) e prazo de envio do ETP e do TR à CGLIC (calendário de contratação) de '
  'cada contratação do PCA, definidos pela gestora de PCA (migration 340). Grava só gravar_planejamento_pca.';

ALTER TABLE public.pca_contratacao_planejamento ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura do PCA: pca_contratacao_planejamento" ON public.pca_contratacao_planejamento;
CREATE POLICY "Leitura do PCA: pca_contratacao_planejamento" ON public.pca_contratacao_planejamento
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('pca.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.pca_contratacao_planejamento;
CREATE POLICY "Somente usuario ativo" ON public.pca_contratacao_planejamento AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.pca_contratacao_planejamento FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.pca_contratacao_planejamento TO authenticated;
GRANT ALL ON public.pca_contratacao_planejamento TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    DROP TRIGGER IF EXISTS trg_audit_pca_contratacao_planejamento ON public.pca_contratacao_planejamento;
    CREATE TRIGGER trg_audit_pca_contratacao_planejamento AFTER INSERT OR UPDATE OR DELETE
      ON public.pca_contratacao_planejamento FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture();
  END IF;
END $$;

-- Grava em lote. Cada elemento: {"numero": "12/2027", "complexidade": "ALTA"|"MEDIA"|"BAIXA"|null,
-- "prazo_etp_tr": "aaaa-mm-dd"|null, "observacao": texto|null}. Elemento com os três vazios apaga o planejamento.
-- A contratação tem de estar num PCA carregado da UASG. Devolve quantas contratações gravou ou apagou.
CREATE OR REPLACE FUNCTION public.gravar_planejamento_pca(p_uasg TEXT, p_itens JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uasg TEXT := btrim(COALESCE(p_uasg, ''));
  v_e JSONB;
  v_numero TEXT;
  v_complexidade TEXT;
  v_prazo DATE;
  v_obs TEXT;
  v_n INTEGER := 0;
BEGIN
  IF public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de PCA e o coordenador definem o planejamento das contratações.'
      USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0 OR jsonb_array_length(p_itens) > 500 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe de 1 a 500 contratações.' USING ERRCODE = '22023';
  END IF;

  FOR v_e IN SELECT * FROM jsonb_array_elements(p_itens) LOOP
    v_numero := btrim(COALESCE(v_e->>'numero', ''));
    v_complexidade := NULLIF(upper(btrim(COALESCE(v_e->>'complexidade', ''))), '');
    v_obs := NULLIF(btrim(COALESCE(v_e->>'observacao', '')), '');
    BEGIN
      v_prazo := NULLIF(btrim(COALESCE(v_e->>'prazo_etp_tr', '')), '')::DATE;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: prazo inválido na contratação %.', v_numero USING ERRCODE = '22023';
    END;

    IF NOT EXISTS (SELECT 1 FROM public.pca_contratacoes WHERE uasg = v_uasg AND numero = v_numero) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: a contratação % não está em nenhum PCA carregado da UASG %.', v_numero, v_uasg
        USING ERRCODE = '22023';
    END IF;
    IF v_complexidade IS NOT NULL AND v_complexidade NOT IN ('ALTA', 'MEDIA', 'BAIXA') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: complexidade inválida na contratação %.', v_numero USING ERRCODE = '22023';
    END IF;
    IF v_prazo IS NOT NULL AND (v_prazo < DATE '2020-01-01' OR v_prazo > DATE '2100-12-31') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: prazo fora do intervalo na contratação %.', v_numero USING ERRCODE = '22023';
    END IF;
    IF v_obs IS NOT NULL AND char_length(v_obs) > 1000 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: a observação pode ter no máximo 1.000 caracteres.' USING ERRCODE = '22023';
    END IF;

    IF v_complexidade IS NULL AND v_prazo IS NULL AND v_obs IS NULL THEN
      DELETE FROM public.pca_contratacao_planejamento WHERE uasg = v_uasg AND numero = v_numero;
    ELSE
      INSERT INTO public.pca_contratacao_planejamento AS t
        (uasg, numero, complexidade, prazo_etp_tr, observacao, definido_por, definido_por_nome, definido_em)
      VALUES (v_uasg, v_numero, v_complexidade, v_prazo, v_obs, auth.uid(), left(public.nome_do_usuario_logado(), 200), NOW())
      ON CONFLICT (uasg, numero) DO UPDATE
        SET complexidade = EXCLUDED.complexidade, prazo_etp_tr = EXCLUDED.prazo_etp_tr, observacao = EXCLUDED.observacao,
            definido_por = EXCLUDED.definido_por, definido_por_nome = EXCLUDED.definido_por_nome,
            definido_em = EXCLUDED.definido_em
        WHERE (t.complexidade, t.prazo_etp_tr, t.observacao) IS DISTINCT FROM
              (EXCLUDED.complexidade, EXCLUDED.prazo_etp_tr, EXCLUDED.observacao);
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.gravar_planejamento_pca(TEXT, JSONB) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.gravar_planejamento_pca(TEXT, JSONB) TO authenticated;
COMMENT ON FUNCTION public.gravar_planejamento_pca(TEXT, JSONB) IS
  'Grava (ou apaga, com os três campos vazios) a complexidade, o prazo de ETP+TR e a observação de contratações do '
  'PCA de uma UASG, em lote (migration 340). pca.manage.';
