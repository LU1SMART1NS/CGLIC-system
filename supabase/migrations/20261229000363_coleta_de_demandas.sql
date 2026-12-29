-- ==============================================================================
-- MIGRATION 363: COLETA DE DEMANDAS — DEMANDAS E PEDIDOS À CGLIC
-- Versão: 20261229000363_coleta_de_demandas.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisões 15, 16, 22, 23, 27, 28, 35, 39 e 40.
--
-- 1) demandas_ciclos: período da coleta de cada PCA (sem período, fechada) e a numeração do ano.
-- 2) demandas, demandas_itens, demandas_pedidos, demandas_historico. O navegador não lê nem grava as tabelas: só pelas
--    funções abaixo, que conferem quem é a pessoa, com quem está a demanda e o prazo.
-- 3) Quem vê: todas as pessoas da Coordenação veem e editam as demandas dela; o ponto focal (titular e substituto), as já
--    enviadas da Diretoria dele; quem tem pca.manage, todas.
-- 4) Fora do prazo a Coordenação só consulta. A exceção é a demanda devolvida, que ela corrige e reenvia.
-- 5) Unidade com demanda conta como em uso e não muda de tipo.
-- ==============================================================================

-- 1) e 2) Tabelas -------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.demandas_ciclos (
  ano_pca        INTEGER     PRIMARY KEY CHECK (ano_pca BETWEEN 2027 AND 2100),
  abre           DATE,
  fecha          DATE,
  ultima_demanda INTEGER     NOT NULL DEFAULT 0,
  ultimo_pedido  INTEGER     NOT NULL DEFAULT 0,
  atualizado_por UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT demandas_ciclos_periodo CHECK ((abre IS NULL) = (fecha IS NULL) AND (abre IS NULL OR fecha >= abre))
);

CREATE TABLE IF NOT EXISTS public.demandas (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  ano_pca        INTEGER      NOT NULL REFERENCES public.demandas_ciclos(ano_pca),
  numero         VARCHAR(9)   NOT NULL UNIQUE,
  unidade_id     VARCHAR(50)  NOT NULL REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  diretoria_id   VARCHAR(50)  NOT NULL REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  porta          VARCHAR(8)   NOT NULL DEFAULT 'politica' CHECK (porta IN ('politica', 'item')),
  politica_nome          TEXT NOT NULL DEFAULT '' CHECK (length(politica_nome) <= 300),
  politica_beneficiarios TEXT NOT NULL DEFAULT '' CHECK (length(politica_beneficiarios) <= 500),
  politica_objetivos     TEXT NOT NULL DEFAULT '' CHECK (length(politica_objetivos) <= 500),
  politica_resultados    TEXT NOT NULL DEFAULT '' CHECK (length(politica_resultados) <= 500),
  justificativa  TEXT         NOT NULL DEFAULT '' CHECK (length(justificativa) <= 4000),
  situacao       VARCHAR(10)  NOT NULL DEFAULT 'RASCUNHO' CHECK (situacao IN ('RASCUNHO', 'ENVIADA', 'DEVOLVIDA', 'ACEITA')),
  ajuste         TEXT,
  versao         INTEGER      NOT NULL DEFAULT 1,
  criado_por     UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  enviado_em     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_demandas_unidade ON public.demandas (unidade_id, ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_diretoria ON public.demandas (diretoria_id, ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_ano ON public.demandas (ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_criado_por ON public.demandas (criado_por);

CREATE TABLE IF NOT EXISTS public.demandas_pedidos (
  id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  ano_pca       INTEGER      NOT NULL REFERENCES public.demandas_ciclos(ano_pca),
  numero        VARCHAR(13)  NOT NULL UNIQUE,
  tipo          VARCHAR(30)  NOT NULL CHECK (tipo IN ('Área', 'Finalidade', 'Item na tabela', 'Código no catálogo', 'Classificar item')),
  item          TEXT         NOT NULL CHECK (length(btrim(item)) BETWEEN 1 AND 500),
  catalogo      TEXT         NOT NULL DEFAULT '' CHECK (length(catalogo) <= 500),
  unidade_id    VARCHAR(50)  NOT NULL REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  diretoria_id  VARCHAR(50)  NOT NULL REFERENCES public.internal_departments(id) ON DELETE RESTRICT,
  demanda_id    UUID         REFERENCES public.demandas(id) ON DELETE SET NULL,
  pedido        TEXT         NOT NULL CHECK (length(pedido) <= 1000),
  uso           TEXT         NOT NULL DEFAULT '' CHECK (length(uso) <= 1000),
  campos        JSONB        NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(campos) = 'array'),
  situacao      VARCHAR(10)  NOT NULL DEFAULT 'PENDENTE' CHECK (situacao IN ('PENDENTE', 'APROVADO', 'RECUSADO', 'CANCELADO')),
  resposta      TEXT         NOT NULL DEFAULT '' CHECK (length(resposta) <= 2000),
  criado_por    UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  decidido_por  UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  decidido_em   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_demandas_pedidos_unidade ON public.demandas_pedidos (unidade_id, ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_pedidos_diretoria ON public.demandas_pedidos (diretoria_id);
CREATE INDEX IF NOT EXISTS ix_demandas_pedidos_ano ON public.demandas_pedidos (ano_pca);
CREATE INDEX IF NOT EXISTS ix_demandas_pedidos_demanda ON public.demandas_pedidos (demanda_id);
CREATE INDEX IF NOT EXISTS ix_demandas_pedidos_criado_por ON public.demandas_pedidos (criado_por);
CREATE INDEX IF NOT EXISTS ix_demandas_pedidos_decidido_por ON public.demandas_pedidos (decidido_por);

CREATE TABLE IF NOT EXISTS public.demandas_itens (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  demanda_id         UUID          NOT NULL REFERENCES public.demandas(id) ON DELETE CASCADE,
  ordem              BIGINT        GENERATED ALWAYS AS IDENTITY,
  tipo               VARCHAR(10)   NOT NULL DEFAULT 'Material' CHECK (tipo IN ('Material', 'Serviço')),
  pdm                TEXT          NOT NULL CHECK (length(btrim(pdm)) BETWEEN 1 AND 500),
  area               TEXT          NOT NULL CHECK (length(btrim(area)) BETWEEN 1 AND 200),
  finalidade         TEXT          NOT NULL CHECK (length(btrim(finalidade)) BETWEEN 1 AND 500),
  codigo             VARCHAR(6)    CHECK (codigo ~ '^\d{3,6}$'),
  descricao          TEXT          NOT NULL CHECK (length(btrim(descricao)) BETWEEN 1 AND 4000),
  quantidade         INTEGER       NOT NULL CHECK (quantidade > 0),
  valor_unitario     NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
  mes                VARCHAR(7)    NOT NULL CHECK (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  prioridade         VARCHAR(5)    NOT NULL DEFAULT 'Média' CHECK (prioridade IN ('Baixa', 'Média', 'Alta')),
  motivo_prioridade  TEXT          CHECK (length(motivo_prioridade) <= 1000),
  adaptacoes         TEXT[]        NOT NULL DEFAULT '{}',
  aviso              TEXT          CHECK (length(aviso) <= 1000),
  pedido_id          UUID          REFERENCES public.demandas_pedidos(id) ON DELETE SET NULL,
  CONSTRAINT demandas_itens_motivo_da_alta CHECK (prioridade <> 'Alta' OR COALESCE(btrim(motivo_prioridade), '') <> '')
);
CREATE INDEX IF NOT EXISTS ix_demandas_itens_demanda ON public.demandas_itens (demanda_id);
CREATE INDEX IF NOT EXISTS ix_demandas_itens_pedido ON public.demandas_itens (pedido_id);

CREATE TABLE IF NOT EXISTS public.demandas_historico (
  id          BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  demanda_id  UUID         NOT NULL REFERENCES public.demandas(id) ON DELETE CASCADE,
  evento      TEXT         NOT NULL,
  por         UUID         REFERENCES auth.users(id) ON DELETE SET NULL,
  em          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_demandas_historico_demanda ON public.demandas_historico (demanda_id);
CREATE INDEX IF NOT EXISTS ix_demandas_historico_por ON public.demandas_historico (por);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['demandas_ciclos', 'demandas', 'demandas_pedidos', 'demandas_itens', 'demandas_historico'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS "Somente usuario ativo" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Somente usuario ativo" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()))', t);
    EXECUTE format('COMMENT ON TABLE public.%I IS %L', t, 'Coleta de demandas do PCA (migration 363). Sem acesso direto do navegador: só pelas funções da coleta.');
  END LOOP;
END $$;

-- Apoio (sem acesso do navegador) ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.demandas_minha_unidade(p_ponto_focal BOOLEAN)
RETURNS VARCHAR
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT v.unidade_id FROM public.demandas_vinculos v
   WHERE v.user_id = auth.uid() AND (v.papel <> 'COORDENACAO') = p_ponto_focal AND public.conta_ativa();
$$;

CREATE OR REPLACE FUNCTION public.demandas_diretoria_de(p_unidade VARCHAR)
RETURNS VARCHAR
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN s.tipo = 'diretoria' THEN s.id ELSE s.superior_id END
    FROM public.internal_departments u JOIN public.internal_departments s ON s.id = u.superior_id
   WHERE u.id = p_unidade;
$$;

CREATE OR REPLACE FUNCTION public.demandas_coleta_aberta(p_ano INTEGER)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.demandas_ciclos
                  WHERE ano_pca = p_ano AND (now() AT TIME ZONE 'America/Sao_Paulo')::DATE BETWEEN abre AND fecha);
$$;

CREATE OR REPLACE FUNCTION public.demandas_visivel(p_unidade VARCHAR, p_diretoria VARCHAR, p_situacao VARCHAR)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.has_permission('pca.manage')
      OR p_unidade = public.demandas_minha_unidade(FALSE)
      OR (p_situacao <> 'RASCUNHO' AND p_diretoria = public.demandas_minha_unidade(TRUE)), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.demandas_registrar(p_demanda UUID, p_evento TEXT)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  INSERT INTO public.demandas_historico (demanda_id, evento, por) VALUES (p_demanda, p_evento, auth.uid());
$$;

-- Trava a demanda e confere: é da Coordenação da pessoa, está com ela e no prazo (a devolvida não depende do prazo).
CREATE OR REPLACE FUNCTION public.demandas_para_editar(p_demanda UUID)
RETURNS public.demandas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.demandas WHERE id = p_demanda FOR UPDATE;
  IF NOT FOUND OR d.unidade_id IS DISTINCT FROM public.demandas_minha_unidade(FALSE) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só as pessoas da Coordenação mudam a demanda dela.' USING ERRCODE = '42501';
  END IF;
  IF d.situacao NOT IN ('RASCUNHO', 'DEVOLVIDA') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A demanda não está mais com a Coordenação: agora só dá para consultar.' USING ERRCODE = '22023';
  END IF;
  IF d.situacao = 'RASCUNHO' AND NOT public.demandas_coleta_aberta(d.ano_pca) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A coleta está fechada: agora só dá para consultar.' USING ERRCODE = '22023';
  END IF;
  RETURN d;
END;
$$;

CREATE OR REPLACE FUNCTION public.demandas_novo_pedido(d public.demandas, p JSONB, p_ligar BOOLEAN)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_n INTEGER; v_id UUID;
BEGIN
  UPDATE public.demandas_ciclos SET ultimo_pedido = ultimo_pedido + 1 WHERE ano_pca = d.ano_pca RETURNING ultimo_pedido INTO v_n;
  INSERT INTO public.demandas_pedidos (ano_pca, numero, tipo, item, catalogo, unidade_id, diretoria_id, demanda_id, pedido, uso, campos, criado_por)
  VALUES (d.ano_pca, (d.ano_pca - 1) || lpad(v_n::TEXT, 5, '0') || '-PED', p->>'tipo', btrim(p->>'item'), COALESCE(p->>'catalogo', ''),
          d.unidade_id, d.diretoria_id, CASE WHEN p_ligar THEN d.id END, COALESCE(p->>'pedido', ''), COALESCE(btrim(p->>'uso'), ''),
          COALESCE(p->'campos', '[]'::JSONB), auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- 3) Leitura ------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.demandas_da_coleta(p_ano INTEGER)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_cglic BOOLEAN;
  v_coord VARCHAR;
  v_dir   VARCHAR;
BEGIN
  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Acesso restrito às pessoas da coleta de demandas.' USING ERRCODE = '42501';
  END IF;
  v_cglic := public.has_permission('pca.manage');
  v_coord := public.demandas_minha_unidade(FALSE);
  v_dir := public.demandas_minha_unidade(TRUE);
  RETURN jsonb_build_object(
    'periodo', (SELECT jsonb_build_object('abre', c.abre, 'fecha', c.fecha) FROM public.demandas_ciclos c WHERE c.ano_pca = p_ano),
    'hoje', (now() AT TIME ZONE 'America/Sao_Paulo')::DATE,
    'aberta', public.demandas_coleta_aberta(p_ano),
    'cglic', v_cglic,
    'coordenacao', (SELECT jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome_completo, 'ativa', u.ativo, 'diretoriaId', public.demandas_diretoria_de(u.id))
                      FROM public.internal_departments u WHERE u.id = v_coord),
    'pontoFocalDe', v_dir,
    'diretorias', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'sigla', x.sigla, 'nome', x.nome_completo,
               'pontoFocal', (SELECT COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1))
                                FROM public.demandas_vinculos v JOIN auth.users u ON u.id = v.user_id WHERE v.unidade_id = x.id AND v.papel = 'TITULAR'),
               'coordenacoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'sigla', c.sigla, 'nome', c.nome_completo) ORDER BY c.nome_completo)
                                  FROM public.internal_departments c WHERE c.tipo = 'coordenacao' AND c.ativo AND public.demandas_diretoria_de(c.id) = x.id), '[]'::JSONB)
             ) ORDER BY x.sigla)
        FROM public.internal_departments x
       WHERE x.tipo = 'diretoria'
         AND (x.id = v_dir OR x.id = public.demandas_diretoria_de(v_coord)
              OR (v_cglic AND (x.ativo OR EXISTS (SELECT 1 FROM public.demandas d WHERE d.diretoria_id = x.id AND d.ano_pca = p_ano))))
    ), '[]'::JSONB),
    'demandas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', d.id, 'num', d.numero, 'dirId', d.diretoria_id, 'dir', dd.sigla, 'coordId', d.unidade_id, 'coord', u.nome_completo,
               'porta', d.porta, 'politica', jsonb_build_object('nome', d.politica_nome, 'beneficiarios', d.politica_beneficiarios, 'objetivos', d.politica_objetivos, 'resultados', d.politica_resultados),
               'justificativa', d.justificativa, 'situacao', d.situacao, 'ajuste', d.ajuste, 'versao', d.versao,
               'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'tipo', i.tipo, 'pdm', i.pdm, 'area', i.area, 'finalidade', i.finalidade, 'codigo', COALESCE(i.codigo, ''),
                                    'descricao', i.descricao, 'quantidade', i.quantidade, 'valorUnitario', i.valor_unitario, 'mes', i.mes, 'prioridade', i.prioridade,
                                    'motivoPrioridade', i.motivo_prioridade, 'adaptacoes', i.adaptacoes, 'aviso', i.aviso, 'pedido', p.numero, 'pedidoSituacao', p.situacao) ORDER BY i.ordem)
                                   FROM public.demandas_itens i LEFT JOIN public.demandas_pedidos p ON p.id = i.pedido_id WHERE i.demanda_id = d.id), '[]'::JSONB)
             ) ORDER BY d.numero DESC)
        FROM public.demandas d
        JOIN public.internal_departments u ON u.id = d.unidade_id
        JOIN public.internal_departments dd ON dd.id = d.diretoria_id
       WHERE d.ano_pca = p_ano AND (v_cglic OR d.unidade_id = v_coord OR (d.situacao <> 'RASCUNHO' AND d.diretoria_id = v_dir))
    ), '[]'::JSONB),
    'pedidos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'num', p.numero, 'tipo', p.tipo, 'item', p.item, 'catalogo', p.catalogo, 'dir', dd.sigla, 'coordId', p.unidade_id, 'coord', u.nome_completo,
               'demanda', COALESCE(d.numero, ''), 'pedido', p.pedido, 'uso', p.uso, 'campos', p.campos, 'situacao', p.situacao, 'resposta', p.resposta) ORDER BY p.numero DESC)
        FROM public.demandas_pedidos p
        JOIN public.internal_departments u ON u.id = p.unidade_id
        JOIN public.internal_departments dd ON dd.id = p.diretoria_id
        LEFT JOIN public.demandas d ON d.id = p.demanda_id
       WHERE p.ano_pca = p_ano AND (v_cglic OR p.unidade_id = v_coord)
    ), '[]'::JSONB)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.demandas_historico_de(p_demanda UUID)
RETURNS TABLE (evento TEXT, quem TEXT, em TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.demandas d WHERE d.id = p_demanda AND public.demandas_visivel(d.unidade_id, d.diretoria_id, d.situacao)) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Você não tem acesso a esta demanda.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT h.evento, COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1), 'Pessoa removida')::TEXT, h.em
    FROM public.demandas_historico h LEFT JOIN auth.users u ON u.id = h.por
   WHERE h.demanda_id = p_demanda ORDER BY h.id;
END;
$$;

-- 4) Gravação -----------------------------------------------------------------------------------------------------
-- As duas datas nulas fecham a coleta.
CREATE OR REPLACE FUNCTION public.definir_periodo_da_coleta(p_ano INTEGER, p_abre DATE, p_fecha DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.has_permission('pca.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador e o gestor de PCA definem o período da coleta.' USING ERRCODE = '42501';
  END IF;
  IF (p_abre IS NULL) <> (p_fecha IS NULL) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o início e o fim da coleta.' USING ERRCODE = '22023';
  END IF;
  IF p_fecha < p_abre THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O fim da coleta não pode ser antes do início.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.demandas_ciclos (ano_pca, abre, fecha, atualizado_por) VALUES (p_ano, p_abre, p_fecha, auth.uid())
  ON CONFLICT (ano_pca) DO UPDATE SET abre = EXCLUDED.abre, fecha = EXCLUDED.fecha, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.criar_demanda(p_ano INTEGER)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_unidade VARCHAR := public.demandas_minha_unidade(FALSE); v_dir VARCHAR; v_n INTEGER; v_id UUID;
BEGIN
  IF v_unidade IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só as pessoas de uma Coordenação cadastram demandas.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.demandas_coleta_aberta(p_ano) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A coleta está fechada: agora só dá para consultar.' USING ERRCODE = '22023';
  END IF;
  v_dir := public.demandas_diretoria_de(v_unidade);
  IF v_dir IS NULL OR NOT EXISTS (SELECT 1 FROM public.internal_departments WHERE id = v_unidade AND ativo) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A sua Coordenação está desativada ou sem Diretoria. Peça à CGLIC para corrigir.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_ciclos SET ultima_demanda = ultima_demanda + 1 WHERE ano_pca = p_ano RETURNING ultima_demanda INTO v_n;
  INSERT INTO public.demandas (ano_pca, numero, unidade_id, diretoria_id, criado_por)
  VALUES (p_ano, (p_ano - 1) || lpad(v_n::TEXT, 5, '0'), v_unidade, v_dir, auth.uid()) RETURNING id INTO v_id;
  PERFORM public.demandas_registrar(v_id, 'Criada');
  RETURN v_id;
END;
$$;

-- p_versao é a que a tela leu: se outra pessoa gravou depois, recusa em vez de passar por cima. Devolve a nova.
CREATE OR REPLACE FUNCTION public.salvar_demanda(p_demanda UUID, p_porta VARCHAR, p_politica JSONB, p_justificativa TEXT, p_versao INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_mudou TEXT[] := '{}'; p JSONB := COALESCE(p_politica, '{}'::JSONB);
BEGIN
  d := public.demandas_para_editar(p_demanda);
  IF d.versao <> p_versao THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Outra pessoa da Coordenação alterou esta demanda. Copie o que você escreveu, volte à lista e abra de novo.' USING ERRCODE = '22023';
  END IF;
  IF p_porta NOT IN ('politica', 'item') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Enquadramento inválido.' USING ERRCODE = '22023';
  END IF;
  IF p_porta <> d.porta OR ROW(d.politica_nome, d.politica_beneficiarios, d.politica_objetivos, d.politica_resultados)
     IS DISTINCT FROM ROW(COALESCE(p->>'nome', ''), COALESCE(p->>'beneficiarios', ''), COALESCE(p->>'objetivos', ''), COALESCE(p->>'resultados', '')) THEN
    v_mudou := v_mudou || 'o enquadramento'::TEXT;
  END IF;
  IF COALESCE(p_justificativa, '') <> d.justificativa THEN v_mudou := v_mudou || 'a justificativa'::TEXT; END IF;
  IF cardinality(v_mudou) = 0 THEN RETURN d.versao; END IF;
  UPDATE public.demandas SET porta = p_porta, politica_nome = COALESCE(p->>'nome', ''), politica_beneficiarios = COALESCE(p->>'beneficiarios', ''),
         politica_objetivos = COALESCE(p->>'objetivos', ''), politica_resultados = COALESCE(p->>'resultados', ''),
         justificativa = COALESCE(p_justificativa, ''), versao = versao + 1
   WHERE id = d.id;
  PERFORM public.demandas_registrar(d.id, 'Mudou ' || array_to_string(v_mudou, ' e '));
  RETURN d.versao + 1;
END;
$$;

-- Item sem código só entra com o pedido que vai trazê-lo (decisão 22).
CREATE OR REPLACE FUNCTION public.incluir_item_demanda(p_demanda UUID, p_item JSONB, p_pedido JSONB DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_pedido UUID; v_id UUID; v_codigo TEXT := NULLIF(btrim(COALESCE(p_item->>'codigo', '')), ''); v_qtd TEXT := COALESCE(p_item->>'quantidade', '');
BEGIN
  d := public.demandas_para_editar(p_demanda);
  IF v_codigo IS NULL AND COALESCE(p_pedido->>'tipo', '') NOT IN ('Código no catálogo', 'Classificar item') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Item sem código precisa de um pedido à CGLIC.' USING ERRCODE = '22023';
  END IF;
  IF v_qtd !~ '^\d{1,9}$' OR v_qtd::INTEGER < 1 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade (número inteiro).' USING ERRCODE = '22023';
  END IF;
  IF p_pedido IS NOT NULL AND jsonb_typeof(p_pedido) = 'object' THEN
    v_pedido := public.demandas_novo_pedido(d, p_pedido, TRUE);
  END IF;
  INSERT INTO public.demandas_itens (demanda_id, tipo, pdm, area, finalidade, codigo, descricao, quantidade, valor_unitario, mes, prioridade, motivo_prioridade, adaptacoes, aviso, pedido_id)
  VALUES (d.id, COALESCE(p_item->>'tipo', 'Material'), btrim(p_item->>'pdm'), btrim(p_item->>'area'), btrim(p_item->>'finalidade'), v_codigo, btrim(p_item->>'descricao'),
          v_qtd::INTEGER, COALESCE((p_item->>'valorUnitario')::NUMERIC, 0), p_item->>'mes', COALESCE(p_item->>'prioridade', 'Média'),
          CASE WHEN p_item->>'prioridade' = 'Alta' THEN NULLIF(btrim(p_item->>'motivoPrioridade'), '') END,
          ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_item->'adaptacoes', '[]'::JSONB))), NULLIF(btrim(p_item->>'aviso'), ''), v_pedido)
  RETURNING id INTO v_id;
  PERFORM public.demandas_registrar(d.id, 'Incluiu o item ' || left(btrim(p_item->>'pdm'), 200));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.alterar_item_demanda(p_item UUID, p_quantidade INTEGER, p_valor_unitario NUMERIC, p_mes VARCHAR, p_prioridade VARCHAR, p_motivo TEXT)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE i public.demandas_itens%ROWTYPE;
BEGIN
  PERFORM public.demandas_para_editar((SELECT demanda_id FROM public.demandas_itens WHERE id = p_item));
  SELECT * INTO i FROM public.demandas_itens WHERE id = p_item;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item já foi removido por outra pessoa.' USING ERRCODE = '22023'; END IF;
  IF COALESCE(p_quantidade, 0) < 1 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade (número inteiro).' USING ERRCODE = '22023'; END IF;
  IF COALESCE(p_valor_unitario, 0) < 0 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O valor não pode ser negativo.' USING ERRCODE = '22023'; END IF;
  IF p_prioridade = 'Alta' AND COALESCE(btrim(p_motivo), '') = '' THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Explique por que a prioridade é alta.' USING ERRCODE = '22023'; END IF;
  UPDATE public.demandas_itens SET quantidade = p_quantidade, valor_unitario = COALESCE(p_valor_unitario, 0), mes = p_mes, prioridade = p_prioridade,
         motivo_prioridade = CASE WHEN p_prioridade = 'Alta' THEN btrim(p_motivo) END
   WHERE id = p_item;
  PERFORM public.demandas_registrar(i.demanda_id, 'Mudou o item ' || left(i.pdm, 200) || CASE WHEN i.quantidade <> p_quantidade THEN ': quantidade de ' || i.quantidade || ' para ' || p_quantidade ELSE '' END);
END;
$$;

-- Decisão 28: tirar o item cancela o pedido que ainda não teve resposta.
CREATE OR REPLACE FUNCTION public.remover_item_demanda(p_item UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE i public.demandas_itens%ROWTYPE; v_ped TEXT;
BEGIN
  PERFORM public.demandas_para_editar((SELECT demanda_id FROM public.demandas_itens WHERE id = p_item));
  DELETE FROM public.demandas_itens WHERE id = p_item RETURNING * INTO i;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item já foi removido por outra pessoa.' USING ERRCODE = '22023'; END IF;
  UPDATE public.demandas_pedidos SET situacao = 'CANCELADO' WHERE id = i.pedido_id AND situacao = 'PENDENTE' RETURNING numero INTO v_ped;
  PERFORM public.demandas_registrar(i.demanda_id, 'Removeu o item ' || left(i.pdm, 200) || COALESCE(' e cancelou o pedido ' || v_ped, ''));
END;
$$;

-- Pedido de área nasce no cadastro do item, mas não prende a demanda: fica sem demanda de origem.
CREATE OR REPLACE FUNCTION public.pedir_area_demanda(p_demanda UUID, p_pedido JSONB)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_id UUID;
BEGIN
  d := public.demandas_para_editar(p_demanda);
  IF COALESCE(btrim(p_pedido->>'uso'), '') = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Conte para que a área usaria o item.' USING ERRCODE = '22023';
  END IF;
  v_id := public.demandas_novo_pedido(d, p_pedido || '{"tipo":"Área"}'::JSONB, FALSE);
  RETURN (SELECT numero FROM public.demandas_pedidos WHERE id = v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.enviar_demanda(p_demanda UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_falta TEXT[] := '{}'; v_dir VARCHAR; v_sigla TEXT; v_itens TEXT;
BEGIN
  d := public.demandas_para_editar(p_demanda);
  v_dir := public.demandas_diretoria_de(d.unidade_id);
  SELECT sigla INTO v_sigla FROM public.internal_departments WHERE id = v_dir;
  IF v_dir IS NULL OR NOT EXISTS (SELECT 1 FROM public.internal_departments WHERE id = d.unidade_id AND ativo) THEN
    v_falta := v_falta || 'A Coordenação está desativada ou sem Diretoria: peça à CGLIC para corrigir.'::TEXT;
  END IF;
  IF d.porta = 'politica' AND '' IN (btrim(d.politica_nome), btrim(d.politica_beneficiarios), btrim(d.politica_objetivos), btrim(d.politica_resultados)) THEN
    v_falta := v_falta || 'Preencha a identificação da política.'::TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.demandas_itens WHERE demanda_id = d.id) THEN v_falta := v_falta || 'Adicione ao menos um item.'::TEXT; END IF;
  SELECT string_agg(DISTINCT pdm, ', ') INTO v_itens FROM public.demandas_itens WHERE demanda_id = d.id AND valor_unitario = 0;
  IF v_itens IS NOT NULL THEN v_falta := v_falta || ('Informe o valor estimado de: ' || v_itens || '.'); END IF;
  IF btrim(d.justificativa) = '' THEN v_falta := v_falta || 'Escreva a justificativa da demanda.'::TEXT; END IF;
  SELECT string_agg(DISTINCT i.pdm, ', ') INTO v_itens FROM public.demandas_itens i JOIN public.demandas_pedidos p ON p.id = i.pedido_id WHERE i.demanda_id = d.id AND p.situacao = 'RECUSADO';
  IF v_itens IS NOT NULL THEN v_falta := v_falta || ('Troque ou retire o que a CGLIC recusou: ' || v_itens || '.'); END IF;
  IF v_dir IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.demandas_vinculos WHERE unidade_id = v_dir AND papel = 'TITULAR') THEN
    v_falta := v_falta || (v_sigla || ' ainda não tem ponto focal: a CGLIC precisa escolher um.');
  END IF;
  IF cardinality(v_falta) > 0 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: %', array_to_string(v_falta, ' ') USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas SET situacao = 'ENVIADA', diretoria_id = v_dir, enviado_em = NOW() WHERE id = d.id;
  PERFORM public.demandas_registrar(d.id, CASE WHEN d.situacao = 'DEVOLVIDA' THEN 'Reenviada após o ajuste' ELSE 'Enviada ao ponto focal' END);
END;
$$;

-- Só o rascunho que nunca foi enviado (o devolvido fica, com o histórico).
CREATE OR REPLACE FUNCTION public.excluir_demanda(p_demanda UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE;
BEGIN
  d := public.demandas_para_editar(p_demanda);
  IF d.situacao <> 'RASCUNHO' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Só o rascunho pode ser excluído.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_pedidos SET situacao = 'CANCELADO' WHERE demanda_id = d.id AND situacao = 'PENDENTE';
  DELETE FROM public.demandas WHERE id = d.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.analisar_demanda(p_demanda UUID, p_aceitar BOOLEAN, p_motivo TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE;
BEGIN
  SELECT * INTO d FROM public.demandas WHERE id = p_demanda FOR UPDATE;
  IF NOT FOUND OR d.diretoria_id IS DISTINCT FROM public.demandas_minha_unidade(TRUE) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o ponto focal da Diretoria aceita ou devolve a demanda.' USING ERRCODE = '42501';
  END IF;
  IF d.situacao <> 'ENVIADA' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A demanda não está mais esperando a análise do ponto focal.' USING ERRCODE = '22023';
  END IF;
  IF p_aceitar IS TRUE THEN
    UPDATE public.demandas SET situacao = 'ACEITA', ajuste = NULL WHERE id = d.id;
    PERFORM public.demandas_registrar(d.id, 'Aceita pelo ponto focal');
    RETURN;
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva o que a Coordenação precisa ajustar.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas SET situacao = 'DEVOLVIDA', ajuste = btrim(p_motivo) WHERE id = d.id;
  PERFORM public.demandas_registrar(d.id, 'Devolvida para ajuste pelo ponto focal: ' || btrim(p_motivo));
END;
$$;

-- Decisões 22 e 35: recusar exige resposta e devolve a demanda; aprovar pedido de código leva o código ao item.
CREATE OR REPLACE FUNCTION public.decidir_pedido_demanda(p_pedido UUID, p_aprovar BOOLEAN, p_resposta TEXT DEFAULT NULL, p_codigo TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  p public.demandas_pedidos%ROWTYPE; d public.demandas%ROWTYPE;
  v_texto TEXT := btrim(COALESCE(p_resposta, '')); v_cod TEXT := btrim(COALESCE(p_codigo, '')); v_de_codigo BOOLEAN; v_motivo TEXT;
BEGIN
  IF NOT public.has_permission('pca.manage') THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só a CGLIC responde aos pedidos.' USING ERRCODE = '42501';
  END IF;
  -- Trava a demanda antes do pedido, na mesma ordem de quem edita.
  SELECT * INTO d FROM public.demandas WHERE id = (SELECT demanda_id FROM public.demandas_pedidos WHERE id = p_pedido) FOR UPDATE;
  SELECT * INTO p FROM public.demandas_pedidos WHERE id = p_pedido FOR UPDATE;
  IF p.id IS NULL OR p.situacao <> 'PENDENTE' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O pedido já foi respondido ou cancelado.' USING ERRCODE = '22023';
  END IF;
  v_de_codigo := p.tipo IN ('Código no catálogo', 'Classificar item');
  IF p_aprovar IS NOT TRUE AND v_texto = '' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Escreva a resposta à Coordenação antes de recusar.' USING ERRCODE = '22023';
  END IF;
  IF p_aprovar IS TRUE AND v_de_codigo AND v_cod !~ '^\d{3,6}$' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o código do catálogo (só números) para aprovar.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.demandas_pedidos
     SET situacao = CASE WHEN p_aprovar IS TRUE THEN 'APROVADO' ELSE 'RECUSADO' END,
         resposta = CASE WHEN v_texto <> '' THEN v_texto WHEN v_de_codigo THEN 'Código indicado: ' || v_cod || '.' ELSE 'Aprovado.' END,
         decidido_por = auth.uid(), decidido_em = NOW()
   WHERE id = p.id;
  IF d.id IS NULL THEN RETURN; END IF;
  IF p_aprovar IS TRUE THEN
    IF v_de_codigo THEN UPDATE public.demandas_itens SET codigo = v_cod WHERE pedido_id = p.id AND codigo IS NULL; END IF;
    PERFORM public.demandas_registrar(d.id, 'Pedido do item ' || left(p.item, 200) || ' aprovado pela CGLIC');
  ELSIF d.situacao = 'RASCUNHO' THEN
    PERFORM public.demandas_registrar(d.id, 'Pedido do item ' || left(p.item, 200) || ' recusado pela CGLIC');
  ELSE
    v_motivo := 'A CGLIC recusou o pedido do item ' || p.item || ': ' || v_texto || CASE WHEN v_texto ~ '[.!?]$' THEN '' ELSE '.' END || ' Troque ou retire o item.';
    UPDATE public.demandas SET situacao = 'DEVOLVIDA', ajuste = CASE WHEN d.situacao = 'DEVOLVIDA' AND d.ajuste IS NOT NULL THEN d.ajuste || ' ' || v_motivo ELSE v_motivo END WHERE id = d.id;
    PERFORM public.demandas_registrar(d.id, 'Devolvida para ajuste: a CGLIC recusou o pedido do item ' || left(p.item, 200));
  END IF;
END;
$$;

-- Permissões das funções: as de apoio só rodam por dentro das outras.
DO $$
DECLARE f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS nome,
           p.proname IN ('demandas_da_coleta', 'demandas_historico_de', 'definir_periodo_da_coleta', 'criar_demanda', 'salvar_demanda', 'incluir_item_demanda', 'alterar_item_demanda',
                         'remover_item_demanda', 'pedir_area_demanda', 'enviar_demanda', 'excluir_demanda', 'analisar_demanda', 'decidir_pedido_demanda') AS da_tela
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN ('demandas_da_coleta', 'demandas_historico_de', 'definir_periodo_da_coleta', 'criar_demanda', 'salvar_demanda', 'incluir_item_demanda', 'alterar_item_demanda',
                         'remover_item_demanda', 'pedir_area_demanda', 'enviar_demanda', 'excluir_demanda', 'analisar_demanda', 'decidir_pedido_demanda',
                         'demandas_minha_unidade', 'demandas_diretoria_de', 'demandas_coleta_aberta', 'demandas_visivel', 'demandas_registrar', 'demandas_para_editar', 'demandas_novo_pedido')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.nome);
    IF f.da_tela THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.nome); END IF;
  END LOOP;
END $$;

-- 5) Uso da unidade (acrescenta as demandas ao que a migration 362 conta) -----------------------------------------
CREATE OR REPLACE FUNCTION public.uso_unidade_interna(p_sigla VARCHAR)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'alocacoes', a.n,
    'divisoes', d.n,
    'permissoes', p.n + v.n,
    'fiscalizacao', f.n,
    'pca', c.n + dm.n,
    'unidades', s.n,
    'em_uso', (a.n + d.n + p.n + f.n + c.n + s.n + v.n + dm.n) > 0
  )
  FROM (SELECT COUNT(*)::INTEGER AS n FROM public.arp_allocations WHERE unit_name = p_sigla) a,
       (SELECT COUNT(*)::INTEGER AS n FROM public.contrato_item_divisao_unidades WHERE unit_name = p_sigla) d,
       (SELECT COUNT(*)::INTEGER AS n FROM public.user_scope_assignments WHERE scope_type = 'UNIT' AND scope_value = p_sigla) p,
       (SELECT COUNT(*)::INTEGER AS n FROM public.fisc_contratos WHERE unidade_area = p_sigla) f,
       (SELECT COUNT(*)::INTEGER AS n FROM public.pca_areas WHERE sigla = p_sigla) c,
       (SELECT COUNT(*)::INTEGER AS n FROM public.internal_departments f JOIN public.internal_departments m ON m.id = f.superior_id WHERE m.sigla = p_sigla) s,
       (SELECT COUNT(*)::INTEGER AS n FROM public.demandas_vinculos x JOIN public.internal_departments m ON m.id = x.unidade_id WHERE m.sigla = p_sigla) v,
       (SELECT COUNT(*)::INTEGER AS n FROM public.internal_departments m
         WHERE m.sigla = p_sigla AND (EXISTS (SELECT 1 FROM public.demandas x WHERE m.id IN (x.unidade_id, x.diretoria_id))
                                   OR EXISTS (SELECT 1 FROM public.demandas_pedidos x WHERE m.id IN (x.unidade_id, x.diretoria_id)))) dm;
$$;
REVOKE ALL ON FUNCTION public.uso_unidade_interna(VARCHAR) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.unidades_internas_em_uso()
RETURNS TABLE (sigla VARCHAR, em_uso BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT d.sigla,
         EXISTS (SELECT 1 FROM public.arp_allocations a WHERE a.unit_name = d.sigla)
      OR EXISTS (SELECT 1 FROM public.contrato_item_divisao_unidades c WHERE c.unit_name = d.sigla)
      OR EXISTS (SELECT 1 FROM public.user_scope_assignments u WHERE u.scope_type = 'UNIT' AND u.scope_value = d.sigla)
      OR EXISTS (SELECT 1 FROM public.fisc_contratos f WHERE f.unidade_area = d.sigla)
      OR EXISTS (SELECT 1 FROM public.pca_areas p WHERE p.sigla = d.sigla)
      OR EXISTS (SELECT 1 FROM public.internal_departments s WHERE s.superior_id = d.id)
      OR EXISTS (SELECT 1 FROM public.demandas_vinculos v WHERE v.unidade_id = d.id)
      OR EXISTS (SELECT 1 FROM public.demandas x WHERE d.id IN (x.unidade_id, x.diretoria_id))
      OR EXISTS (SELECT 1 FROM public.demandas_pedidos x WHERE d.id IN (x.unidade_id, x.diretoria_id))
    FROM public.internal_departments d
   WHERE public.usuario_ativo();
$$;
REVOKE ALL ON FUNCTION public.unidades_internas_em_uso() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unidades_internas_em_uso() TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_unidade_com_pessoas_nao_muda_tipo()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.demandas_vinculos WHERE unidade_id = NEW.id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade % tem pessoas da coleta de demandas ligadas a ela. Desligue-as antes de mudar o tipo.', NEW.sigla
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.demandas WHERE NEW.id IN (unidade_id, diretoria_id)) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: A unidade % tem demandas: o tipo dela não muda mais.', NEW.sigla USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
