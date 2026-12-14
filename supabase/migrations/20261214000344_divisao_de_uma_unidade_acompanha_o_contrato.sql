-- ==============================================================================
-- Divisão de uma unidade só acompanha a quantidade do contrato
-- ==============================================================================
-- Problema (14/12/2026, item 00031/2025-200331-00002): o gestor ajustou a quantidade
-- de dois contratos (00143/2026: 278,5904 → 293; 00226/2026: 23,7705 → 25), mas a
-- divisão nas unidades ficou com a quantidade antiga (CAEP = 278,5904 e 23,7705).
-- Resultado: a aba Órgãos e quantitativos mostrava a CAEP com 3.366,36 contratados e
-- a aba Contratos e empenhos somava 3.382; os 15,64 de diferença viravam "contratado
-- sem unidade interna" e os dois contratos ficavam em "Conferir".
--
-- A divisão AUTO já acompanha a quantidade (aplicar_divisao_automatica_item). A do
-- gestor (USUARIO) não, de propósito: com várias unidades, só o gestor sabe repartir
-- a diferença. Mas quando o contrato inteiro está numa unidade só, não há o que
-- decidir: a diferença é da mesma unidade.
--
-- Regra nova: quando muda a quantidade usada do vínculo (ajustada ou da fonte), uma
-- divisão USUARIO com UMA unidade, que tinha o contrato inteiro (quantidade da
-- unidade = quantidade do contrato na divisão), passa à quantidade nova. Divisão
-- parcial ou entre várias unidades continua como antes ("Conferir"). Quantidade nova
-- zero ou vazia, ou parcela ligada a um programa (reserva
-- própria na Alocação): nada muda (o gestor confere).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.trg_divisao_uma_unidade_acompanha_contrato()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nova NUMERIC(18, 4) := COALESCE(NEW.quantidade_ajustada, NEW.quantidade_contratada_api);
  v_div RECORD;
BEGIN
  IF v_nova IS NULL OR v_nova <= 0
     OR v_nova IS NOT DISTINCT FROM COALESCE(OLD.quantidade_ajustada, OLD.quantidade_contratada_api) THEN
    RETURN NULL;
  END IF;

  SELECT d.quantidade_contrato, min(u.unit_name) AS unit_name, count(*) AS n, sum(u.quantidade) AS soma,
         bool_or(u.programa_id IS NOT NULL) AS com_programa
    INTO v_div
    FROM public.contrato_item_divisoes d
    JOIN public.contrato_item_divisao_unidades u
      ON u.item_key = d.item_key AND u.contract_key = d.contract_key
   WHERE d.item_key = NEW.item_key
     AND d.contract_key = NEW.contract_key
     AND d.origem = 'USUARIO'
   GROUP BY d.quantidade_contrato;

  IF NOT FOUND OR v_div.n <> 1 OR v_div.com_programa OR v_div.soma <> v_div.quantidade_contrato
     OR v_div.quantidade_contrato = v_nova THEN
    RETURN NULL;
  END IF;

  UPDATE public.contrato_item_divisao_unidades
     SET quantidade = v_nova
   WHERE item_key = NEW.item_key AND contract_key = NEW.contract_key AND unit_name = v_div.unit_name;

  UPDATE public.contrato_item_divisoes
     SET quantidade_contrato = v_nova
   WHERE item_key = NEW.item_key AND contract_key = NEW.contract_key;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_divisao_uma_unidade_acompanha_contrato() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_divisao_uma_unidade_acompanha_contrato ON public.arp_item_contract_links;
CREATE TRIGGER trg_divisao_uma_unidade_acompanha_contrato
  AFTER UPDATE OF quantidade_contratada_api, quantidade_ajustada ON public.arp_item_contract_links
  FOR EACH ROW EXECUTE FUNCTION public.trg_divisao_uma_unidade_acompanha_contrato();

COMMENT ON FUNCTION public.trg_divisao_uma_unidade_acompanha_contrato() IS
  'Divisão USUARIO com uma unidade que tinha o contrato inteiro acompanha a quantidade usada do vínculo (ajustada ou da fonte). Várias unidades ou parcial: o gestor confere.';

-- Correção do que já está no banco (em 14/12/2026: 2 divisões, ambas do item 00031/2025-200331-00002).
WITH alvo AS (
  SELECT d.item_key, d.contract_key, min(u.unit_name) AS unit_name,
         COALESCE(l.quantidade_ajustada, l.quantidade_contratada_api) AS nova
    FROM public.contrato_item_divisoes d
    JOIN public.contrato_item_divisao_unidades u
      ON u.item_key = d.item_key AND u.contract_key = d.contract_key
    JOIN public.arp_item_contract_links l
      ON l.item_key = d.item_key AND l.contract_key = d.contract_key
   WHERE d.origem = 'USUARIO'
   GROUP BY d.item_key, d.contract_key, d.quantidade_contrato, l.quantidade_ajustada, l.quantidade_contratada_api
  HAVING count(*) = 1
     AND NOT bool_or(u.programa_id IS NOT NULL)
     AND sum(u.quantidade) = d.quantidade_contrato
     AND COALESCE(l.quantidade_ajustada, l.quantidade_contratada_api) > 0
     AND COALESCE(l.quantidade_ajustada, l.quantidade_contratada_api) <> d.quantidade_contrato
), unid AS (
  UPDATE public.contrato_item_divisao_unidades u
     SET quantidade = a.nova
    FROM alvo a
   WHERE u.item_key = a.item_key AND u.contract_key = a.contract_key AND u.unit_name = a.unit_name
  RETURNING u.item_key
)
UPDATE public.contrato_item_divisoes d
   SET quantidade_contrato = a.nova
  FROM alvo a
 WHERE d.item_key = a.item_key AND d.contract_key = a.contract_key;
