-- ==============================================================================
-- REGRESSÃO — 20261214000346_pca_compras_da_uasg.sql
-- Garante que:
--   1) só o servidor (service_role) grava as compras; ninguém grava direto nas tabelas; a consulta lê e não liga;
--   2) gravar_pca_compras valida o payload, conta as novas, atualiza sem duplicar e guarda a marca de excluída;
--   3) ligar_compra_pca exige pca.manage, compra existente e contratação carregada; fora do PCA exige justificativa de
--      5 a 1.000 caracteres e não aceita contratação; ligar de novo atualiza; sem número e sem "fora" desfaz.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_compras_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000346', 'pca.compras@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000346', 'consulta.compras@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000346', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000346', 'leitor');

CREATE TEMP TABLE pca_teste_346 ON COMMIT DROP AS
SELECT '{
  "ano_pca": 2099, "uasg": "999346", "arquivo": "teste.csv",
  "contratacoes": [
    {"numero": "1/2099", "titulo": "Canetas", "categoria": "BENS", "situacao_execucao": "Preparação", "inicio": "2099-07-01", "conclusao": "2099-12-31"}
  ],
  "itens": [
    {"numero_dfd": "1/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_item": "25631", "quantidade": 1, "valor_total": 1000, "numero_contratacao": "1/2099"}
  ]
}'::JSONB AS c;
GRANT SELECT ON pca_teste_346 TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;

-- 2) O servidor grava (service_role).
SET LOCAL ROLE service_role;
DO $$
DECLARE
  v_r JSONB;
  v_c RECORD;
BEGIN
  BEGIN
    PERFORM public.gravar_pca_compras('{"uasg": "abc", "ano": 2099, "compras": []}');
    RAISE EXCEPTION 'FALHA: aceitou UASG inválida';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_pca_compras('{"uasg": "999346", "ano": 1999, "compras": []}');
    RAISE EXCEPTION 'FALHA: aceitou ano inválido';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.gravar_pca_compras('{"uasg": "999346", "ano": 2099, "compras": {}}');
    RAISE EXCEPTION 'FALHA: aceitou compras que não é lista';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  v_r := public.gravar_pca_compras('{"uasg": "999346", "ano": 2099, "compras": [
    {"id_compra": "99934605000012099", "numero_compra": "90012", "ano_compra": 2099, "modalidade_codigo": 5, "modalidade": "Pregão - Eletrônico",
     "processo": "08020.000001/2099-01", "objeto": "Canetas", "srp": true, "valor_estimado": 1000.456, "existe_resultado": false,
     "situacao": "Divulgada no PNCP", "publicada_em": "2099-05-10", "excluida": false},
    {"id_compra": "99934606000052099", "numero_compra": "5", "ano_compra": 2099, "modalidade_codigo": 6, "modalidade": "Dispensa",
     "amparo_legal": "Lei 14.133/2021, Art. 75, VIII", "objeto": "Passagens", "valor_estimado": 300, "existe_resultado": true, "publicada_em": "2099-06-01"},
    {"id_compra": "99934606000052099", "numero_compra": "5", "modalidade": "Dispensa"},
    {"id_compra": "  ", "objeto": "sem id"}
  ]}');
  IF v_r <> '{"compras": 2, "novas": 2}'::JSONB THEN RAISE EXCEPTION 'FALHA: 1ª gravação devolveu %', v_r; END IF;
  SELECT * INTO v_c FROM public.pca_compras WHERE id_compra = '99934605000012099';
  IF v_c.valor_estimado <> 1000.46 OR v_c.uasg <> '999346' OR v_c.ano <> 2099 OR v_c.publicada_em <> DATE '2099-05-10' OR v_c.excluida THEN
    RAISE EXCEPTION 'FALHA: compra gravada errado: %', row_to_json(v_c);
  END IF;

  -- De novo, com a primeira com resultado e a segunda excluída: atualiza, sem duplicar, 0 novas.
  v_r := public.gravar_pca_compras('{"uasg": "999346", "ano": 2099, "compras": [
    {"id_compra": "99934605000012099", "numero_compra": "90012", "modalidade": "Pregão - Eletrônico", "existe_resultado": true, "valor_homologado": 900},
    {"id_compra": "99934606000052099", "numero_compra": "5", "modalidade": "Dispensa", "excluida": true}
  ]}');
  IF v_r <> '{"compras": 2, "novas": 0}'::JSONB THEN RAISE EXCEPTION 'FALHA: 2ª gravação devolveu %', v_r; END IF;
  IF (SELECT count(*) FROM public.pca_compras WHERE uasg = '999346') <> 2 THEN RAISE EXCEPTION 'FALHA: duplicou compras'; END IF;
  IF NOT (SELECT existe_resultado AND valor_homologado = 900 FROM public.pca_compras WHERE id_compra = '99934605000012099') THEN
    RAISE EXCEPTION 'FALHA: não atualizou o resultado';
  END IF;
  IF NOT (SELECT excluida FROM public.pca_compras WHERE id_compra = '99934606000052099') THEN RAISE EXCEPTION 'FALHA: não marcou a excluída'; END IF;
END $$;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_l RECORD;
BEGIN
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000346');
  PERFORM public.importar_carga_pca((SELECT c FROM pca_teste_346), TRUE);

  -- 1) Ninguém grava compras pelo navegador; a consulta lê e não liga.
  BEGIN
    PERFORM public.gravar_pca_compras('{"uasg": "999346", "ano": 2099, "compras": []}');
    RAISE EXCEPTION 'FALHA: usuário logado gravou compras';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.pca_compra_vinculos (id_compra, fora_do_pca, justificativa) VALUES ('99934605000012099', TRUE, 'direto na tabela');
    RAISE EXCEPTION 'FALHA: gravou direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000346');
  IF (SELECT count(*) FROM public.pca_compras WHERE uasg = '999346') <> 2 THEN RAISE EXCEPTION 'FALHA: a consulta não lê as compras'; END IF;
  BEGIN
    PERFORM public.ligar_compra_pca('99934605000012099', '999346', '1/2099', FALSE, NULL);
    RAISE EXCEPTION 'FALHA: a consulta ligou a compra';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.pedir_leitura_pca_compras();
    RAISE EXCEPTION 'FALHA: a consulta pediu a leitura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 3) Validações da gestora.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000346');
  BEGIN
    PERFORM public.ligar_compra_pca('nao-existe', '999346', '1/2099', FALSE, NULL);
    RAISE EXCEPTION 'FALHA: ligou compra inexistente';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.ligar_compra_pca('99934605000012099', '999346', '9/2099', FALSE, NULL);
    RAISE EXCEPTION 'FALHA: ligou a contratação que não está no PCA';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.ligar_compra_pca('99934605000012099', NULL, NULL, TRUE, 'abc');
    RAISE EXCEPTION 'FALHA: aceitou justificativa curta';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.ligar_compra_pca('99934605000012099', NULL, NULL, TRUE, repeat('x', 1001));
    RAISE EXCEPTION 'FALHA: aceitou justificativa longa';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.ligar_compra_pca('99934605000012099', '999346', '1/2099', TRUE, 'Emergência');
    RAISE EXCEPTION 'FALHA: aceitou fora do PCA com contratação';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Liga, troca para fora do PCA (a UASG some), e desfaz.
  PERFORM public.ligar_compra_pca('99934605000012099', '999346', '1/2099', FALSE, '  ');
  SELECT * INTO v_l FROM public.pca_compra_vinculos WHERE id_compra = '99934605000012099';
  IF v_l.numero_contratacao <> '1/2099' OR v_l.uasg_pca <> '999346' OR v_l.fora_do_pca OR v_l.justificativa IS NOT NULL OR v_l.definido_por_nome IS NULL THEN
    RAISE EXCEPTION 'FALHA: ligação gravada errado: %', row_to_json(v_l);
  END IF;
  PERFORM public.ligar_compra_pca('99934605000012099', '999346', NULL, TRUE, '  Emergência do art. 75, VIII  ');
  SELECT * INTO v_l FROM public.pca_compra_vinculos WHERE id_compra = '99934605000012099';
  IF NOT v_l.fora_do_pca OR v_l.numero_contratacao IS NOT NULL OR v_l.uasg_pca IS NOT NULL OR v_l.justificativa <> 'Emergência do art. 75, VIII' THEN
    RAISE EXCEPTION 'FALHA: fora do PCA gravado errado: %', row_to_json(v_l);
  END IF;
  IF (SELECT count(*) FROM public.pca_compra_vinculos WHERE id_compra = '99934605000012099') <> 1 THEN RAISE EXCEPTION 'FALHA: duplicou a ligação'; END IF;
  PERFORM public.ligar_compra_pca('99934605000012099', '999346', NULL, FALSE, NULL);
  IF EXISTS (SELECT 1 FROM public.pca_compra_vinculos WHERE id_compra = '99934605000012099') THEN RAISE EXCEPTION 'FALHA: não desfez a ligação'; END IF;
END $$;

ROLLBACK;
