-- ==============================================================================
-- REGRESSÃO — 20261214000343_pca_execucao.sql
-- Garante que:
--   1) só pca.manage ajusta a situação e liga a contratação à ata ou ao contrato; a consulta só lê, e ninguém grava
--      direto nas tabelas;
--   2) o ajuste exige situação válida e motivo de 5 a 1.000 caracteres; ajustar de novo atualiza; situação nula volta ao
--      calculado (apaga);
--   3) o vínculo exige contratação carregada e ata ou contrato existentes; ligar de novo o mesmo não repete;
--   4) a view traz o rótulo, o valor e o faturado do contrato; desvincular apaga.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_execucao_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000343', 'pca.exec@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000343', 'consulta.exec@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000343', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000343', 'leitor');

INSERT INTO public.atas_registro_preco (numero_ata, codigo_uasg, uasg_carteira, objeto, valor_total)
VALUES ('99343/2099', '999343', '999343', 'Ata de teste', 5000);
CREATE TEMP TABLE ata_teste_343 ON COMMIT DROP AS
SELECT id::TEXT AS id FROM public.atas_registro_preco WHERE numero_ata = '99343/2099' AND codigo_uasg = '999343';
GRANT SELECT ON ata_teste_343 TO authenticated;
INSERT INTO public.contratos_oficiais (contract_key, uasg, numero, registro)
VALUES ('teste-343', '999343', '00343/2099', '{"objeto": "Contrato de teste", "fornecedorNome": "Fornecedor teste", "valorGlobal": "100"}');

CREATE TEMP TABLE pca_teste_343 ON COMMIT DROP AS
SELECT '{
  "ano_pca": 2099, "uasg": "999343", "arquivo": "teste.csv",
  "contratacoes": [
    {"numero": "1/2099", "titulo": "Canetas", "categoria": "BENS", "situacao_execucao": "Preparação", "inicio": "2099-07-01", "conclusao": "2099-12-31"}
  ],
  "itens": [
    {"numero_dfd": "1/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_item": "25631", "quantidade": 1, "valor_total": 1000, "numero_contratacao": "1/2099"}
  ]
}'::JSONB AS c;
GRANT SELECT ON pca_teste_343 TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_id BIGINT;
  v_id2 BIGINT;
  v_s TEXT;
  v_n INTEGER;
  v_r RECORD;
BEGIN
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000343');
  PERFORM public.importar_carga_pca((SELECT c FROM pca_teste_343), TRUE);

  -- 1) Consulta não grava, mas lê.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000343');
  BEGIN
    PERFORM public.ajustar_execucao_pca('999343', '1/2099', 'EM_RISCO', 'Atraso no ETP');
    RAISE EXCEPTION 'FALHA: a consulta ajustou a execução';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.vincular_contratacao_pca('999343', '1/2099', 'ATA', (SELECT id FROM ata_teste_343));
    RAISE EXCEPTION 'FALHA: a consulta ligou a contratação';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.pca_contratacao_execucao (uasg, numero, situacao, motivo) VALUES ('999343', '1/2099', 'EM_DIA', 'direto na tabela');
    RAISE EXCEPTION 'FALHA: a consulta gravou direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 2) Ajuste: validações, gravar, atualizar e voltar ao calculado.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000343');
  BEGIN
    PERFORM public.ajustar_execucao_pca('999343', '1/2099', 'VENCIDA', 'Situação que só se calcula');
    RAISE EXCEPTION 'FALHA: aceitou situação inválida';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.ajustar_execucao_pca('999343', '1/2099', 'EM_RISCO', '  ok ');
    RAISE EXCEPTION 'FALHA: aceitou motivo curto';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.ajustar_execucao_pca('999343', '9/2099', 'EM_RISCO', 'Contratação que não existe');
    RAISE EXCEPTION 'FALHA: aceitou contratação fora do PCA';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.ajustar_execucao_pca('999343', '1/2099', 'em_risco', 'Área atrasou o ETP');
  PERFORM public.ajustar_execucao_pca('999343', '1/2099', 'NAO_REALIZADA', 'Sem orçamento no exercício');
  SELECT situacao || '|' || motivo || '|' || definido_por_nome INTO v_s FROM public.pca_contratacao_execucao WHERE uasg = '999343';
  IF v_s IS DISTINCT FROM 'NAO_REALIZADA|Sem orçamento no exercício|Teste' AND v_s IS DISTINCT FROM 'NAO_REALIZADA|Sem orçamento no exercício|Gestor PCA teste' THEN
    RAISE EXCEPTION 'FALHA: ajuste gravado errado: %', v_s;
  END IF;
  PERFORM public.ajustar_execucao_pca('999343', '1/2099', NULL, NULL);
  SELECT count(*) INTO v_n FROM public.pca_contratacao_execucao WHERE uasg = '999343';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: voltar ao calculado não apagou o ajuste'; END IF;

  -- 3) Vínculo: validações e sem repetição.
  BEGIN
    PERFORM public.vincular_contratacao_pca('999343', '1/2099', 'ATA', '999999999');
    RAISE EXCEPTION 'FALHA: aceitou ata que não existe';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.vincular_contratacao_pca('999343', '1/2099', 'COMPRA', 'x');
    RAISE EXCEPTION 'FALHA: aceitou tipo inválido';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  v_id := public.vincular_contratacao_pca('999343', '1/2099', 'ata', (SELECT id FROM ata_teste_343));
  v_id2 := public.vincular_contratacao_pca('999343', '1/2099', 'ATA', (SELECT id FROM ata_teste_343));
  IF v_id IS NULL OR v_id2 IS DISTINCT FROM v_id THEN RAISE EXCEPTION 'FALHA: ligar de novo repetiu o vínculo (% e %)', v_id, v_id2; END IF;
  PERFORM public.vincular_contratacao_pca('999343', '1/2099', 'CONTRATO', 'teste-343');

  -- 4) A view traz o que a tela mostra; a consulta lê; desvincular apaga.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000343');
  SELECT * INTO v_r FROM public.v_pca_contratacao_vinculos WHERE uasg = '999343' AND tipo = 'CONTRATO';
  IF v_r.numero_instrumento IS DISTINCT FROM '00343/2099' OR v_r.fornecedor IS DISTINCT FROM 'Fornecedor teste'
     OR v_r.valor IS NULL OR v_r.encontrado IS NOT TRUE THEN
    RAISE EXCEPTION 'FALHA: a view do contrato veio errada: %', row_to_json(v_r);
  END IF;
  SELECT * INTO v_r FROM public.v_pca_contratacao_vinculos WHERE uasg = '999343' AND tipo = 'ATA';
  IF v_r.numero_instrumento IS DISTINCT FROM '99343/2099' OR v_r.valor IS DISTINCT FROM 5000 THEN
    RAISE EXCEPTION 'FALHA: a view da ata veio errada: %', row_to_json(v_r);
  END IF;
  BEGIN
    PERFORM public.desvincular_contratacao_pca(v_id);
    RAISE EXCEPTION 'FALHA: a consulta desfez o vínculo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000343');
  PERFORM public.desvincular_contratacao_pca(v_id);
  SELECT count(*) INTO v_n FROM public.pca_contratacao_vinculos WHERE uasg = '999343';
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: desvincular deixou % vínculos (esperado 1)', v_n; END IF;

  RAISE NOTICE 'OK: regressão da migration 343 passou.';
END $$;

ROLLBACK;
