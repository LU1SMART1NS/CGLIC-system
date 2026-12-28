-- ==============================================================================
-- REGRESSÃO — 20261228000360_licitacao_etapas_modelos_epcs.sql
-- Garante que:
--   1) só o coordenador lê e grava (o módulo abre para a equipe na entrega 3), e ninguém grava direto nas tabelas;
--   2) o modelo não perde a atividade que conclui uma etapa, nem aceita dias inválidos ou atividade de outro tipo;
--   3) a etapa tem uma atividade só; a que encerra a licitação não muda nem sai; atividade nova entra na ordem e nos
--      modelos certos;
--   4) a EPC exige um agente de contratação, um integrante técnico e um administrativo, pessoas diferentes e usuários
--      ativos; pode nascer sem portaria; a portaria nova registra quem saiu e quem entrou.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/licitacao_etapas_modelos_epcs_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000360', 'coord.teste@exemplo.gov.br', '{"nome":"Coordenador teste"}'),
  ('b0000000-0000-0000-0000-000000000360', 'agente.teste@exemplo.gov.br', '{"nome":"Agente teste"}'),
  ('c0000000-0000-0000-0000-000000000360', 'tecnico.teste@exemplo.gov.br', '{"nome":"Técnico teste"}'),
  ('d0000000-0000-0000-0000-000000000360', 'admin.teste@exemplo.gov.br', '{"nome":"Administrativo teste"}'),
  ('e0000000-0000-0000-0000-000000000360', 'novo.teste@exemplo.gov.br', '{"nome":"Novo teste"}'),
  ('f0000000-0000-0000-0000-000000000360', 'inativo.teste@exemplo.gov.br', '{"nome":"Inativo teste"}');
UPDATE auth.users SET banned_until = NOW() + INTERVAL '10 years' WHERE id = 'f0000000-0000-0000-0000-000000000360';
INSERT INTO public.user_roles (user_id, role_id) VALUES
  ('a0000000-0000-0000-0000-000000000360', 'admin'),
  ('b0000000-0000-0000-0000-000000000360', 'gestor'),
  ('c0000000-0000-0000-0000-000000000360', 'gestor'),
  ('d0000000-0000-0000-0000-000000000360', 'leitor'),
  ('e0000000-0000-0000-0000-000000000360', 'gestor'),
  ('f0000000-0000-0000-0000-000000000360', 'gestor');

CREATE OR REPLACE FUNCTION pg_temp.como(p_usuario UUID) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::TEXT, TRUE);
$$;
-- Roda o comando e exige que ele falhe com o código esperado.
CREATE OR REPLACE FUNCTION pg_temp.recusa(p_sql TEXT, p_codigo TEXT, p_caso TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN others THEN
    IF SQLSTATE = p_codigo THEN RETURN; END IF;
    RAISE EXCEPTION 'FALHA: % deu % (%), esperado %', p_caso, SQLSTATE, SQLERRM, p_codigo;
  END;
  RAISE EXCEPTION 'FALHA: % foi aceito', p_caso;
END;
$$;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_n INTEGER;
  v_id UUID;
  v_epc UUID;
  v_dias JSONB;
  v_txt TEXT;
  v_a CONSTANT TEXT := 'a0000000-0000-0000-0000-000000000360';
  v_eq CONSTANT TEXT := '[{"user_id":"b0000000-0000-0000-0000-000000000360","papel":"LIDER"},'
    '{"user_id":"c0000000-0000-0000-0000-000000000360","papel":"TECNICO"},{"user_id":"d0000000-0000-0000-0000-000000000360","papel":"ADMIN"}]';
BEGIN
  -- 1) Quem não é coordenador não lê nem grava.
  PERFORM pg_temp.como('b0000000-0000-0000-0000-000000000360');
  SELECT count(*) INTO v_n FROM public.licitacao_etapas;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: o gestor leu % etapas', v_n; END IF;
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(NULL, NULL, %L)', v_eq), '42501', 'EPC cadastrada por gestor');
  PERFORM pg_temp.recusa('SELECT public.salvar_modelo_licitacao(''simples'', ''{}'')', '42501', 'modelo salvo por gestor');
  PERFORM pg_temp.recusa('SELECT public.salvar_etapa_licitacao(NULL, ''X'', ''etp'')', '42501', 'etapa salva por gestor');
  PERFORM pg_temp.recusa('SELECT public.retirar_etapa_licitacao(gen_random_uuid())', '42501', 'etapa retirada por gestor');
  PERFORM pg_temp.recusa('SELECT public.excluir_epc_licitacao(gen_random_uuid())', '42501', 'EPC excluída por gestor');

  PERFORM pg_temp.como(v_a::UUID);
  PERFORM pg_temp.recusa('INSERT INTO public.licitacao_etapas (nome, atividade_id) VALUES (''X'', ''etp'')', '42501', 'gravação direta');
  PERFORM pg_temp.recusa('DELETE FROM public.licitacao_epcs WHERE TRUE', '42501', 'exclusão direta');

  -- Dados de partida: 18 atividades, 4 modelos, 16 etapas; toda etapa conclui atividade de algum modelo; um final por modelo.
  IF (SELECT count(*) FROM public.licitacao_atividades) < 18 OR (SELECT count(*) FROM public.licitacao_etapas) < 16 THEN
    RAISE EXCEPTION 'FALHA: faltam atividades ou etapas de partida';
  END IF;
  IF EXISTS (SELECT 1 FROM public.licitacao_modelos m WHERE (SELECT count(*) FROM public.licitacao_modelo_atividades x
       JOIN public.licitacao_atividades a ON a.id = x.atividade_id WHERE x.modelo_id = m.id AND a.final) <> 1) THEN
    RAISE EXCEPTION 'FALHA: modelo sem a atividade que encerra a licitação';
  END IF;

  -- 2) Modelo.
  SELECT jsonb_object_agg(atividade_id, dias) INTO v_dias FROM public.licitacao_modelo_atividades WHERE modelo_id = 'simples';
  PERFORM pg_temp.recusa(format('SELECT public.salvar_modelo_licitacao(''simples'', %L)', v_dias - 'tr'), '22023', 'modelo sem o marco');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_modelo_licitacao(''simples'', %L)', v_dias || '{"tr":0}'), '22023', 'zero dia');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_modelo_licitacao(''simples'', %L)', v_dias || '{"tr":null}'), '22023', 'dia vazio');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_modelo_licitacao(''simples'', %L)', v_dias || '{"direta":3}'), '22023', 'atividade da direta no pregão');
  PERFORM public.salvar_modelo_licitacao('simples', (v_dias - 'etp') || '{"tr":33}');
  IF EXISTS (SELECT 1 FROM public.licitacao_modelo_atividades WHERE modelo_id = 'simples' AND atividade_id = 'etp')
     OR (SELECT dias FROM public.licitacao_modelo_atividades WHERE modelo_id = 'simples' AND atividade_id = 'tr') <> 33 THEN
    RAISE EXCEPTION 'FALHA: o modelo não gravou a retirada da atividade livre e os dias';
  END IF;
  PERFORM public.salvar_modelo_licitacao('simples', v_dias);
  IF (SELECT jsonb_object_agg(atividade_id, dias) FROM public.licitacao_modelo_atividades WHERE modelo_id = 'simples') <> v_dias THEN
    RAISE EXCEPTION 'FALHA: a atividade livre não voltou ao modelo';
  END IF;

  -- 3) Etapas.
  PERFORM pg_temp.recusa('SELECT public.salvar_etapa_licitacao(NULL, ''Outra'', ''tr'')', '22023', 'atividade em duas etapas');
  PERFORM pg_temp.recusa('SELECT public.salvar_etapa_licitacao(NULL, '' '', ''etp'')', '22023', 'etapa sem nome');
  SELECT id INTO v_id FROM public.licitacao_etapas WHERE atividade_id = 'homologacao';
  PERFORM pg_temp.recusa(format('SELECT public.salvar_etapa_licitacao(%L, ''Homologação'', ''etp'')', v_id), '22023', 'troca da atividade final');
  PERFORM pg_temp.recusa(format('SELECT public.retirar_etapa_licitacao(%L)', v_id), '22023', 'retirada da etapa final');
  v_id := public.salvar_etapa_licitacao(NULL, 'Aprovação', NULL,
    '{"nome":"Despacho","depois_de":"saneamento","papel":"LIDER","dias":4,"uso":"PREGAO","opcional":false}');
  SELECT string_agg(a.nome, '>' ORDER BY a.ordem) INTO v_txt FROM public.licitacao_atividades a
   WHERE a.id IN ('saneamento', 'edital') OR a.id = (SELECT atividade_id FROM public.licitacao_etapas WHERE id = v_id);
  IF v_txt <> 'Nota de saneamento>Despacho>Edital publicado' THEN RAISE EXCEPTION 'FALHA: ordem errada: %', v_txt; END IF;
  SELECT count(*) INTO v_n FROM public.licitacao_modelo_atividades x JOIN public.licitacao_etapas e USING (atividade_id) WHERE e.id = v_id;
  IF v_n <> 3 THEN RAISE EXCEPTION 'FALHA: a atividade nova entrou em % modelos, esperado 3', v_n; END IF;
  PERFORM pg_temp.recusa('SELECT public.salvar_etapa_licitacao(NULL, ''X'', NULL, ''{"nome":"Y","depois_de":"homologacao","papel":"LIDER","dias":4,"uso":"PREGAO"}'')', '22023', 'atividade depois da final');
  PERFORM public.retirar_etapa_licitacao(v_id);

  -- 4) EPC.
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(NULL, NULL, %L)', (v_eq::JSONB) - 2), '22023', 'EPC sem administrativo');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(NULL, NULL, %L)', replace(v_eq, 'd0000000', 'c0000000')), '22023', 'pessoa em dois papéis');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(NULL, NULL, %L)', replace(v_eq, 'd0000000', 'f0000000')), '22023', 'usuário inativo');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(NULL, NULL, %L)', replace(v_eq, 'TECNICO', 'LIDER')), '22023', 'dois agentes');
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(NULL, ''{"numero":"5/2027","data":"2999-01-01","sei":"40000001"}'', %L)', v_eq), '22023', 'portaria no futuro');
  v_epc := public.salvar_epc_licitacao(NULL, NULL, v_eq::JSONB);
  IF (SELECT count(*) FROM public.licitacao_epc_membros WHERE epc_id = v_epc) <> 3
     OR (SELECT portaria_numero FROM public.licitacao_epcs WHERE id = v_epc) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: a EPC sem portaria não gravou';
  END IF;
  PERFORM pg_temp.recusa(format('SELECT public.salvar_epc_licitacao(%L, NULL, %L)', v_epc, v_eq), '22023', 'mudança sem portaria');
  PERFORM public.salvar_epc_licitacao(v_epc, '{"numero":"58/2026","data":"2026-12-01","sei":"40000001"}', v_eq::JSONB);
  PERFORM public.salvar_epc_licitacao(v_epc, '{"numero":"61/2026","data":"2026-12-10","sei":"40000002"}', replace(v_eq, 'c0000000', 'e0000000')::JSONB);
  SELECT string_agg(texto, '|' ORDER BY id) INTO v_txt FROM public.licitacao_epc_portarias WHERE epc_id = v_epc;
  IF v_txt <> 'EPC cadastrada, aguardando a portaria|Portaria 58/2026: equipe designada|Portaria 61/2026: saiu Técnico teste; entrou Novo teste' THEN
    RAISE EXCEPTION 'FALHA: histórico errado: %', v_txt;
  END IF;
  SELECT numero INTO v_n FROM public.licitacao_epcs WHERE id = v_epc;
  v_id := public.salvar_epc_licitacao(NULL, NULL, v_eq::JSONB);
  IF (SELECT numero FROM public.licitacao_epcs WHERE id = v_id) <> v_n + 1 THEN RAISE EXCEPTION 'FALHA: numeração da EPC'; END IF;
  PERFORM public.excluir_epc_licitacao(v_id);
  IF EXISTS (SELECT 1 FROM public.licitacao_epc_membros WHERE epc_id = v_id) THEN RAISE EXCEPTION 'FALHA: sobrou membro da EPC excluída'; END IF;
END $$;

ROLLBACK;
