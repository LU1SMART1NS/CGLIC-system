-- Regras de prazo dos contratos calculadas de uma vez (10/12/2026).
--
-- Medição: Fiscalização › Contratos espera ~2 s por fisc_contratos_para_distribuicao(). Dos ~1,3 s no banco, ~1,2 s
-- eram fisc_regra_do_contrato() e fisc_regra_de_recebimento() chamadas uma vez por contrato (575 linhas): cada chamada
-- refazia as atas do contrato (ata_key_from_item_key por vínculo, ~0,25 ms cada) e quatro consultas a ata_prazo_entrega.
--
-- Agora a regra mora em fisc_regras_dos_contratos(p_contratos), que calcula as duas regras para uma lista de contratos
-- numa consulta só. As funções de um contrato passam a chamá-la (a regra fica num lugar só) e a lista da Fiscalização
-- chama uma vez para todos. Resultado idêntico, conferido contrato a contrato no ensaio antes de aplicar.

CREATE OR REPLACE FUNCTION public.fisc_regras_dos_contratos(p_contratos TEXT[])
RETURNS TABLE (contract_key TEXT, prazo_entrega JSONB, prazo_recebimento JSONB)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
-- Plano único para qualquer lista: refazer o plano a cada chamada custava ~2,5 ms, e as chamadas de um contrato só
-- (Contrato 360, gatilho da etapa, lista de entregas) ficavam 6x mais lentas. Com ele: 0,35 ms por contrato (antes
-- 0,43 ms) e ~0,3 s para todos de uma vez (antes ~1 s, uma chamada por contrato). Ensaio de 10/12/2026.
SET plan_cache_mode = force_generic_plan
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH k AS (
    SELECT DISTINCT x AS ck FROM unnest(p_contratos) x
  ),
  -- Atas do contrato pelos itens da ata vinculados (a chave do item é ata-UASG-item).
  atas AS (
    SELECT l.contract_key::TEXT AS ck, array_agg(DISTINCT public.ata_key_from_item_key(l.item_key)) AS lista
      FROM public.arp_item_contract_links l
      JOIN k ON k.ck = l.contract_key
     GROUP BY l.contract_key
  ),
  -- Prazo de entrega: as atas confirmadas e com prazo.
  pz AS (
    SELECT a.ck, a.lista, p.*
      FROM atas a
      JOIN public.ata_prazo_entrega p ON p.ata_key = ANY (a.lista) AND p.confirmado_em IS NOT NULL AND NOT p.sem_prazo
  ),
  pz_regras AS (
    SELECT pz.ck, count(DISTINCT (pz.dias, pz.contagem, pz.inicio)) AS n FROM pz GROUP BY pz.ck
  ),
  pz_primeira AS (
    SELECT DISTINCT ON (pz.ck) pz.* FROM pz ORDER BY pz.ck, pz.ata_key
  ),
  -- Prazo por item, com a chave "ata|item".
  pz_por_item AS (
    SELECT pz.ck, jsonb_object_agg(pz.ata_key || '|' || x.key, x.value) AS m
      FROM pz, jsonb_each(pz.por_item) x
     GROUP BY pz.ck
  ),
  -- Recebimento (TRP/TRD): as atas com a regra do TR.
  rc AS (
    SELECT a.ck, p.*
      FROM atas a
      JOIN public.ata_prazo_entrega p ON p.ata_key = ANY (a.lista) AND p.recebimento IS NOT NULL
  ),
  rc_regras AS (
    SELECT rc.ck, count(DISTINCT rc.recebimento) AS n FROM rc GROUP BY rc.ck
  ),
  rc_primeira AS (
    SELECT DISTINCT ON (rc.ck) rc.* FROM rc ORDER BY rc.ck, rc.ata_key
  )
  SELECT k.ck,
         -- Prazo de entrega: o informado no contrato vale sobre o das atas.
         CASE
           WHEN f.prazo_dias IS NOT NULL THEN
             jsonb_build_object('dias', f.prazo_dias, 'contagem', f.prazo_contagem, 'inicio', f.prazo_inicio, 'origem', f.prazo_origem,
                                'ata', f.prazo_ata, 'trecho', f.prazo_trecho, 'documento', f.prazo_documento, 'motivo', f.prazo_motivo,
                                'definidoPor', f.prazo_definido_por_nome, 'definidoEm', f.prazo_definido_em)
           WHEN pr.n IS NULL OR pr.n = 0 THEN NULL
           WHEN pr.n > 1 THEN jsonb_build_object('conflito', TRUE, 'atas', to_jsonb(p1.lista))
           ELSE jsonb_build_object('dias', p1.dias, 'contagem', p1.contagem, 'inicio', p1.inicio, 'origem', 'TR', 'ata', p1.numero_ata,
                                   'trecho', array_to_string(p1.trechos, ' '), 'documento', p1.documento,
                                   'confirmadoPor', p1.confirmado_por_nome, 'confirmadoEm', p1.confirmado_em,
                                   'porItem', COALESCE(pi.m, '{}'::JSONB), 'automatico', p1.confirmado_automatico)
         END,
         -- Recebimento: o informado no contrato vale sobre o do TR.
         CASE
           WHEN f.prazo_recebimento IS NOT NULL THEN f.prazo_recebimento
           WHEN rn.n IS NULL OR rn.n = 0 THEN NULL
           WHEN rn.n > 1 THEN jsonb_build_object('conflito', TRUE)
           ELSE r1.recebimento || jsonb_build_object('origem', 'TR', 'ata', r1.numero_ata, 'confirmadoPor', r1.recebimento_confirmado_por_nome,
                                                     'automatico', r1.recebimento_automatico,
                                                     'trechoTrp', CASE WHEN cardinality(r1.recebimento_trechos) >= 2 THEN r1.recebimento_trechos[1] END,
                                                     'trechoTrd', CASE WHEN cardinality(r1.recebimento_trechos) >= 1 THEN r1.recebimento_trechos[cardinality(r1.recebimento_trechos)] END)
         END
    FROM k
    LEFT JOIN public.fisc_contratos f ON f.contract_key = k.ck
    LEFT JOIN pz_regras pr ON pr.ck = k.ck
    LEFT JOIN pz_primeira p1 ON p1.ck = k.ck
    LEFT JOIN pz_por_item pi ON pi.ck = k.ck
    LEFT JOIN rc_regras rn ON rn.ck = k.ck
    LEFT JOIN rc_primeira r1 ON r1.ck = k.ck;
END;
$$;

REVOKE ALL ON FUNCTION public.fisc_regras_dos_contratos(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fisc_regras_dos_contratos(TEXT[]) TO authenticated, service_role;

-- As funções de um contrato continuam (Contrato 360, entregas, gravações), agora pela regra única acima.
CREATE OR REPLACE FUNCTION public.fisc_regra_do_contrato(p_contrato TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN (SELECT r.prazo_entrega FROM public.fisc_regras_dos_contratos(ARRAY[p_contrato]) r);
END;
$$;

CREATE OR REPLACE FUNCTION public.fisc_regra_de_recebimento(p_contrato TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN (SELECT r.prazo_recebimento FROM public.fisc_regras_dos_contratos(ARRAY[p_contrato]) r);
END;
$$;

-- A lista da Fiscalização: mesmas colunas e mesmas linhas, com as regras calculadas uma vez para todos os contratos.
CREATE OR REPLACE FUNCTION public.fisc_contratos_para_distribuicao()
RETURNS TABLE(contract_key text, uasg text, numero text, fornecedor text, objeto text, assinatura date, vigencia_fim date, emendas text[], situacao text, motivo text, fiscal_user_id uuid, fiscal_nome text, portaria_sei text, processo_sei text, autuado_em date, definido_por_nome text, definido_em timestamp with time zone, atas text[], unidade_area text, unidades_do_contrato text[], processo_nup text, processo_autuado_em date, prazo_entrega jsonb, prazo_recebimento jsonb)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF public.has_permission('fiscalizacao.view') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sem acesso à fiscalização.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH emendas AS (
    SELECT n.contract_key AS chave, array_agg(DISTINCT p.siop_emenda::TEXT ORDER BY p.siop_emenda::TEXT) FILTER (WHERE p.siop_emenda IS NOT NULL) AS lista, TRUE AS de_emenda
      FROM public.emenda_linha_notas n
      JOIN public.emenda_pedido_linhas l ON l.id = n.linha_id AND NOT l.cancelada
      JOIN public.emenda_pedidos p ON p.id = l.pedido_id AND p.etapa <> 'CANCELADO'
     WHERE n.contract_key IS NOT NULL
     GROUP BY n.contract_key
  ),
  atas AS (
    -- A chave do item da ata é "ata-UASG-item" (00031/2025-200331-00002).
    SELECT k.contract_key AS chave, array_agg(DISTINCT split_part(k.item_key, '-', 1) ORDER BY split_part(k.item_key, '-', 1)) AS lista
      FROM public.arp_item_contract_links k
     GROUP BY k.contract_key
  ),
  -- Unidades internas do contrato: pela divisão do contratado (migration 103) ou, sem divisão, pela alocação dos
  -- itens da ata ligados ao contrato. Sugestão para a área requisitante.
  divisao AS (
    SELECT u.contract_key AS chave, array_agg(DISTINCT u.unit_name::TEXT ORDER BY u.unit_name::TEXT) AS lista
      FROM public.contrato_item_divisao_unidades u
     GROUP BY u.contract_key
  ),
  alocacao AS (
    SELECT k.contract_key AS chave, array_agg(DISTINCT a.unit_name::TEXT ORDER BY a.unit_name::TEXT) AS lista
      FROM public.arp_item_contract_links k
      JOIN public.arp_allocations a ON a.item_key = k.item_key AND a.allocated_qty > 0
     GROUP BY k.contract_key
  ),
  contratos AS (
    SELECT DISTINCT ON (c.contract_key) c.*
      FROM public.contratos_oficiais c
     ORDER BY c.contract_key, c.sincronizado_em DESC
  ),
  -- Os contratos da lista: com decisão da Fiscalização, ou ainda vigentes.
  lista AS (
    SELECT c.*
      FROM contratos c
      LEFT JOIN public.fisc_contratos f ON f.contract_key = c.contract_key
     WHERE f.contract_key IS NOT NULL
        OR c.data_vigencia_fim IS NULL
        OR c.data_vigencia_fim >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE
  ),
  regras AS (
    SELECT r.* FROM public.fisc_regras_dos_contratos((SELECT array_agg(l.contract_key::TEXT) FROM lista l)) r
  )
  SELECT c.contract_key::TEXT,
         c.uasg::TEXT,
         COALESCE(NULLIF(c.registro->>'numero', ''), c.numero)::TEXT,
         (c.registro->>'fornecedorNome')::TEXT,
         (c.registro->>'objeto')::TEXT,
         NULLIF(c.registro->>'dataAssinatura', '')::DATE,
         c.data_vigencia_fim,
         COALESCE(e.lista, ARRAY[]::TEXT[]),
         CASE WHEN f.contract_key IS NOT NULL THEN f.fiscalizacao::TEXT
              WHEN e.de_emenda THEN 'A_DEFINIR'
              ELSE 'AREA_PADRAO' END,
         f.motivo, f.fiscal_user_id, f.fiscal_nome::TEXT,
         f.portaria_sei::TEXT, f.processo_sei::TEXT, f.autuado_em, f.definido_por_nome::TEXT, f.definido_em,
         COALESCE(at.lista, ARRAY[]::TEXT[]),
         f.unidade_area::TEXT,
         COALESCE(dv.lista, al.lista, ARRAY[]::TEXT[]),
         f.processo_nup::TEXT, f.processo_autuado_em,
         rg.prazo_entrega,
         rg.prazo_recebimento
    FROM lista c
    LEFT JOIN emendas e ON e.chave = c.contract_key
    LEFT JOIN atas at ON at.chave = c.contract_key
    LEFT JOIN divisao dv ON dv.chave = c.contract_key
    LEFT JOIN alocacao al ON al.chave = c.contract_key
    LEFT JOIN public.fisc_contratos f ON f.contract_key = c.contract_key
    LEFT JOIN regras rg ON rg.contract_key = c.contract_key::TEXT;
END;
$function$;
