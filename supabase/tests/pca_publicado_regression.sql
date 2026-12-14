-- ==============================================================================
-- REGRESSÃO — 20261214000341_pca_publicado.sql
-- Garante que:
--   1) só o servidor (service_role) grava o PCA publicado; logado só lê, com pca.view;
--   2) a primeira leitura de um órgão, ano e UASG é a base: grava os itens e não registra alteração;
--   3) a leitura seguinte registra o item incluído e o alterado (com antes e depois), e não registra nada quando só
--      mudam casas decimais além da precisão da coluna;
--   4) o item que some ganha ausente_desde e volta sem registro com os mesmos dados; leitura vazia não marca ausência;
--   5) só pca.manage pede a leitura (pedir_leitura_pca_publicado).
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_publicado_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000341', 'pca.pub@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000341', 'consulta.pub@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000341', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000341', 'leitor');

CREATE OR REPLACE FUNCTION pg_temp.leitura(p_itens JSONB) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.gravar_pca_publicado(jsonb_build_object('orgao', '00000000000341', 'ano_pca', 2099, 'uasg', '999341', 'itens', p_itens));
$$;
CREATE OR REPLACE FUNCTION pg_temp.item(p_n INTEGER, p_contr TEXT, p_qtd NUMERIC, p_valor NUMERIC) RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_build_object('numero_item_pncp', p_n, 'numero_contratacao', p_contr, 'titulo_contratacao', 'Teste',
    'tipo_item', 'M', 'codigo_item', '304622', 'quantidade', p_qtd, 'valor_unitario', p_valor, 'valor_total', p_qtd * p_valor,
    'data_formalizacao', '2099-11-13', 'objeto_dfd', 'Aquisição de teste', 'atualizado_item_em', '2099-01-01T10:00:00-03:00');
$$;

-- 1) Logado não grava.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', 'a0000000-0000-0000-0000-000000000341', 'role', 'authenticated')::TEXT, TRUE);
DO $$
BEGIN
  BEGIN
    PERFORM pg_temp.leitura('[]'::JSONB);
    RAISE EXCEPTION 'FALHOU: authenticated gravou o PCA publicado';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.pca_publicado (orgao, ano_pca, uasg, numero_item_pncp, numero_contratacao) VALUES ('00000000000341', 2099, '999341', 1, '1/2099');
    RAISE EXCEPTION 'FALHOU: authenticated inseriu direto em pca_publicado';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- 2) a 4) Servidor.
SET LOCAL ROLE service_role;
DO $$
DECLARE
  r JSONB;
  v_n INTEGER;
  v_campos JSONB;
BEGIN
  -- Primeira leitura: base, sem alteração. Item 1 repetido no lote: fica a versão mais recente.
  r := pg_temp.leitura(jsonb_build_array(
    pg_temp.item(1, '1/2099', 10, 100),
    pg_temp.item(2, '1/2099', 5, 20),
    pg_temp.item(1, '1/2099', 10, 100) || '{"atualizado_item_em": "2098-01-01T10:00:00-03:00", "quantidade": 999}'::JSONB
  ));
  IF (r->>'itens')::INT <> 2 OR (r->>'incluidos')::INT <> 0 OR (r->>'alterados')::INT <> 0 THEN
    RAISE EXCEPTION 'FALHOU: primeira leitura %', r;
  END IF;
  IF (SELECT quantidade FROM public.pca_publicado WHERE uasg = '999341' AND numero_item_pncp = 1) <> 10 THEN
    RAISE EXCEPTION 'FALHOU: repetido no lote não ficou com a versão mais recente';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pca_publicado_alteracoes WHERE uasg = '999341') THEN
    RAISE EXCEPTION 'FALHOU: a primeira leitura registrou alteração';
  END IF;

  -- Mesma leitura, com decimais além da precisão: nada muda.
  r := pg_temp.leitura(jsonb_build_array(pg_temp.item(1, '1/2099', 10.000001, 100.00001) || '{"valor_total": 1000.00001}'::JSONB, pg_temp.item(2, '1/2099', 5, 20)));
  IF (r->>'alterados')::INT <> 0 OR (r->>'incluidos')::INT <> 0 THEN
    RAISE EXCEPTION 'FALHOU: casas decimais além da precisão viraram alteração %', r;
  END IF;

  -- Item 2 muda de quantidade e de contratação; item 3 entra; item 1 some.
  r := pg_temp.leitura(jsonb_build_array(pg_temp.item(2, '7/2099', 8, 20), pg_temp.item(3, '1/2099', 1, 50)));
  IF (r->>'incluidos')::INT <> 1 OR (r->>'alterados')::INT <> 1 OR (r->>'ausentes')::INT <> 1 THEN
    RAISE EXCEPTION 'FALHOU: segunda leitura %', r;
  END IF;
  SELECT campos INTO v_campos FROM public.pca_publicado_alteracoes WHERE uasg = '999341' AND tipo = 'ALTERADO';
  IF v_campos->'quantidade' <> '[5, 8]'::JSONB OR v_campos->'contratacao' <> '["1/2099", "7/2099"]'::JSONB
     OR v_campos ? 'valor_unitario' THEN
    RAISE EXCEPTION 'FALHOU: campos da alteração %', v_campos;
  END IF;
  IF (SELECT numero_contratacao FROM public.pca_publicado_alteracoes WHERE uasg = '999341' AND tipo = 'ALTERADO') <> '7/2099' THEN
    RAISE EXCEPTION 'FALHOU: a alteração não ficou na contratação nova';
  END IF;
  IF (SELECT ausente_desde FROM public.pca_publicado WHERE uasg = '999341' AND numero_item_pncp = 1) IS NULL THEN
    RAISE EXCEPTION 'FALHOU: item que sumiu sem ausente_desde';
  END IF;

  -- Leitura vazia: não marca ausência.
  r := pg_temp.leitura('[]'::JSONB);
  IF (r->>'ausentes')::INT <> 0 OR EXISTS (SELECT 1 FROM public.pca_publicado WHERE uasg = '999341' AND numero_item_pncp IN (2, 3) AND ausente_desde IS NOT NULL) THEN
    RAISE EXCEPTION 'FALHOU: leitura vazia marcou ausência %', r;
  END IF;

  -- Item 1 volta igual: sem registro, ausência limpa.
  SELECT count(*) INTO v_n FROM public.pca_publicado_alteracoes WHERE uasg = '999341';
  r := pg_temp.leitura(jsonb_build_array(pg_temp.item(1, '1/2099', 10, 100), pg_temp.item(2, '7/2099', 8, 20), pg_temp.item(3, '1/2099', 1, 50)));
  IF (SELECT count(*) FROM public.pca_publicado_alteracoes WHERE uasg = '999341') <> v_n THEN
    RAISE EXCEPTION 'FALHOU: item que voltou igual virou alteração';
  END IF;
  IF (SELECT ausente_desde FROM public.pca_publicado WHERE uasg = '999341' AND numero_item_pncp = 1) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHOU: item que voltou continuou ausente';
  END IF;

  -- Contratação inválida recusa o lote.
  BEGIN
    PERFORM pg_temp.leitura(jsonb_build_array(pg_temp.item(9, 'abc', 1, 1)));
    RAISE EXCEPTION 'FALHOU: aceitou contratação inválida';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF (SELECT itens FROM public.pca_publicado_leituras WHERE uasg = '999341') <> 3 THEN
    RAISE EXCEPTION 'FALHOU: leitura não registrada';
  END IF;
END $$;
RESET ROLE;

-- Leitura pelo logado: com pca.view vê; e 5) só pca.manage pede a leitura.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', 'b0000000-0000-0000-0000-000000000341', 'role', 'authenticated')::TEXT, TRUE);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.pca_publicado WHERE uasg = '999341') <> 3 THEN
    RAISE EXCEPTION 'FALHOU: consulta (pca.view) não lê o publicado';
  END IF;
  IF (SELECT count(*) FROM public.pca_publicado_alteracoes WHERE uasg = '999341') <> 2 THEN
    RAISE EXCEPTION 'FALHOU: consulta não lê as alterações';
  END IF;
  BEGIN
    PERFORM public.pedir_leitura_pca_publicado();
    RAISE EXCEPTION 'FALHOU: consulta pediu a leitura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claims', json_build_object('sub', 'a0000000-0000-0000-0000-000000000341', 'role', 'authenticated')::TEXT, TRUE);
DO $$
BEGIN
  PERFORM public.pedir_leitura_pca_publicado();
END $$;
RESET ROLE;

SELECT 'OK: pca_publicado_regression' AS resultado;
ROLLBACK;
