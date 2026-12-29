-- ==============================================================================
-- Preço do item na nota, ao centavo (28/12/2026)
--
-- O Portal informa o preço unitário com duas casas e a autorização de empenho usa quatro: a mira da ata 00048/2025 sai
-- por 686,90 e foi empenhada a 686,9030. 19 x 686,90 = 13.051,10, mas a nota 2026NE000244 é de 13.051,16.
-- Medição de 28/12/2026: 23 das 2.331 linhas com preço de nota têm essa diferença (até R$ 0,11 por nota), todas dentro
-- do arredondamento. Nelas o unitário passa a ser o total da nota dividido pela quantidade; as outras não mudam.
-- ==============================================================================

CREATE OR REPLACE VIEW public.v_emenda_linha_preco_nota
WITH (security_invoker = true) AS
SELECT n.linha_id, l.pedido_id, n.nota,
       (CASE
          -- Só quando a diferença cabe no arredondamento das duas casas do preço unitário.
          WHEN sum(s.quantidade) > 0 AND sum(s.valor_total) > 0
           AND abs(round(sum(s.quantidade) * min(s.valor_unitario), 2) - sum(s.valor_total)) >= 0.01
           AND abs(sum(s.quantidade) * min(s.valor_unitario) - sum(s.valor_total)) <= sum(s.quantidade) * 0.005 + 0.01
          THEN sum(s.valor_total) / sum(s.quantidade)
          ELSE min(s.valor_unitario)
        END)::NUMERIC(18, 4) AS preco_unitario
  FROM public.emenda_linha_notas n
  JOIN public.emenda_pedido_linhas l ON l.id = n.linha_id AND l.tipo = 'ITEM' AND NOT l.cancelada
  JOIN public.empenho_itens_siafi s
    ON s.empenho_id = n.empenho_id
   AND s.numero_item = NULLIF(substring(l.item_key FROM '-(\d+)$'), '')::INTEGER
   AND s.valor_unitario > 0
 WHERE n.empenho_id IS NOT NULL
 GROUP BY n.linha_id, l.pedido_id, n.nota
HAVING count(DISTINCT s.valor_unitario) = 1;
COMMENT ON VIEW public.v_emenda_linha_preco_nota IS
  'Preço unitário do item na nota de empenho ligada à linha do pedido de emenda (migrations 337 e 363): o do Portal, quando a nota tem um preço só para o item; se as duas casas do Portal não fecham com o total da nota, o total dividido pela quantidade.';
