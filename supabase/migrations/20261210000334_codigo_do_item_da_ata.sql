-- 334 — Código do item da ata (CATMAT/CATSER), pré-requisito da Q8 do PCA (docs/pca/plano-do-modulo.md, entrega 1b).
--
-- itens_ata só guardava o PDM: a leitura do banco punha o número do item no lugar do código, e o Item 360 mostrava
-- esse número como "Código do item". Medição de 10/12/2026 (24 atas, 69 itens): o Compras.gov.br
-- (2_consultarARPItem) traz o código em todos os itens, CATSER nos serviços; o PNCP (itens da compra,
-- catalogoCodigoItem) não traz em nenhum.
--
-- tipo_item vai junto: CATMAT e CATSER são catálogos distintos e o mesmo número pode existir nos dois
-- (a Q8 compara o par tipo + código com o item do PCA).
--
-- A sincronização relê os itens de cada ata a cada 7 dias: as colunas se completam sozinhas. Uma leitura pelo PNCP
-- (ata que o Compras.gov.br ainda não publicou) chega sem código: o gatilho mantém o que já estava gravado.

ALTER TABLE public.itens_ata
  ADD COLUMN IF NOT EXISTS codigo_item INTEGER,
  ADD COLUMN IF NOT EXISTS tipo_item VARCHAR(10);

COMMENT ON COLUMN public.itens_ata.codigo_item IS
  'Código do item no catálogo (CATMAT para material, CATSER para serviço), como o Compras.gov.br publica. Nulo enquanto a ata só tem leitura pelo PNCP.';
COMMENT ON COLUMN public.itens_ata.tipo_item IS
  'Material ou Serviço (catálogo do código_item).';

CREATE OR REPLACE FUNCTION public.trg_itens_ata_mantem_codigo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Leitura sem o código (PNCP) não apaga o que o Compras.gov.br já informou.
  IF NEW.codigo_item IS NULL THEN
    NEW.codigo_item := OLD.codigo_item;
    NEW.tipo_item := COALESCE(OLD.tipo_item, NEW.tipo_item);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_itens_ata_mantem_codigo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_itens_ata_mantem_codigo ON public.itens_ata;
CREATE TRIGGER trg_itens_ata_mantem_codigo
  BEFORE UPDATE ON public.itens_ata
  FOR EACH ROW EXECUTE FUNCTION public.trg_itens_ata_mantem_codigo();

CREATE INDEX IF NOT EXISTS ix_itens_ata_codigo_item
  ON public.itens_ata (tipo_item, codigo_item)
  WHERE codigo_item IS NOT NULL;
