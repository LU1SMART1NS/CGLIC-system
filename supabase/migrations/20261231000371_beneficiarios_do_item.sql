-- ==============================================================================
-- MIGRATION 371: QUEM VAI RECEBER CADA ITEM DA DEMANDA
-- Versão: 20261231000371_beneficiarios_do_item.sql
--
-- docs/pca/plano-do-modulo.md, seção 8.1, decisões 53 e 54.
--
--   1) demandas_itens_beneficiarios: os órgãos que recebem o item e quanto cada um recebe. É opcional e pode ser parcial; a soma
--      não passa da quantidade do item. O órgão vem do cadastro de Emendas; o que não está lá entra pelo nome, à espera;
--   2) beneficiarios_da_coleta: o cadastro para quem participa da coleta, só com nome, sigla, município, UF, natureza jurídica e
--      grupo. Endereço e contato continuam só para quem tem acesso a Emendas;
--   3) beneficiarios_pedidos_na_coleta e ligar_beneficiario_da_coleta: a equipe de Emendas vê os que faltam e os liga ao cadastro;
--   4) juntar dois beneficiários em Emendas (270) leva junto os itens da coleta;
--   5) incluir_item_demanda, editar_item_demanda e demandas_da_coleta: iguais às da 370, com os beneficiários. Sem "beneficiarios"
--      no item, a gravação mantém os que já existem.
-- Depende da 155 (e seguintes de Emendas), da 218 e da 370.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.demandas_itens_beneficiarios (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id         UUID         NOT NULL REFERENCES public.demandas_itens(id) ON DELETE CASCADE,
  ordem           BIGINT       GENERATED ALWAYS AS IDENTITY,
  beneficiario_id UUID         REFERENCES public.emenda_beneficiarios(id) ON DELETE RESTRICT,
  -- Só para o que ainda não está no cadastro.
  nome            TEXT         CHECK (length(btrim(nome)) BETWEEN 1 AND 200),
  municipio       TEXT         CHECK (length(municipio) <= 100),
  uf              VARCHAR(2)   CHECK (uf ~ '^[A-Z]{2}$'),
  quantidade      INTEGER      NOT NULL CHECK (quantidade > 0),
  CONSTRAINT demandas_itens_beneficiarios_quem CHECK (beneficiario_id IS NOT NULL OR (nome IS NOT NULL AND uf IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_demandas_itens_beneficiarios ON public.demandas_itens_beneficiarios (item_id, beneficiario_id) WHERE beneficiario_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_demandas_itens_beneficiarios_item ON public.demandas_itens_beneficiarios (item_id);
CREATE INDEX IF NOT EXISTS ix_demandas_itens_beneficiarios_benef ON public.demandas_itens_beneficiarios (beneficiario_id);

ALTER TABLE public.demandas_itens_beneficiarios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demandas_itens_beneficiarios FROM anon, authenticated;
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.demandas_itens_beneficiarios;
CREATE POLICY "Somente usuario ativo" ON public.demandas_itens_beneficiarios AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
COMMENT ON TABLE public.demandas_itens_beneficiarios IS
  'Quem recebe cada item da coleta de demandas, e quanto (migration 371). Sem acesso direto do navegador: só pelas funções da coleta.';

-- 1) Gravação (apoio) ---------------------------------------------------------------------------------------------
-- p_lista: [{"beneficiarioId"} ou {"nome", "municipio", "uf"}, mais "quantidade"]; nula mantém os de antes. Devolve se mudou.
CREATE OR REPLACE FUNCTION public.demandas_gravar_beneficiarios(p_item UUID, p_lista JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE i public.demandas_itens%ROWTYPE; b JSONB; v_antes TEXT[]; v_ids UUID[]; v_mudou BOOLEAN := FALSE; v_id UUID;
BEGIN
  SELECT * INTO i FROM public.demandas_itens WHERE id = p_item;
  IF jsonb_typeof(p_lista) = 'array' THEN
    SELECT array_agg(concat_ws('|', beneficiario_id, nome, municipio, uf, quantidade) ORDER BY ordem), array_agg(beneficiario_id) INTO v_antes, v_ids
      FROM public.demandas_itens_beneficiarios WHERE item_id = p_item;
    IF jsonb_array_length(p_lista) > 300 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: São no máximo 300 beneficiários por item.' USING ERRCODE = '22023'; END IF;
    DELETE FROM public.demandas_itens_beneficiarios WHERE item_id = p_item;
    FOR b IN SELECT * FROM jsonb_array_elements(p_lista) LOOP
      IF COALESCE(b->>'quantidade', '') !~ '^\d{1,9}$' OR (b->>'quantidade')::INTEGER < 1 THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: Informe quanto cada beneficiário recebe (número inteiro).' USING ERRCODE = '22023';
      END IF;
      v_id := NULLIF(b->>'beneficiarioId', '')::UUID;
      IF v_id IS NULL AND (btrim(COALESCE(b->>'nome', '')) = '' OR COALESCE(b->>'uf', '') !~ '^[A-Z]{2}$') THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: Informe o nome e a UF do beneficiário que não está no cadastro.' USING ERRCODE = '22023';
      END IF;
      IF v_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.emenda_beneficiarios WHERE id = v_id AND (ativo OR v_id = ANY (v_ids))) THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: Um dos beneficiários não está mais no cadastro. Retire-o e escolha de novo.' USING ERRCODE = '22023';
      END IF;
      BEGIN
        INSERT INTO public.demandas_itens_beneficiarios (item_id, beneficiario_id, nome, municipio, uf, quantidade)
        VALUES (p_item, v_id, CASE WHEN v_id IS NULL THEN btrim(b->>'nome') END, CASE WHEN v_id IS NULL THEN NULLIF(btrim(b->>'municipio'), '') END,
                CASE WHEN v_id IS NULL THEN b->>'uf' END, (b->>'quantidade')::INTEGER);
      EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'INVALID_PAYLOAD: O mesmo beneficiário aparece duas vezes no item.' USING ERRCODE = '22023';
      END;
    END LOOP;
    v_mudou := v_antes IS DISTINCT FROM (SELECT array_agg(concat_ws('|', beneficiario_id, nome, municipio, uf, quantidade) ORDER BY ordem) FROM public.demandas_itens_beneficiarios WHERE item_id = p_item);
    IF v_mudou AND i.dfd_id IS NOT NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: O item já está em um DFD. Para mudar, o Requisitante precisa antes retirá-lo do DFD.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF (SELECT SUM(quantidade) FROM public.demandas_itens_beneficiarios WHERE item_id = p_item) > i.quantidade THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Os beneficiários somam mais do que a quantidade do item.' USING ERRCODE = '22023';
  END IF;
  RETURN v_mudou;
END;
$$;

-- Dois cadastros juntados em Emendas: a junção registra aqui antes de apagar o que sai. No mesmo item, as quantidades se somam.
CREATE OR REPLACE FUNCTION public.trg_beneficiario_juntado_na_coleta()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.demandas_itens_beneficiarios f SET quantidade = f.quantidade + s.quantidade
    FROM public.demandas_itens_beneficiarios s WHERE s.item_id = f.item_id AND f.beneficiario_id = NEW.ficou_id AND s.beneficiario_id = NEW.saiu_id;
  DELETE FROM public.demandas_itens_beneficiarios s
   WHERE s.beneficiario_id = NEW.saiu_id AND EXISTS (SELECT 1 FROM public.demandas_itens_beneficiarios f WHERE f.item_id = s.item_id AND f.beneficiario_id = NEW.ficou_id);
  UPDATE public.demandas_itens_beneficiarios SET beneficiario_id = NEW.ficou_id WHERE beneficiario_id = NEW.saiu_id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_beneficiario_juntado_na_coleta ON public.emenda_beneficiarios_juntados;
CREATE TRIGGER trg_beneficiario_juntado_na_coleta AFTER INSERT ON public.emenda_beneficiarios_juntados
  FOR EACH ROW WHEN (NEW.ficou_id IS NOT NULL) EXECUTE FUNCTION public.trg_beneficiario_juntado_na_coleta();

-- 2) O cadastro, para a coleta --------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.beneficiarios_da_coleta()
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.demandas_minha_unidade(FALSE) IS NULL AND public.has_permission('pca.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só quem participa da coleta consulta os beneficiários.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'nome', b.nome, 'sigla', b.sigla, 'municipio', b.entrega_municipio, 'uf', b.entrega_uf,
                                                       'natureza', b.natureza_juridica, 'grupo', g.grupo) ORDER BY b.nome)
                     FROM public.emenda_beneficiarios b LEFT JOIN public.emenda_beneficiario_grupo g ON g.beneficiario_id = b.id WHERE b.ativo), '[]'::JSONB);
END;
$$;

-- 3) Os que faltam no cadastro, para a equipe de Emendas --------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.beneficiarios_pedidos_na_coleta()
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador respondem por beneficiários.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('nome', x.nome, 'municipio', x.municipio, 'uf', x.uf, 'linhas', x.linhas, 'unidades', x.unidades, 'itens', x.itens) ORDER BY x.nome)
      FROM (SELECT min(b.nome) AS nome, min(b.municipio) AS municipio, b.uf, jsonb_agg(b.id) AS linhas, jsonb_agg(DISTINCT u.nome_completo) AS unidades, jsonb_agg(DISTINCT i.pdm) AS itens
              FROM public.demandas_itens_beneficiarios b JOIN public.demandas_itens i ON i.id = b.item_id JOIN public.demandas d ON d.id = i.demanda_id
              JOIN public.internal_departments u ON u.id = d.unidade_id
             WHERE b.beneficiario_id IS NULL GROUP BY lower(btrim(b.nome)), lower(COALESCE(b.municipio, '')), b.uf) x), '[]'::JSONB);
END;
$$;

CREATE OR REPLACE FUNCTION public.ligar_beneficiario_da_coleta(p_linhas UUID[], p_beneficiario UUID)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE r RECORD; v_nome TEXT; v_n INTEGER := 0;
BEGIN
  IF public.has_permission('emendas.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o gestor de emendas e o coordenador ligam beneficiários.' USING ERRCODE = '42501';
  END IF;
  SELECT nome INTO v_nome FROM public.emenda_beneficiarios WHERE id = p_beneficiario AND ativo FOR SHARE;
  IF v_nome IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha um beneficiário ativo do cadastro.' USING ERRCODE = '22023'; END IF;
  -- Trava as demandas, na mesma ordem para todos, antes de mexer nas linhas.
  PERFORM 1 FROM public.demandas WHERE id IN (SELECT i.demanda_id FROM public.demandas_itens_beneficiarios b JOIN public.demandas_itens i ON i.id = b.item_id WHERE b.id = ANY (p_linhas)) ORDER BY id FOR UPDATE;
  FOR r IN SELECT b.id, b.item_id, b.nome, b.quantidade, i.demanda_id, i.pdm FROM public.demandas_itens_beneficiarios b JOIN public.demandas_itens i ON i.id = b.item_id
            WHERE b.id = ANY (p_linhas) AND b.beneficiario_id IS NULL ORDER BY b.ordem LOOP
    UPDATE public.demandas_itens_beneficiarios SET quantidade = quantidade + r.quantidade WHERE item_id = r.item_id AND beneficiario_id = p_beneficiario;
    IF FOUND THEN DELETE FROM public.demandas_itens_beneficiarios WHERE id = r.id;
    ELSE UPDATE public.demandas_itens_beneficiarios SET beneficiario_id = p_beneficiario, nome = NULL, municipio = NULL, uf = NULL WHERE id = r.id;
    END IF;
    PERFORM public.demandas_registrar(r.demanda_id, 'Beneficiário ' || r.nome || ' do item ' || left(r.pdm, 200) || ' ligado ao cadastro: ' || v_nome);
    v_n := v_n + 1;
  END LOOP;
  IF v_n = 0 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Este beneficiário já foi ligado ou retirado da demanda.' USING ERRCODE = '22023'; END IF;
  RETURN v_n;
END;
$$;

-- 4) As funções da 370, com os beneficiários --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.incluir_item_demanda(p_demanda UUID, p_item JSONB, p_pedido JSONB DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE d public.demandas%ROWTYPE; v_pedido UUID; v_id UUID; v_codigo TEXT := NULLIF(btrim(COALESCE(p_item->>'codigo', '')), ''); v_qtd TEXT := COALESCE(p_item->>'quantidade', '');
  v_compl NUMERIC := COALESCE((p_item->>'valorComplementos')::NUMERIC, 0);
BEGIN
  d := public.demandas_para_editar(p_demanda);
  IF v_codigo IS NULL AND COALESCE(p_pedido->>'tipo', '') NOT IN ('Código no catálogo', 'Classificar item') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Item sem código precisa de um pedido à CGLIC.' USING ERRCODE = '22023';
  END IF;
  IF v_qtd !~ '^\d{1,9}$' OR v_qtd::INTEGER < 1 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade (número inteiro).' USING ERRCODE = '22023';
  END IF;
  IF v_compl < 0 OR v_compl > COALESCE((p_item->>'valorUnitario')::NUMERIC, 0) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O valor não pode ser negativo.' USING ERRCODE = '22023';
  END IF;
  IF p_pedido IS NOT NULL AND jsonb_typeof(p_pedido) = 'object' THEN
    v_pedido := public.demandas_novo_pedido(d, p_pedido, TRUE);
  END IF;
  INSERT INTO public.demandas_itens (demanda_id, tipo, pdm, area, finalidade, codigo, descricao, quantidade, valor_unitario, mes, prioridade, motivo_prioridade, adaptacoes, aviso, pedido_id, valor_complementos)
  VALUES (d.id, COALESCE(p_item->>'tipo', 'Material'), btrim(p_item->>'pdm'), btrim(p_item->>'area'), btrim(p_item->>'finalidade'), v_codigo, btrim(p_item->>'descricao'),
          v_qtd::INTEGER, COALESCE((p_item->>'valorUnitario')::NUMERIC, 0), p_item->>'mes', COALESCE(p_item->>'prioridade', 'Média'),
          CASE WHEN p_item->>'prioridade' = 'Alta' THEN NULLIF(btrim(p_item->>'motivoPrioridade'), '') END,
          ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_item->'adaptacoes', '[]'::JSONB))), NULLIF(btrim(p_item->>'aviso'), ''), v_pedido, v_compl)
  RETURNING id INTO v_id;
  PERFORM public.demandas_gravar_beneficiarios(v_id, p_item->'beneficiarios');
  PERFORM public.demandas_registrar(d.id, 'Incluiu o item ' || left(btrim(p_item->>'pdm'), 200));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.editar_item_demanda(p_item_id UUID, p_item JSONB, p_pedido JSONB DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  d public.demandas%ROWTYPE; i public.demandas_itens%ROWTYPE; v_demanda UUID; v_antes JSONB := p_item->'antes'; v_pedido UUID; v_cancelado TEXT; v_identidade BOOLEAN; v_troca BOOLEAN; v_benef BOOLEAN;
  v_tipo TEXT := COALESCE(p_item->>'tipo', 'Material'); v_pdm TEXT := btrim(COALESCE(p_item->>'pdm', '')); v_codigo TEXT := NULLIF(btrim(COALESCE(p_item->>'codigo', '')), '');
  v_area TEXT := btrim(COALESCE(p_item->>'area', '')); v_fin TEXT := btrim(COALESCE(p_item->>'finalidade', '')); v_aviso TEXT := NULLIF(btrim(COALESCE(p_item->>'aviso', '')), '');
  v_qtd TEXT := COALESCE(p_item->>'quantidade', ''); v_valor NUMERIC := COALESCE((p_item->>'valorUnitario')::NUMERIC, 0); v_compl NUMERIC := COALESCE((p_item->>'valorComplementos')::NUMERIC, 0);
  v_prioridade TEXT := COALESCE(p_item->>'prioridade', 'Média'); v_motivo TEXT := NULLIF(btrim(COALESCE(p_item->>'motivoPrioridade', '')), ''); v_evento TEXT;
BEGIN
  SELECT demanda_id INTO v_demanda FROM public.demandas_itens WHERE id = p_item_id;
  IF v_demanda IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item já foi removido por outra pessoa.' USING ERRCODE = '22023'; END IF;
  d := public.demandas_para_editar(v_demanda);
  SELECT * INTO i FROM public.demandas_itens WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O item já foi removido por outra pessoa.' USING ERRCODE = '22023'; END IF;
  IF (v_antes->>'tipo', v_antes->>'pdm', COALESCE(v_antes->>'codigo', ''), v_antes->>'area', v_antes->>'finalidade')
     IS DISTINCT FROM (i.tipo::TEXT, i.pdm, COALESCE(i.codigo, '')::TEXT, i.area, i.finalidade) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: O item mudou enquanto você editava. Feche esta janela e abra o item de novo.' USING ERRCODE = '22023';
  END IF;
  IF v_qtd !~ '^\d{1,9}$' OR v_qtd::INTEGER < 1 THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Informe a quantidade (número inteiro).' USING ERRCODE = '22023'; END IF;
  IF v_valor < 0 OR v_compl < 0 OR v_compl > v_valor THEN RAISE EXCEPTION 'INVALID_PAYLOAD: O valor não pode ser negativo.' USING ERRCODE = '22023'; END IF;
  IF v_prioridade = 'Alta' AND v_motivo IS NULL THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Explique por que a prioridade é alta.' USING ERRCODE = '22023'; END IF;

  -- Com código, ele identifica o item; o nome pode vir escrito de outro jeito da tabela da CGLIC.
  v_identidade := (v_tipo, v_codigo) IS DISTINCT FROM (i.tipo::TEXT, i.codigo::TEXT) OR (v_codigo IS NULL AND v_pdm <> i.pdm);
  v_troca := v_identidade OR (v_area, v_fin) IS DISTINCT FROM (i.area, i.finalidade) OR v_aviso IS DISTINCT FROM i.aviso;
  IF v_troca THEN
    IF '' IN (v_pdm, v_area, v_fin) THEN RAISE EXCEPTION 'INVALID_PAYLOAD: Escolha o item, a área e a finalidade.' USING ERRCODE = '22023'; END IF;
    IF v_codigo IS NULL AND COALESCE(p_pedido->>'tipo', '') NOT IN ('Código no catálogo', 'Classificar item') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: Item sem código precisa de um pedido à CGLIC.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.demandas_pedidos SET situacao = 'CANCELADO' WHERE id = i.pedido_id AND situacao = 'PENDENTE' RETURNING numero INTO v_cancelado;
    IF jsonb_typeof(p_pedido) = 'object' THEN v_pedido := public.demandas_novo_pedido(d, p_pedido, TRUE); END IF;
  ELSE
    v_pedido := i.pedido_id;
    -- O pedido pendente segue, com a quantidade de agora.
    UPDATE public.demandas_pedidos p
       SET campos = (SELECT jsonb_agg(CASE WHEN c->>0 = 'Quantidade' THEN jsonb_build_array('Quantidade', v_qtd::INTEGER::TEXT) ELSE c END ORDER BY n) FROM jsonb_array_elements(p.campos) WITH ORDINALITY x(c, n))
     WHERE p.id = i.pedido_id AND p.situacao = 'PENDENTE' AND i.quantidade <> v_qtd::INTEGER AND jsonb_array_length(p.campos) > 0;
  END IF;

  UPDATE public.demandas_itens
     SET tipo = v_tipo, codigo = v_codigo, area = v_area, finalidade = v_fin, aviso = v_aviso, pedido_id = v_pedido,
         pdm = CASE WHEN v_identidade THEN v_pdm ELSE pdm END,
         descricao = CASE WHEN v_identidade THEN COALESCE(NULLIF(btrim(p_item->>'descricao'), ''), v_pdm) ELSE descricao END,
         quantidade = v_qtd::INTEGER, valor_unitario = v_valor, valor_complementos = v_compl, mes = p_item->>'mes', prioridade = v_prioridade,
         motivo_prioridade = CASE WHEN v_prioridade = 'Alta' THEN v_motivo END,
         adaptacoes = ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_item->'adaptacoes', '[]'::JSONB)))
   WHERE id = i.id;
  v_benef := public.demandas_gravar_beneficiarios(i.id, p_item->'beneficiarios');

  v_evento := CASE WHEN v_identidade THEN 'Trocou o item ' || left(i.pdm, 200) || COALESCE(' (código ' || i.codigo || ')', ' (sem código)') || ' por ' || left(v_pdm, 200) || COALESCE(' (código ' || v_codigo || ')', ' (sem código)')
                   ELSE 'Mudou o item ' || left(i.pdm, 200) END
    || COALESCE(': ' || NULLIF(concat_ws('; ',
         CASE WHEN v_area <> i.area THEN 'área de ' || i.area || ' para ' || v_area END,
         CASE WHEN v_fin <> i.finalidade THEN 'finalidade de ' || regexp_replace(i.finalidade, '^Outra:\s*', '') || ' para ' || regexp_replace(v_fin, '^Outra:\s*', '') END,
         CASE WHEN i.quantidade <> v_qtd::INTEGER THEN 'quantidade de ' || i.quantidade || ' para ' || v_qtd::INTEGER END,
         CASE WHEN v_benef THEN 'beneficiários' END), ''), '')
    || COALESCE('. Cancelou o pedido ' || v_cancelado, '');
  PERFORM public.demandas_registrar(d.id, v_evento);
END;
$$;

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
    'coordenacao', (SELECT jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome_completo, 'ativa', u.ativo, 'diretoriaId', public.demandas_requisitante_de(u.id))
                      FROM public.internal_departments u WHERE u.id = v_coord),
    'pontoFocalDe', v_dir,
    'pcaPublicado', public.demandas_pca_publicado(p_ano),
    'dfds', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'unidadeId', f.unidade_id, 'dir', u.sigla, 'registrado', f.situacao = 'LANCADO', 'numero', COALESCE(f.numero, ''), 'reaberto', f.reaberto,
               'justificativa', f.justificativa, 'numeros', f.numeros, 'versao', f.versao) ORDER BY f.criado_em DESC, f.id)
        FROM public.demandas_dfds f JOIN public.internal_departments u ON u.id = f.unidade_id
       WHERE f.ano_pca = p_ano AND (v_cglic OR f.unidade_id = v_dir)
    ), '[]'::JSONB),
    'diretorias', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'sigla', x.sigla, 'nome', x.nome_completo,
               'pontoFocal', (SELECT string_agg(COALESCE(NULLIF(u.raw_user_meta_data->>'nome', ''), split_part(u.email, '@', 1)), ', ' ORDER BY u.email)
                                FROM public.demandas_vinculos v JOIN auth.users u ON u.id = v.user_id WHERE v.unidade_id = x.id AND (u.banned_until IS NULL OR u.banned_until <= now())),
               'coordenacoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'sigla', c.sigla, 'nome', c.nome_completo) ORDER BY c.nome_completo)
                                  FROM public.internal_departments c WHERE c.ativo AND c.id <> x.id AND public.demandas_requisitante_de(c.id) = x.id
                                    AND (c.tipo = 'coordenacao' OR EXISTS (SELECT 1 FROM public.demandas_vinculos v WHERE v.unidade_id = c.id))), '[]'::JSONB)
             ) ORDER BY x.sigla)
        FROM public.internal_departments x
       WHERE x.id = v_dir OR x.id = public.demandas_requisitante_de(v_coord)
          OR (v_cglic AND ((x.requisitante AND x.ativo) OR EXISTS (SELECT 1 FROM public.demandas d WHERE d.diretoria_id = x.id AND d.ano_pca = p_ano)))
    ), '[]'::JSONB),
    'demandas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', d.id, 'num', d.numero, 'dirId', d.diretoria_id, 'dir', dd.sigla, 'coordId', d.unidade_id, 'coord', u.nome_completo,
               'porta', d.porta, 'politica', jsonb_build_object('nome', d.politica_nome, 'beneficiarios', d.politica_beneficiarios, 'objetivos', d.politica_objetivos, 'resultados', d.politica_resultados),
               'justificativa', d.justificativa, 'situacao', d.situacao, 'ajuste', d.ajuste, 'versao', d.versao,
               'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'tipo', i.tipo, 'pdm', i.pdm, 'area', i.area, 'finalidade', i.finalidade, 'codigo', COALESCE(i.codigo, ''),
                                    'descricao', i.descricao, 'quantidade', i.quantidade, 'valorUnitario', i.valor_unitario, 'valorComplementos', LEAST(i.valor_complementos, i.valor_unitario), 'pedidoCatalogo', p.catalogo, 'mes', i.mes, 'prioridade', i.prioridade,
                                    'motivoPrioridade', i.motivo_prioridade, 'adaptacoes', i.adaptacoes, 'aviso', i.aviso, 'pedido', p.numero, 'pedidoSituacao', p.situacao,
                                    'beneficiarios', COALESCE((SELECT jsonb_agg(jsonb_build_object('beneficiarioId', b.beneficiario_id, 'nome', COALESCE(c.nome, b.nome), 'sigla', c.sigla,
                                                         'municipio', COALESCE(c.entrega_municipio, b.municipio), 'uf', COALESCE(c.entrega_uf, b.uf), 'quantidade', b.quantidade) ORDER BY b.ordem)
                                                       FROM public.demandas_itens_beneficiarios b LEFT JOIN public.emenda_beneficiarios c ON c.id = b.beneficiario_id WHERE b.item_id = i.id), '[]'::JSONB),
                                    'dfd', i.dfd_id, 'dfdNumero', CASE WHEN f.situacao = 'LANCADO' THEN f.numero END) ORDER BY i.ordem)
                                   FROM public.demandas_itens i LEFT JOIN public.demandas_pedidos p ON p.id = i.pedido_id LEFT JOIN public.demandas_dfds f ON f.id = i.dfd_id
                                  WHERE i.demanda_id = d.id), '[]'::JSONB)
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

REVOKE ALL ON FUNCTION public.demandas_gravar_beneficiarios(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_beneficiario_juntado_na_coleta() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.beneficiarios_da_coleta() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.beneficiarios_pedidos_na_coleta() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ligar_beneficiario_da_coleta(UUID[], UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.beneficiarios_da_coleta() TO authenticated;
GRANT EXECUTE ON FUNCTION public.beneficiarios_pedidos_na_coleta() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ligar_beneficiario_da_coleta(UUID[], UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
