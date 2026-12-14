-- Limpeza das cargas do CSV do PCA (14/12/2026), para testar outros arquivos do zero.
-- Apaga só o que veio do CSV "exportar PCA" (migration 333):
--   pca_cargas (4), pca_contratacoes (304), pca_itens (2.394) e pca_alteracoes (2.616, cascata da carga).
-- Medição de 14/12/2026: cargas de 2025, 2026 e 2027 (duas) da UASG 200331.
-- NÃO mexe em: pca_areas (de-para área do PGC → sigla, feito à mão), pca_publicado, pca_compras,
--   pca_precos_referencia, devoluções, planejamento, execução e vínculos (vazios hoje).
--
-- Como usar (supabase db query --linked -f <arquivo>):
--   Ensaio (padrão): tudo numa transação que termina em RAISE EXCEPTION com as contagens; nada fica gravado.
--   Aplicar: acrescentar `SET LOCAL limpeza.aplicar = 'sim';` logo depois do BEGIN — só com autorização do usuário.
BEGIN;

DO $$
DECLARE
  v_itens INTEGER; v_contr INTEGER; v_alt INTEGER; v_cargas INTEGER;
BEGIN
  DELETE FROM public.pca_itens;         GET DIAGNOSTICS v_itens  = ROW_COUNT;
  DELETE FROM public.pca_contratacoes;  GET DIAGNOSTICS v_contr  = ROW_COUNT;
  SELECT count(*) INTO v_alt FROM public.pca_alteracoes;
  DELETE FROM public.pca_cargas;        GET DIAGNOSTICS v_cargas = ROW_COUNT;

  IF (SELECT count(*) FROM public.pca_alteracoes) > 0 THEN
    RAISE EXCEPTION 'Sobraram alterações sem carga';
  END IF;

  IF coalesce(current_setting('limpeza.aplicar', TRUE), '') <> 'sim' THEN
    RAISE EXCEPTION 'ENSAIO (nada gravado): % itens, % contratações, % alterações, % cargas',
      v_itens, v_contr, v_alt, v_cargas;
  END IF;
  RAISE NOTICE 'APLICADO: % itens, % contratações, % alterações, % cargas', v_itens, v_contr, v_alt, v_cargas;
END $$;

COMMIT;
