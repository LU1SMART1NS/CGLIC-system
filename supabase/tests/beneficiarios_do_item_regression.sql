-- ==============================================================================
-- REGRESSÃO — 20261231000371_beneficiarios_do_item.sql
-- Garante que:
--   1) o item guarda quem recebe e quanto; é opcional, pode ser parcial e não passa da quantidade; sem a chave, nada muda;
--   2) só entra beneficiário ativo do cadastro, sem repetir, ou o nome e a UF de quem falta;
--   3) quem participa da coleta lê o cadastro sem endereço nem contato; quem não participa, não lê;
--   4) só a equipe de Emendas vê e liga os que faltam; juntar dois cadastros soma as quantidades;
--   5) em DFD, os beneficiários não mudam; o navegador não lê a tabela direto.
-- Roda numa transação desfeita no fim (ROLLBACK): não deixa dado.
--
-- Uso (Postgres local do `supabase start`, nunca contra o projeto remoto):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/beneficiarios_do_item_regression.sql
-- ==============================================================================

BEGIN;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a0000000-0000-0000-0000-000000000371', 'admin.be@exemplo.gov.br', '{"nome":"Administrador teste"}'),
  ('b0000000-0000-0000-0000-000000000371', 'pca.be@exemplo.gov.br', '{"nome":"Gestor PCA teste"}'),
  ('c0000000-0000-0000-0000-000000000371', 'c.be@exemplo.gov.br', '{"nome":"Demandante"}'),
  ('f1000000-0000-0000-0000-000000000371', 'f1.be@exemplo.gov.br', '{"nome":"Requisitante um"}'),
  ('f2000000-0000-0000-0000-000000000371', 'f2.be@exemplo.gov.br', '{"nome":"Requisitante de outra"}');
INSERT INTO public.user_roles (user_id, role, role_id)
SELECT id, CASE WHEN email LIKE 'admin%' THEN 'admin' ELSE 'leitor' END, CASE WHEN email LIKE 'admin%' THEN 'admin' WHEN email LIKE 'pca%' THEN 'gestor_pca' ELSE 'demandante' END
  FROM auth.users WHERE email LIKE '%.be@exemplo.gov.br';

CREATE OR REPLACE FUNCTION pg_temp.como(p_quem TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', rpad(p_quem, 8, '0') || '-0000-0000-0000-000000000371', 'role', 'authenticated')::TEXT, TRUE);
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
SELECT public.save_internal_department_atomic(NULL, 'T371D', 'Diretoria um', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T371E', 'Diretoria dois', NULL, TRUE, 'diretoria', NULL);
SELECT public.save_internal_department_atomic(NULL, 'T371C', 'Coordenação', NULL, TRUE, 'coordenacao', pg_temp.id_de('T371D'));
SELECT public.definir_unidade_na_coleta('c0000000-0000-0000-0000-000000000371', pg_temp.id_de('T371C'));
SELECT public.definir_unidade_na_coleta('f1000000-0000-0000-0000-000000000371', pg_temp.id_de('T371D'));
SELECT public.definir_unidade_na_coleta('f2000000-0000-0000-0000-000000000371', pg_temp.id_de('T371E'));
SELECT public.definir_periodo_da_coleta(2099, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE, (now() AT TIME ZONE 'America/Sao_Paulo')::DATE);

SELECT pg_temp.como('c0');
SELECT set_config('t.d1', public.criar_demanda(2099)::TEXT, TRUE), set_config('t.d2', public.criar_demanda(2099)::TEXT, TRUE);
SELECT public.salvar_demanda(pg_temp.g('d1'), 'item', '{}', 'Primeira', 1), public.salvar_demanda(pg_temp.g('d2'), 'item', '{}', 'Segunda', 1);
SELECT pg_temp.novo(pg_temp.g('d1'), 'Pistola', 'Material', '111111'), pg_temp.novo(pg_temp.g('d1'), 'Colete', 'Material', '222222'), pg_temp.novo(pg_temp.g('d1'), 'Curso', 'Serviço', '3333'),
       pg_temp.novo(pg_temp.g('d1'), 'Notebook', 'Material', '444444', '{"tipo":"Item na tabela","item":"Notebook","pedido":"Orientar","uso":"y"}'),
       pg_temp.novo(pg_temp.g('d1'), 'Racao', 'Material', '', '{"tipo":"Classificar item","item":"Racao","pedido":"Achar","uso":"y"}'), pg_temp.novo(pg_temp.g('d2'), 'Radio', 'Material', '555555');
CREATE OR REPLACE FUNCTION pg_temp.pedido(p_num TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT p FROM jsonb_array_elements(public.demandas_da_coleta(2099)->'pedidos') p WHERE p->>'num' = p_num; $$;
-- O item como está, com o que muda por cima: é o que a tela manda.
CREATE OR REPLACE FUNCTION pg_temp.com(p_pdm TEXT, p_muda JSONB) RETURNS JSONB LANGUAGE sql AS $$
  SELECT i || jsonb_build_object('antes', i) || p_muda FROM pg_temp.item(p_pdm) i; $$;
CREATE OR REPLACE FUNCTION pg_temp.edita(p_pdm TEXT, p_muda JSONB, p_pedido JSONB DEFAULT NULL) RETURNS VOID LANGUAGE sql AS $$
  SELECT public.editar_item_demanda((pg_temp.item(p_pdm)->>'id')::UUID, pg_temp.com(p_pdm, p_muda), p_pedido); $$;
CREATE OR REPLACE FUNCTION pg_temp.evento(p_trecho TEXT) RETURNS BOOLEAN LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM public.demandas_historico_de(pg_temp.g('d1')) h WHERE h.evento = p_trecho); $$;

RESET ROLE;
INSERT INTO public.emenda_beneficiarios (id, nome, entrega_municipio, entrega_uf, ativo, responsavel_nome) VALUES
  ('e1000000-0000-0000-0000-000000000371', 'Unidade um 371', 'Cidade A', 'BA', TRUE, 'Contato reservado'),
  ('e2000000-0000-0000-0000-000000000371', 'Unidade dois 371', 'Cidade B', 'BA', TRUE, NULL),
  ('e3000000-0000-0000-0000-000000000371', 'Unidade inativa 371', 'Cidade C', 'BA', FALSE, NULL);
SET LOCAL ROLE authenticated;
CREATE OR REPLACE FUNCTION pg_temp.b(p_n INTEGER, p_qtd INTEGER) RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_build_object('beneficiarioId', 'e' || p_n || '000000-0000-0000-0000-000000000371', 'nome', 'ignorado', 'quantidade', p_qtd); $$;
CREATE OR REPLACE FUNCTION pg_temp.quem(p_pdm TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT string_agg(concat_ws('/', b->>'nome', b->>'uf', b->>'quantidade'), ' ' ORDER BY n) FROM jsonb_array_elements(pg_temp.item(p_pdm)->'beneficiarios') WITH ORDINALITY x(b, n); $$;

-- 1)
SELECT pg_temp.edita('Pistola', jsonb_build_object('quantidade', 10, 'beneficiarios', jsonb_build_array(pg_temp.b(1, 6), pg_temp.b(2, 3))));
SELECT pg_temp.confere(pg_temp.quem('Pistola') = 'Unidade um 371/BA/6 Unidade dois 371/BA/3', 'grava em ordem: ' || pg_temp.quem('Pistola'));
SELECT pg_temp.confere(pg_temp.evento('Mudou o item Pistola: quantidade de 2 para 10; beneficiários'), 'histórico');
SELECT public.editar_item_demanda(pg_temp.g('Pistola'), pg_temp.com('Pistola', '{"mes":"2099-08"}') - 'beneficiarios');
SELECT pg_temp.confere(pg_temp.quem('Pistola') LIKE '%/6 %/3' AND pg_temp.evento('Mudou o item Pistola'), 'sem a chave, mantém');
SELECT pg_temp.recusa($q$SELECT public.editar_item_demanda(pg_temp.g('Pistola'), pg_temp.com('Pistola', '{"quantidade":8}') - 'beneficiarios')$q$, 'somam mais');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', '{"beneficiarios":[{"nome":"X","uf":"BA","quantidade":11}]}')$q$, 'somam mais');
SELECT set_config('t.novo', public.incluir_item_demanda(pg_temp.g('d1'), pg_temp.item('Colete') || '{"pdm":"Escudo","codigo":"121212","descricao":"Escudo"}' || jsonb_build_object('beneficiarios', jsonb_build_array(pg_temp.b(1, 1))))::TEXT, TRUE);
SELECT pg_temp.confere(pg_temp.quem('Escudo') = 'Unidade um 371/BA/1' AND pg_temp.quem('Colete') IS NULL, 'inclusão, e opcional');

-- 2)
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', jsonb_build_object('beneficiarios', jsonb_build_array(pg_temp.b(3, 1))))$q$, 'não está mais no cadastro');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', jsonb_build_object('beneficiarios', jsonb_build_array(pg_temp.b(1, 1), pg_temp.b(1, 1))))$q$, 'duas vezes');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', '{"beneficiarios":[{"nome":"Sem UF","quantidade":1}]}')$q$, 'nome e a UF');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', '{"beneficiarios":[{"nome":"X","uf":"BA","quantidade":0}]}')$q$, 'quanto cada');
SELECT pg_temp.edita('Colete', '{"beneficiarios":[{"nome":"Unidade nova 371","municipio":"Cidade D","uf":"BA","quantidade":1}]}');
SELECT pg_temp.edita('Pistola', jsonb_build_object('beneficiarios', jsonb_build_array(pg_temp.b(1, 6), pg_temp.b(2, 3), '{"nome":"UNIDADE NOVA 371","municipio":"cidade d","uf":"BA","quantidade":1}'::JSONB)));

-- 3)
SELECT pg_temp.confere(jsonb_agg(b->>'nome') @> '["Unidade um 371","Unidade dois 371"]' AND NOT jsonb_agg(b->>'nome') ? 'Unidade inativa 371' AND NOT bool_or(b::TEXT LIKE '%reservado%'), 'cadastro para a coleta')
  FROM jsonb_array_elements(public.beneficiarios_da_coleta()) b;
SELECT pg_temp.recusa($q$SELECT public.beneficiarios_pedidos_na_coleta()$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT public.ligar_beneficiario_da_coleta('{}', 'e1000000-0000-0000-0000-000000000371')$q$, 'UNAUTHORIZED');
SELECT pg_temp.recusa($q$SELECT * FROM public.demandas_itens_beneficiarios$q$, 'permission denied');
SELECT pg_temp.recusa($q$SELECT public.demandas_gravar_beneficiarios(pg_temp.g('Pistola'), '[]')$q$, 'permission denied');
SELECT pg_temp.como('99');
SELECT pg_temp.recusa($q$SELECT public.beneficiarios_da_coleta()$q$, 'UNAUTHORIZED');

-- 4) O mesmo nome, escrito de dois jeitos, é um pedido só. Na Pistola, a unidade um já recebe: soma.
SELECT pg_temp.como('a0');
SELECT set_config('t.linhas', p->>'linhas', TRUE), pg_temp.confere(jsonb_array_length(p->'linhas') = 2 AND p->'itens' = '["Colete","Pistola"]', 'agrupa: ' || p::TEXT)
  FROM jsonb_array_elements(public.beneficiarios_pedidos_na_coleta()) p WHERE lower(p->>'nome') = 'unidade nova 371';
SELECT pg_temp.recusa($q$SELECT public.ligar_beneficiario_da_coleta(ARRAY(SELECT jsonb_array_elements_text(current_setting('t.linhas')::JSONB)::UUID), 'e3000000-0000-0000-0000-000000000371')$q$, 'ativo do cadastro');
SELECT pg_temp.confere(public.ligar_beneficiario_da_coleta(ARRAY(SELECT jsonb_array_elements_text(current_setting('t.linhas')::JSONB)::UUID), 'e1000000-0000-0000-0000-000000000371') = 2, 'liga os dois');
SELECT pg_temp.recusa($q$SELECT public.ligar_beneficiario_da_coleta(ARRAY(SELECT jsonb_array_elements_text(current_setting('t.linhas')::JSONB)::UUID), 'e1000000-0000-0000-0000-000000000371')$q$, 'já foi ligado');
SELECT pg_temp.confere(pg_temp.quem('Pistola') = 'Unidade um 371/BA/7 Unidade dois 371/BA/3' AND pg_temp.quem('Colete') = 'Unidade um 371/BA/1', 'ligados: ' || pg_temp.quem('Pistola'));
SELECT public.juntar_beneficiarios_emenda('e2000000-0000-0000-0000-000000000371', 1, 'e1000000-0000-0000-0000-000000000371', 1, 'São o mesmo');
SELECT pg_temp.confere(pg_temp.quem('Pistola') = 'Unidade dois 371/BA/10' AND pg_temp.quem('Colete') = 'Unidade dois 371/BA/1', 'juntados: ' || pg_temp.quem('Pistola'));

-- 5)
SELECT pg_temp.como('c0');
SELECT public.enviar_demanda(pg_temp.g('d1'));
SELECT pg_temp.como('f1');
SELECT pg_temp.confere(pg_temp.quem('Pistola') IS NOT NULL, 'o Requisitante vê');
SELECT public.analisar_demanda(pg_temp.g('d1'), TRUE);
SELECT set_config('t.dfd', public.criar_dfd_da_coleta(2099, ARRAY[pg_temp.g('Pistola')])::TEXT, TRUE);
RESET ROLE; UPDATE public.demandas SET situacao = 'DEVOLVIDA' WHERE id = pg_temp.g('d1'); SET LOCAL ROLE authenticated;
SELECT pg_temp.como('c0');
SELECT pg_temp.recusa($q$SELECT pg_temp.edita('Pistola', '{"beneficiarios":[]}')$q$, 'já está em um DFD');

ROLLBACK;
