-- Entregas da Fiscalização numa leitura só (auditoria das telas, 04/12/2026).
--
-- O site lia fisc_entregas_lista em páginas de mil (o PostgREST corta em mil). Como a função é plpgsql, o banco
-- refazia a conta inteira a cada página: 4.087 entregas = 5 páginas de ~1,1 s cada, ~5,5 s de banco por tela, em
-- vez de 1,4 s. Com as outras leituras da tela ao mesmo tempo, as páginas passavam dos 8 s do papel authenticated
-- (19 tempos esgotados no inventário de 04/12/2026).
--
-- Esta função devolve as mesmas linhas, na mesma ordem (id), num único JSON: uma execução por tela. A regra e a
-- permissão continuam em fisc_entregas_lista (que segue existindo para quem ainda está com o site antigo aberto).
-- json_agg (texto) e não jsonb_agg: medido em 04/12/2026, 1,2 s contra 1,6-1,8 s para os mesmos 8 MB.
CREATE OR REPLACE FUNCTION public.fisc_entregas_lista_json(p_contrato TEXT DEFAULT NULL, p_encerradas BOOLEAN DEFAULT FALSE)
RETURNS JSON
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT COALESCE(json_agg(e ORDER BY e.id), '[]'::JSON)
    FROM public.fisc_entregas_lista(p_contrato, p_encerradas) e;
$$;

COMMENT ON FUNCTION public.fisc_entregas_lista_json(TEXT, BOOLEAN) IS
  'As linhas de fisc_entregas_lista num único JSON, ordenadas por id: uma execução em vez de uma por página de mil.';

REVOKE ALL ON FUNCTION public.fisc_entregas_lista_json(TEXT, BOOLEAN) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.fisc_entregas_lista_json(TEXT, BOOLEAN) TO authenticated;
