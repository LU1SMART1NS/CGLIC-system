-- ==============================================================================
-- REGRESSÃO — 20261214000347_pca_preco_de_referencia.sql
-- Garante que:
--   1) a fila (classes_para_precos_pca) traz só as classes dos itens com código das UASGs pedidas, com os códigos, e
--      some com a classe lida há menos de 7 dias;
--   2) gravar_pca_precos valida o payload, troca os preços da classe (o item que sumiu sai) e marca a classe lida;
--   3) só o servidor (service_role) chama as duas; o usuário com pca.view lê, e ninguém grava direto.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_precos_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000347', 'pca.precos@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000347', 'consulta.precos@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000347', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000347', 'leitor');

CREATE TEMP TABLE pca_teste_347 ON COMMIT DROP AS
SELECT '{
  "ano_pca": 2099, "uasg": "999347", "arquivo": "teste.csv",
  "contratacoes": [{"numero": "1/2099", "titulo": "Canetas", "categoria": "BENS", "inicio": "2099-07-01", "conclusao": "2099-12-31"}],
  "itens": [
    {"numero_dfd": "1/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_classe": "7510", "codigo_item": "25631", "quantidade": 1, "valor_unitario": 10, "valor_total": 10, "numero_contratacao": "1/2099"},
    {"numero_dfd": "1/2098", "classificacao": "MATERIAL", "numero_item": 2, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_classe": "7510", "codigo_item": "11111", "quantidade": 1, "valor_unitario": 10, "valor_total": 10, "numero_contratacao": "1/2099"},
    {"numero_dfd": "1/2098", "classificacao": "MATERIAL", "numero_item": 3, "area": "DIRETORIA X", "nivel": "PDM",
     "codigo_classe": "8470", "codigo_pdm": "100", "quantidade": 1, "valor_total": 10, "numero_contratacao": "1/2099"},
    {"numero_dfd": "1/2098", "classificacao": "SERVICO", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_classe": "123", "codigo_item": "999", "quantidade": 1, "valor_total": 10, "numero_contratacao": "1/2099"}
  ]
}'::JSONB AS c;
GRANT SELECT ON pca_teste_347 TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a0000000-0000-0000-0000-000000000347');
SELECT public.importar_carga_pca((SELECT c FROM pca_teste_347), TRUE);
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$
DECLARE
  v_n INTEGER;
  v_fila TEXT;
BEGIN
  -- 1) Fila: 7510 (material, com os dois códigos) e 123 (serviço); a 8470 só tem PDM e não entra; outra UASG não entra.
  SELECT string_agg(classificacao || ' ' || codigo_classe || ' ' || array_to_string(codigos, ','), ' | ' ORDER BY classificacao, codigo_classe)
  INTO v_fila FROM public.classes_para_precos_pca(ARRAY[2099], ARRAY['999347']);
  IF v_fila IS DISTINCT FROM 'MATERIAL 7510 11111,25631 | SERVICO 123 999' THEN RAISE EXCEPTION 'FALHA: fila errada: %', v_fila; END IF;
  IF EXISTS (SELECT 1 FROM public.classes_para_precos_pca(ARRAY[2099], ARRAY['999999'])) THEN RAISE EXCEPTION 'FALHA: fila de outra UASG'; END IF;

  -- 2) Validações.
  BEGIN
    PERFORM public.gravar_pca_precos('{"ano_pca": 2099, "classificacao": "OUTRA", "codigo_classe": 7510, "precos": []}');
    RAISE EXCEPTION 'FALHA: aceitou classificação inválida';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_pca_precos('{"ano_pca": "x", "classificacao": "MATERIAL", "codigo_classe": 7510, "precos": []}');
    RAISE EXCEPTION 'FALHA: aceitou ano inválido';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_pca_precos('{"ano_pca": 2099, "classificacao": "MATERIAL", "codigo_classe": 7510, "precos": {}}');
    RAISE EXCEPTION 'FALHA: aceitou precos que não é lista';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  v_n := public.gravar_pca_precos('{"ano_pca": 2099, "classificacao": "material", "codigo_classe": 7510, "registros": 9, "completo": false, "precos": [
    {"codigo_item": "25631", "mediana": 12.5, "minimo": 10, "maximo": 30, "orgaos": 3, "registros": 4},
    {"codigo_item": "11111", "mediana": 5, "minimo": 5, "maximo": 5, "orgaos": 1, "registros": 1},
    {"codigo_item": " ", "mediana": 5, "minimo": 5, "maximo": 5, "orgaos": 1, "registros": 1}
  ]}');
  IF v_n <> 2 THEN RAISE EXCEPTION 'FALHA: gravou % preços, esperava 2', v_n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_precos_classes WHERE ano_pca = 2099 AND classificacao = 'MATERIAL' AND codigo_classe = 7510 AND registros = 9 AND NOT completo) THEN
    RAISE EXCEPTION 'FALHA: não marcou a classe lida';
  END IF;
  -- Lida agora: sai da fila.
  IF EXISTS (SELECT 1 FROM public.classes_para_precos_pca(ARRAY[2099], ARRAY['999347']) WHERE codigo_classe = 7510) THEN RAISE EXCEPTION 'FALHA: classe lida continua na fila'; END IF;
  -- Lida há 8 dias, volta (as mais antigas primeiro, depois das nunca lidas).
  UPDATE public.pca_precos_classes SET lido_em = NOW() - INTERVAL '8 days' WHERE ano_pca = 2099 AND codigo_classe = 7510;
  IF (SELECT string_agg(codigo_classe::TEXT, ',') FROM public.classes_para_precos_pca(ARRAY[2099], ARRAY['999347'])) IS DISTINCT FROM '123,7510' THEN
    RAISE EXCEPTION 'FALHA: classe vencida não voltou, ou a ordem da fila está errada';
  END IF;

  -- Relida sem o 11111: troca os preços da classe.
  v_n := public.gravar_pca_precos('{"ano_pca": 2099, "classificacao": "MATERIAL", "codigo_classe": 7510, "precos": [
    {"codigo_item": "25631", "mediana": 14, "minimo": 10, "maximo": 30, "orgaos": 4, "registros": 5}]}');
  IF (SELECT string_agg(codigo_item || '=' || mediana::NUMERIC(10, 2) || '/' || orgaos, ',') FROM public.pca_precos_referencia WHERE ano_pca = 2099) IS DISTINCT FROM '25631=14.00/4' THEN
    RAISE EXCEPTION 'FALHA: não trocou os preços da classe';
  END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$
BEGIN
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000347');
  IF (SELECT count(*) FROM public.pca_precos_referencia WHERE ano_pca = 2099) <> 1 THEN RAISE EXCEPTION 'FALHA: a consulta não lê os preços'; END IF;
  BEGIN
    PERFORM public.gravar_pca_precos('{"ano_pca": 2099, "classificacao": "MATERIAL", "codigo_classe": 7510, "precos": []}');
    RAISE EXCEPTION 'FALHA: usuário logado gravou preços';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.classes_para_precos_pca(ARRAY[2099], ARRAY['999347']);
    RAISE EXCEPTION 'FALHA: usuário logado leu a fila';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.pca_precos_referencia (ano_pca, classificacao, codigo_item, codigo_classe, mediana, minimo, maximo, orgaos, registros)
    VALUES (2099, 'MATERIAL', 'x', 7510, 1, 1, 1, 1, 1);
    RAISE EXCEPTION 'FALHA: gravou direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;
