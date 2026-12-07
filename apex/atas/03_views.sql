-- ATAS no APEX · Passo 3: views que as páginas consomem.
-- Usam só colunas que as suas páginas 2 e 3 já consultam hoje em TB_ARP_CABECALHO / TB_ARP_ITENS / TB_ARP_EMPENHOS.
-- A visibilidade por perfil já está dentro da view: gestor só vê as atas dele.
-- As colunas com nome igual ao da página 2 atual (status_vigencia, classe_kpi_dias, label_kpi_dias, ...) permitem
-- trocar só o FROM da região, sem mexer no cartão.

CREATE OR REPLACE VIEW v_ata_carteira AS
SELECT c.id_arp,
       c.numero_ata || '-' || c.codigo_uasg                                   AS ata_key,
       c.numero_ata,
       NVL(SUBSTR(c.numero_ata, INSTR(c.numero_ata, '/') + 1),
           TO_CHAR(c.data_vigencia_inicio, 'YYYY'))                           AS ano,
       c.codigo_uasg,
       c.objeto,
       c.data_vigencia_inicio,
       c.data_vigencia_fim,
       TO_CHAR(c.data_vigencia_fim, 'DD/MM/YYYY')                             AS data_vigencia_fim_fmt,
       c.valor_total_homologado,
       TO_CHAR(c.valor_total_homologado, 'FML999G999G999G999G990D00')         AS valor_total_fmt,
       c.permite_adesao_sn,
       CASE WHEN c.data_vigencia_fim IS NULL THEN NULL
            ELSE TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) END              AS dias_restantes_real,
       -- Faixa de prazo: mesma regra do sistema atual (expirado, sem data, crítico, atenção, regular)
       CASE WHEN c.data_vigencia_fim IS NULL THEN 'SEM_DATA'
            WHEN TRUNC(c.data_vigencia_fim) < TRUNC(SYSDATE) THEN 'EXPIRADO'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) <= pkg_atas.faixa_critico THEN 'CRITICO'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) <= pkg_atas.faixa_atencao THEN 'ATENCAO'
            ELSE 'REGULAR' END                                                AS faixa_prazo,
       -- Situação para o trilho da carteira: sem data NÃO conta como vigente
       CASE WHEN c.data_vigencia_fim IS NULL THEN 'SEM_DATA'
            WHEN TRUNC(c.data_vigencia_fim) < TRUNC(SYSDATE) THEN 'EXPIRADA'
            ELSE 'VIGENTE' END                                                AS status_vigencia,
       GREATEST(0, NVL(TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE), 0))       AS dias_restantes,
       CASE WHEN c.data_vigencia_fim IS NULL THEN 'kpi-dias-vermelho'
            WHEN TRUNC(c.data_vigencia_fim) < TRUNC(SYSDATE) THEN 'kpi-dias-vermelho'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) <= pkg_atas.faixa_critico THEN 'kpi-dias-vermelho'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) <= pkg_atas.faixa_atencao THEN 'kpi-dias-amarelo'
            ELSE 'kpi-dias-verde' END                                         AS classe_kpi_dias,
       CASE WHEN c.data_vigencia_fim IS NULL THEN 'Sem data de vigência'
            WHEN TRUNC(c.data_vigencia_fim) < TRUNC(SYSDATE) THEN 'Expirada'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) = 1 THEN '1 dia restante'
            ELSE TO_CHAR(TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE)) || ' dias restantes' END AS label_kpi_dias,
       CASE WHEN c.data_vigencia_fim IS NULL THEN 'fa-exclamation-triangle'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) <= pkg_atas.faixa_critico THEN 'fa-exclamation-triangle'
            WHEN TRUNC(c.data_vigencia_fim) - TRUNC(SYSDATE) <= pkg_atas.faixa_atencao THEN 'fa-clock-o'
            ELSE 'fa-calendar-check-o' END                                    AS icone_kpi_dias,
       (SELECT COUNT(*) FROM tb_arp_itens i WHERE i.id_arp = c.id_arp)        AS total_itens,
       g.gestor_login,
       g.gestor_nome,
       CASE WHEN g.ata_key IS NULL THEN 1 ELSE 0 END                          AS sem_gestor
  FROM tb_arp_cabecalho c
  LEFT JOIN tb_arp_ata_gestor g ON g.ata_key = c.numero_ata || '-' || c.codigo_uasg
 WHERE pkg_atas.ve_ata(c.numero_ata || '-' || c.codigo_uasg) = 1;

-- Itens da ata. ATENÇÃO: "empenhado lançado" e "saldo" seguem a conta do protótipo (homologado menos empenhos lançados).
-- Não é ainda a regra do sistema atual (cota própria da SENASP, limite de adesão, só nota vinculada aos itens conta).
CREATE OR REPLACE VIEW v_ata_item AS
SELECT i.item_key,
       i.id_arp,
       a.ata_key,
       a.numero_ata,
       i.numero_item,
       i.descricao_detalhada,
       NVL(i.unidade_medida, 'UNIDADE')                                       AS unidade_medida,
       i.quantidade_homologada,
       i.valor_unitario,
       i.valor_total_homologado,
       NVL((SELECT SUM(e.quantidade_empenhada) FROM tb_arp_empenhos e WHERE e.item_key = i.item_key), 0) AS empenhado_lancado,
       i.quantidade_homologada
         - NVL((SELECT SUM(e.quantidade_empenhada) FROM tb_arp_empenhos e WHERE e.item_key = i.item_key), 0) AS saldo_provisorio,
       i.saldo_api_siasg
  FROM tb_arp_itens i
  JOIN v_ata_carteira a ON a.id_arp = i.id_arp;

-- Indicadores do Início (já respeitam o escopo do usuário)
CREATE OR REPLACE VIEW v_ata_resumo AS
SELECT COUNT(*)                                                         AS total_atas,
       COUNT(CASE WHEN status_vigencia = 'VIGENTE' THEN 1 END)          AS vigentes,
       COUNT(CASE WHEN faixa_prazo = 'ATENCAO' THEN 1 END)              AS atencao,
       COUNT(CASE WHEN faixa_prazo = 'CRITICO' THEN 1 END)              AS criticas,
       COUNT(CASE WHEN status_vigencia = 'EXPIRADA' THEN 1 END)         AS encerradas,
       COUNT(CASE WHEN status_vigencia = 'SEM_DATA' THEN 1 END)         AS sem_data,
       COUNT(CASE WHEN sem_gestor = 1 AND status_vigencia = 'VIGENTE' THEN 1 END) AS vigentes_sem_gestor,
       NVL(SUM(valor_total_homologado), 0)                              AS valor_total
  FROM v_ata_carteira;
