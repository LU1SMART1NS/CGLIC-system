/**
 * Tipos de Domínio do Dashboard Gerencial (CGLIC 3.0 — Fase 8-B)
 *
 * Princípios Fundamentais:
 * 1. O Dashboard é uma camada de leitura e agregação determinística — nunca uma nova fonte de dados.
 * 2. Separação Estrita de Domínios: Quantidade Física de Ata ≠ Valor Contratual ≠ Execução Financeira ≠ Trabalho Operacional.
 * 3. Todas as grandezas são obtidas dos SSOTs oficiais e consolidados.
 */

import type { SyncMetadata } from './index';
import type { ReajusteRadarAlert } from './contractReajusteRadar';
import type { CentralPrazosKPIs } from './centralPrazos';
import type { PaymentFollowUpCycle } from './paymentFollowUp';

/**
 * 1. Bloco de KPIs Executivos
 */
export interface ManagementDashboardExecutiveKPIs {
  totalContratos: number;
  contratosAtivos: number;
  contratosEncerrados: number;
  contratosEmProrrogacao: number;
  valorOriginalTotal: number;
  valorVigenteTotal: number;
  deltaAcumuladoTotal: number;
  percentualVariacaoAcumulada: number;
}

/**
 * 2. Bloco de Prazos e Vigência Contratual
 */
export interface ManagementDashboardDeadlinesSummary {
  vencendo30Dias: number;
  vencendo60Dias: number;
  vencendo90Dias: number;
  contratosVencidos: number;
  prorrogaçõesEmCurso: number;
  itensVencendo: Array<{
    contractKey: string;
    numeroContrato: string;
    anoContrato?: number;
    fornecedorNome?: string;
    dataVigenciaFim: string;
    diasRestantes: number;
    faixa: '30D' | '60D' | '90D' | 'VENCIDO';
  }>;
}

export type DashboardAttentionCategory =
  | 'TAREFA_ATRASADA'
  | 'TAREFA_PROXIMA'
  /** Orientar com pedido enviado e a resposta esperada já vencida (migration 225): cobrar quem deve responder. */
  | 'COBRAR_RESPOSTA'
  | 'PAGAMENTO_CRITICO'
  /** Expectativa de pagamento: previsão mensal a enviar, nota mensal que não chegou, entrega prevista sem nota. */
  | 'PAGAMENTO_PREVISTO'
  | 'REAJUSTE_RADAR'
  /** Reajuste dos preços registrados de uma ata da SENASP (migrations 158 e 159): percentual a informar, reajuste
   *  devido, preço da ata sem o reajuste publicado, Termo de Conformidade a informar ou reajuste próximo. Pendência do
   *  gestor da ata e do coordenador, na aba Reajustes. */
  | 'REAJUSTE_ATA'
  /** Documento novo da ata no PNCP (aditivo, termo, apostilamento) a classificar, ou com preço, quantitativo ou descrição
   *  ainda sem lançamento (migration 327). Vale para gerenciadora, participante e adesão; pendência do gestor da ata e
   *  do coordenador, na aba Reajustes. */
  | 'ADITIVO_ATA'
  | 'ATA_CRITICA'
  /** Contratado do item ainda sem unidade interna, ou divisão entre unidades a conferir (migration 103). */
  | 'UNIDADE_PENDENTE'
  /** Ata publicada no PNCP sem fornecedor: o coordenador indica, ou a indicação diverge do Compras.gov.br (migration 107). */
  | 'FORNECEDOR_PNCP'
  /** Prazo de entrega lido do TR da ata ainda não confirmado (migration 301): pendência do gestor da ata e do coordenador. */
  | 'PRAZO_ENTREGA'
  /** Nota ou fatura que a fonte deixou de listar e que tem trabalho da equipe: a sincronização não a apaga e o coordenador decide (migration 113). */
  | 'FONTE_A_CONFERIR'
  /** Contrato × item com a soma da quantidade real das notas (informada ou da nota no SIAFI) acima do contratado. Só
   *  aviso (migration 133); pendência do gestor do contrato e do coordenador, na aba Pagamentos. */
  | 'EMPENHO_ACIMA'
  /** Vínculo automático que a fonte desmentiu mas que tem trabalho do gestor: o cron não o apaga e o coordenador decide (migration 112). */
  | 'VINCULO_A_CONFERIR'
  /** Quantitativos do item a conferir: cota própria negativa, órgão fora da ata assinada, soma que não fecha ou
   *  participante com contratado acima do registrado (migration 109). Pendência do gestor de saldo. */
  | 'QUANTITATIVOS'
  /** Ata da CGLIC com item alocado antes de informar a qtd. da ata assinada, com outros órgãos registrados: o limite
   *  é provisório (migration 116). Pendência do gestor da ata e do coordenador. */
  | 'ATA_ASSINADA'
  /** Soma do registrado no Compras.gov.br acima do homologado do item: quantidade sem lastro na licitação. Enquanto
   *  aberto, a parte da SENASP sai do saldo (migration 142). Pendência do gestor da ata e do coordenador. */
  | 'REGISTRADO_ACIMA'
  | 'LEMBRETE';

export type DashboardAttentionSeverity = 'CRITICA' | 'URGENTE' | 'ATENCAO' | 'INFO';

export interface DashboardAttentionItem {
  id: string;
  category: DashboardAttentionCategory;
  severity: DashboardAttentionSeverity;
  title: string;
  description?: string;
  contractKey?: string;
  numeroContrato?: string;
  arpKey?: string;
  numeroAta?: string;
  cycleKey?: string;
  taskId?: string;
  diasRelevantes?: number;
  dataAlvo?: string;
  targetUrl?: string;
  badgeLabel?: string;
  /**
   * Chave para marcar o aviso como resolvido (avisosResolvidosService): saldo, reajuste e lembrete.
   * Tarefa se resolve concluindo-a; pagamento, registrando a etapa (sem chave).
   */
  avisoChave?: string;
  /** FONTE_A_CONFERIR: qual nota ou fatura (v_ausentes_da_fonte), para a decisão do coordenador. */
  ausenteDaFonte?: { tipo: 'NOTA' | 'FATURA'; chave: string };
  /** Alertas de saldo: descrição do item da Ata e seu fornecedor (a coluna Objeto/Fornecedor prefere estes). */
  objetoItem?: string;
  fornecedorNome?: string;
  /**
   * Motivo mais detalhado que a categoria, para o filtro "Motivo" das abas de uma categoria só:
   * lembrete = regra do lembrete; reajuste = situação da data-base. Sem ele, o motivo é a categoria.
   */
  motivoDetalhe?: { chave: string; label: string };
}

/**
 * 3. Bloco "Atenção Agora" (Resumo Operacional Crítico)
 */
export interface ManagementDashboardAttentionSummary {
  totalAlertasAtivos: number;
  criticalCount: number;
  overdueTasksCount: number;
  upcomingTasksCount: number;
  paymentAlertsCount: number;
  reajusteAlertsCount: number;
  atasCriticasCount: number;
  radarsReajuste: ReajusteRadarAlert[];
  radarsUrgentesCount: number;
  pagamentosCriticosCount: number;
  tarefasVencidasCount: number;
  prazosKpis: CentralPrazosKPIs;
  items: DashboardAttentionItem[];
  /** Avisos marcados como resolvidos (avisos_resolvidos): fora de items e das contagens. */
  resolvidos?: DashboardAttentionItem[];
}

export interface ManagementDashboardEmpenhoDetail {
  empenhoKey: string;
  numeroEmpenho: string;
  ano?: number;
  contratoNumero?: string;
  fornecedorNome?: string;
  valorEmpenhado: number;
  valorLiquidado: number;
  valorPago: number;
  saldoALiquidar: number;
  saldoAPagar: number;
  saldoNaoExecutado: number;
  percentualExecutado: number;
}

/**
 * 4. Bloco de Execução Orçamentária e Financeira Oficial
 */
export interface ManagementDashboardFinancialSummary {
  totalEmpenhado: number;
  totalLiquidado: number;
  totalPago: number;
  saldoALiquidar: number;
  saldoAPagar: number;
  saldoNaoExecutado: number;
  totalRpInscrito: number;
  totalRpPago: number;
  saldoRpPendente: number;
  rppInscrito?: number;
  rppPago?: number;
  rpnpInscrito?: number;
  rpnpPago?: number;
  taxaLiquidacaoPercentual: number;
  taxaPagamentoPercentual: number;
  taxaPagamentoSobreEmpenhadoPercentual?: number;
  topEmpenhos?: ManagementDashboardEmpenhoDetail[];
  // Indicador futuro (Fase 8-F)
  burnRateMensalDisponivel: boolean;
}

/**
 * 5. Bloco de Saldos Físicos de Ata de Registro de Preços (ARP)
 */
export interface ManagementDashboardArpItemSummary {
  itemKey: string;
  numeroAta: string;
  codigoUasg?: string;
  numeroItem: number | string;
  descricaoItem?: string;
  fornecedorNome?: string;
  quantidadeHomologada: number;
  quantidadeConsumida: number;
  saldoDisponivel: number;
  percentualConsumido: number;
  isCritico: boolean; // percentualConsumido > 80%
  isProximoLimite?: boolean; // 50% < percentualConsumido <= 80%
  totalEmpenhosVinculados?: number;
  contractKey?: string;
}

export interface ManagementDashboardArpSummary {
  totalAtas: number;
  totalItens: number;
  itensCriticosCount: number; // Consumo > 80%
  itensProximosLimiteCount?: number; // 50% < Consumo <= 80%
  quantidadeHomologadaTotal?: number;
  quantidadeEmpenhadaTotal?: number;
  saldoFisicoTotal?: number;
  percentualConsumoGlobal?: number;
  topItensConsumidos: ManagementDashboardArpItemSummary[];
  itensCriticosDetalhe?: ManagementDashboardArpItemSummary[];
}

/**
 * 6. Bloco de Acompanhamento de Faturamento e Pagamentos
 */
export interface ManagementDashboardPaymentsSummary {
  totalCiclos: number;
  ciclosAbertosCount: number;
  ciclosConcluidosCount: number;
  ciclosCriticosCount: number; // Prazos <= 3 dias úteis ou vencidos
  ciclosAtrasoCgofiCount: number; // Sem resposta CGOFI > 5 dias úteis
  faturasVencidasCount?: number;
  faturasVenceHojeCount?: number;
  faturasProximasVencimentoCount?: number;
  envioCgofiAtrasadoCount?: number;
  documentacaoPendenteCount?: number;
  margemEnvioEstreitaCount?: number;
  distribuicaoPorEstado?: Record<string, number>;
  ciclosRecentes: PaymentFollowUpCycle[];
  ciclosAbertosDetalhe?: PaymentFollowUpCycle[];
  // Indicador de Desempenho CGOFI (Fase 8-H)
  tempoMedioCgofiDisponivel: boolean;
  tempoMedioCgofiDias?: number;
}

export interface ManagementDashboardFilters {
  uasg?: string;
  contractKey?: string;
  numeroAta?: string;
  statusContrato?: 'TODOS' | 'ATIVO' | 'ENCERRADO' | 'EM_PRORROGACAO';
  /**
   * Escopo ASSIGNED do perfil "gestor" (role_domain_scopes.contracts, migration
   * 20260925000023): quando informado, restringe TODA a base (contratos,
   * empenhos, ciclos de pagamento, itens de ARP vinculados, planos de tarefa)
   * às chaves aqui listadas antes de qualquer outro filtro ser aplicado. Não
   * confundir com `contractKey` (seleção pontual de um único contrato na UI).
   */
  assignedContractKeys?: string[];
  /**
   * Atas atribuídas ao gestor (public.ata_managers, migration 20260929000038),
   * já incluindo as Atas dos seus contratos atribuídos diretamente — ver
   * useAssignedManagementScope. Usado para recortar os itens/saldos físicos
   * de ARP pela Ata inteira, não só pela fatia ligada a `assignedContractKeys`.
   */
  assignedAtaKeys?: string[];
}

export interface ManagementDashboardFilterOption {
  key: string;
  label: string;
  sublabel?: string;
}

export interface ManagementDashboardAvailableFilters {
  contracts: ManagementDashboardFilterOption[];
  atas: ManagementDashboardFilterOption[];
}

/**
 * Fonte do painel que falhou nesta leitura (ex.: consulta estourando o tempo limite).
 * DESATUALIZADA: o painel usou a última leitura boa da fonte. NAO_CARREGOU: não havia
 * leitura anterior, então as contagens que dependem dela podem estar incompletas.
 */
export interface FonteComFalha {
  rotulo: string;
  situacao: 'DESATUALIZADA' | 'NAO_CARREGOU';
  mensagem: string;
}

/**
 * Read Model Unificado do Dashboard Gerencial
 */
export interface ManagementDashboardReadModel {
  uasg: string;
  dataCalculo: string; // ISO timestamp
  executive: ManagementDashboardExecutiveKPIs;
  deadlines: ManagementDashboardDeadlinesSummary;
  attention: ManagementDashboardAttentionSummary;
  financial: ManagementDashboardFinancialSummary;
  arp: ManagementDashboardArpSummary;
  payments: ManagementDashboardPaymentsSummary;
  filtersApplied?: ManagementDashboardFilters;
  availableFilters?: ManagementDashboardAvailableFilters;
  syncInfo?: SyncMetadata;
  /** Fontes que falharam nesta leitura; o painel carrega o resto e avisa (não trava a tela inteira). */
  fontesComFalha?: FonteComFalha[];
}
