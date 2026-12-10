-- Lista de itens da Fiscalização sem os campos vazios (10/12/2026).
--
-- fisc_entregas_lista_json devolve ~4.000 itens com 61 campos cada: 8,1 MB (1,7 MB comprimido), e Fiscalização ›
-- Contratos espera essa leitura (~3,3 s no site, ~1 s no banco e o resto baixando). 31% são campos nulos. O site
-- (linhaParaEntrega) trata campo ausente como nulo e devolve os nulos das ocorrências e do aviso, então os itens
-- ficam iguais. Mesmas linhas, mesma ordem.

CREATE OR REPLACE FUNCTION public.fisc_entregas_lista_json(p_contrato TEXT DEFAULT NULL, p_encerradas BOOLEAN DEFAULT FALSE)
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(json_agg(json_strip_nulls(row_to_json(e)) ORDER BY e.id), '[]'::JSON)
    FROM public.fisc_entregas_lista(p_contrato, p_encerradas) e;
$$;
