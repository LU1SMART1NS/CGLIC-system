-- ==============================================================================
-- REGRESSÃO — 20261210000331_pca_perfil_e_carga_do_csv.sql
-- Garante que:
--   1) só o gestor de PCA e o coordenador importam (pca.manage); a consulta só lê; o gestor de atas não lê;
--   2) a prévia (p_aplicar = false) não grava;
--   3) a identidade do item é DFD + classificação + número (material e serviço podem ter o mesmo número);
--   4) a carga repetida não muda nada, e a carga seguinte registra incluído, alterado (antes e depois) e excluído;
--   5) ninguém grava direto nas tabelas pca_*.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000331', 'pca.teste@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000331', 'consulta.teste@exemplo.gov.br', '{"nome":"Consulta teste"}'),
  ('c0000000-0000-0000-0000-000000000331', 'gestor.teste@exemplo.gov.br', '{"nome":"Gestor teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000331', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000331', 'leitor'),
  ('c0000000-0000-0000-0000-000000000331', 'gestor');

CREATE TEMP TABLE pca_teste_carga ON COMMIT DROP AS
SELECT '{
  "ano_pca": 2099, "uasg": "999331", "arquivo": "teste.csv",
  "contratacoes": [
    {"numero": "1/2099", "titulo": "Contratação A", "status": "Aprovada"},
    {"numero": "2/2099", "titulo": "Contratação B", "status": "Aprovada"}
  ],
  "itens": [
    {"numero_dfd": "7/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "PDM",
     "codigo_pdm": "100", "quantidade": 1, "valor_total": 1000, "numero_contratacao": "1/2099"},
    {"numero_dfd": "7/2098", "classificacao": "SERVICO", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_item": "25631", "quantidade": 2, "valor_total": 50, "numero_contratacao": "2/2099"},
    {"numero_dfd": "8/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA Y", "nivel": "CLASSE",
     "quantidade": 1, "valor_total": 10}
  ]
}'::JSONB AS c;
GRANT SELECT ON pca_teste_carga TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_carga JSONB := (SELECT c FROM pca_teste_carga);
  v_r JSONB;
  v_n INTEGER;
BEGIN
  -- 1) Consulta não importa.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000331');
  BEGIN
    PERFORM public.importar_carga_pca(v_carga, FALSE);
    RAISE EXCEPTION 'FALHA: a consulta importou o PCA';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 2) Prévia não grava.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000331');
  v_r := public.importar_carga_pca(v_carga, FALSE);
  IF (v_r->>'incluidos')::INT <> 3 OR (v_r->>'primeira_carga')::BOOLEAN IS NOT TRUE OR v_r->>'carga_id' IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: prévia errada: %', v_r;
  END IF;
  SELECT count(*) INTO v_n FROM public.pca_itens WHERE uasg = '999331';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: a prévia gravou % itens', v_n; END IF;

  -- 3) Grava: material e serviço com o mesmo número no mesmo DFD.
  v_r := public.importar_carga_pca(v_carga, TRUE);
  SELECT count(*) INTO v_n FROM public.v_pca_itens WHERE uasg = '999331' AND numero_dfd = '7/2098' AND numero_item = 1;
  IF v_n <> 2 THEN RAISE EXCEPTION 'FALHA: o DFD 7/2098 deveria ter 2 itens de número 1, tem %', v_n; END IF;
  SELECT contratacoes INTO v_n FROM public.v_pca_dfds WHERE uasg = '999331' AND numero_dfd = '7/2098';
  IF v_n <> 2 THEN RAISE EXCEPTION 'FALHA: o DFD 7/2098 deveria estar em 2 contratações, está em %', v_n; END IF;

  -- 4a) Repetida: nada muda.
  v_r := public.importar_carga_pca(v_carga, TRUE);
  IF (v_r->>'incluidos')::INT + (v_r->>'alterados')::INT + (v_r->>'excluidos')::INT <> 0 THEN
    RAISE EXCEPTION 'FALHA: a carga repetida mudou algo: %', v_r;
  END IF;

  -- 4b) Seguinte: item 1 de material detalhado, DFD 8/2098 sai, DFD 9/2098 entra.
  v_carga := jsonb_set(v_carga, '{itens}', '[
    {"numero_dfd": "7/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_pdm": "100", "codigo_item": "388335", "quantidade": 10, "valor_total": 1000, "numero_contratacao": "1/2099"},
    {"numero_dfd": "7/2098", "classificacao": "SERVICO", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_item": "25631", "quantidade": 2, "valor_total": 50, "numero_contratacao": "2/2099"},
    {"numero_dfd": "9/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA Y", "nivel": "CLASSE",
     "quantidade": 1, "valor_total": 10}
  ]'::JSONB);
  v_r := public.importar_carga_pca(v_carga, TRUE);
  IF (v_r->>'incluidos')::INT <> 1 OR (v_r->>'alterados')::INT <> 1 OR (v_r->>'excluidos')::INT <> 1 THEN
    RAISE EXCEPTION 'FALHA: a carga seguinte deveria ter 1 incluído, 1 alterado e 1 excluído: %', v_r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pca_alteracoes
                  WHERE carga_id = (v_r->>'carga_id')::UUID AND tipo = 'ALTERADO'
                    AND campos->'nivel' = '{"antes": "PDM", "depois": "ITEM"}'::JSONB) THEN
    RAISE EXCEPTION 'FALHA: a alteração do nível (PDM → ITEM) não foi registrada';
  END IF;

  -- 1b) Consulta lê; gestor de atas não.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000331');
  SELECT count(*) INTO v_n FROM public.v_pca_itens WHERE uasg = '999331';
  IF v_n <> 3 THEN RAISE EXCEPTION 'FALHA: a consulta deveria ler 3 itens, leu %', v_n; END IF;
  PERFORM pg_temp.como('c0000000-0000-0000-0000-000000000331');
  SELECT count(*) INTO v_n FROM public.v_pca_itens WHERE uasg = '999331';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: o gestor de atas leu % itens do PCA', v_n; END IF;

  -- 5) Escrita direta negada, até para o gestor de PCA.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000331');
  BEGIN
    DELETE FROM public.pca_itens WHERE uasg = '999331';
    RAISE EXCEPTION 'FALHA: o gestor de PCA apagou itens direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RAISE NOTICE 'OK: PCA (migration 331) — permissões, prévia, identidade do item e histórico das cargas';
END $$;

ROLLBACK;
