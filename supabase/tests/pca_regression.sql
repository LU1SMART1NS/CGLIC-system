-- ==============================================================================
-- REGRESSÃO — 20261210000333_pca_perfil_e_carga_do_csv.sql
-- Garante que:
--   1) só o gestor de PCA e o coordenador importam (pca.manage); a consulta só lê; o gestor de atas não lê;
--   2) a prévia (p_aplicar = false) não grava;
--   3) a identidade do item é ano do PCA + DFD + classificação + número (material e serviço podem ter o mesmo número;
--      o mesmo DFD em dois PCAs não se mistura);
--   4) a carga repetida não muda nada, e a carga seguinte registra incluído e excluído (com a linha inteira) e alterado
--      (antes e depois);
--   5) ninguém grava direto nas tabelas pca_*;
--   6) só o gestor de PCA e o coordenador ligam a área do PGC a uma unidade interna ativa, e a unidade ligada fica
--      "em uso".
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
INSERT INTO public.internal_departments (id, sigla, nome_completo, ativo) VALUES
  ('pca331', 'PCA331', 'Unidade de teste do PCA', TRUE), ('pca331x', 'PCA331X', 'Unidade desativada', FALSE);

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
  -- O excluído guarda a linha inteira (o que saiu do PCA).
  IF NOT EXISTS (SELECT 1 FROM public.pca_alteracoes
                  WHERE carga_id = (v_r->>'carga_id')::UUID AND tipo = 'EXCLUIDO' AND numero_dfd = '8/2098'
                    AND campos->>'area' = 'DIRETORIA Y' AND (campos->>'valor_total')::NUMERIC = 10) THEN
    RAISE EXCEPTION 'FALHA: o item excluído não guardou a linha inteira';
  END IF;

  -- 3b) O mesmo DFD (7/2098) num PCA de outro ano (2098): a carga de 2098 não mexe nos itens de 2099.
  v_r := public.importar_carga_pca(jsonb_build_object(
    'ano_pca', 2098, 'uasg', '999331', 'arquivo', 'teste-2098.csv', 'contratacoes', '[]'::JSONB,
    'itens', '[{"numero_dfd": "7/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X",
                "nivel": "PDM", "codigo_pdm": "100", "quantidade": 1, "valor_total": 900}]'::JSONB), TRUE);
  IF (v_r->>'incluidos')::INT <> 1 OR (v_r->>'excluidos')::INT <> 0 THEN
    RAISE EXCEPTION 'FALHA: a carga de 2098 deveria só incluir 1 item: %', v_r;
  END IF;
  SELECT count(*) INTO v_n FROM public.pca_itens WHERE uasg = '999331' AND ano_pca = 2099;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FALHA: a carga de 2098 mexeu no PCA 2099 (% itens)', v_n; END IF;
  SELECT count(*) INTO v_n FROM public.v_pca_dfds WHERE uasg = '999331' AND numero_dfd = '7/2098';
  IF v_n <> 2 THEN RAISE EXCEPTION 'FALHA: o DFD 7/2098 deveria aparecer nos 2 PCAs, aparece em %', v_n; END IF;

  -- 6) De-para da área: gestor de PCA liga, a consulta não; unidade desativada é recusada; a unidade fica em uso.
  PERFORM public.definir_area_pca('DIRETORIA X', 'PCA331');
  IF (SELECT sigla_area FROM public.v_pca_dfds WHERE uasg = '999331' AND numero_dfd = '7/2098' AND ano_pca = 2099) IS DISTINCT FROM 'PCA331' THEN
    RAISE EXCEPTION 'FALHA: a área do DFD 7/2098 não ficou ligada à unidade';
  END IF;
  IF (SELECT count(*) FROM public.v_pca_areas WHERE sigla IS NULL AND area_pgc = 'DIRETORIA Y') <> 1 THEN
    RAISE EXCEPTION 'FALHA: a DIRETORIA Y deveria aparecer sem unidade';
  END IF;
  BEGIN
    PERFORM public.definir_area_pca('DIRETORIA Y', 'PCA331X');
    RAISE EXCEPTION 'FALHA: ligou a área a uma unidade desativada';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM public.unidades_internas_em_uso() WHERE sigla = 'PCA331' AND em_uso) THEN
    RAISE EXCEPTION 'FALHA: a unidade ligada a uma área do PCA deveria estar em uso';
  END IF;
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000331');
  BEGIN
    PERFORM public.definir_area_pca('DIRETORIA Y', 'PCA331');
    RAISE EXCEPTION 'FALHA: a consulta ligou área a unidade';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000331');
  PERFORM public.definir_area_pca('DIRETORIA X', NULL);
  IF EXISTS (SELECT 1 FROM public.v_pca_areas WHERE area_pgc = 'DIRETORIA X' AND sigla IS NOT NULL) THEN
    RAISE EXCEPTION 'FALHA: desfazer a ligação não tirou a unidade';
  END IF;

  -- 1b) Consulta lê; gestor de atas não.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000331');
  SELECT count(*) INTO v_n FROM public.v_pca_itens WHERE uasg = '999331';
  IF v_n <> 4 THEN RAISE EXCEPTION 'FALHA: a consulta deveria ler 4 itens (3 do PCA 2099 e 1 do 2098), leu %', v_n; END IF;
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

  RAISE NOTICE 'OK: PCA (migration 333) — permissões, prévia, identidade do item, histórico das cargas e áreas';
END $$;

ROLLBACK;
