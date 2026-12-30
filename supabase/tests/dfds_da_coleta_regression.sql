-- ==============================================================================
-- REGRESSÃO — 20261231000367_dfds_da_coleta.sql
-- Garante que:
--   1) só o Requisitante da unidade monta, muda, lança, reabre e desfaz o DFD; a CGLIC só consulta e a unidade que pediu não vê;
--   2) só entra item de demanda aceita, com código, sem pedido pendente, da mesma requisitante e fora de outro DFD;
--   3) o lançamento exige nº do PGC, que não se repete, justificativa e nº de cada item; quem gravou antes não é atropelado;
--   4) o DFD lançado só muda reaberto, e o PCA publicado impede reabrir;
--   5) o item em DFD não muda nem sai da demanda devolvida, que continua com a mesma requisitante;
--   6) a unidade que pediu vê o nº do DFD no item e no histórico; o navegador não lê nem grava a tabela direto.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/dfds_da_coleta_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000367', 'admin.dfd@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000367', 'pca.dfd@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000367', 'c.dfd@exemplo.gov.br', '{"nome":"Demandante"}'),
  ('f1000000-0000-0000-0000-000000000367', 'f1.dfd@exemplo.gov.br', '{"nome":"Requisitante um"}'),
  ('f2000000-0000-0000-0000-000000000367', 'f2.dfd@exemplo.gov.br', '{"nome":"Requisitante de outra"}');
INSERT INTO public.user_roles (user_id, role, role_id)
SELECT id, CASE WHEN email LIKE 'admin%' THEN 'admin' ELSE 'leitor' END, CASE WHEN email LIKE 'admin%' THEN 'admin' WHEN email LIKE 'pca%' THEN 'gestor_pca' ELSE 'demandante' END
  FROM auth.users WHERE email LIKE '%.dfd@exemplo.gov.br';

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000367', 'role', 'authenticated')::TEXT, TRUE);
$$;
CREATE OR REPLACE FUNCTION pg_temp.id_de(p_sigla TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$ SELECT id::TEXT FROM public.internal_departments WHERE sigla = p_sigla; $$;
CREATE OR REPLACE FUNCTION pg_temp.confere(p_ok BOOLEAN, p_caso TEXT) RETURNS VOID LANGUAGE plpgsql AS $$ BEGIN IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALHA: %', p_caso; END IF; END; $$;
CREATE OR REPLACE FUNCTION pg_temp.recusa(p_sql TEXT, p_trecho TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%' || p_trecho || '%' THEN RAISE EXCEPTION 'FALHA: esperava "%", veio "%"', p_trecho, SQLERRM; END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'FALHA: deveria recusar (%): %', p_trecho, p_sql;
END;
$$;
CREATE OR REPLACE FUNCTION pg_temp.v(p_caminho TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT public.demandas_da_coleta(2099) #>> p_caminho::TEXT[]; $$;
-- O item, pelo que ele é, na coleta vista pela pessoa
CREATE OR REPLACE FUNCTION pg_temp.item(p_pdm TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT i FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'demandas') d, jsonb_array_elements(d->'itens') i WHERE i->>'pdm' = p_pdm; $$;
CREATE OR REPLACE FUNCTION pg_temp.g(p_nome TEXT) RETURNS UUID LANGUAGE sql AS $$ SELECT current_setting('t.' || p_nome)::UUID; $$;
CREATE OR REPLACE FUNCTION pg_temp.novo(p_demanda UUID, p_pdm TEXT, p_tipo TEXT, p_codigo TEXT, p_pedido JSONB DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('t.' || p_pdm, public.incluir_item_demanda(p_demanda, jsonb_build_object('tipo', p_tipo, 'pdm', p_pdm, 'area', 'PM', 'finalidade', 'x', 'codigo', p_codigo,
    'descricao', p_pdm, 'quantidade', 2, 'valorUnitario', 10, 'mes', '2099-06'), p_pedido)::TEXT, TRUE); $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.como('a0');
SELECT public.save_internal_department_atomic(NULL, 'T367D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T367E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T367C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T367D'));
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000367', pg_temp.id_de('T367C'));
SELECT public.definir_unidade_na_coleta('f1000000-0000-0000-0000-000000000367', pg_temp.id_de('T367D'));
SELECT public.definir_unidade_na_coleta('f2000000-0000-0000-0000-000000000367', pg_temp.id_de('T367E'));
SELECT public.definir_periodo_da_coleta(2099, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE);

SELECT pg_temp.como('c0');
SELECT set_config('t.d1', public.criar_demanda(2099)::TEXT, TRUE), set_config('t.d2', public.criar_demanda(2099)::TEXT, TRUE);
SELECT public.salvar_demanda(pg_temp.g('d1'), 'item', '{}', 'Primeira', 1), public.salvar_demanda(pg_temp.g('d2'), 'item', '{}', 'Segunda', 1);
SELECT pg_temp.novo(pg_temp.g('d1'), 'Pistola', 'Material', '111111'), pg_temp.novo(pg_temp.g('d1'), 'Colete', 'Material', '222222'), pg_temp.novo(pg_temp.g('d1'), 'Curso', 'Serviço', '3333'),
       pg_temp.novo(pg_temp.g('d1'), 'Notebook', 'Material', '444444', '{"tipo":"Item na tabela","item":"Notebook","pedido":"Orientar","uso":"y"}'),
       pg_temp.novo(pg_temp.g('d1'), 'Racao', 'Material', '', '{"tipo":"Classificar item","item":"Racao","pedido":"Achar","uso":"y"}'), pg_temp.novo(pg_temp.g('d2'), 'Radio', 'Material', '555555');
SELECT public.enviar_demanda(pg_temp.g('d1')), public.enviar_demanda(pg_temp.g('d2'));

-- 1) e 2) O que entra no DFD
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Pistola')])$q$, 'Só o Requisitante monta');
SELECT pg_temp.como('f1');
SELECT public.analisar_demanda(pg_temp.g('d1'), TRUE);
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, '{}')$q$, 'ao menos um item');
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Pistola'), pg_temp.g('Radio')])$q$, 'Algum item marcado');
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Notebook')])$q$, 'espera a CGLIC');
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Racao')])$q$, 'espera a CGLIC');
SELECT pg_temp.confere(pg_temp.v('{dfds}') = '[]', 'recusa não deixa DFD vazio');
SELECT set_config('t.f', public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Pistola'), pg_temp.g('Pistola')])::TEXT, TRUE);
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Pistola')])$q$, 'outro DFD');
SELECT pg_temp.recusa($q$SELECT public.retirar_item_do_dfd(pg_temp.g('f'), pg_temp.g('Pistola'))$q$, 'único item');
SELECT public.incluir_itens_no_dfd(pg_temp.g('f'), ARRAY[pg_temp.g('Colete'), pg_temp.g('Curso')]);
SELECT public.retirar_item_do_dfd(pg_temp.g('f'), pg_temp.g('Colete'));
SELECT pg_temp.recusa($q$SELECT public.retirar_item_do_dfd(pg_temp.g('f'), pg_temp.g('Colete'))$q$, 'já não está');
SELECT public.incluir_itens_no_dfd(pg_temp.g('f'), ARRAY[pg_temp.g('Colete')]);
SELECT pg_temp.confere(pg_temp.v('{dfds,0,versao}') = '4' AND pg_temp.v('{dfds,0,registrado}') = 'false' AND pg_temp.item('Colete')->>'dfd' = pg_temp.g('f')::TEXT
                       AND pg_temp.item('Colete')->>'dfdNumero' IS NULL, 'em montagem, com a versão contando as mudanças');

-- 1) Quem vê e quem muda
SELECT pg_temp.como('f2');
SELECT pg_temp.confere(pg_temp.v('{dfds}') = '[]', 'outra requisitante não vê');
SELECT pg_temp.recusa($q$SELECT public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Radio')])$q$, 'Algum item marcado');
SELECT pg_temp.recusa($q$SELECT public.desfazer_dfd_da_coleta(pg_temp.g('f'))$q$, 'UNAUTHORIZED');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(pg_temp.v('{dfds}') = '[]' AND pg_temp.v('{pcaPublicado}') = 'false', 'a unidade que pediu não vê o DFD');
SELECT pg_temp.como('b0');
SELECT pg_temp.confere(pg_temp.v('{dfds,0,dir}') = 'T367D', 'a CGLIC vê');
SELECT pg_temp.recusa($q$SELECT public.salvar_dfd_da_coleta(pg_temp.g('f'), 'x', '{}', 4)$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '1/2098', 'x', '{}', 4)$q$, 'UNAUTHORIZED');

-- 3) Lançamento
SELECT pg_temp.como('f1');
SELECT pg_temp.confere(public.salvar_dfd_da_coleta(pg_temp.g('f'), 'Resumo', '{"Material|111111":"7"}', 4) = 5, 'salva e devolve a versão');
SELECT pg_temp.recusa($q$SELECT public.salvar_dfd_da_coleta(pg_temp.g('f'), 'Por cima', '{}', 4)$q$, 'Outra pessoa da unidade');
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '147', 'x', '{}', 5)$q$, 'formato 147/2027');
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '147/2098', ' ', '{}', 5)$q$, 'justificativa');
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '147/2098', 'x', '{"Material|111111":"1","Serviço|3333":"1"}', 5)$q$, 'de: 222222');
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '147/2098', 'x', '{"Material|111111":"1","Material|222222":"1","Serviço|3333":"1"}', 5)$q$, 'mesmo nº de item: Material 1');
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '147/2098', 'x', '{"Material|111111":"1","Material|222222":"2","Serviço|3333":"1"}', 4)$q$, 'Outra pessoa da unidade');
SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), ' 0147/2098 ', 'Final', '{"Material|111111":"1","Material|222222":"2","Serviço|3333":"1"}', 5);
SELECT pg_temp.confere(pg_temp.v('{dfds,0,numero}') = '147/2098' AND pg_temp.v('{dfds,0,registrado}') = 'true' AND pg_temp.v('{dfds,0,justificativa}') = 'Final', 'lançado');
SELECT public.analisar_demanda(pg_temp.g('d2'), TRUE);
SELECT set_config('t.f3', public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Radio')])::TEXT, TRUE);
SELECT pg_temp.recusa($q$SELECT public.lancar_dfd_da_coleta(pg_temp.g('f3'), '147/2098', 'x', '{"Material|555555":"1"}', 1)$q$, 'já está registrado');

-- 4) Lançado não muda; 6) a unidade que pediu vê o nº
SELECT pg_temp.recusa($q$SELECT public.incluir_itens_no_dfd(pg_temp.g('f'), ARRAY[pg_temp.g('Radio')])$q$, 'Reabra-o');
SELECT pg_temp.recusa($q$SELECT public.desfazer_dfd_da_coleta(pg_temp.g('f'))$q$, 'Reabra-o');
SELECT pg_temp.recusa($q$SELECT public.reabrir_dfd_da_coleta(pg_temp.g('f3'))$q$, 'já está aberto');
SELECT pg_temp.como('c0');
SELECT pg_temp.confere(pg_temp.item('Pistola')->>'dfdNumero' = '147/2098' AND pg_temp.item('Radio')->>'dfdNumero' IS NULL, 'nº no item, só depois de lançado');
SELECT pg_temp.confere((SELECT count(*) = 1 FROM public.demandas_historico_de(pg_temp.g('d1')) WHERE evento = 'Lançada no DFD 147/2098: Colete, Curso, Pistola' AND quem = 'Requisitante um'), 'histórico do lançamento');

-- 5) A recusa da CGLIC devolve a demanda: o item em DFD fica; o recusado sai
SELECT pg_temp.como('b0');
SELECT set_config('t.pedido', p->>'id', TRUE) FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'pedidos') p WHERE p->>'item' = 'Notebook';
SELECT public.decidir_pedido_demanda(pg_temp.g('pedido'), FALSE, 'Fora do escopo');
SELECT set_config('t.pedido', p->>'id', TRUE) FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'pedidos') p WHERE p->>'item' = 'Racao';
SELECT public.decidir_pedido_demanda(pg_temp.g('pedido'), TRUE, NULL, '666666');
SELECT pg_temp.como('c0');
SELECT pg_temp.recusa($q$SELECT public.remover_item_demanda(pg_temp.g('Pistola'))$q$, 'já está no DFD 147/2098');
SELECT pg_temp.recusa($q$SELECT public.alterar_item_demanda(pg_temp.g('Pistola'), 9, 10, '2099-06', 'Média', NULL)$q$, 'já está no DFD 147/2098');
SELECT public.alterar_item_demanda(pg_temp.g('Racao'), 9, 10, '2099-06', 'Média', NULL);
SELECT public.remover_item_demanda(pg_temp.g('Notebook'));
SELECT pg_temp.como('a0');
SELECT public.save_internal_department_atomic(pg_temp.id_de('T367C'), 'T367C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T367E'));
SELECT pg_temp.como('c0');
SELECT public.enviar_demanda(pg_temp.g('d1'));
SELECT pg_temp.como('f1');
SELECT pg_temp.confere(pg_temp.item('Pistola') IS NOT NULL, 'reenviada, continua com a requisitante do DFD');
SELECT pg_temp.recusa($q$SELECT public.incluir_itens_no_dfd(pg_temp.g('f3'), ARRAY[pg_temp.g('Racao')])$q$, 'Algum item marcado');
SELECT public.analisar_demanda(pg_temp.g('d1'), TRUE);
SELECT public.incluir_itens_no_dfd(pg_temp.g('f3'), ARRAY[pg_temp.g('Racao')]);

-- 4) Reabrir e desfazer
SELECT public.reabrir_dfd_da_coleta(pg_temp.g('f'));
SELECT pg_temp.confere(pg_temp.item('Pistola')->>'dfdNumero' IS NULL AND (SELECT f->>'reaberto' = 'true' AND f->>'numero' = '147/2098' FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'dfds') f WHERE f->>'id' = pg_temp.g('f')::TEXT), 'reaberto guarda o nº');
SELECT public.lancar_dfd_da_coleta(pg_temp.g('f'), '147/2098', 'Final', '{"Material|111111":"1","Material|222222":"2","Serviço|3333":"1"}', 7);
SELECT public.desfazer_dfd_da_coleta(pg_temp.g('f3'));
SELECT pg_temp.confere(jsonb_array_length(pg_temp.v('{dfds}')::JSONB) = 1 AND pg_temp.item('Radio')->>'dfd' IS NULL, 'desfeito: os itens voltam');
RESET ROLE;
INSERT INTO public.pca_publicado (orgao, ano_pca, uasg, numero_item_pncp, numero_contratacao) VALUES ('00000000000000', 2099, '000000', 1, '1/2099');
SET LOCAL ROLE authenticated;
SELECT pg_temp.recusa($q$SELECT public.reabrir_dfd_da_coleta(pg_temp.g('f'))$q$, 'PCA foi publicado');

-- 6) Tabela e funções de apoio fechadas
SELECT pg_temp.recusa('SELECT * FROM public.demandas_dfds', 'permission denied');
SELECT pg_temp.recusa($q$SELECT public.demandas_dfd_travado(pg_temp.g('f'), 'LANCADO')$q$, 'permission denied');
SELECT pg_temp.recusa($q$SELECT public.demandas_registrar_dfd(pg_temp.g('f'), 'x')$q$, 'permission denied');

ROLLBACK;
