-- ==============================================================================
-- REGRESSÃO — 20261210000336_pca_triagem_e_devolucao.sql
-- Garante que:
--   1) só o gestor de PCA e o coordenador registram e desfazem devolução (pca.manage); a consulta só lê;
--   2) o registro valida DFD carregado, data não futura, prazo depois da devolução e despacho de 10 a 5.000 letras;
--   3) o reenvio é a primeira carga, depois do registro, que mudou item do DFD; devolução reenviada não se desfaz;
--   4) achado do PCA aceito com motivo: avisos_resolvidos tipo PCA, por pca.manage; a consulta não aceita;
--   5) v_pca_itens_com_ata acha a ata vigente com saldo pelo código (com o tipo certo) e pelo PDM, e não acha a
--      vencida, a cancelada nem a sem saldo.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pca_triagem_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000336', 'pca.teste@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('b0000000-0000-0000-0000-000000000336', 'consulta.teste@exemplo.gov.br', '{"nome":"Consulta teste"}');
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000336', 'gestor_pca'),
  ('b0000000-0000-0000-0000-000000000336', 'leitor');

-- Atas: código 25631 de serviço (vigente, com saldo), código 25631 de material (não deve casar com serviço),
-- PDM 100 (vigente, com saldo), PDM 100 vencida, PDM 100 cancelada, PDM 100 sem saldo.
INSERT INTO public.atas_registro_preco (id, numero_ata, codigo_uasg, data_vigencia_final, status_ata) VALUES
  (990336001, '00001/2099', '200330', DATE '2999-12-31', 'Vigente'),
  (990336002, '00002/2099', '200330', DATE '2000-01-01', 'Vigente'),
  (990336003, '00003/2099', '200330', DATE '2999-12-31', 'Cancelada');
INSERT INTO public.itens_ata (id, ata_id, numero_item, descricao_item, codigo_pdm, codigo_item, tipo_item) VALUES
  ('e0000000-0000-0000-0000-000000000001', 990336001, '1', 'Serviço com código', NULL, 25631, 'Serviço'),
  ('e0000000-0000-0000-0000-000000000002', 990336001, '2', 'Material com o mesmo número', NULL, 25631, 'Material'),
  ('e0000000-0000-0000-0000-000000000003', 990336001, '3', 'Material do PDM', 100, 111, 'Material'),
  ('e0000000-0000-0000-0000-000000000004', 990336002, '1', 'PDM em ata vencida', 100, 112, 'Material'),
  ('e0000000-0000-0000-0000-000000000005', 990336003, '1', 'PDM em ata cancelada', 100, 113, 'Material'),
  ('e0000000-0000-0000-0000-000000000006', 990336001, '4', 'PDM sem saldo', 100, 114, 'Material');
INSERT INTO public.v_arp_item_saldo_detalhado (item_ata_id, saldo_disponivel)
SELECT id, CASE WHEN numero_item = '4' THEN 0 ELSE 10 END FROM public.itens_ata WHERE ata_id IN (990336001, 990336002, 990336003);

CREATE TEMP TABLE pca_teste_336 ON COMMIT DROP AS
SELECT '{
  "ano_pca": 2099, "uasg": "999336", "arquivo": "teste.csv",
  "contratacoes": [],
  "itens": [
    {"numero_dfd": "7/2098", "classificacao": "MATERIAL", "numero_item": 1, "area": "DIRETORIA X", "nivel": "PDM",
     "codigo_pdm": "100", "quantidade": 1, "valor_total": 1000},
    {"numero_dfd": "7/2098", "classificacao": "SERVICO", "numero_item": 1, "area": "DIRETORIA X", "nivel": "ITEM",
     "codigo_item": "25631", "quantidade": 2, "valor_total": 50}
  ]
}'::JSONB AS c;
GRANT SELECT ON pca_teste_336 TO authenticated;

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;
CREATE TEMP TABLE pca_teste_336_ids (id UUID) ON COMMIT DROP;
GRANT ALL ON pca_teste_336_ids TO authenticated;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_id UUID;
  v_n INTEGER;
  v_s TEXT;
BEGIN
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000336');
  PERFORM public.importar_carga_pca((SELECT c FROM pca_teste_336), TRUE);

  -- 5) Q8 pelo código e pelo PDM.
  SELECT string_agg(comparado_por || ':' || classificacao || ':' || numero_item_ata, ',' ORDER BY comparado_por, numero_item_ata)
    INTO v_s FROM public.v_pca_itens_com_ata WHERE uasg = '999336';
  IF v_s IS DISTINCT FROM 'CODIGO:SERVICO:1,PDM:MATERIAL:3' THEN
    RAISE EXCEPTION 'FALHA: atas dos itens erradas: %', v_s;
  END IF;

  -- 1) Consulta não registra.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000336');
  BEGIN
    PERFORM public.registrar_devolucao_pca('999336', '7/2098', CURRENT_DATE, NULL, 'Despacho de teste longo', '[]');
    RAISE EXCEPTION 'FALHA: a consulta registrou devolução';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- 4) Consulta não aceita achado.
  BEGIN
    PERFORM public.resolver_aviso('PCA::999336::7/2098::Q2::MATERIAL-1::PDM-100', 'PCA', 'Motivo de teste aceito');
    RAISE EXCEPTION 'FALHA: a consulta aceitou achado';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 2) Validações.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000336');
  BEGIN
    PERFORM public.registrar_devolucao_pca('999336', '9/2098', CURRENT_DATE, NULL, 'Despacho de teste longo', '[]');
    RAISE EXCEPTION 'FALHA: registrou DFD que não está no PCA';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.registrar_devolucao_pca('999336', '7/2098', CURRENT_DATE + 2, NULL, 'Despacho de teste longo', '[]');
    RAISE EXCEPTION 'FALHA: registrou devolução no futuro';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.registrar_devolucao_pca('999336', '7/2098', CURRENT_DATE - 1, CURRENT_DATE - 2, 'Despacho de teste longo', '[]');
    RAISE EXCEPTION 'FALHA: aceitou prazo antes da devolução';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  BEGIN
    PERFORM public.registrar_devolucao_pca('999336', '7/2098', CURRENT_DATE - 1, NULL, 'curto', '[]');
    RAISE EXCEPTION 'FALHA: aceitou despacho curto';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Registra, desfaz (ainda sem reenvio) e registra de novo.
  v_id := public.registrar_devolucao_pca('999336', '7/2098', CURRENT_DATE - 1, CURRENT_DATE + 10,
    'Devolvo o DFD 7/2098 para ajustes.', '["PCA::999336::7/2098::Q2::MATERIAL-1::PDM-100"]');
  PERFORM public.desfazer_devolucao_pca(v_id);
  SELECT count(*) INTO v_n FROM public.v_pca_devolucoes WHERE uasg = '999336';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: desfazer não apagou'; END IF;
  v_id := public.registrar_devolucao_pca('999336', '7/2098', CURRENT_DATE - 1, CURRENT_DATE + 10,
    'Devolvo o DFD 7/2098 para ajustes.', '["PCA::999336::7/2098::Q2::MATERIAL-1::PDM-100"]');
  INSERT INTO pca_teste_336_ids VALUES (v_id);
  IF (SELECT reenviado_em FROM public.v_pca_devolucoes WHERE id = v_id) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: reenvio sem carga nova';
  END IF;

  -- Ninguém grava direto.
  BEGIN
    DELETE FROM public.pca_devolucoes WHERE id = v_id;
    RAISE EXCEPTION 'FALHA: apagou direto na tabela';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- 4) Gestor de PCA aceita e reexibe achado.
  PERFORM public.resolver_aviso('PCA::999336::7/2098::Q2::MATERIAL-1::PDM-100', 'PCA', 'Motivo de teste aceito');
  SELECT count(*) INTO v_n FROM public.avisos_resolvidos WHERE tipo = 'PCA';
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: achado não ficou aceito'; END IF;
  PERFORM public.reexibir_aviso('PCA::999336::7/2098::Q2::MATERIAL-1::PDM-100');
  SELECT count(*) INTO v_n FROM public.avisos_resolvidos WHERE tipo = 'PCA';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: achado não foi reexibido'; END IF;
END $$;

-- O registro foi feito antes da carga seguinte (na mesma transação NOW() não anda).
RESET ROLE;
UPDATE public.pca_devolucoes SET registrado_em = registrado_em - INTERVAL '1 hour' WHERE uasg = '999336';
UPDATE public.pca_cargas SET importado_em = importado_em - INTERVAL '2 hours' WHERE uasg = '999336';
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_id UUID := (SELECT id FROM pca_teste_336_ids);
  v_carga JSONB := (SELECT c FROM pca_teste_336);
BEGIN
  -- 3) Carga seguinte muda o item de PDM para o item: é o reenvio.
  PERFORM pg_temp.como('a0000000-0000-0000-0000-000000000336');
  v_carga := jsonb_set(v_carga, '{itens,0}', (v_carga->'itens'->0) || '{"nivel": "ITEM", "codigo_item": "111"}');
  PERFORM public.importar_carga_pca(v_carga, TRUE);
  IF (SELECT reenviado_em FROM public.v_pca_devolucoes WHERE id = v_id) IS NULL THEN
    RAISE EXCEPTION 'FALHA: o reenvio não foi reconhecido';
  END IF;
  BEGIN
    PERFORM public.desfazer_devolucao_pca(v_id);
    RAISE EXCEPTION 'FALHA: desfez devolução já reenviada';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- A consulta lê as devoluções.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000336');
  IF (SELECT count(*) FROM public.v_pca_devolucoes WHERE uasg = '999336') <> 1 THEN
    RAISE EXCEPTION 'FALHA: a consulta não lê as devoluções';
  END IF;
  RAISE NOTICE 'OK: regressão da migration 336 passou';
END $$;

ROLLBACK;
