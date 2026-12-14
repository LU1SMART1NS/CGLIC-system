-- ==============================================================================
-- REGRESSÃO — 20261214000340_pca_planejamento_das_contratacoes.sql
-- Garante que:
--   1) só o gestor de PCA e o coordenador gravam o planejamento (pca.manage); a consulta só lê;
--   2) a gravação valida a contratação (num PCA carregado da UASG), a complexidade, o prazo e a observação, e um erro
--      no lote não grava nada;
--   3) grava em lote e apaga com os três campos vazios;
--   4) uma carga nova do PCA não apaga o planejamento gravado.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_planejamento_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000340', 'pca.plan@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000340', 'consulta.plan@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000340', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000340', 'leitor');

CREATE TEMP TABLE pca_teste_340 ON COMMIT DROP AS
SELECT '{
  "ano_pca": 2099, "uasg": "999340", "arquivo": "teste.csv",
  "contratacoes": [
    {"numero": "1/2099", "titulo": "Canetas", "categoria": "BENS", "inicio": "2099-07-01", "conclusao": "2099-12-31"},
    {"numero": "2/2099", "titulo": "Obra", "categoria": "OBRAS_SERV_ESP_ENGENHARIA", "inicio": "2099-03-01", "conclusao": "2099-11-30"}
  ],
  "itens": [
    {"numero_dfd": "1/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_item": "25631", "quantidade": 1, "valor_total": 1000, "numero_contratacao": "1/2099"},
    {"numero_dfd": "2/2098", "classificacao": "SERVICO", "numero_item": 1, "area": "DIRETORIA Y", "nivel": "ITEM",
     "codigo_item": "999", "quantidade": 1, "valor_total": 900000, "numero_contratacao": "2/2099"}
  ]
}'::JSONB AS c;
GRANT SELECT ON pca_teste_340 TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_n INTEGER;
  v_s TEXT;
BEGIN
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000340');
  PERFORM public.importar_carga_pca((SELECT c FROM pca_teste_340), TRUE);

  -- 1) Consulta não grava, mas lê.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000340');
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', '[{"numero": "1/2099", "complexidade": "MEDIA"}]');
    RAISE EXCEPTION 'FALHA: a consulta gravou planejamento';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.pca_contratacao_planejamento (uasg, numero, complexidade) VALUES ('999340', '1/2099', 'ALTA');
    RAISE EXCEPTION 'FALHA: a consulta gravou direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 2) Validações; erro no lote não grava nada.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000340');
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', '[]');
    RAISE EXCEPTION 'FALHA: aceitou lote vazio';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', '[{"numero": "1/2099", "complexidade": "MEDIA"}, {"numero": "9/2099", "complexidade": "ALTA"}]');
    RAISE EXCEPTION 'FALHA: aceitou contratação fora do PCA';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.pca_contratacao_planejamento WHERE uasg = '999340') THEN
    RAISE EXCEPTION 'FALHA: o lote com erro gravou parte';
  END IF;
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', '[{"numero": "1/2099", "complexidade": "ENORME"}]');
    RAISE EXCEPTION 'FALHA: aceitou complexidade inválida';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', '[{"numero": "1/2099", "prazo_etp_tr": "31/02/2099"}]');
    RAISE EXCEPTION 'FALHA: aceitou prazo inválido';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', jsonb_build_array(jsonb_build_object('numero', '1/2099', 'observacao', repeat('x', 1001))));
    RAISE EXCEPTION 'FALHA: aceitou observação longa';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- 3) Grava em lote (complexidade em minúsculas é aceita).
  v_n := public.gravar_planejamento_pca('999340',
    '[{"numero": "1/2099", "complexidade": "media", "prazo_etp_tr": "2099-07-01"},
      {"numero": "2/2099", "complexidade": "ALTA", "prazo_etp_tr": "2099-03-01", "observacao": "Obra no 1º semestre"}]');
  IF v_n <> 2 THEN RAISE EXCEPTION 'FALHA: gravou % em vez de 2', v_n; END IF;
  SELECT string_agg(numero || ':' || complexidade || ':' || prazo_etp_tr::TEXT, ',' ORDER BY numero)
    INTO v_s FROM public.pca_contratacao_planejamento WHERE uasg = '999340';
  IF v_s IS DISTINCT FROM '1/2099:MEDIA:2099-07-01,2/2099:ALTA:2099-03-01' THEN RAISE EXCEPTION 'FALHA: gravado errado: %', v_s; END IF;

  -- 4) Carga nova (sem a contratação 2/2099 e sem o item dela) não apaga o planejamento.
  PERFORM public.importar_carga_pca(
    jsonb_set(jsonb_set((SELECT c FROM pca_teste_340), '{contratacoes}', (SELECT c->'contratacoes' FROM pca_teste_340) - 1),
              '{itens}', (SELECT c->'itens' FROM pca_teste_340) - 1), TRUE);
  IF EXISTS (SELECT 1 FROM public.pca_contratacoes WHERE uasg = '999340' AND numero = '2/2099') THEN
    RAISE EXCEPTION 'FALHA: a carga não tirou a contratação 2/2099 (o teste não prova o que diz)';
  END IF;
  SELECT count(*) INTO v_n FROM public.pca_contratacao_planejamento WHERE uasg = '999340';
  IF v_n <> 2 THEN RAISE EXCEPTION 'FALHA: a carga apagou planejamento (sobraram %)', v_n; END IF;
  -- A contratação que saiu do PCA não aceita mais gravação.
  BEGIN
    PERFORM public.gravar_planejamento_pca('999340', '[{"numero": "2/2099", "complexidade": "BAIXA"}]');
    RAISE EXCEPTION 'FALHA: gravou contratação que saiu do PCA';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- 3) Os três campos vazios apagam.
  PERFORM public.gravar_planejamento_pca('999340', '[{"numero": "1/2099", "complexidade": null, "prazo_etp_tr": "", "observacao": "  "}]');
  IF EXISTS (SELECT 1 FROM public.pca_contratacao_planejamento WHERE uasg = '999340' AND numero = '1/2099') THEN
    RAISE EXCEPTION 'FALHA: campos vazios não apagaram';
  END IF;

  RAISE NOTICE 'pca_planejamento_regression: OK';
END $$;

ROLLBACK;
