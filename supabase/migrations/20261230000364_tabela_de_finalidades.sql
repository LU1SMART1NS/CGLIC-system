-- ==============================================================================
-- MIGRATION 364: COLETA DE DEMANDAS — TABELA DE FINALIDADES
-- Versão: 20261230000364_tabela_de_finalidades.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisões 32 a 34 e 43 a 45.
--
-- 1) A tabela que orienta a Coordenação: para que serve cada item do catálogo e quais instituições podem pedi-lo. A CGLIC
--    (pca.manage) mantém tudo pela tela; o navegador não acessa as tabelas, só as funções abaixo.
-- 2) A Coordenação só recebe a finalidade confirmada, e nela só o item com código e com instituição. Qualquer mudança nos
--    itens devolve a finalidade para "a revisar".
-- 3) Carga inicial, só com dados públicos do catálogo, toda "a revisar". Só entra com as tabelas vazias: rodar de novo não
--    traz de volta o que a CGLIC tirou.
-- ==============================================================================

-- 1) Tabelas ------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.demandas_instituicoes (
  id     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  ordem  BIGINT      GENERATED ALWAYS AS IDENTITY,
  nome   TEXT        NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 200),
  sigla  VARCHAR(6)  NOT NULL CHECK (length(btrim(sigla)) BETWEEN 1 AND 6)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_instituicoes_nome ON public.demandas_instituicoes (lower(btrim(nome)));
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_instituicoes_sigla ON public.demandas_instituicoes (lower(btrim(sigla)));

CREATE TABLE IF NOT EXISTS public.demandas_finalidades (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  nome           TEXT         NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 200),
  uso            TEXT         NOT NULL DEFAULT '' CHECK (length(uso) <= 300),
  confirmada     BOOLEAN      NOT NULL DEFAULT FALSE,
  confirmada_por UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  confirmada_em  TIMESTAMPTZ,
  alterada_por   UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  alterada_em    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_finalidades_nome ON public.demandas_finalidades (lower(btrim(nome)));
CREATE INDEX IF NOT EXISTS ix_demandas_finalidades_confirmada_por ON public.demandas_finalidades (confirmada_por);
CREATE INDEX IF NOT EXISTS ix_demandas_finalidades_alterada_por ON public.demandas_finalidades (alterada_por);

-- O item do catálogo é um só, mesmo em várias finalidades (decisão 34). Sem código: ainda em avaliação.
CREATE TABLE IF NOT EXISTS public.demandas_catalogo (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo        VARCHAR(10) NOT NULL DEFAULT 'Material' CHECK (tipo IN ('Material', 'Serviço')),
  codigo      VARCHAR(6)  CHECK (codigo ~ '^\d{3,6}$'),
  codigo_pdm  INTEGER,
  pdm         TEXT        NOT NULL CHECK (length(btrim(pdm)) BETWEEN 1 AND 500),
  descricao   TEXT        NOT NULL CHECK (length(btrim(descricao)) BETWEEN 1 AND 4000),
  observacao  TEXT        NOT NULL DEFAULT '' CHECK (length(observacao) <= 1000),
  palavras    TEXT        NOT NULL DEFAULT '' CHECK (length(palavras) <= 500)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_catalogo_codigo ON public.demandas_catalogo (tipo, codigo) WHERE codigo IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.demandas_finalidades_itens (
  finalidade_id UUID        NOT NULL REFERENCES public.demandas_finalidades(id) ON DELETE CASCADE,
  item_id       UUID        NOT NULL REFERENCES public.demandas_catalogo(id) ON DELETE CASCADE,
  ordem         BIGINT      GENERATED ALWAYS AS IDENTITY,
  papel         VARCHAR(20) NOT NULL DEFAULT 'Indicado' CHECK (papel IN ('Indicado', 'Alternativa', 'Atenção', 'Código em avaliação')),
  adaptacoes    TEXT[]      NOT NULL DEFAULT '{}',
  PRIMARY KEY (finalidade_id, item_id)
);
CREATE INDEX IF NOT EXISTS ix_demandas_finalidades_itens_item ON public.demandas_finalidades_itens (item_id);

CREATE TABLE IF NOT EXISTS public.demandas_finalidades_instituicoes (
  finalidade_id  UUID NOT NULL,
  item_id        UUID NOT NULL,
  instituicao_id UUID NOT NULL REFERENCES public.demandas_instituicoes(id) ON DELETE RESTRICT,
  PRIMARY KEY (finalidade_id, item_id, instituicao_id),
  FOREIGN KEY (finalidade_id, item_id) REFERENCES public.demandas_finalidades_itens(finalidade_id, item_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_demandas_finalidades_instituicoes_inst ON public.demandas_finalidades_instituicoes (instituicao_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['demandas_instituicoes', 'demandas_finalidades', 'demandas_catalogo', 'demandas_finalidades_itens', 'demandas_finalidades_instituicoes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "Somente usuario ativo" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Somente usuario ativo" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()))', t);
    EXECUTE format('COMMENT ON TABLE public.%I IS %L', t, 'Tabela de finalidades da coleta de demandas (migration 364). Sem acesso direto do navegador: só pelas funções.');
  END LOOP;
END $$;

-- 2) Leitura ------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalidades_da_coleta()
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_cglic BOOLEAN;
BEGIN
  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito às pessoas da coleta de demandas.' USING ERRCODE = '42501';
  END IF;
  v_cglic := public.has_permission('pca.manage');
  RETURN (
    WITH linhas AS (
      SELECT fi.finalidade_id, fi.item_id, fi.ordem, fi.papel, fi.adaptacoes,
             COALESCE((SELECT jsonb_agg(x.instituicao_id) FROM public.demandas_finalidades_instituicoes x
                        WHERE x.finalidade_id = fi.finalidade_id AND x.item_id = fi.item_id), '[]'::JSONB) AS inst
        FROM public.demandas_finalidades_itens fi
        JOIN public.demandas_finalidades f ON f.id = fi.finalidade_id
        JOIN public.demandas_catalogo c ON c.id = fi.item_id
       WHERE v_cglic OR (f.confirmada AND c.codigo IS NOT NULL AND fi.papel <> 'Código em avaliação'
             AND EXISTS (SELECT 1 FROM public.demandas_finalidades_instituicoes x WHERE x.finalidade_id = fi.finalidade_id AND x.item_id = fi.item_id))
    )
    SELECT jsonb_build_object(
      'instituicoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.nome, 'sigla', i.sigla) ORDER BY i.ordem) FROM public.demandas_instituicoes i), '[]'::JSONB),
      'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'codigo', COALESCE(c.codigo, ''), 'codigoPdm', c.codigo_pdm, 'pdm', c.pdm,
                 'descricao', c.descricao, 'observacao', c.observacao, 'palavras', c.palavras) ORDER BY c.pdm, c.codigo)
               FROM public.demandas_catalogo c WHERE c.id IN (SELECT l.item_id FROM linhas l)), '[]'::JSONB),
      'finalidades', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'uso', f.uso, 'ok', f.confirmada,
                 'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.item_id, 'inst', l.inst, 'papel', l.papel, 'adaptacoes', l.adaptacoes) ORDER BY l.ordem)
                                      FROM linhas l WHERE l.finalidade_id = f.id), '[]'::JSONB)) ORDER BY f.nome)
               FROM public.demandas_finalidades f WHERE v_cglic OR f.confirmada), '[]'::JSONB)
    )
  );
END;
$$;

-- 3) Manutenção pela CGLIC ----------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalidades_so_cglic()
RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT COALESCE(public.has_permission('pca.manage'), FALSE) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador e o gestor de PCA mudam a tabela de finalidades.' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- Trava a finalidade e a devolve para "a revisar".
CREATE OR REPLACE FUNCTION public.finalidade_mudou(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.demandas_finalidades
     SET confirmada = FALSE, confirmada_por = NULL, confirmada_em = NULL, alterada_por = auth.uid(), alterada_em = NOW() WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A finalidade não existe mais: outra pessoa a excluiu.' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- p_id nulo cria. Mudar só o nome ou o texto não tira a confirmação.
CREATE OR REPLACE FUNCTION public.salvar_finalidade(p_id UUID, p_nome TEXT, p_uso TEXT DEFAULT '')
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_id UUID;
BEGIN
  PERFORM public.finalidades_so_cglic();
  IF COALESCE(btrim(p_nome), '') = '' THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva o nome da finalidade.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.demandas_finalidades WHERE lower(btrim(nome)) = lower(btrim(p_nome)) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Já existe uma finalidade com esse nome.' USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.demandas_finalidades (nome, uso, alterada_por) VALUES (btrim(p_nome), btrim(COALESCE(p_uso, '')), auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE public.demandas_finalidades SET nome = btrim(p_nome), uso = btrim(COALESCE(p_uso, '')), alterada_por = auth.uid(), alterada_em = NOW() WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: A finalidade não existe mais: outra pessoa a excluiu.' USING ERRCODE = '22023'; END IF;
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_finalidade(p_id UUID, p_confirmada BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalidades_so_cglic();
  PERFORM public.finalidade_mudou(p_id);
  IF p_confirmada IS NOT TRUE THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.demandas_finalidades_itens fi
                   JOIN public.demandas_catalogo c ON c.id = fi.item_id AND c.codigo IS NOT NULL
                   JOIN public.demandas_finalidades_instituicoes x ON x.finalidade_id = fi.finalidade_id AND x.item_id = fi.item_id
                  WHERE fi.finalidade_id = p_id AND fi.papel <> 'Código em avaliação') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Para confirmar, a finalidade precisa de ao menos um item com código e com instituição.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_finalidades SET confirmada = TRUE, confirmada_por = auth.uid(), confirmada_em = NOW() WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.excluir_finalidade(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalidades_so_cglic();
  PERFORM public.finalidade_mudou(p_id);
  IF EXISTS (SELECT 1 FROM public.demandas_finalidades_itens WHERE finalidade_id = p_id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A finalidade ainda tem itens. Leve-os para outra ou retire-os antes de excluir.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.demandas_finalidades WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.incluir_instituicao_demandas(p_nome TEXT, p_sigla TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_id UUID; v_nome TEXT := btrim(COALESCE(p_nome, '')); v_sigla TEXT := upper(btrim(COALESCE(p_sigla, '')));
BEGIN
  PERFORM public.finalidades_so_cglic();
  IF v_nome = '' OR v_sigla = '' THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva o nome e a sigla.' USING ERRCODE = '22023'; END IF;
  IF length(v_sigla) > 6 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: A sigla tem até 6 letras.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.demandas_instituicoes WHERE lower(btrim(nome)) = lower(v_nome) OR lower(btrim(sigla)) = lower(v_sigla)) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Já existe uma instituição com esse nome ou sigla.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.demandas_instituicoes (nome, sigla) VALUES (v_nome, v_sigla) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.excluir_instituicao_demandas(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalidades_so_cglic();
  IF EXISTS (SELECT 1 FROM public.demandas_finalidades_instituicoes WHERE instituicao_id = p_id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A instituição ainda está marcada em itens da tabela.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.demandas_instituicoes WHERE id = p_id;
END;
$$;

-- Item novo na finalidade. O mesmo código já usado em outra finalidade é aproveitado, com a observação dele.
CREATE OR REPLACE FUNCTION public.incluir_item_finalidade(p_finalidade UUID, p_item JSONB)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_id UUID; v_codigo TEXT := NULLIF(btrim(COALESCE(p_item->>'codigo', '')), ''); v_tipo TEXT := COALESCE(p_item->>'tipo', 'Material'); v_pdm TEXT := btrim(COALESCE(p_item->>'pdm', ''));
BEGIN
  PERFORM public.finalidades_so_cglic();
  PERFORM public.finalidade_mudou(p_finalidade);
  IF v_pdm = '' THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva o nome do item.' USING ERRCODE = '22023'; END IF;
  IF v_codigo !~ '^\d{3,6}$' THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O código do catálogo tem só números.' USING ERRCODE = '22023'; END IF;
  IF v_codigo IS NOT NULL THEN
    SELECT id INTO v_id FROM public.demandas_catalogo WHERE tipo = v_tipo AND codigo = v_codigo;
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.demandas_catalogo (tipo, codigo, codigo_pdm, pdm, descricao)
    VALUES (v_tipo, v_codigo, (p_item->>'codigoPdm')::INTEGER, v_pdm, COALESCE(NULLIF(btrim(p_item->>'descricao'), ''), v_pdm))
    ON CONFLICT (tipo, codigo) WHERE codigo IS NOT NULL DO UPDATE SET pdm = EXCLUDED.pdm RETURNING id INTO v_id;
  END IF;
  INSERT INTO public.demandas_finalidades_itens (finalidade_id, item_id, papel)
  VALUES (p_finalidade, v_id, CASE WHEN v_codigo IS NULL THEN 'Código em avaliação' ELSE 'Indicado' END) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Este item já está na finalidade.' USING ERRCODE = '22023'; END IF;
  RETURN v_id;
END;
$$;

-- Marca ou desmarca uma instituição, ou troca a sugestão, de um ou de vários itens da finalidade.
CREATE OR REPLACE FUNCTION public.mudar_itens_finalidade(p_finalidade UUID, p_itens UUID[], p_papel TEXT DEFAULT NULL, p_instituicao UUID DEFAULT NULL, p_marcar BOOLEAN DEFAULT TRUE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalidades_so_cglic();
  PERFORM public.finalidade_mudou(p_finalidade);
  IF p_papel IS NOT NULL THEN
    IF p_papel NOT IN ('Indicado', 'Alternativa', 'Atenção', 'Código em avaliação') THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Sugestão inválida.' USING ERRCODE = '22023'; END IF;
    IF p_papel <> 'Código em avaliação' AND EXISTS (SELECT 1 FROM public.demandas_catalogo WHERE id = ANY (p_itens) AND codigo IS NULL) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Item sem código do catálogo fica em avaliação.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.demandas_finalidades_itens SET papel = p_papel WHERE finalidade_id = p_finalidade AND item_id = ANY (p_itens);
  END IF;
  IF p_instituicao IS NULL THEN RETURN; END IF;
  IF p_marcar IS TRUE THEN
    IF NOT EXISTS (SELECT 1 FROM public.demandas_instituicoes WHERE id = p_instituicao) THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: A instituição não existe mais.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.demandas_finalidades_instituicoes (finalidade_id, item_id, instituicao_id)
    SELECT finalidade_id, item_id, p_instituicao FROM public.demandas_finalidades_itens WHERE finalidade_id = p_finalidade AND item_id = ANY (p_itens) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.demandas_finalidades_instituicoes WHERE finalidade_id = p_finalidade AND item_id = ANY (p_itens) AND instituicao_id = p_instituicao;
  END IF;
END;
$$;

-- p_itens: [{"finalidade": id, "item": id}]. Leva junto a sugestão, os complementos e as instituições; o que já está no destino fica como estava lá.
CREATE OR REPLACE FUNCTION public.levar_itens_finalidade(p_itens JSONB, p_destino UUID, p_mover BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE r RECORD; v_origem UUID;
BEGIN
  PERFORM public.finalidades_so_cglic();
  PERFORM public.finalidade_mudou(p_destino);
  IF p_mover IS TRUE THEN
    FOR v_origem IN SELECT DISTINCT (x->>'finalidade')::UUID AS f FROM jsonb_array_elements(p_itens) x WHERE (x->>'finalidade')::UUID <> p_destino ORDER BY f LOOP
      PERFORM public.finalidade_mudou(v_origem);
    END LOOP;
  END IF;
  FOR r IN SELECT fi.* FROM jsonb_array_elements(p_itens) x
             JOIN public.demandas_finalidades_itens fi ON fi.finalidade_id = (x->>'finalidade')::UUID AND fi.item_id = (x->>'item')::UUID
            WHERE fi.finalidade_id <> p_destino ORDER BY fi.ordem LOOP
    INSERT INTO public.demandas_finalidades_itens (finalidade_id, item_id, papel, adaptacoes) VALUES (p_destino, r.item_id, r.papel, r.adaptacoes) ON CONFLICT DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.demandas_finalidades_instituicoes (finalidade_id, item_id, instituicao_id)
      SELECT p_destino, item_id, instituicao_id FROM public.demandas_finalidades_instituicoes WHERE finalidade_id = r.finalidade_id AND item_id = r.item_id;
    END IF;
    IF p_mover IS TRUE THEN DELETE FROM public.demandas_finalidades_itens WHERE finalidade_id = r.finalidade_id AND item_id = r.item_id; END IF;
  END LOOP;
END;
$$;

-- O item que sai da última finalidade sai também da tabela.
CREATE OR REPLACE FUNCTION public.retirar_item_finalidade(p_finalidade UUID, p_item UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalidades_so_cglic();
  PERFORM public.finalidade_mudou(p_finalidade);
  DELETE FROM public.demandas_finalidades_itens WHERE finalidade_id = p_finalidade AND item_id = p_item;
  DELETE FROM public.demandas_catalogo c WHERE c.id = p_item AND NOT EXISTS (SELECT 1 FROM public.demandas_finalidades_itens WHERE item_id = c.id);
END;
$$;

-- A observação e as palavras de busca valem em todas as finalidades do item; os complementos, só nesta. Não tira a confirmação.
CREATE OR REPLACE FUNCTION public.detalhar_item_finalidade(p_finalidade UUID, p_item UUID, p_observacao TEXT, p_palavras TEXT, p_adaptacoes TEXT[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.finalidades_so_cglic();
  UPDATE public.demandas_finalidades_itens
     SET adaptacoes = ARRAY(SELECT btrim(a) FROM unnest(COALESCE(p_adaptacoes, '{}')) WITH ORDINALITY u(a, n) WHERE btrim(a) <> '' ORDER BY n)
   WHERE finalidade_id = p_finalidade AND item_id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item não está mais nesta finalidade.' USING ERRCODE = '22023'; END IF;
  UPDATE public.demandas_catalogo SET observacao = btrim(COALESCE(p_observacao, '')), palavras = btrim(COALESCE(p_palavras, '')) WHERE id = p_item;
  UPDATE public.demandas_finalidades SET alterada_por = auth.uid(), alterada_em = NOW() WHERE id = p_finalidade;
END;
$$;

-- Permissões: as de apoio só rodam por dentro das outras.
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS nome, p.proname IN ('finalidades_so_cglic', 'finalidade_mudou') AS de_apoio
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN ('finalidades_da_coleta', 'salvar_finalidade', 'confirmar_finalidade', 'excluir_finalidade', 'incluir_instituicao_demandas', 'excluir_instituicao_demandas',
                         'incluir_item_finalidade', 'mudar_itens_finalidade', 'levar_itens_finalidade', 'retirar_item_finalidade', 'detalhar_item_finalidade',
                         'finalidades_so_cglic', 'finalidade_mudou')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.nome);
    IF NOT f.de_apoio THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.nome); END IF;
  END LOOP;
END $$;

-- 4) Carga inicial ------------------------------------------------------------------------------------------------
DO $bloco$
DECLARE
  c JSONB := $carga$
{"itens":{
"624506":{"codigo":"624506","codigoPdm":9621,"pdm":"Maca De Resgate","descricao":"MACA DE RESGATE, MATERIAL: TECIDO IMPERMEÁVEL E LAVÁVEL, TIPO: TÁTICA MANUAL, TAMANHO: Cerca De 180 X 70 CM, CAPACIDADE DE CARGA: ATÉ 200 KG, CARACTERÍSTICAS ADICIONAIS: Mínimo De 8 Pega Mãos, CARACTERÍSTICAS ADICIONAIS 01: DOBRÁVEL, APLICAÇÃO: P/ ATENDIMENTO PRÉ HOSPITALAR APH","observacao":"","palavras":""},
"615484":{"codigo":"615484","codigoPdm":30167,"pdm":"Desfibrilador Externo","descricao":"DESFIBRILADOR EXTERNO, MODELO: DESFIBRILADOR EXTERNO MANUAL - USO HOSPITALAR, MODO DE FUNCIONAMENTO: MANUAL, FORMA DE ONDA: RETILÍNEO BIFÁSICO, RECURSOS: ETCO2, PNI, SPO2, REGISTRO DE EVENTOS, AUTONOMIA DA BATERIA (Nº DE CHOQUES): MÍNIMO 10 CHOQUES, ALIMENTAÇÃO: BIVOLT AUTOMÁTICO, BATERIA RECARREGÁVEL, TRANSFERÊNCIA DE DADOS: COM E SEM FIO","observacao":"","palavras":""},
"453800":{"codigo":"453800","codigoPdm":9374,"pdm":"Pá Para Desfibrilador","descricao":"PÁ PARA DESFIBRILADOR, APLICAÇÃO: EXTERNA, TAMANHO: ADULTO, APRESENTAÇÃO*: PAR, COMPATIBILIDADE: C/ COMPATIBILIDADE ESPECÍFICA, ESTERILIDADE: REUTILIZÁVEL","observacao":"","palavras":""},
"456412":{"codigo":"456412","codigoPdm":11700,"pdm":"Reanimador Manual","descricao":"REANIMADOR MANUAL, MATERIAL BALÃO: SILICONE, CAPACIDADE BALÃO: CERCA 1,5 L, COMPONENTE 1: MÁSCARA PLÁSTICO RÍGIDO C/ COXIM SILICONE, TIPO VÁLVULA: VÁLVULA UNIDIRECIONAL POP OFF CERCA 60 CMH2O, TAMANHOS: ADULTO","observacao":"","palavras":""},
"456413":{"codigo":"456413","codigoPdm":11700,"pdm":"Reanimador Manual","descricao":"REANIMADOR MANUAL, MATERIAL BALÃO: SILICONE, CAPACIDADE BALÃO: CERCA 500 ML, COMPONENTE 1: MÁSCARA PLÁSTICO RÍGIDO C/ COXIM SILICONE, TIPO VÁLVULA: VÁLVULA UNIDIRECIONAL POP OFF CERCA 40 CMH20, TAMANHOS: INFANTIL","observacao":"","palavras":""},
"611258":{"codigo":"611258","codigoPdm":19657,"pdm":"Órtese Externa Para Coluna Vertebral - Não Implantável","descricao":"ÓRTESE PARA COLUNA VERTEBRAL, MODELO: COLAR CERVICAL RESGATE PRÉ-HOSPITALAR, MATERIAL: POLIETILENO DE ALTA DENSIDADE, REVESTIMENTO: ACOLCHOADO, ESTRUTURA: APOIO MENTONIANO, OCCIPITAL E ESTERNAL, ADICIONAIS: ABERTURA FRONTAL E POSTERIOR, TIPO FECHO: AJUSTÁVEL, TAMANHO: REGULÁVEL, CARACTERÍSTICA ADICIONAL: SEM METAL, RADIOTRANSPARENTE","observacao":"","palavras":""},
"638149":{"codigo":"638149","codigoPdm":14219,"pdm":"Bolsa Térmica Uso Em Saúde","descricao":"Bolsa Térmica uso em saúde, APLICAÇÃO*: P/ CALOR, MATERIAL*: POLÍMERO, COMPOSIÇÃO: AUTOAQUECIMENTO POR REAÇÃO QUÍMICA EXOTÉRMICA, LARGURA*: CERCA 10 CM, COMPRIMENTO*: CERCA 15 CM, CARACTERÍSTICAS ADICIONAIS*: SELADA","observacao":"","palavras":""},
"615327":{"codigo":"615327","codigoPdm":30167,"pdm":"Desfibrilador Externo","descricao":"DESFIBRILADOR EXTERNO, MODELO: DESFIBRILADOR EXTERNO AUTOMÁTICO - DEA, MODO DE FUNCIONAMENTO: AUTOMÁTICO, SEMIAUTOMÁTICO E MANUAL, FORMA DE ONDA: RETILÍNEO BIFÁSICO, RECURSOS: AUXÍLIO PCR C/ REGISTRO DE EVENTOS, AUTONOMIA DA BATERIA (Nº DE CHOQUES): MÍNIMO 300 CHOQUES, ALIMENTAÇÃO: BATERIA RECARREGÁVEL, TRANSFERÊNCIA DE DADOS: COM E SEM FIO","observacao":"","palavras":""},
"628390":{"codigo":"628390","codigoPdm":30331,"pdm":"Atadura Crepom","descricao":"ATADURA CREPOM, TIPO: CERCA DE 13 FIOS / CM², MATERIAL: FAIXA DE TECIDO MISTO - ALGODÃO E SINTÉTICO, LARGURA: CERCA DE 20 CM, COMPRIMENTO EM REPOUSO: ROLO CERCA DE 1,8 M, ESTERILIDADE: NÃO ESTÉRIL","observacao":"","palavras":""},
"628389":{"codigo":"628389","codigoPdm":30331,"pdm":"Atadura Crepom","descricao":"ATADURA CREPOM, TIPO: CERCA DE 13 FIOS / CM², MATERIAL: FAIXA DE TECIDO MISTO - ALGODÃO E SINTÉTICO, LARGURA: CERCA DE 15 CM, COMPRIMENTO EM REPOUSO: ROLO CERCA DE 1,8 M, ESTERILIDADE: NÃO ESTÉRIL","observacao":"","palavras":""},
"628387":{"codigo":"628387","codigoPdm":30331,"pdm":"Atadura Crepom","descricao":"ATADURA CREPOM, TIPO: CERCA DE 13 FIOS / CM², MATERIAL: FAIXA DE TECIDO MISTO - ALGODÃO E SINTÉTICO, LARGURA: CERCA DE 10 CM, COMPRIMENTO EM REPOUSO: ROLO CERCA DE 1,8 M, ESTERILIDADE: NÃO ESTÉRIL","observacao":"","palavras":""},
"av-0":{"codigo":null,"codigoPdm":null,"pdm":"Imobilizador lateral de cabeça","descricao":"Não há item igual no catálogo","observacao":"","palavras":""},
"613767":{"codigo":"613767","codigoPdm":30158,"pdm":"Manta Térmica P/ Paciente","descricao":"MANTA TÉRMICA P/ PACIENTE, TIPO DE AQUECIMENTO: ISOLANTE TÉRMICO, MATERIAL: PELÍCULA DE POLÍMERO ALUMINIZADO, TAMANHO: ADULTO, APLICAçãO: P/ CORPO INTEIRO, ESTERILIDADE: USO ÚNICO, APRESENTAçãO: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"627905":{"codigo":"627905","codigoPdm":30022,"pdm":"Curativo / Cobertura","descricao":"CURATIVO / COBERTURA, APLICAÇÃO: P/ FERIDA, ASPECTO FÍSICO: MALHA / GAZE, COMPOSIçãO: À BASE DE ALGODÃO, COMPONENTE 1: GAZE PREENCHIDA C/ MANTA DE ALGODÃO - ALGODONADA, DIMENSÃO: CERCA DE 15 X 30 CM, ESTERILIDADE: ESTÉRIL","observacao":"","palavras":""},
"628243":{"codigo":"628243","codigoPdm":30327,"pdm":"Gaze Uso Em Saúde","descricao":"Gaze uso em saúde, MODELO: Compressa C/ dobras e camadas, MATERIAL: TECIDO 100% ALGODÃO, DENSIDADE: Cerca de 13 Fios / cm2, RADIOPACIDADE: Sem elemento radiopaco, Dimensão Fechada: Cerca de 7,5 x 7,5 cm, ESTERILIDADE: NÃO ESTÉRIL, USO ÚNICO","observacao":"","palavras":""},
"456408":{"codigo":"456408","codigoPdm":11700,"pdm":"Reanimador Manual","descricao":"REANIMADOR MANUAL, MATERIAL BALÃO: SILICONE, CAPACIDADE BALÃO: CERCA 2,0 L, COMPONENTE 1: MÁSCARA PLÁSTICO RÍGIDO C/ COXIM SILICONE, TIPO VÁLVULA: VÁLVULA UNIDIRECIONAL POP OFF CERCA 60 CMH2O, COMPONENTE 2: RESERVATÓRIO DE O2 EM PLÁSTICO C/ VÁLVULA, COMPONENTES 3: ENTRADA DE O2 E EXTENSOR PVC, TAMANHOS: ADULTO","observacao":"","palavras":""},
"452237":{"codigo":"452237","codigoPdm":2202,"pdm":"Imobilizador (Tala)","descricao":"IMOBILIZADOR (TALA), MATERIAL: METAL REVESTIDO DE E.V.A., TIPO: ARAMADO, TAMANHO: CERCA DE 30 X 8 CM","observacao":"","palavras":""},
"452238":{"codigo":"452238","codigoPdm":2202,"pdm":"Imobilizador (Tala)","descricao":"IMOBILIZADOR (TALA), MATERIAL: METAL REVESTIDO DE E.V.A., TIPO: ARAMADO, TAMANHO: CERCA DE 55 X 8 CM","observacao":"","palavras":""},
"452232":{"codigo":"452232","codigoPdm":2202,"pdm":"Imobilizador (Tala)","descricao":"IMOBILIZADOR (TALA), MATERIAL: ALUMÍNIO, TAMANHO: CERCA DE 65 X 10 CM","observacao":"","palavras":""},
"452233":{"codigo":"452233","codigoPdm":2202,"pdm":"Imobilizador (Tala)","descricao":"IMOBILIZADOR (TALA), MATERIAL: ALUMÍNIO, TAMANHO: CERCA DE 85 X 10 CM","observacao":"","palavras":""},
"483880":{"codigo":"483880","codigoPdm":249,"pdm":"Tesoura","descricao":"TESOURA, MATERIAL: AÇO INOXIDÁVEL, COMPRIMENTO: CERCA DE 20 CM, CARACTERÍSTICAS ADICIONAIS: LÂMINA RETA C/ CERCA DE 7 CM, PONTA ARREDONDADA","observacao":"","palavras":""},
"601573":{"codigo":"601573","codigoPdm":916,"pdm":"Bolsa","descricao":"BOLSA, MATERIAL: CORDURA, APLICAÇÃO: GUARDA DE MATERIAL DE PRIMEIROS-SOCORROS, CARACTERÍSTICAS ADICIONAIS: DIVISÓRIAS TIPO COLMEIA/POCHETE FIXADA COM VELCRO, TIPO: MOCHILA COM 4 BOLSOS, ALÇAS PARA MÃOS E OMBRO, DIMENSÕES: 35 X 50 X 25 CM","observacao":"","palavras":""},
"631759":{"codigo":"631759","codigoPdm":30370,"pdm":"Fita Adesiva - Uso Cutâneo","descricao":"FITA ADESIVA - USO CUTÂNEO, TIPO: ESPARADRAPO, MATERIAL DORSO: 100% ALGODÃO, TIPO DE ADESIVO: C/ LÁTEX NATURAL, LARGURA DA FITA: CERCA DE 100 MM, COR: C/ COR, APRESENTAçãO: ROLO C/ CAPA PROTETORA, ESTERILIDADE: NÃO ESTÉRIL","observacao":"","palavras":""},
"631747":{"codigo":"631747","codigoPdm":30370,"pdm":"Fita Adesiva - Uso Cutâneo","descricao":"FITA ADESIVA - USO CUTÂNEO, TIPO: MICROPOROSA, MATERIAL DORSO: À BASE DE TECIDO NÃO TECIDO, TIPO DE ADESIVO: SINTÉTICO, HIPOALERGÊNICO, LARGURA DA FITA: CERCA DE 100 MM, COR: C/ COR, APRESENTAçãO: ROLO S/ CAPA PROTETORA, ESTERILIDADE: NÃO ESTÉRIL","observacao":"","palavras":""},
"av-1":{"codigo":null,"codigoPdm":null,"pdm":"Protetor facial descartável para RCP","descricao":"O mais próximo é o 455049, máscara de bolso com válvula","observacao":"","palavras":""},
"441987":{"codigo":"441987","codigoPdm":532,"pdm":"Oxímetro Uso Médico","descricao":"OXÍMETRO USO MÉDICO, TIPO: MESA, FAIXA MEDIÇÃO SATURAÇÃO 1: 0 A 100%, FAIXA MEDIÇÃO PULSO 1: CERCA DE 20 A 250 BPM, AUTONOMIA SISTEMA 1: CERCA 8 H, ALIMENTAÇÃO: BATERIA, ACESSÓRIOS: C/ SENSOR","observacao":"","palavras":""},
"397423":{"codigo":"397423","codigoPdm":419,"pdm":"Luva De Proteção","descricao":"LUVA DE PROTEÇÃO, MATERIAL: LATÉX, TAMANHO: PEQUENO, ACABAMENTO PALMA: ANTIDERRAPANTE, ESTERILIDADE: NÃO ESTERILIZADA, CARACTERÍSTICAS ADICIONAIS: ANTIALÉRGICO, TIPO: AMBIDESTRA, TIPO USO: DESCARTÁVEL","observacao":"","palavras":""},
"397422":{"codigo":"397422","codigoPdm":419,"pdm":"Luva De Proteção","descricao":"LUVA DE PROTEÇÃO, MATERIAL: LATÉX, TAMANHO: MÉDIO, ACABAMENTO PALMA: ANTIDERRAPANTE, ESTERILIDADE: NÃO ESTERILIZADA, CARACTERÍSTICAS ADICIONAIS: ANTIALÉRGICO, TIPO: AMBIDESTRA, TIPO USO: DESCARTÁVEL","observacao":"","palavras":""},
"397421":{"codigo":"397421","codigoPdm":419,"pdm":"Luva De Proteção","descricao":"LUVA DE PROTEÇÃO, MATERIAL: LATÉX, TAMANHO: GRANDE, ACABAMENTO PALMA: ANTIDERRAPANTE, ESTERILIDADE: NÃO ESTERILIZADA, CARACTERÍSTICAS ADICIONAIS: ANTIALÉRGICO, TIPO: AMBIDESTRA, TIPO USO: DESCARTÁVEL","observacao":"","palavras":""},
"620081":{"codigo":"620081","codigoPdm":30248,"pdm":"Luva Cirúrgica","descricao":"LUVA CIRÚRGICA, MATERIAL: BORRACHA NATURAL - LÁTEX, SUPERFÍCIE: SUPERFÍCIE TEXTURIZADA, FORMATO: ANATÔMICO, PÓ: COM PÓ BIOABSORVÍVEL, COR: C/ COR, TAMANHO: Nº 6,5, APRESENTAçãO: EM PAR, ESTERILIDADE: ESTÉRIL, USO ÚNICO, EMBALAGEM: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"620082":{"codigo":"620082","codigoPdm":30248,"pdm":"Luva Cirúrgica","descricao":"LUVA CIRÚRGICA, MATERIAL: BORRACHA NATURAL - LÁTEX, SUPERFÍCIE: SUPERFÍCIE TEXTURIZADA, FORMATO: ANATÔMICO, PÓ: COM PÓ BIOABSORVÍVEL, COR: C/ COR, TAMANHO: Nº 7,0, APRESENTAçãO: EM PAR, ESTERILIDADE: ESTÉRIL, USO ÚNICO, EMBALAGEM: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"620083":{"codigo":"620083","codigoPdm":30248,"pdm":"Luva Cirúrgica","descricao":"LUVA CIRÚRGICA, MATERIAL: BORRACHA NATURAL - LÁTEX, SUPERFÍCIE: SUPERFÍCIE TEXTURIZADA, FORMATO: ANATÔMICO, PÓ: COM PÓ BIOABSORVÍVEL, COR: C/ COR, TAMANHO: Nº 7,5, APRESENTAçãO: EM PAR, ESTERILIDADE: ESTÉRIL, USO ÚNICO, EMBALAGEM: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"620084":{"codigo":"620084","codigoPdm":30248,"pdm":"Luva Cirúrgica","descricao":"LUVA CIRÚRGICA, MATERIAL: BORRACHA NATURAL - LÁTEX, SUPERFÍCIE: SUPERFÍCIE TEXTURIZADA, FORMATO: ANATÔMICO, PÓ: COM PÓ BIOABSORVÍVEL, COR: C/ COR, TAMANHO: Nº 8,0, APRESENTAçãO: EM PAR, ESTERILIDADE: ESTÉRIL, USO ÚNICO, EMBALAGEM: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"620085":{"codigo":"620085","codigoPdm":30248,"pdm":"Luva Cirúrgica","descricao":"LUVA CIRÚRGICA, MATERIAL: BORRACHA NATURAL - LÁTEX, SUPERFÍCIE: SUPERFÍCIE TEXTURIZADA, FORMATO: ANATÔMICO, PÓ: COM PÓ BIOABSORVÍVEL, COR: C/ COR, TAMANHO: Nº 8,5, APRESENTAçãO: EM PAR, ESTERILIDADE: ESTÉRIL, USO ÚNICO, EMBALAGEM: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"629673":{"codigo":"629673","codigoPdm":3222,"pdm":"Balança Pesar Pessoas","descricao":"BALANÇA PESAR PESSOAS, CAPACIDADE: 200 KG, DIMENSÃO PLATAFORMA: 80 X 70 CM, CARACTERÍSTICAS ADICIONAIS: MOSTRADOR LCD, ESTRUTURA: AÇO INOXIDÁVEL","observacao":"","palavras":""},
"485312":{"codigo":"485312","codigoPdm":30029,"pdm":"Máscara Cirúrgica","descricao":"MÁSCARA CIRÚRGICA, MATERIAL: NÃO TECIDO 100% POLIPROPILENO, FILTRO: ELEMENTO FILTRANTE INTERNO, EFICIÊNCIA: EFP MAIOR QUE 98% E BFE MAIOR QUE 95%, QUANTIDADE CAMADAS: MÍNIMO 3 CAMADAS, MODELO: AJUSTÁVEL, CLIPE NASAL, FORMATO: RETANGULAR, C/ PREGAS HORIZONTAIS, COR: C/ COR, TAMANHO: ADULTO, ESTERILIDADE: DESCARTÁVEL","observacao":"","palavras":""},
"620990":{"codigo":"620990","codigoPdm":1203,"pdm":"Avental","descricao":"AVENTAL, MATERIAL: TNT, TIPO: DESCARTÁVEL, COR: BRANCA, CARACTERÍSTICAS ADICIONAIS: COM MANGAS LONGAS COM PUNHO, GRAMATURA: 50 G/M2, APLICAÇÃO: PROTEÇÃO, TAMANHO: SOB MEDIDA","observacao":"","palavras":""},
"637928":{"codigo":"637928","codigoPdm":30428,"pdm":"Cadeira De Rodas Manual Para Locomoção","descricao":"CADEIRA DE RODAS MANUAL PARA LOCOMOÇÃO, MODELO CONSTRUTIVO: DOBRÁVEL, MATERIAL DA ESTRUTURA: LIGA DE ALUMÍNIO C/ REVESTIMENTO, RODAS DIANTEIRAS: RODÍZIOS, PNEU MACIÇO, RODAS TRASEIRAS: RODAS, PNEU MACIÇO, FREIOS: C/ TRAVAS, COMPONENTE DA RODA: C/ ARO DE PROPULSÃO, assento: IMPERMEÁVEL, ENCOSTO DORSAL: MÓVEL, APOIO DE BRAÇOS: MÓVEL, APOIO DE PÉS: MÓVEL, CAPACIDADE: DE 171 A 200 KG, TAMANHO: ADULTO","observacao":"","palavras":""},
"389557":{"codigo":"389557","codigoPdm":13653,"pdm":"Monitor Portátil","descricao":"MONITOR PORTÁTIL, OPERAÇÃO: DIGITAL, TIPO AMOSTRA: SANGUE CAPILAR, TIPO DE ANÁLISE: QUANTITATIVO DE GLICOSE, FAIXA DE OPERAÇÃO: ATÉ 600 MG/DL, TEMPO RESPOSTA: ATÉ 10 S, MEMÓRIA: 250 A 500 TESTES, COMPONENTES: COM LANCETAS, TIRAS, ACESSÓRIOS: LANCETADOR, SOLUÇÃO CONTROLE","observacao":"","palavras":""},
"437156":{"codigo":"437156","codigoPdm":790,"pdm":"Hipoclorito De Sódio","descricao":"HIPOCLORITO DE SÓDIO, ASPECTO FÍSICO: SOLUÇÃO AQUOSA, CONCENTRAÇÃO: ATÉ 2,5% DE CLORO ATIVO","observacao":"","palavras":""},
"389338":{"codigo":"389338","codigoPdm":8694,"pdm":"Lanceta","descricao":"LANCETA, MATERIAL LÂMINA: AÇO INOXIDÁVEL,PONTA AFIADA,TRIFACETADA, USO: DESCARTÁVEL, CARACTERÍSTICAS ADICIONAIS: ESTÉRIL, EMBALAGEM INDIVIDUAL, TIPO: ULTRA FINA","observacao":"","palavras":""},
"432468":{"codigo":"432468","codigoPdm":6960,"pdm":"Esfigmomanômetro","descricao":"ESFIGMOMANÔMETRO, AJUSTE: ANALÓGICO, ANERÓIDE, TIPO*: DE BRAÇO, FAIXA DE OPERAÇÃO: ATÉ 300 MMHG, MATERIAL BRAÇADEIRA: BRAÇADEIRA EM NYLON, TIPO FECHO: FECHO EM VELCRO, TAMANHO: ADULTO","observacao":"","palavras":""},
"438928":{"codigo":"438928","codigoPdm":379,"pdm":"Estetoscópio Uso Em Saúde","descricao":"ESTETOSCÓPIO, TIPO: BIAURICULAR, ACESSÓRIOS: OLIVAS ANATÔMICAS SILICONE, HASTE: HASTE AÇO INOX, TUBO: TUBO \"Y\" PVC, AUSCULTADOR: AUSCULTADOR DUPLO AÇO INOX","observacao":"","palavras":""},
"447083":{"codigo":"447083","codigoPdm":534,"pdm":"Muleta","descricao":"MULETA, MODELO: AXILAR, TIPO: APOIO DE BRAÇO, APOIO MÃO: APOIO DE MÃO, MATERIA PRIMA: EM POLÍMERO, HASTE: HASTE REGULÁVEL NA ALTURA, MATERIAL HASTE: EM ALUMÍNIO, PÉS: C/ PONTEIRA DE BORRACHA, TAMANHO*: TAMANHO ADULTO","observacao":"","palavras":""},
"621722":{"codigo":"621722","codigoPdm":30260,"pdm":"Cateter Nasal Para Oxigênio","descricao":"CATETER NASAL PARA OXIGÊNIO, MODELO: TIPO ÓCULOS, APLICAçãO: P/ OXIGENOTERAPIA, MATERIAL: TUBO PLÁSTICO C/ PRONGA DE SILICONE, CONECTOR: COMPATÍVEL C/ FONTE O2, TAMANHO: ADULTO, COMPRIMENTO: CERCA DE 1,5 M, ESTERILIDADE: NÃO ESTÉRIL, USO ÚNICO","observacao":"","palavras":""},
"252029":{"codigo":"252029","codigoPdm":1541,"pdm":"Fita Métrica Costura","descricao":"FITA MÉTRICA COSTURA, MATERIAL: POLIÉSTER E FIBRA VIDRO, COMPRIMENTO: 200 CM, COR: AMARELA","observacao":"","palavras":""},
"427495":{"codigo":"427495","codigoPdm":16325,"pdm":"Adipômetro","descricao":"ADIPÔMETRO, OPERAÇÃO: ANALÓGICO, MATERIAL: METAL, RESOLUÇÃO: RESOLUÇÃO 0,1 MM, FAIXA DE OPERAÇÃO: ATÉ 95 MM, PRESSÃO: CERCA DE 10 G/MM², TOLERÂNCIA: TOLERÂNCIA ATÉ 5 MM","observacao":"","palavras":""},
"339565":{"codigo":"339565","codigoPdm":18984,"pdm":"Reagente Para Diagnóstico Clínico 5","descricao":"REAGENTE PARA DIAGNÓSTICO CLÍNICO 5, TIPO DE ANÁLISE: QUANTITATIVO DE GLICOSE, CARACTERÍSTICAS ADICIONAIS: CAPILAR, APRESENTAÇÃO: TIRA","observacao":"","palavras":""},
"303292":{"codigo":"303292","codigoPdm":11750,"pdm":"Ringer","descricao":"RINGER, COMPOSIÇÃO: ASSOCIADO COM LACTATO DE SÓDIO, FORMA FARMACÊUTICA: SOLUÇÃO INJETÁVEL, CARACTERÍSTICA ADICIONAL: SISTEMA FECHADO","observacao":"","palavras":""},
"435801":{"codigo":"435801","codigoPdm":12670,"pdm":"Termômetro Clínico","descricao":"TERMÔMETRO CLÍNICO, AJUSTE: DIGITAL, ESCALA: ATÉ 45 °C, TIPO*: USO AXILAR E ORAL, COMPONENTES: C/ ALARMES, MEMÓRIA: MEMÓRIA ÚLTIMA MEDIÇÃO, EMBALAGEM: EMBALAGEM INDIVIDUAL","observacao":"","palavras":""},
"615779":{"codigo":"615779","codigoPdm":8774,"pdm":"Lençol Descartável Uso Hospitalar","descricao":"LENÇOL DESCARTÁVEL USO HOSPITALAR, MATERIA PRIMA: 100% POLIPROPILENO, NÃO TECIDO TNT, GRAMATURA 1: CERCA DE 30 G/M2, DIMENSOES: CERCA DE 180 X 220 CM, APRESENTAÇÃO 1: C/ ELÁSTICO","observacao":"","palavras":""},
"332930":{"codigo":"332930","codigoPdm":12848,"pdm":"Touca","descricao":"TOUCA, TIPO: DESCARTÁVEL, MATERIAL: POLIPROPILENO, COR: BRANCA, CARACTERÍSTICAS ADICIONAIS: TAMANHO ÚNICO COM ELÁSTICO","observacao":"","palavras":""},
"324112":{"codigo":"324112","codigoPdm":9837,"pdm":"Modelo Anatômico Para Fins Didáticos","descricao":"MODELO ANATÔMICO PARA FINS DIDÁTICOS, MATERIAL: POLIURETANO REVESTIDO DE POLIVINIL, FINALIDADE: TÓRAX ALONGADO P/REANIMAÇÃO ADULTO,TIPO TRONCO, TIPO: CABEÇA INCLINÁVEL P/ABRIR VIAS AÉREAS, APLICAÇÃO: PTS ORIENTAÇÃO ANATÔMICOS(ESTERNO,TÓRAX,XIFÓIDE), CARACTERÍSTICAS ADICIONAIS: MANOBRAS DE RESSUCITAÇÃO,3 PULMÕES,3 MÁSCARAS BOCA, OUTROS COMPONENTES: BOLSA NYLON,ALMOFADA PARA JOELHO","observacao":"","palavras":""},
"482420":{"codigo":"482420","codigoPdm":9837,"pdm":"Modelo Anatômico Para Fins Didáticos","descricao":"MODELO ANATÔMICO PARA FINS DIDÁTICOS, MATERIAL: PVC E POLÍMEROS FLEXIVEIS, FINALIDADE: MANOBRA DE HEIMLICH PARA TREINAMENTO DE RCP, TIPO: MANEQUIM BEBÊ, APLICAÇÃO: TREINAMENTO, CARACTERÍSTICAS ADICIONAIS: ANATOMIA DO TÓRAX, MAMILOS, COSTELAS, ESTERNO E PR, OUTROS COMPONENTES: CORPOS ESTRANHOS, PULMÕES DE REPOSIÇÃO, ACESSÓRIOS: BOLSA PARA TRANSPORTE","observacao":"","palavras":""},
"623231":{"codigo":"623231","codigoPdm":9458,"pdm":"Material Didatico - Esqueleto / Simulador Médico","descricao":"MATERIAL DIDATICO - ESQUELETO / SIMULADOR MÉDICO, TIPO: COLETE SIMULADOR DE TREINAMENTO DESENGASGO, MODELO: P/ MANOBRA DE HEIMLICH, CARACTERÍSTICA ADICIONAL: AJUSTÁVEL, MATERIAL: IMPERMEÁVEL, TAMANHO: INFANTIL, TIPO USO: REUTILIZÁVEL","observacao":"","palavras":""},
"479239":{"codigo":"479239","codigoPdm":9837,"pdm":"Modelo Anatômico Para Fins Didáticos","descricao":"MODELO ANATÔMICO PARA FINS DIDÁTICOS, MATERIAL: RESINA PLÁSTICA, FINALIDADE: SIMULAÇÃO DE FERIDAS, TIPO: FERIMENTOS COM E SEM HEMORRAGIA, APLICAÇÃO: TREINAMENTO, OUTROS COMPONENTES: ACESSÓRIOS DE MAQUIAGEM","observacao":"","palavras":""},
"485515":{"codigo":"485515","codigoPdm":19647,"pdm":"Sistema Para Compressão","descricao":"SISTEMA PARA COMPRESSÃO, TIPO: TORNIQUETE NÃO PNEUMÁTICO, APLICAÇÃO: TÁTICO, P/ ATENDIMENTO PRÉ HOSPITALAR, MODELO: CINTA EM NYLON, C/ COR, TIPO FECHO: AUTO AJUSTÁVEL C/ VELCRO, FIVELA E BARRA PRESSÃO, TIPO USO: REUSÁVEL","observacao":"","palavras":""},
"453234":{"codigo":"453234","codigoPdm":16887,"pdm":"Equipamentos Diversos Para Serviços Profissionais","descricao":"EQUIPAMENTOS DIVERSOS PARA SERVIÇOS PROFISSIONAIS, TIPO: TIMER DE TIRO PRÁTICO, PADRÃO: SINAL DE START AUDÍVEL PARA ATIRADOR, USO: INSTRUÇÃO E COMPETIÇÃO DE TIRO, CARACTERÍSTICAS ADICIONAIS 1: CARREGADOR DE BATERIA BIVOLT 110/220 V","observacao":"","palavras":""},
"483834":{"codigo":"483834","codigoPdm":14333,"pdm":"Abafador Ruído Auricular","descricao":"ABAFADOR RUÍDO AURICULAR, MATERIAL: POLIETILENO, FORMATO: CONCHA, CARACTERÍSTICAS ADICIONAIS: NÍVEL DE REDUÇÃO RUÍDO IGUAL OU SUPERIOR A 21 DB.","observacao":"","palavras":""},
"634184":{"codigo":"634184","codigoPdm":1377,"pdm":"Óculos Proteção","descricao":"ÓCULOS PROTEÇÃO, MATERIAL ARMAÇÃO: POLICARBONATO, TIPO PROTEÇÃO: AMPLA VISÃO, MATERIAL PROTEÇÃO: POLICARBONATO, TIPO LENTE: ANTI-RISCO, COR LENTE: INCOLOR, APLICAÇÃO: PROTEÇÃO GERAL","observacao":"","palavras":""},
"150913":{"codigo":"150913","codigoPdm":16657,"pdm":"Arma Não Letal","descricao":"ARMA NÃO LETAL, NOME: ARMA NÃO LETAL","observacao":"","palavras":""},
"635694":{"codigo":"635694","codigoPdm":9732,"pdm":"Microfone","descricao":"MICROFONE, TIPO: DE LAPELA, ALIMENTAÇÃO: BATERIA, RESPOSTA FREQÜÊNCIA: 20 HZ A 20 KHZ, CARACTERÍSTICAS ADICIONAIS: Conector Usb Com 2,4 Ghz, cancelamento de ruído e, APLICAÇÃO: CÂMERA, PADRÃO: OMNIDIRECIONAL, ACESSÓRIOS: 1 RECEPTOR E 2 TRANSMISSORES","observacao":"","palavras":""},
"635330":{"codigo":"635330","codigoPdm":906,"pdm":"Projetor Imagem","descricao":"PROJETOR IMAGEM, TIPO: a laser LCD com Lente Zoom manual, TIPO IMAGEM: transmissão 3D e 4K, TIPO TELA: (diagonal) 0,76–7,62 m (30–300 pol.), TIPO FOCO: manual F 1,60–2,12, f 15,30–24,64 mm, RESOLUÇÃO: 1920 X 1200 PX, CARACTERÍSTICAS ADICIONAIS: Com instalação completa incluindo o fornecimento d","observacao":"","palavras":""},
"480060":{"codigo":"480060","codigoPdm":6751,"pdm":"Acessório Equipamento Segurança","descricao":"ACESSÓRIO EQUIPAMENTO SEGURANÇA, TIPO: FREIO OITO, MATERIAL: AÇO INOX, APLICAÇÃO: EQUIPAMENTO PARA RAPEL, CARACTERÍSTICAS ADICIONAIS: CARGA 100 KN","observacao":"","palavras":""},
"607643":{"codigo":"607643","codigoPdm":9909,"pdm":"Mosquetão","descricao":"MOSQUETÃO, MATERIAL: AÇO, APLICAÇÃO: OPERAÇÕES DE RESGATE, CARACTERÍSTICAS ADICIONAIS: SISTEMA KEYLOCK, RESISTÊNCIA: 50 KN","observacao":"","palavras":""},
"608308":{"codigo":"608308","codigoPdm":6751,"pdm":"Acessório Equipamento Segurança","descricao":"ACESSÓRIO EQUIPAMENTO SEGURANÇA, TIPO: PLACA DE ANCORAGEM, MATERIAL: AÇO INOX, APLICAÇÃO: SALVAMENTO E RESGATE, CARACTERÍSTICAS ADICIONAIS: CARGA DE RUPTURA: 48KN, DIMENSÕES: 90 X 83 X 6 MM","observacao":"","palavras":""},
"346541":{"codigo":"346541","codigoPdm":7578,"pdm":"Fita Tubular","descricao":"FITA TUBULAR, MATERIAL: POLIAMIDA, LARGURA: 20 MM, COMPRIMENTO: 120 CM, CARACTERÍSTICAS ADICIONAIS: FECHADA EM FORMATO DE ANEL","observacao":"","palavras":""},
"336022":{"codigo":"336022","codigoPdm":11283,"pdm":"Corda Salvamento","descricao":"CORDA SALVAMENTO, MATERIAL: POLIAMIDA E POLIPROPILENO, TIPO: TRANÇADO, DIÂMETRO: 12 MM, CAPACIDADE PESOS: ATÉ 2.200 KG","observacao":"","palavras":""},
"485741":{"codigo":"485741","codigoPdm":7578,"pdm":"Fita Tubular","descricao":"FITA TUBULAR, MATERIAL: POLIÉSTER, LARGURA: 20 MM, CARGA RUPTURA MÍNIMA: 22 KN, NORMAS TÉCNICAS: ISO 9002, CE E UIAA, COMPRIMENTO: 150 CM, CARACTERÍSTICAS ADICIONAIS: FECHADA EM FORMATO DE ANEL","observacao":"","palavras":""},
"484543":{"codigo":"484543","codigoPdm":1372,"pdm":"Capacete Segurança","descricao":"CAPACETE SEGURANÇA, MATERIAL: ACRILONITRILA-BUTADIENO-ESTIRENO (ABS), APLICAÇÃO: GRUPO DE SALVAMENTO, CARACTERÍSTICAS ADICIONAIS: TIPO III, CLASSE.A SEM ABA, SUPORTE PARA LANTERNA","observacao":"","palavras":""},
"av-3":{"codigo":null,"codigoPdm":null,"pdm":"Placa de ancoragem de alumínio, 5 + 3 furos","descricao":"O catálogo não tem placa de alumínio com esses furos","observacao":"","palavras":""},
"av-4":{"codigo":null,"codigoPdm":null,"pdm":"Placa de ancoragem de alumínio, 4 furos","descricao":"O catálogo não tem placa de alumínio com esses furos","observacao":"","palavras":""},
"485318":{"codigo":"485318","codigoPdm":11283,"pdm":"Corda Salvamento","descricao":"CORDA SALVAMENTO, MATERIAL: POLIAMIDA, TIPO: CORDELETE, DIÂMETRO: 7 MM, CAPACIDADE PESOS: MÍNIMO 13 KN KN","observacao":"","palavras":""},
"607738":{"codigo":"607738","codigoPdm":9909,"pdm":"Mosquetão","descricao":"MOSQUETÃO, MATERIAL: AÇO, TRATAMENTO SUPERFICIAL: ZINCADO AMARELO, APLICAÇÃO: OPERAÇÕES DE RESGATE, CARACTERÍSTICAS ADICIONAIS: SIDEUP AÇO OVAL TRAVA ROSCA, RESISTÊNCIA: 25 KN","observacao":"","palavras":""},
"607736":{"codigo":"607736","codigoPdm":9909,"pdm":"Mosquetão","descricao":"MOSQUETÃO, MATERIAL: ALUMÍNIO, APLICAÇÃO: OPERAÇÕES DE RESGATE, CARACTERÍSTICAS ADICIONAIS: SEM TRAVA CURVO USCLIMB CE EN, RESISTÊNCIA: 25 KN","observacao":"","palavras":""},
"av-5":{"codigo":null,"codigoPdm":null,"pdm":"Freio oito de alumínio","descricao":"O catálogo só tem freio oito de aço inox","observacao":"","palavras":""},
"623856":{"codigo":"623856","codigoPdm":14270,"pdm":"Blocante Segurança","descricao":"BLOCANTE SEGURANÇA, MATERIAL: AÇO/ALUMÍNIO, TIPO: DESCENSOR, DIÂMETRO CORDA APLICÁVEL: 12,5 MM, APLICAÇÃO: SALVAMENTO EM ALTURAS, CARACTERÍSTICAS ADICIONAIS: FUNÇÃO ANTI-PÂNICO - TIPO ID","observacao":"","palavras":""},
"av-130818":{"codigo":null,"codigoPdm":2246,"pdm":"Alca Salvamento ( Sling )","descricao":"O código 130818 está suspenso no catálogo","observacao":"","palavras":""},
"624027":{"codigo":"624027","codigoPdm":1661,"pdm":"Acessório / Peça Mergulho","descricao":"ACESSÓRIO / PEÇA MERGULHO, TIPO: NADADEIRAS, MATERIAL: BORRACHA VULCANIZADA, COR: VERMELHA, DIMENSÕES: 32 A 29 CM, CARACTERíSTICAS ADICIONAIS: CONFORME ANEXO, USO: RESGATE, APLICAÇÃO: SALVAMENTO MARITIMO","observacao":"","palavras":""},
"606289":{"codigo":"606289","codigoPdm":1661,"pdm":"Acessório / Peça Mergulho","descricao":"ACESSÓRIO / PEÇA MERGULHO, TIPO: BOCAL, MATERIAL: SILICONE, CARACTERíSTICAS ADICIONAIS: TAMANHO PADRÃO COM ENCAIXE UNIVERSAL, USO: PARA SNORKEL REGULADOR DE MERGULHO, APLICAÇÃO: EQUIPAMENTO DE MERGULHO","observacao":"","palavras":""},
"611981":{"codigo":"611981","codigoPdm":7671,"pdm":"Flutuador De Uso Pessoal","descricao":"FLUTUADOR DE USO PESSOAL, MATERIAL: POLIETILENO, TIPO: LIFE-BELT, MODELO: SALSICHÃO, COR: LARANJA, DIMENSÕES: 1000 X 15 X 8,5 MM","observacao":"","palavras":""},
"637010":{"codigo":"637010","codigoPdm":5350,"pdm":"Colete Salva-Vidas","descricao":"COLETE SALVA-VIDAS, TIPO: INFLÁVEL, CAPACIDADE: 130 KG, CARACTERÍSTICAS ADICIONAIS: CONFORME MODELO, TAMANHO: SOB MEDIDA","observacao":"","palavras":""},
"301231":{"codigo":"301231","codigoPdm":5350,"pdm":"Colete Salva-Vidas","descricao":"COLETE SALVA-VIDAS, TIPO: 4, CAPACIDADE: 130 KG, CARACTERÍSTICAS ADICIONAIS: NÃO INFLÁVEL","observacao":"","palavras":""},
"av-2":{"codigo":null,"codigoPdm":null,"pdm":"Motosserra a bateria","descricao":"As do catálogo são de 18 V","observacao":"","palavras":""},
"465943":{"codigo":"465943","codigoPdm":9831,"pdm":"Mochila","descricao":"MOCHILA, MATERIAL: NYLON, CAPACIDADE: 55 L, QUANTIDADE COMPARTIMENTOS: 5 UN, APLICAÇÃO: COMBATE E RAPEL, ALTURA: 58 CM, LARGURA: 29 CM, PROFUNDIDADE: 21 CM, CARACTERÍSTICAS ADICIONAIS: PERSONALIZADA CONFORME MODELO, TIPO ALÇA: REGULÁVEIS","observacao":"","palavras":""},
"639732":{"codigo":"639732","codigoPdm":419,"pdm":"Luva De Proteção","descricao":"LUVA DE PROTEÇÃO, MATERIAL: ARAMIDA, APLICAÇÃO: AERONÁUTICO, TAMANHO: VARIADOS, COR: VERDE, CARACTERÍSTICAS ADICIONAIS: ANTICHAMAS, TIPO: SENSÍVEL AO TOQUE, TIPO USO: MILITAR","observacao":"","palavras":""},
"622700":{"codigo":"622700","codigoPdm":1415,"pdm":"Bota Segurança","descricao":"BOTA SEGURANÇA, MATERIAL: POLIÉSTER/POLIAMIDA, MATERIAL SOLA: BORRACHA ALTA RESISTÊNCIA E ALTA ADERÊNCIA, TAMANHO: SOB MEDIDA, TIPO CANO: MEIO CANO, TIPO C, TIPO USO: PROTEÇÃO, CARACTERÍSTICAS ADICIONAIS: TÁTICA, FECHAMENTO POR ATACADORES, APLICAÇÃO: POLICIAL","observacao":"","palavras":""},
"603356":{"codigo":"603356","codigoPdm":1364,"pdm":"Macacão","descricao":"MACACÃO, MATERIAL: BRIM, COR: VERDE BANDEIRA, TAMANHO: 54, CARACTERÍSTICAS ADICIONAIS: PROTEÇÃO OMBROS/JOELHO/COTOVELO E ELÁSTICO CINTURA, QUANTIDADE BOLSOS: 5 UN, POSIÇÃO BOLSOS: 3 FRONTAIS E 2 TRASEIROS","observacao":"","palavras":""},
"483232":{"codigo":"483232","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 180 CV, CAPACIDADE PASSAGEIRO: 5, QUANTIDADE PORTAS: 4, TIPO TRAÇÃO: 4X4, COR: BRANCA, MODELO: 0 (ZERO) KM","observacao":"8 marcas atendem · Poer, Toro e Rampage diesel, Dakota, Hilux, Triton, S10, Ranger V6, Amarok","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"610265":{"codigo":"610265","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 160 CV, CAPACIDADE PASSAGEIRO: 5, CARGA ÚTIL: 1000 L, QUANTIDADE PORTAS: 4, CARACTERÍSTICAS ADICIONAIS: TRIO ELÉTRICO (VIDRO,TRAVA,ALARME),FARÓIS DE NEBLI, MODELO: CABINE DUPLA, TIPO CAMBIO: AUTOMÁTICO, OPCIONAIS: AR-CONDICIONADO, RÁDIO E ENTRADA USB FRONTAL","observacao":"8 marcas atendem · Toro e Rampage diesel, Hilux, S10, Ranger, Triton, Dakota, Poer. Cadastro com erro na carga útil e sem tração definida","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"602246":{"codigo":"602246","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 160 CV, CAPACIDADE PASSAGEIRO: 5, CARGA ÚTIL: MÍNIMO 1000 KG, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE DUPLA, COR: BRANCA, TIPO CAMBIO: AUTOMÁTICO, CAPACIDADE TANQUE COMBUSTÍVEL: MINIMO 75 L","observacao":"6 marcas atendem · Hilux, S10, Ranger, Triton, Dakota, Poer","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"487690":{"codigo":"487690","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 110 CV, CARGA ÚTIL: 750 KG, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE SIMPLES, COR: CAMUFLADA, MODELO: 0 (ZERO) KM","observacao":"3 marcas atendem · Hilux, S10, Ranger (cabine simples)","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"487689":{"codigo":"487689","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 129 CV, CARGA ÚTIL: 500 KG, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE SIMPLES, COR: CAMUFLADA, MODELO: 0 (ZERO) KM","observacao":"3 marcas atendem · Hilux, S10, Ranger (cabine simples)","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"361419":{"codigo":"361419","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 100 CV, CAPACIDADE PASSAGEIRO: 5, QUANTIDADE PORTAS: 4, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE DUPLA,AR CONDICIONADO, GARANTIA DE 1 ANO OU, MODELO: 0 (ZERO) KM, OPCIONAIS: PROTETOR CARTER,ESTRIBO,CAPOTA MARÍTIMA,SANTO ANTÔ","observacao":"8 marcas atendem · Todas as diesel 4x4 de cabine dupla","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"292214":{"codigo":"292214","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: TURBO DIESEL, TIPO DIREÇÃO: HIDRÁULICA, CARGA ÚTIL: 1000 KG, CAPACIDADE PASSAGEIRO: 5, TIPO REFRIGERAÇÃO: AR QUENTE E AR FRIO, TIPO FREIO: SISTEMA ABS NAS QUATRO RODAS, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE DUPLA/AIR BAG/ALARME/ACIONAMENTO ELÉTRICO","observacao":"7 marcas atendem · Hilux, S10, Ranger, Triton, Dakota, Poer, Amarok","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"233460":{"codigo":"233460","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, 4 CILINDROS, TIPO DIREÇÃO: HIDRÁULICA, CAPACIDADE PASSAGEIRO: 5, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CAMIONETE COM CARROCERIA, CABINE: DUPLA, COR: BRANCA","observacao":"8 marcas atendem · Hilux, S10, Ranger 2.0, Triton, Dakota, Poer, Toro e Rampage diesel","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"601832":{"codigo":"601832","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: 140 CV, CARGA ÚTIL: 750 KG, CAPACIDADE PASSAGEIRO: 5, QUANTIDADE PORTAS: 4, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE DUPLA, COR: VERDE","observacao":"8 marcas atendem · Todas as diesel 4x4 de cabine dupla","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"611520":{"codigo":"611520","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: 190 CV, CAPACIDADE PASSAGEIRO: 5, TIPO TRAÇÃO: 4X4, QUANTIDADE PORTAS: 4, COR: PRETA, MODELO: CABINE DUPLA, TIPO CAMBIO: AUTOMÁTICO","observacao":"6 marcas atendem · Toro, Rampage, Dakota, Hilux, Triton, S10. Potência fixada em 190 cv: pode limitar modelos","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"473044":{"codigo":"473044","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: DIESEL, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: MÍNIMA 160 CV, CARGA ÚTIL: MÍNIMO 1200 KG, CAPACIDADE PASSAGEIRO: 2, QUANTIDADE PORTAS: 2, TIPO TRAÇÃO: 4X4, CARACTERÍSTICAS ADICIONAIS: CABINE SIMPLES, COR: PRATA, MODELO: 0 (ZERO) KM","observacao":"3 marcas atendem · Hilux, S10, Ranger (cabine simples). Carga no limite dos modelos: a CGLIC confirma","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"639842":{"codigo":"639842","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: FLEX, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: 100 CV, CAPACIDADE PASSAGEIRO: 5, CARGA ÚTIL: 600 KG, TIPO TRAÇÃO: 4 X 2, QUANTIDADE PORTAS: 4, COR: BRANCA, TIPO CAMBIO: AUTOMÁTICO, MODELO: 0 (ZERO) KM, OPCIONAIS: pneus no mínimo 175x70x14, CARACTERÍSTICAS ADICIONAIS: Capota marítima, protetor de caçamba, protetor de","observacao":"2 marcas atendem · Strada cabine dupla, Montana, Toro flex","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"629610":{"codigo":"629610","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: FLEX, TIPO DIREÇÃO: ELÉTRICA, POTÊNCIA MOTOR: 115 CV, CAPACIDADE PASSAGEIRO: 5, CARGA ÚTIL: 600 KG, TIPO TRAÇÃO: 4 X 2, QUANTIDADE PORTAS: 4, CARACTERÍSTICAS ADICIONAIS: freios abs, airbags frontais e laterais, COR: BRANCA, MODELO: 0 (ZERO) KM, TIPO CAMBIO: AUTOMÁTICO","observacao":"2 marcas atendem · Montana, Strada Turbo cabine dupla, Toro flex","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"463232":{"codigo":"463232","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: FLEX, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: 120 CV, CAPACIDADE PASSAGEIRO: 5, QUANTIDADE PORTAS: 4, TIPO TRAÇÃO: 4 X 2, COR: BRANCA, MODELO: 0 (ZERO) KM","observacao":"2 marcas atendem · Montana, Strada Turbo cabine dupla, Toro flex","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"486410":{"codigo":"486410","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: FLEX, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: 86 CV, CARGA ÚTIL: 650 KG, CAPACIDADE PASSAGEIRO: 2, QUANTIDADE PORTAS: 2, CARACTERÍSTICAS ADICIONAIS: VIDROS E TRAVAS ELÉTRICAS, COR: BRANCA","observacao":"2 marcas atendem · Strada Cabine Plus, Saveiro cabine simples","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"615221":{"codigo":"615221","codigoPdm":14419,"pdm":"Veículo Pick-Up","descricao":"VEÍCULO PICK-UP, TIPO MOTOR: FLEX, TIPO DIREÇÃO: HIDRÁULICA, POTÊNCIA MOTOR: 116 CV, CAPACIDADE PASSAGEIRO: 2, CARGA ÚTIL: 664 KG, MODELO: 0 (ZERO) KM, OPCIONAIS: RODA DE LIGA LEVE; SENSOR DE ESTACIONAMENTO, CÂM","observacao":"1 marca atende · Saveiro cabine simples. Só um modelo atende: restringe a competição","palavras":"pick-up, pickup, pick up, picape, caminhonete, camionete, viatura"},
"629676":{"codigo":"629676","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: ARAMIDA/POLIETILENO, LARGURA: 91 A 99 CM, NÍVEL PROTEÇÃO: III-A","observacao":"Nível III-A · um código por tamanho. Um código por tamanho (629674 a 629678): inclua um item para cada tamanho.","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"629674":{"codigo":"629674","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: ARAMIDA/POLIETILENO, LARGURA: 107 A 114 CM, NÍVEL PROTEÇÃO: III-A","observacao":"Nível III-A","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"629675":{"codigo":"629675","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: ARAMIDA/POLIETILENO, LARGURA: 99 A 107 CM, NÍVEL PROTEÇÃO: III-A","observacao":"Nível III-A","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"629677":{"codigo":"629677","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: ARAMIDA/POLIETILENO, LARGURA: 84 A 91 CM, NÍVEL PROTEÇÃO: III-A","observacao":"Nível III-A","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"629678":{"codigo":"629678","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: ARAMIDA/POLIETILENO, LARGURA: 76 a 84 CM, NÍVEL PROTEÇÃO: III-A","observacao":"Nível III-A","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"398266":{"codigo":"398266","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: KEVLAR, COMPRIMENTO: 50 CM, LARGURA: 86 A 102 CM, NÍVEL PROTEÇÃO: III-A, CARACTERÍSTICAS ADICIONAIS: USO OSTENSIVO, RESISTENTE À ÀGUA","observacao":"Nível III-A · tamanho único","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"299551":{"codigo":"299551","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: 100% POLIETILENO, TIPO USO: DISSIMULADO, TAMANHO: GRANDE, COMPRIMENTO: 52 CM, LARGURA: 96 A 110 CM, ÁREA PROTEÇÃO: 3.894 MM2","observacao":"Só no tamanho grande. Nível de proteção não informado no catálogo.","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"631017":{"codigo":"631017","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: Cordura com revestimento de PU, LARGURA: 65 CM, NÍVEL PROTEÇÃO: NIJ STD 0101.06, CARACTERÍSTICAS ADICIONAIS: Capa camuflada, painéis e placas balísticas,","observacao":"Norma NIJ 0101.06 · um código por largura. O catálogo cita a norma sem dizer o nível: a CGLIC confirma.","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"631015":{"codigo":"631015","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: Cordura com revestimento de PU, LARGURA: 61 CM, NÍVEL PROTEÇÃO: NIJ STD 0101.06, CARACTERÍSTICAS ADICIONAIS: Capa camuflada, painéis e placas balísticas,","observacao":"Norma NIJ 0101.06","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"631016":{"codigo":"631016","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: Cordura com revestimento de PU, LARGURA: 69 CM, NÍVEL PROTEÇÃO: NIJ STD 0101.06, CARACTERÍSTICAS ADICIONAIS: Capa camuflada, painéis e placas balísticas,","observacao":"Norma NIJ 0101.06","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"631018":{"codigo":"631018","codigoPdm":1431,"pdm":"Colete Prova Tiro","descricao":"COLETE PROVA TIRO, MATERIAL: Cordura com revestimento de PU, LARGURA: 57 CM, NÍVEL PROTEÇÃO: NIJ STD 0101.06, CARACTERÍSTICAS ADICIONAIS: Capa camuflada, painéis e placas balísticas,","observacao":"Norma NIJ 0101.06","palavras":"colete, balistico, prova de tiro, protecao balistica"},
"629951":{"codigo":"629951","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 438,8 MM, PESO MÁXIMO: 1.229 G, VELOCIDADE ASCENSÃO VERTICAL: 6 A 10 M/S, CARACTERÍSTICAS ADICIONAIS: CONTROLE REMOTO, CARREGADOR, DETETOR DE OBSTÁCULOS","observacao":"Uso geral de monitoramento","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"631111":{"codigo":"631111","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"veículos teleguiados, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 434 MM, VELOCIDADE ASCENSÃO VERTICAL: 8 M/S, PESO MÁXIMO: 1.100 G, CARACTERÍSTICAS ADICIONAIS: CONTROLE REMOTO, CARREGADOR, DETETOR OBSTÁCULOS, C","observacao":"Uso geral","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"614916":{"codigo":"614916","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 350 MM, PESO MÁXIMO: 1.375 G, VELOCIDADE ASCENSÃO VERTICAL: 6 M/S, CARACTERÍSTICAS ADICIONAIS: CMOS DE 20 MEGAPIXELS DE 1POL, CÂMERA 4K","observacao":"Imagem de alta resolução","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"643439":{"codigo":"643439","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"veículos teleguiados, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 motores, com hélices, TAMANHO DIAGONAL: 387,50 MM, COMPRIMENTO: 307 MM, VELOCIDADE ASCENSÃO VERTICAL: 10 M/S, COMPONENTES: 1 D?? ??tr??? 4T; 1 D?? ??tr??? 4 ??r??? Bateria;, PESO MÁXIMO: 1.219 G, CARACTERÍSTICAS ADICIONAIS: altitude máxima de voo de 6.000 metros; autonomia","observacao":"Os componentes citam marca e modelo. O catálogo cita marca e modelo: restringe a competição.","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"638679":{"codigo":"638679","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"veículos teleguiados, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 438,8 MM, COMPRIMENTO: 307 MM, VELOCIDADE ASCENSÃO VERTICAL: 10 M/S, COMPONENTES: Controle Remoto, Sistema GNSS multi-constelação, C, PESO MÁXIMO: 1.430 G, CARACTERÍSTICAS ADICIONAIS: Hub de Carregamento e Sistema de detecção de obstá","observacao":"Navegação precisa, sem térmica","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"640533":{"codigo":"640533","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"veículos teleguiados, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 438,8 MM, COMPRIMENTO: 307 MM, VELOCIDADE ASCENSÃO VERTICAL: 21 M/S, COMPONENTES: BATERIAS, CÂMERAS DE ALTA RESOLUÇÃO, GNSS MÚLTIPLO, PESO MÁXIMO: 1.430 G","observacao":"Sem térmica","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"629952":{"codigo":"629952","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 298 MM, PESO MÁXIMO: 249 G, VELOCIDADE ASCENSÃO VERTICAL: 3 A 5 M/S, CARACTERÍSTICAS ADICIONAIS: CONTROLE REMOTO, CARREGADOR, DETETOR OBSTÁCULOS, C","observacao":"Abaixo de 250 g","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"624448":{"codigo":"624448","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 170 MM, COMPRIMENTO: 148 MM, PESO MÁXIMO: 250 G, VELOCIDADE ASCENSÃO VERTICAL: 5 M/S","observacao":"Leve","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"625399":{"codigo":"625399","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 380,1 MM, COMPRIMENTO: 347,5 MM, PESO MÁXIMO: 1.100 G, MATERIAL: POLIESTIRENO EXPANDIDO (EPS) ALTA RESISTÊNCIA, VELOCIDADE ASCENSÃO VERTICAL: 8 M/S, CARACTERÍSTICAS ADICIONAIS: GEORREFERENCIAMENTO, SENSOR MULTIESPECTRAL CMOS DE","observacao":"Mapeamento","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"606253":{"codigo":"606253","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE ASA FIXA), QUANTIDADE MOTORES: 01, TAMANHO DIAGONAL: 120 CM, PESO MÁXIMO: 4 KG, CARACTERÍSTICAS ADICIONAIS: GEORREFERENCIAMENTO, CÂMERA, CONTROLE REMOTO","observacao":"Áreas grandes","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"629953":{"codigo":"629953","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"AERONAVES TELEGUIADAS, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 668 MM, PESO MÁXIMO: 4.069 G, VELOCIDADE ASCENSÃO VERTICAL: 5 A 6 M/S, CARACTERÍSTICAS ADICIONAIS: CONTROLE REMOTO, DETETOR OBSTÁCULOS, CARREGADOR, C","observacao":"Mais autonomia e carga","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"631110":{"codigo":"631110","codigoPdm":16741,"pdm":"Veículos Teleguiados","descricao":"veículos teleguiados, TIPO: AERONAVE REMOTAMENTE PILOTADA (DRONE), QUANTIDADE MOTORES: 4 MOTORES, TAMANHO DIAGONAL: 1.218 MM, VELOCIDADE ASCENSÃO VERTICAL: 10 M/S, PESO MÁXIMO: 17 KG, CARACTERÍSTICAS ADICIONAIS: CONTROLE REMOTO, CARREGADOR, DETETOR OBSTÁCULOS, C","observacao":"Carga leve (boia, kit)","palavras":"drone, vant, aeronave, rpa, arp, multirrotor, teleguiado"},
"249209":{"codigo":"249209","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: PORTÁTIL, POTÊNCIA: 1 A 5 W, QUANTIDADE CANAIS: 16 UN, FREQÜÊNCIA MODULAÇÃO: 136 A 174 MHZ, ALCANCE MÁXIMO: ÁREA LIVRE 3.000 / 4.000 M, FONTE ALIMENTAÇÃO: BATERIA RECARREGÁVEL 7,5 VOLTS, CARACTERÍSTICAS ADICIONAIS: IDENTIFICAÇÃO CHAMADA, SINAL E ALARME EMERGÊNCIA,, PESO: 250 G, OPERAÇÃO: VHF","observacao":"VHF 136 a 174 MHz","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"356650":{"codigo":"356650","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: PORTÁTIL, POTÊNCIA: 5 W, QUANTIDADE CANAIS: 16 UN, FREQÜÊNCIA MODULAÇÃO: 148 A 174 MHZ, FONTE ALIMENTAÇÃO: BATERIA RECARREGÁVEL, CARACTERÍSTICAS ADICIONAIS: SUPORTE ORELHA, MICROFONE, PTT, ACESSÓRIOS: CARREGADOR RÁPIDO BIVOLT, CLIPE CINTO, FONE OUVIDO","observacao":"VHF 148 a 174 MHz","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"288774":{"codigo":"288774","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: PORTÁTIL, POTÊNCIA: 5 W, QUANTIDADE CANAIS: 16 UN, FREQÜÊNCIA MODULAÇÃO: VHF - 148 A 174 MHZ, ACESSÓRIOS: BATERIA COM CARREGADOR","observacao":"VHF 148 a 174 MHz","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"639606":{"codigo":"639606","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: PORTÁTIL, POTÊNCIA: 2 W, QUANTIDADE CANAIS: 8 UN, FREQÜÊNCIA MODULAÇÃO: 450 - 470 MHZ, ALCANCE MÁXIMO: 5 KM, FONTE ALIMENTAÇÃO: BATERIA RECARREGÁVEL, ACESSÓRIOS: FONE DE OUVIDO C/ SUPORTE DE ORELHA; MICROFONE C/","observacao":"UHF 450 a 470 MHz, 5 km","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"603278":{"codigo":"603278","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: MÓVEL, POTÊNCIA: 5 W, FREQÜÊNCIA MODULAÇÃO: 380-400MHZ, ALCANCE MÁXIMO: 30 KM, FONTE ALIMENTAÇÃO: ELETRICIDADE, CARACTERÍSTICAS ADICIONAIS: PADRÃO TETRA, COM PTT, MODO TRONCALIZADO OU DIRETO","observacao":"380 a 400 MHz, 30 km. Exige rede TETRA na região.","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"239830":{"codigo":"239830","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: MÓVEL VEICULAR, POTÊNCIA: 45 W, FREQÜÊNCIA MODULAÇÃO: 136 A 174 MHZ HZ, CARACTERÍSTICAS ADICIONAIS: ANTENAS VEICULAR, OPERAÇÃO: VHF / FM","observacao":"VHF 136 a 174 MHz","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"237591":{"codigo":"237591","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: FIXO, POTÊNCIA: 40 W, QUANTIDADE CANAIS: 4 UN, FREQÜÊNCIA MODULAÇÃO: DE 136VHF A 174MHZ HZ, ALCANCE MÁXIMO: 30.000 M, FONTE ALIMENTAÇÃO: ELETRICIDADE, CARACTERÍSTICAS ADICIONAIS: COM BLOQUEIO DE CANAL OCUPADO, ELIMINAÇÃO DE CANAL","observacao":"VHF 136 a 174 MHz","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"272647":{"codigo":"272647","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: FIXO, POTÊNCIA: 45 W, QUANTIDADE CANAIS: 64 UN, FREQÜÊNCIA MODULAÇÃO: 136 A 174 MHZ, ALCANCE MÁXIMO: 70.000 M, FONTE ALIMENTAÇÃO: ELETRICIDADE, CARACTERÍSTICAS ADICIONAIS: COMPATÍVEL COM MODELO MOTOROLA M120 E GM300, COM","observacao":"Cita compatibilidade com modelos de uma marca. O catálogo cita modelos de uma marca: pode restringir.","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"636606":{"codigo":"636606","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: PORTÁTIL, POTÊNCIA: 1.500 W, FREQÜÊNCIA MODULAÇÃO: 1616 MHZ A 1626.5 MHZ, ALCANCE MÁXIMO: GLOBAL, FONTE ALIMENTAÇÃO: BATERIA RECARREGÁVEL, ACESSÓRIOS: BATERIA RECARREGÁVEL; CARREGADOR DE MESA E FONTE;, CARACTERÍSTICAS ADICIONAIS: FUNÇÃO PTT, CONSTELAÇÃO IRIDIUM, ÓRBITA LEO, GPS,","observacao":"Satélite. Exige plano de serviço satelital.","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"},
"630301":{"codigo":"630301","codigoPdm":1172,"pdm":"Rádio Transceptor","descricao":"RÁDIO TRANSCEPTOR, TIPO: PORTÁTIL, POTÊNCIA: 5 W, QUANTIDADE CANAIS: 200 UN, FREQÜÊNCIA MODULAÇÃO: 118,000 - 136,975 MHz, ALCANCE MÁXIMO: 20 KM, FONTE ALIMENTAÇÃO: ELETRICIDADE, CARACTERÍSTICAS ADICIONAIS: Relação sinal ruído maior que 35 db, ACESSÓRIOS: Bateria, carregador, fone de ouvido e antena, ALCANCE MÍNIMO: 10 KM","observacao":"Comunicação com aeronaves","palavras":"radio, transceptor, ht, comunicador, walkie, tetra"}
},"finalidades":[
{"nome":"Atendimento pré-hospitalar (APH)","uso":"Resgate e primeiros socorros fora do hospital","itens":[{"k":"624506","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"615484","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"453800","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"456412","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"456413","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"611258","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"638149","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"615327","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"628390","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"628389","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"628387","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"av-0","papel":"Código em avaliação","inst":["pm","cbm"],"adaptacoes":[]},{"k":"613767","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"627905","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"628243","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"456408","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"452237","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"452238","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"452232","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"452233","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"483880","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"601573","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"631759","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"631747","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"av-1","papel":"Código em avaliação","inst":["pm","cbm"],"adaptacoes":[]}]},
{"nome":"Ambulatório e enfermaria","uso":"Atendimento e avaliação de saúde do efetivo","itens":[{"k":"441987","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"397423","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"397422","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"397421","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"620081","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"620082","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"620083","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"620084","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"620085","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"629673","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"485312","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"620990","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"637928","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"389557","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"437156","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"389338","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"432468","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"438928","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"447083","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"621722","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"252029","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"427495","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"339565","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"303292","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"435801","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"615779","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]},{"k":"332930","papel":"Indicado","inst":["pm","cbm","pci"],"adaptacoes":[]}]},
{"nome":"Instrução de APH","uso":"Simuladores e material de aula","itens":[{"k":"324112","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"482420","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"623231","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"479239","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"485515","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]}]},
{"nome":"Instrução de tiro e abordagem","uso":"Estande de tiro e treino sem arma real","itens":[{"k":"453234","papel":"Indicado","inst":["pm","pc"],"adaptacoes":[]},{"k":"483834","papel":"Indicado","inst":["pm","pc"],"adaptacoes":[]},{"k":"634184","papel":"Indicado","inst":["pm","pc"],"adaptacoes":[]},{"k":"150913","papel":"Indicado","inst":["pm","pc"],"adaptacoes":[]}]},
{"nome":"Aulas, palestras e cerimônias","uso":"Som e projeção","itens":[{"k":"635694","papel":"Indicado","inst":["ssp"],"adaptacoes":[]},{"k":"635330","papel":"Indicado","inst":["ssp"],"adaptacoes":[]}]},
{"nome":"Salvamento em altura e com cordas","uso":"Rapel, ancoragem e descida de aeronave","itens":[{"k":"480060","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"607643","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"608308","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"346541","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"336022","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"485741","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"484543","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"av-3","papel":"Código em avaliação","inst":["pm","cbm"],"adaptacoes":[]},{"k":"av-4","papel":"Código em avaliação","inst":["pm","cbm"],"adaptacoes":[]},{"k":"485318","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"607738","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"607736","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"av-5","papel":"Código em avaliação","inst":["pm","cbm"],"adaptacoes":[]},{"k":"623856","papel":"Indicado","inst":["pm","cbm"],"adaptacoes":[]},{"k":"av-130818","papel":"Código em avaliação","inst":["pm","cbm"],"adaptacoes":[]}]},
{"nome":"Salvamento aquático","uso":"Rios, mar e áreas alagadas","itens":[{"k":"624027","papel":"Indicado","inst":["cbm"],"adaptacoes":[]},{"k":"606289","papel":"Indicado","inst":["cbm"],"adaptacoes":[]},{"k":"611981","papel":"Indicado","inst":["cbm"],"adaptacoes":[]},{"k":"637010","papel":"Indicado","inst":["cbm"],"adaptacoes":[]},{"k":"301231","papel":"Indicado","inst":["cbm"],"adaptacoes":[]}]},
{"nome":"Tripulação e apoio a operações aéreas","uso":"Proteção da tripulação e área de pouso","itens":[{"k":"av-2","papel":"Código em avaliação","inst":["pm","pc","cbm"],"adaptacoes":[]},{"k":"465943","papel":"Indicado","inst":["pm","pc","cbm"],"adaptacoes":[]},{"k":"639732","papel":"Indicado","inst":["pm","pc","cbm"],"adaptacoes":[]},{"k":"622700","papel":"Indicado","inst":["pm","pc","cbm"],"adaptacoes":[]},{"k":"603356","papel":"Indicado","inst":["pm","pc","cbm"],"adaptacoes":[]}]},
{"nome":"Patrulhamento ostensivo","uso":"Urbano e rodoviário","itens":[{"k":"483232","papel":"Indicado","inst":["pm"],"adaptacoes":["Grafismo e sinalizador","Sirene","Rádio"]},{"k":"610265","papel":"Alternativa","inst":["pm"],"adaptacoes":["Grafismo e sinalizador","Sirene","Rádio"]}]},
{"nome":"Patrulhamento de longa distância","uso":"Rodovia, fronteira, divisa","itens":[{"k":"602246","papel":"Indicado","inst":["pm"],"adaptacoes":["Grafismo e sinalizador","Sirene","Rádio"]},{"k":"483232","papel":"Alternativa","inst":["pm"],"adaptacoes":["Grafismo e sinalizador","Sirene","Rádio"]}]},
{"nome":"Operações táticas em mata","uso":"Tropa em área de mata","itens":[{"k":"487690","papel":"Indicado","inst":["pm"],"adaptacoes":["Pintura camuflada","Bancos na caçamba"]},{"k":"487689","papel":"Alternativa","inst":["pm"],"adaptacoes":["Pintura camuflada","Bancos na caçamba"]}]},
{"nome":"Transporte de cães (K9)","uso":"Canil","itens":[{"k":"361419","papel":"Indicado","inst":["pm","pc"],"adaptacoes":["Caixa de transporte climatizada"]},{"k":"292214","papel":"Alternativa","inst":["pm","pc"],"adaptacoes":["Caixa de transporte climatizada"]}]},
{"nome":"Operações rurais","uso":"Estradas de terra, fora de estrada","itens":[{"k":"361419","papel":"Indicado","inst":["pm","pc"],"adaptacoes":["Protetor de cárter","Guincho"]},{"k":"233460","papel":"Alternativa","inst":["pm","pc"],"adaptacoes":["Protetor de cárter","Guincho"]},{"k":"292214","papel":"Alternativa","inst":["pm","pc"],"adaptacoes":["Protetor de cárter","Guincho"]}]},
{"nome":"Policiamento ambiental","uso":"Fiscalização em mata e rios","itens":[{"k":"601832","papel":"Indicado","inst":["pm"],"adaptacoes":["Rack","Grafismo e sinalizador"]},{"k":"361419","papel":"Alternativa","inst":["pm"],"adaptacoes":["Rack","Grafismo e sinalizador"]}]},
{"nome":"Viatura velada","uso":"Investigação, inteligência, escolta","itens":[{"k":"611520","papel":"Indicado","inst":["pc"],"adaptacoes":["Película","Rádio oculto"]},{"k":"483232","papel":"Alternativa","inst":["pc"],"adaptacoes":["Película","Rádio oculto"]}]},
{"nome":"Transporte de presos","uso":"Custódia","itens":[{"k":"602246","papel":"Indicado","inst":["pc"],"adaptacoes":["Cela de custódia","Grafismo e sinalizador"]},{"k":"483232","papel":"Alternativa","inst":["pc"],"adaptacoes":["Cela de custódia","Grafismo e sinalizador"]}]},
{"nome":"Combate a incêndio florestal","uso":"Transporte de brigada","itens":[{"k":"601832","papel":"Indicado","inst":["cbm"],"adaptacoes":["Rack","Kit de primeira intervenção"]},{"k":"361419","papel":"Alternativa","inst":["cbm"],"adaptacoes":["Rack","Kit de primeira intervenção"]}]},
{"nome":"Busca e salvamento","uso":"Resgate em área rural","itens":[{"k":"361419","papel":"Indicado","inst":["cbm"],"adaptacoes":["Guincho","Rack"]},{"k":"292214","papel":"Alternativa","inst":["cbm"],"adaptacoes":["Guincho","Rack"]},{"k":"629953","papel":"Indicado","inst":["cbm"],"adaptacoes":["Câmera térmica","Alto-falante","Baterias extras"]},{"k":"631110","papel":"Alternativa","inst":["cbm"],"adaptacoes":["Câmera térmica","Alto-falante","Baterias extras"]}]},
{"nome":"Apoio logístico pesado","uso":"Carga e equipamentos","itens":[{"k":"473044","papel":"Indicado","inst":["ssp","cbm"],"adaptacoes":["Kit de combate a incêndio"]}]},
{"nome":"Perícia em local de crime","uso":"Urbano e rural","itens":[{"k":"292214","papel":"Indicado","inst":["pci"],"adaptacoes":["Baú com gavetas","Iluminação"]},{"k":"610265","papel":"Alternativa","inst":["pci"],"adaptacoes":["Baú com gavetas","Iluminação"]}]},
{"nome":"Perícia urbana leve","uso":"Deslocamento na cidade","itens":[{"k":"639842","papel":"Indicado","inst":["pci"],"adaptacoes":["Capota ou baú leve"]},{"k":"629610","papel":"Alternativa","inst":["pci"],"adaptacoes":["Capota ou baú leve"]}]},
{"nome":"Equipes e apoio administrativo","uso":"Deslocamento de equipes","itens":[{"k":"629610","papel":"Indicado","inst":["ssp","pci"],"adaptacoes":[]},{"k":"463232","papel":"Alternativa","inst":["ssp","pci"],"adaptacoes":[]},{"k":"639842","papel":"Alternativa","inst":["ssp","pci"],"adaptacoes":[]}]},
{"nome":"Serviços gerais","uso":"Manutenção, entregas internas","itens":[{"k":"486410","papel":"Indicado","inst":["ssp"],"adaptacoes":[]},{"k":"615221","papel":"Alternativa","inst":["ssp"],"adaptacoes":[]}]},
{"nome":"Policiamento ostensivo","uso":"Uso externo, nível III-A","itens":[{"k":"629676","papel":"Indicado","inst":["ssp","pm","pc","pci"],"adaptacoes":["Capa extra","Identificação bordada"]},{"k":"629674","papel":"Alternativa","inst":["ssp","pm","pc","pci"],"adaptacoes":["Capa extra","Identificação bordada"]},{"k":"629675","papel":"Alternativa","inst":["ssp","pm","pc","pci"],"adaptacoes":["Capa extra","Identificação bordada"]},{"k":"629677","papel":"Alternativa","inst":["ssp","pm","pc","pci"],"adaptacoes":["Capa extra","Identificação bordada"]},{"k":"629678","papel":"Alternativa","inst":["ssp","pm","pc","pci"],"adaptacoes":["Capa extra","Identificação bordada"]},{"k":"398266","papel":"Alternativa","inst":["ssp","pm","pc","pci"],"adaptacoes":["Capa extra","Identificação bordada"]}]},
{"nome":"Uso velado","uso":"Sob a roupa","itens":[{"k":"299551","papel":"Indicado","inst":["pc"],"adaptacoes":["Capa na cor da roupa"]},{"k":"629678","papel":"Alternativa","inst":["pc"],"adaptacoes":["Capa na cor da roupa"]}]},
{"nome":"Operações táticas","uso":"Com placas balísticas","itens":[{"k":"631017","papel":"Indicado","inst":["pm","pc"],"adaptacoes":["Placas extras","Porta-carregadores"]},{"k":"631015","papel":"Alternativa","inst":["pm","pc"],"adaptacoes":["Placas extras","Porta-carregadores"]},{"k":"631016","papel":"Alternativa","inst":["pm","pc"],"adaptacoes":["Placas extras","Porta-carregadores"]},{"k":"631018","papel":"Alternativa","inst":["pm","pc"],"adaptacoes":["Placas extras","Porta-carregadores"]}]},
{"nome":"Monitoramento e policiamento","uso":"Câmera, voo diurno","itens":[{"k":"629951","papel":"Indicado","inst":["ssp","pm","pc"],"adaptacoes":["Baterias extras","Curso de piloto"]},{"k":"631111","papel":"Alternativa","inst":["ssp","pm","pc"],"adaptacoes":["Baterias extras","Curso de piloto"]},{"k":"614916","papel":"Alternativa","inst":["ssp","pm","pc"],"adaptacoes":["Baterias extras","Curso de piloto"]}]},
{"nome":"Operações noturnas","uso":"Câmera térmica","itens":[{"k":"643439","papel":"Indicado","inst":["pm"],"adaptacoes":["Baterias extras","Curso de piloto"]},{"k":"638679","papel":"Alternativa","inst":["pm"],"adaptacoes":["Baterias extras","Curso de piloto"]},{"k":"640533","papel":"Alternativa","inst":["pm"],"adaptacoes":["Baterias extras","Curso de piloto"]}]},
{"nome":"Investigação discreta","uso":"Compacto, abaixo de 250 g","itens":[{"k":"629952","papel":"Indicado","inst":["pc"],"adaptacoes":["Baterias extras"]},{"k":"624448","papel":"Alternativa","inst":["pc"],"adaptacoes":["Baterias extras"]}]},
{"nome":"Mapeamento de local de crime","uso":"Georreferenciamento","itens":[{"k":"625399","papel":"Indicado","inst":["pci"],"adaptacoes":["Software de mapeamento","Curso de piloto"]},{"k":"606253","papel":"Alternativa","inst":["pci"],"adaptacoes":["Software de mapeamento","Curso de piloto"]}]},
{"nome":"Monitoramento de incêndio florestal","uso":"Áreas grandes","itens":[{"k":"606253","papel":"Indicado","inst":["cbm"],"adaptacoes":["Câmera térmica","Baterias extras"]},{"k":"629953","papel":"Alternativa","inst":["cbm"],"adaptacoes":["Câmera térmica","Baterias extras"]}]},
{"nome":"Comunicação operacional","uso":"Rádio portátil no cinto","itens":[{"k":"249209","papel":"Indicado","inst":["pm","pc","cbm","pci"],"adaptacoes":["Bateria extra","Microfone de lapela","Programação de canais"]},{"k":"356650","papel":"Alternativa","inst":["pm","pc","cbm","pci"],"adaptacoes":["Bateria extra","Microfone de lapela","Programação de canais"]},{"k":"288774","papel":"Alternativa","inst":["pm","pc","cbm","pci"],"adaptacoes":["Bateria extra","Microfone de lapela","Programação de canais"]},{"k":"639606","papel":"Alternativa","inst":["pm","pc","cbm","pci"],"adaptacoes":["Bateria extra","Microfone de lapela","Programação de canais"]}]},
{"nome":"Rede digital (TETRA)","uso":"Onde houver rede TETRA","itens":[{"k":"603278","papel":"Indicado","inst":["ssp","pm"],"adaptacoes":["Programação na rede","Bateria extra"]}]},
{"nome":"Rádio da viatura","uso":"Instalado no veículo","itens":[{"k":"239830","papel":"Indicado","inst":["pm","pc"],"adaptacoes":["Instalação na viatura","Antena"]}]},
{"nome":"Estação fixa (base)","uso":"Central de operações, quartel","itens":[{"k":"237591","papel":"Indicado","inst":["ssp","cbm"],"adaptacoes":["Antena e torre","Fonte de energia"]},{"k":"272647","papel":"Alternativa","inst":["ssp","cbm"],"adaptacoes":["Antena e torre","Fonte de energia"]}]},
{"nome":"Área sem cobertura","uso":"Mata, fronteira, rios","itens":[{"k":"636606","papel":"Indicado","inst":["cbm"],"adaptacoes":["Plano de serviço satelital"]}]},
{"nome":"Comunicação com aeronaves","uso":"Apoio aéreo","itens":[{"k":"630301","papel":"Indicado","inst":["pm"],"adaptacoes":["Bateria extra"]}]}
]}
$carga$::JSONB;
  v_itens JSONB := '{}'; v_inst JSONB := '{}'; k TEXT; i JSONB; f JSONB; v_id UUID; v_fin UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.demandas_finalidades) OR EXISTS (SELECT 1 FROM public.demandas_instituicoes) THEN RETURN; END IF;
  FOR i IN SELECT * FROM jsonb_array_elements('[["ssp","Secretarias de Segurança","SSP"],["pm","Polícias Militares","PM"],["pc","Polícias Civis","PC"],["cbm","Corpos de Bombeiros Militares","CBM"],["pci","Polícias Científicas","PCI"]]'::JSONB) LOOP
    INSERT INTO public.demandas_instituicoes (nome, sigla) VALUES (i->>1, i->>2) RETURNING id INTO v_id;
    v_inst := v_inst || jsonb_build_object(i->>0, v_id);
  END LOOP;
  FOR k, i IN SELECT * FROM jsonb_each(c->'itens') LOOP
    INSERT INTO public.demandas_catalogo (codigo, codigo_pdm, pdm, descricao, observacao, palavras)
    VALUES (i->>'codigo', (i->>'codigoPdm')::INTEGER, i->>'pdm', i->>'descricao', i->>'observacao', i->>'palavras') RETURNING id INTO v_id;
    v_itens := v_itens || jsonb_build_object(k, v_id);
  END LOOP;
  FOR f IN SELECT * FROM jsonb_array_elements(c->'finalidades') LOOP
    INSERT INTO public.demandas_finalidades (nome, uso) VALUES (f->>'nome', f->>'uso') RETURNING id INTO v_fin;
    FOR i IN SELECT * FROM jsonb_array_elements(f->'itens') LOOP
      v_id := (v_itens->>(i->>'k'))::UUID;
      INSERT INTO public.demandas_finalidades_itens (finalidade_id, item_id, papel, adaptacoes)
      VALUES (v_fin, v_id, i->>'papel', ARRAY(SELECT jsonb_array_elements_text(i->'adaptacoes')));
      INSERT INTO public.demandas_finalidades_instituicoes (finalidade_id, item_id, instituicao_id)
      SELECT v_fin, v_id, (v_inst->>x)::UUID FROM jsonb_array_elements_text(i->'inst') x;
    END LOOP;
  END LOOP;
END $bloco$;

NOTIFY pgrst, 'reload schema';
