-- ==============================================================================
-- MIGRATION 365: REQUISITANTE NOS TEXTOS DA COLETA DE DEMANDAS
-- Versão: 20261230000365_requisitante_na_coleta.sql
--
-- Decisão de 29/12/2026: ponto focal é o nome geral de quem representa a unidade na coleta. O Demandante coloca as
-- demandas da Coordenação; o Requisitante, da Diretoria, junta as demandas e forma os DFDs.
--
-- Só textos: as mensagens e os registros de histórico de enviar_demanda, analisar_demanda e definir_ponto_focal, e o
-- histórico já gravado. Nomes de funções, tabelas e papéis (TITULAR, SUBSTITUTO), regras e permissões ficam iguais.
-- Depende da 362 e da 363 (coleta de demandas). Pode rodar de novo sem efeito.
-- ==============================================================================

DO $$
DECLARE
  f REGPROCEDURE;
  v_def TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.enviar_demanda(uuid)'::REGPROCEDURE,
    'public.analisar_demanda(uuid, boolean, text)'::REGPROCEDURE,
    'public.definir_ponto_focal(character varying, uuid, uuid)'::REGPROCEDURE
  ] LOOP
    v_def := pg_get_functiondef(f);
    IF v_def ~* 'ponto focal' THEN
      EXECUTE regexp_replace(v_def, 'ponto focal', 'Requisitante', 'gi');
    END IF;
  END LOOP;
END $$;

-- Só o começo da frase, que é do sistema: o motivo escrito pela pessoa não muda.
UPDATE public.demandas_historico
   SET evento = regexp_replace(evento, '^(Enviada ao|Aceita pelo|Devolvida para ajuste pelo) ponto focal', '\1 Requisitante')
 WHERE evento ~ '^(Enviada ao|Aceita pelo|Devolvida para ajuste pelo) ponto focal';

COMMENT ON TABLE public.demandas_vinculos IS
  'Pontos focais da coleta: Demandante de cada Coordenação (COORDENACAO) e Requisitante de cada Diretoria (TITULAR e SUBSTITUTO). Grava só definir_coordenacao_do_demandante e definir_ponto_focal.';
