-- 351 — Pagamento das faturas sem NP pelo Portal em recurso próprio ('pagamento_portal').
--
-- Na migration 350 a leitura no Portal ia junto com a sincronização de OBs do Tesouro ('ordens_bancarias'), que tem
-- validade de 6 horas: no máximo 4 execuções por dia e por UG, umas 240 leituras de empenho, para uma fila de cerca de
-- 500 empenhos que deveriam ser relidos a cada 6 horas. Medido em 16/12/2026: o primeiro ciclo completo da UG 200331
-- (504 empenhos) levou 11 execuções.
--
-- O recurso próprio tem validade de 1 hora (mínimo de reservar_sincronizacao). Enquanto a fila não acaba a execução
-- termina PARCIAL, que não conta como sucesso: a próxima vem 30 minutos depois (regra da tentativa). Com a fila em dia,
-- uma execução por hora. O agendamento tenta a cada 10 minutos; a tentativa fora do prazo é recusada pela reserva,
-- sem consultar o Portal.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job
     WHERE jobname IN ('sincronizar-pagamento-portal-200331', 'sincronizar-pagamento-portal-200330');
    PERFORM cron.schedule('sincronizar-pagamento-portal-200331', '4,14,24,34,44,54 * * * *',
      $cron$SELECT public.disparar_sincronizacao('pagamento_portal', '200331')$cron$);
    PERFORM cron.schedule('sincronizar-pagamento-portal-200330', '9,19,29,39,49,59 * * * *',
      $cron$SELECT public.disparar_sincronizacao('pagamento_portal', '200330')$cron$);
  END IF;
END $$;
