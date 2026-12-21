/**
 * Serviço de Orquestração e Agregação do Dashboard Gerencial (CGLIC 3.0 — Fase 8-B)
 *
 * Princípios Fundamentais:
 * 1. O Dashboard é uma camada de leitura e agregação determinística — nunca uma nova fonte de dados.
 * 2. Reutilização estrita dos SSOTs oficiais:
 *    - Contratos e Eventos: contractValueEvolutionService, contractEventService;
 *    - Radar de Reajuste: contractReajusteRadarService;
 *    - Prazos e Alertas: centralPrazosService, temporalEngineService;
 *    - Execução Financeira: financialExecutionService, v_empenhos_resumo;
 *    - Saldo Físico de ARP: v_arp_item_saldo_detalhado;
 *    - Acompanhamento de Pagamentos: paymentFollowUpService.
 * 3. Funções puras para cálculos em memória e orquestração assíncrona paralela (Promise.all).
 */

import { chaveDaAtaDoTermo, fetchAtasComProrrogacaoSoSaldo } from './termosProrrogacaoService';
import { fetchDecisoesRegistradoAcima } from './registradoAcimaDecisaoService';
import { formatContractNumber, formatContractKey } from '../utils/contractNumber';
import { fetchResumoReajusteAtas, type ResumoReajusteAta } from './reajusteAtasService';
import { avisosDoReajusteDasAtas } from './reajusteAtasAvisos';
import { fetchRegistrosFornecedorPncp, type RegistroFornecedorPncp } from './fornecedorAtaPncpService';
import { fetchPrazosAConfirmar, type PrazoDaAta } from './ataPrazoEntregaService';
import { textoDaRegra } from '../utils/fiscalizacaoPrazo';
import { textoDaRegraDeRecebimento, type RegraDoRecebimento } from '../utils/fiscalizacaoRecebimento';
import { fetchAusentesDaFonte, rotuloAusente, trabalhoNaFonte, type AusenteDaFonte } from './ausentesDaFonteService';
import { fetchEmpenhadoAcima, textoDaOrigem, type EmpenhadoAcima } from './empenhadoAcimaService';
import { fetchVinculosAConferir, numeroDoContrato, textoDoMotivoVinculo, trabalhoDoGestor, type VinculoAConferir } from './vinculosAConferirService';
import type {
  ContractDashboardRecord,
  ArpRecord,
  ContractManager,
  ContractTaskPlan,
  AtaTaskPlan,
  ContractEvent,
  SyncMetadata
} from '../types';
import type {
  ManagementDashboardReadModel,
  ManagementDashboardExecutiveKPIs,
  ManagementDashboardDeadlinesSummary,
  ManagementDashboardAttentionSummary,
  ManagementDashboardFinancialSummary,
  ManagementDashboardArpSummary,
  ManagementDashboardArpItemSummary,
  ManagementDashboardPaymentsSummary,
  ManagementDashboardFilters,
  ManagementDashboardFilterOption,
  FonteComFalha
} from '../types/managementDashboard';
import type { PaymentFollowUpCycle } from '../types/paymentFollowUp';

import { buildContractValueEvolutionModel } from './contractValueEvolutionService';
import { evaluateContractReajusteRadar } from './contractReajusteRadarService';
import { calculateFinancialBalances } from './financialExecutionService';
import { buildCentralPrazosItems, calculateCentralPrazosKPIs } from './centralPrazosService';
import { chaveDaProrrogacao, fetchProrrogacaoDasAtas, mapaDaProrrogacao, type ProrrogacaoDaAta } from './prorrogacaoAtaService';
import { perguntaDeProrrogacao } from './ataActionQueueService';
import { formatDateBR, parseDateBRT, differenceInDays, differenceInBusinessDays, getArpVigenciaStatus } from './temporalEngineService';
import { classifyPrazo } from '../components/carteira/carteiraPrazo';
import { buildContractEventsFromOfficialData } from './contractEventService';
import { fetchContratosParaTela } from './contratosOficiaisService';
import { colunaDaUasgDaAta, fetchArpsFromDb } from './dbCacheService';
import { chaveGestaoAta, chaveGestaoDaArp, rotuloChaveGestao } from '../utils/ataIdentidade';

/** Chave de gestão da ata de uma linha de saldo (v_arp_item_saldo_detalhado). */
function chaveDoSaldo(item: any): string {
  const numero = item?.numero_ata || item?.numeroAta;
  return numero ? chaveGestaoAta(numero, item?.codigo_uasg || item?.codigoUasg) : '';
}
import { fetchAllContractManagers, fetchAllContractTaskPlans } from './contractManagementService';
import { chaveAvisoAtaAssinada, chaveAvisoLembrete, chaveAvisoQuantitativos, chaveAvisoReajuste, chaveAvisoSaldo, chaveAvisoUnidade, chaveAvisoVinculo, chaveAvisoFonte, chaveAvisoEmpenhoAcima, fetchAvisosResolvidos } from './avisosResolvidosService';
import { fetchAllAtaTaskPlans } from './ataManagementService';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { lerTodasAsPaginas } from './lerTodasAsPaginas';
import { classifyArpItemSaldo } from './balanceService';
import { severityFromReajusteRadarNivel, severityFromPaymentStatusPrazo } from './severityService';
import { rowToPaymentFollowUpCycle } from './paymentFollowUpService';
import { fetchPaymentCyclesForContracts } from '../adapters/paymentCycleRpcAdapter';
import { quantidadeBaseSenasp } from '../utils/quantitativoSenasp';
import { alocadoAcimaDoLimite, contratadoAcimaDoLimite, limiteComPreposicao, limiteProvisorio } from '../utils/ataAssinadaPendente';
import { VIGENCIA_RULES, PAGAMENTO_RULES, TAREFA_RULES, classifyTarefaPrazo, isLembreteNaJanela } from '../config/alertRules';
import { chaveDoContrato } from '../utils/contractKeyUtils';
import { fetchContratosExecutados } from './contratoExecucaoService';
import { MOTIVO_CONTRATADO_ACIMA_DA_COTA, MOTIVO_QUANTITATIVOS_A_CONFERIR, motivoDoLembrete, motivoDoReajuste } from '../utils/motivoDetalhe';
import { aguardandoResposta, COBRAR_CRITICO_DIAS, prazoEfetivo, textoCobrarResposta } from '../utils/modeloGestao';

/**
 * Auxiliar para cálculo de dias restantes de vigência
 */
export function getContractDaysRemaining(dataFim?: string, currentDate?: Date): number | null {
  if (!dataFim) return null;
  const target = parseDateBRT(dataFim);
  if (!target) return null;
  return differenceInDays(target, currentDate);
}

/**
 * 1. Cálculo puro dos KPIs Executivos do Dashboard (Contratos & Valor)
 */
export function calculateExecutiveKPIs(
  contracts: ContractDashboardRecord[] = [],
  eventsMap?: Record<string, ContractEvent[]>
): ManagementDashboardExecutiveKPIs {
  const totalContratos = contracts.length;
  let contratosAtivos = 0;
  let contratosEncerrados = 0;
  let contratosEmProrrogacao = 0;

  let valorOriginalTotal = 0;
  let valorVigenteTotal = 0;
  let deltaAcumuladoTotal = 0;

  for (const contract of contracts) {
    const statusVig = (contract.statusVigencia || '').toUpperCase();
    const isAtivo = statusVig === 'VIGENTE' || statusVig.includes('VENCER');
    const isEncerrado = statusVig === 'EXPIRADO' || statusVig === 'NÃO INFORMADO' || statusVig.includes('ENCERRAD') || statusVig.includes('RESCINDID');

    if (isAtivo) {
      contratosAtivos++;
    }
    if (isEncerrado) {
      contratosEncerrados++;
    }

    // Extrai eventos formais oficiais já processados ou do raw da API
    const events = eventsMap?.[contract.id] ||
      buildContractEventsFromOfficialData(
        contract,
        Array.isArray(contract.raw?.termos_aditivos) ? contract.raw.termos_aditivos : (Array.isArray(contract.raw?.aditivos) ? contract.raw.aditivos : [])
      );

    const hasActiveProrrogation = events.some(e => e.tipoEvento === 'PRORROGACAO');
    if (hasActiveProrrogation && isAtivo) {
      contratosEmProrrogacao++;
    }

    // Read model canônico de evolução de valor
    const evolution = buildContractValueEvolutionModel(contract, events);
    valorOriginalTotal += evolution.valorOriginal;
    valorVigenteTotal += evolution.valorVigente;
    deltaAcumuladoTotal += evolution.deltaAcumulado;
  }

  valorOriginalTotal = Number(valorOriginalTotal.toFixed(2));
  valorVigenteTotal = Number(valorVigenteTotal.toFixed(2));
  deltaAcumuladoTotal = Number(deltaAcumuladoTotal.toFixed(2));

  const percentualVariacaoAcumulada = valorOriginalTotal > 0
    ? Number(((deltaAcumuladoTotal / valorOriginalTotal) * 100).toFixed(2))
    : 0;

  return {
    totalContratos,
    contratosAtivos,
    contratosEncerrados,
    contratosEmProrrogacao,
    valorOriginalTotal,
    valorVigenteTotal,
    deltaAcumuladoTotal,
    percentualVariacaoAcumulada
  };
}

/**
 * 2. Cálculo puro do Resumo de Prazos e Vigência Contratual
 */
export function calculateDeadlinesSummary(
  contracts: ContractDashboardRecord[] = [],
  currentDate?: Date,
  /** Escopo cumprido confirmado (migration 314): fora das contas de vencimento. */
  contratosExecutados: ReadonlySet<string> = new Set<string>()
): ManagementDashboardDeadlinesSummary {
  let vencendo30Dias = 0;
  let vencendo60Dias = 0;
  let vencendo90Dias = 0;
  let contratosVencidos = 0;
  let prorrogaçõesEmCurso = 0;

  const itensVencendo: ManagementDashboardDeadlinesSummary['itensVencendo'] = [];

  for (const contract of contracts) {
    const contractKey = chaveDoContrato(contract);
    const dias = getContractDaysRemaining(contract.dataVigenciaFim, currentDate);

    if (dias === null) continue;
    if (dias >= 0 && contratosExecutados.has(contractKey)) continue;

    let faixa: '30D' | '60D' | '90D' | 'VENCIDO' | null = null;

    if (dias < 0) {
      contratosVencidos++;
      faixa = 'VENCIDO';
    } else if (dias <= VIGENCIA_RULES.faixaCriticoAteDias) {
      vencendo30Dias++;
      faixa = '30D';
    } else if (dias <= VIGENCIA_RULES.faixaIntermediariaDias) {
      vencendo60Dias++;
      faixa = '60D';
    } else if (dias <= VIGENCIA_RULES.faixaAtencaoAteDias) {
      vencendo90Dias++;
      faixa = '90D';
    }

    if (faixa) {
      const anoNum = typeof contract.ano === 'number' ? contract.ano : (parseInt(String(contract.ano || '0'), 10) || undefined);
      itensVencendo.push({
        contractKey,
        numeroContrato: formatContractNumber(contract),
        anoContrato: anoNum,
        fornecedorNome: contract.fornecedorNome,
        dataVigenciaFim: contract.dataVigenciaFim || '',
        diasRestantes: dias,
        faixa
      });
    }

    // Indicador aproximado de prorrogação em curso
    if (dias >= 0 && dias <= VIGENCIA_RULES.prorrogacaoAproximadaAteDias) {
      prorrogaçõesEmCurso++;
    }
  }

  itensVencendo.sort((a, b) => a.diasRestantes - b.diasRestantes);

  return {
    vencendo30Dias,
    vencendo60Dias,
    vencendo90Dias,
    contratosVencidos,
    prorrogaçõesEmCurso,
    itensVencendo
  };
}

/**
 * 3. Cálculo puro do Bloco "Atenção Agora"
 */
/**
 * Aviso "Registrado acima do homologado" de um item (linha de v_arp_item_saldo_detalhado, migration 142). Crítico quando
 * o saldo da SENASP, já sem o excedente dela, está em 20% da base ou menos (inclusive negativo).
 */
export function itemRegistradoAcima(aItem: any, itemKey: string, numAta: string, uasgItem: string, numItem: string | number, chave: string): import('../types/managementDashboard').DashboardAttentionItem {
  const n = (v: unknown) => Number(v) || 0;
  const fmt = (v: number) => v.toLocaleString('pt-BR');
  const excedente = n(aItem.excedente_registrado);
  const naSenasp = n(aItem.excedente_registrado_senasp);
  const base = n(aItem.quantidade_base_senasp);
  const saldo = n(aItem.saldo_disponivel);
  const critico = saldo <= 0.2 * Math.max(base, 0);
  const senasp = naSenasp > 0
    ? `; ${fmt(naSenasp)} na SENASP${aItem.ata_assinada_informada ? '' : ' (provisório: ata assinada não informada)'} fora do saldo`
    : '; nada na SENASP';
  return {
    id: `ATT-REGISTRADO-ACIMA-${itemKey}`,
    category: 'REGISTRADO_ACIMA',
    severity: critico ? 'CRITICA' : 'ATENCAO',
    avisoChave: chave,
    title: 'Registrado acima do homologado',
    description: `Ata ${numAta || 's/n'} — Item ${Number(numItem) || numItem || 's/n'}: homologado ${fmt(n(aItem.quantidade_homologada))} × registrado ${fmt(n(aItem.soma_registrado))} (excedente ${fmt(excedente)}${senasp})`,
    arpKey: itemKey,
    numeroAta: numAta,
    objetoItem: aItem.descricao_item || aItem.descricaoItem || 'Item de ARP',
    fornecedorNome: aItem.fornecedor_razao_social || aItem.fornecedorRazaoSocial,
    targetUrl: numAta && numItem
      ? `/atas/detalhe/${encodeURIComponent(`${numAta}-${uasgItem}`)}/itens/${encodeURIComponent(String(numItem))}`
      : undefined,
    badgeLabel: `+${fmt(excedente)} acima`
  };
}

/**
 * Motivos do aviso de quantitativos de um item (linha de v_arp_item_saldo_detalhado com a ata assinada informada).
 * Na ata de outro órgão (migration 114), o motivo é o saldo crítico com quantidade da SENASP ainda na gerenciadora.
 */
export function motivosDosQuantitativos(aItem: any): Array<{ chave: string; texto: string; selo: string; critico: boolean }> {
  const n = (v: unknown) => Number(v) || 0;
  const fmt = (v: number) => v.toLocaleString('pt-BR');
  const motivos: Array<{ chave: string; texto: string; selo: string; critico: boolean }> = [];
  const cota = n(aItem.quantidade_base_senasp);
  if (cota < 0) motivos.push({ chave: `COTA${cota}`, texto: `cota própria negativa (${fmt(cota)}): a SENASP remanejou quantidade de órgãos que não abriram mão`, selo: 'cota negativa', critico: true });
  // Migration 116: o limite caiu abaixo do que já estava alocado (ata assinada informada, registrado menor na fonte,
  // adesão reduzida). A janela de alocação só deixa diminuir.
  // Contratado acima da cota: os contratos já existem, o caminho é pedir remanejamento (mais cota). Nesse caso o
  // "alocado acima" não aparece: a alocação cobre contratos e diminuí-la não resolve.
  // Com a cota negativa o aviso crítico acima já trata do caso (o contratado sempre passa de zero).
  const contratadoAcima = cota < 0 ? 0 : contratadoAcimaDoLimite(aItem);
  if (contratadoAcima > 0) {
    motivos.push({
      chave: `CTR${contratadoAcima}`,
      texto: `contratado (${fmt(n(aItem.quantidade_consumida))}) acima ${limiteComPreposicao(aItem)} (${fmt(Math.max(cota, 0))}): peça remanejamento de ${fmt(contratadoAcima)}`,
      selo: 'pedir remanejamento',
      critico: false
    });
  }
  const acimaDoLimite = contratadoAcima > 0 ? 0 : alocadoAcimaDoLimite(aItem);
  if (acimaDoLimite > 0) {
    motivos.push({
      chave: `ALOC${acimaDoLimite}`,
      texto: `alocado às unidades (${fmt(n(aItem.total_alocado_unidades))}) acima ${limiteComPreposicao(aItem)} (${fmt(Math.max(cota, 0))}): diminua ${fmt(acimaDoLimite)} na alocação`,
      selo: 'alocado acima',
      critico: false
    });
  }
  const fora = n(aItem.orgaos_fora_da_ata);
  if (fora > 0) motivos.push({ chave: `FORA${fora}`, texto: `${fora} ${fora === 1 ? 'órgão registrado' : 'órgãos registrados'} sem quantidade na ata assinada`, selo: 'fora da ata', critico: false });
  const homologado = n(aItem.quantidade_homologada);
  if (aItem.total_assinada != null && n(aItem.total_assinada) !== homologado) {
    motivos.push({ chave: `ASS${n(aItem.total_assinada)}`, texto: `soma da ata assinada (${fmt(n(aItem.total_assinada))}) diferente do homologado (${fmt(homologado)})`, selo: 'soma não fecha', critico: false });
  }
  // Soma do registrado acima do homologado tem aviso próprio, do gestor da ata (REGISTRADO_ACIMA, migration 142);
  // aqui fica só a soma abaixo (cancelamento ou supressão de parte do item).
  if (aItem.total_registrado != null && n(aItem.total_registrado) < homologado) {
    motivos.push({ chave: `REG${n(aItem.total_registrado)}`, texto: `soma do registrado (${fmt(n(aItem.total_registrado))}) abaixo do homologado (${fmt(homologado)})`, selo: 'soma não fecha', critico: false });
  }
  const acima = n(aItem.orgaos_contratado_acima);
  if (acima > 0) motivos.push({ chave: `ACIMA${acima}`, texto: `${acima} ${acima === 1 ? 'órgão contratou' : 'órgãos contrataram'} acima do registrado`, selo: 'contratado acima', critico: false });
  const naGerenciadora = n(aItem.gerenciado_pela_gerenciadora);
  if (naGerenciadora > 0 && classifyArpItemSaldo(n(aItem.percentual_consumido)).isCritico) {
    const ger = aItem.codigo_uasg || aItem.codigoUasg || '';
    motivos.push({
      chave: `GER${naGerenciadora}`,
      texto: `saldo crítico com ${fmt(naGerenciadora)} da SENASP na gerenciadora${ger ? ` (UASG ${ger})` : ''}: peça o remanejamento`,
      selo: 'pedir à gerenciadora',
      critico: false
    });
  }
  return motivos;
}

/** Ata de outro órgão (migration 114): " · há N na gerenciadora para pedir", quando a ata assinada dá mais à SENASP. */
function naGerenciadoraTexto(aItem: any): string {
  const n = Number(aItem.gerenciado_pela_gerenciadora) || 0;
  return n > 0 ? ` · há ${n.toLocaleString('pt-BR')} na gerenciadora para pedir` : '';
}

export function calculateAttentionSummary(params: {
  /** Resumo do reajuste das atas (v_ata_reajuste_resumo, migrations 158 e 159). */
  reajustesAtas?: ResumoReajusteAta[];
  contracts?: ContractDashboardRecord[];
  arps?: ArpRecord[];
  managers?: Record<string, ContractManager>;
  plans?: Record<string, ContractTaskPlan>;
  /** Planos de gestão das Atas, indexados por número da ata (ata_task_plans.ata_key). */
  ataPlans?: Record<string, AtaTaskPlan>;
  /** Chaves dos avisos marcados como resolvidos (avisos_resolvidos): saem de items e vão para resolvidos. */
  avisosResolvidos?: ReadonlySet<string>;
  eventsMap?: Record<string, ContractEvent[]>;
  paymentCycles?: PaymentFollowUpCycle[];
  arpItems?: Array<{ percentual_consumido?: number }>;
  /** Atas publicadas no PNCP sem fornecedor (atas_fornecedor_pncp, migration 107). */
  fornecedoresPncp?: RegistroFornecedorPncp[];
  /** Prazos de entrega do TR a confirmar (ata_prazo_entrega, migration 301). */
  prazosAta?: PrazoDaAta[];
  /** Vínculos automáticos desmentidos pela fonte com trabalho do gestor (vinculo_automatico_a_conferir, migration 112). */
  vinculosAConferir?: VinculoAConferir[];
  /** Notas e faturas que a fonte deixou de listar e têm trabalho da equipe (migration 113). */
  ausentesDaFonte?: AusenteDaFonte[];
  /** Contrato × item com a quantidade real das notas acima do contratado (migration 133). */
  empenhadoAcima?: EmpenhadoAcima[];
  /** Atas cujo termo de prorrogação cobre só o saldo (migration 222): o aviso "registrado acima" delas sai da fila. */
  atasComProrrogacaoSoSaldo?: ReadonlySet<string>;
  /** Chaves dos avisos "registrado acima" com decisão do gestor da ata (migration 223): saem da fila. */
  registradoAcimaDecididos?: ReadonlySet<string>;
  /** Contratos com escopo cumprido confirmado (migration 314): sem lembretes de prorrogação e término. */
  contratosExecutados?: ReadonlySet<string>;
  /**
   * Pergunta "Vai prorrogar?" das atas ("NÚMERO-UASG", migration 357): um aviso por pregão com a pergunta aberta, no
   * lugar do lembrete de planejamento da prorrogação (180d). Sem ela (leitura falhou), os lembretes ficam como antes.
   */
  prorrogacaoDasAtas?: ReadonlyMap<string, ProrrogacaoDaAta>;
  currentDate?: Date;
}): ManagementDashboardAttentionSummary {
  const {
    contracts = [],
    arps = [],
    managers = {},
    plans = {},
    ataPlans = {},
    avisosResolvidos = new Set<string>(),
    eventsMap = {},
    paymentCycles = [],
    arpItems = [],
    fornecedoresPncp = [],
    prazosAta = [],
    vinculosAConferir = [],
    ausentesDaFonte = [],
    empenhadoAcima = [],
    reajustesAtas = [],
    contratosExecutados,
    prorrogacaoDasAtas,
    currentDate
  } = params;

  // A) Radar de Reajustes / Repactuações
  const radarsReajuste: ReturnType<typeof evaluateContractReajusteRadar>[] = [];
  let radarsUrgentesCount = 0;

  for (const contract of contracts) {
    const events = eventsMap[contract.id] ||
      buildContractEventsFromOfficialData(
        contract,
        Array.isArray(contract.raw?.termos_aditivos) ? contract.raw.termos_aditivos : (Array.isArray(contract.raw?.aditivos) ? contract.raw.aditivos : [])
      );

    const alert = evaluateContractReajusteRadar({
      contract,
      events,
      currentDate
    });

    if (alert) {
      radarsReajuste.push(alert);
      if (alert.nivel === 'URGENTE' || alert.nivel === 'HOJE' || alert.nivel === 'VENCIDA') {
        radarsUrgentesCount++;
      }
    }
  }

  // B) Central de Prazos KPIs
  const prazosItems = buildCentralPrazosItems({
    contracts,
    arps,
    managers,
    plans,
    contratosExecutados,
    prorrogacaoDasAtas,
    currentDate
  });
  const prazosKpis = calculateCentralPrazosKPIs(prazosItems);

  // C) Pagamentos Críticos
  const pagamentosCriticos = paymentCycles.filter(
    (c) => c.prazos?.statusPrazo === 'CRITICO' || c.prazos?.statusPrazo === 'VENCIDO' || precisaCobrarCgofi(c)
  );
  const pagamentosCriticosCount = pagamentosCriticos.length;

  // D) Atas Críticas — regra canônica única (balanceService.classifyArpItemSaldo,
  // Fase 10-A.2). Antes desta fase este >=85% era recalculado aqui de forma
  // independente do restante do sistema.
  const atasCriticas = (arpItems || []).filter(
    (i: any) => classifyArpItemSaldo(Number(i.percentual_consumido) || 0).isCritico
  );
  const atasCriticasCount = atasCriticas.length;

  const tarefasVencidasCount = prazosKpis.atrasadas || 0;
  const overdueTasksCount = tarefasVencidasCount;
  const upcomingTasksCount = (prazosKpis.venceHoje || 0) + (prazosKpis.proximos7Dias || 0);
  const reajusteAlertsCount = radarsReajuste.length;
  const paymentAlertsCount = pagamentosCriticosCount;

  // E) Construção determinística da lista de sinais de atenção
  const items: import('../types/managementDashboard').DashboardAttentionItem[] = [];

  // 0. Fornecedor da ata não informado pelo PNCP: o coordenador indica (atenção); indicação divergente do
  // Compras.gov.br (urgente). Sem "Resolvido": some ao indicar ou quando a fonte publicar a ata.
  const arpsPorControle = new Map(arps.filter((a) => a.numeroControlePncpAta).map((a) => [a.numeroControlePncpAta, a]));
  for (const r of fornecedoresPncp) {
    if (r.estado !== 'PENDENTE' && r.estado !== 'DIVERGENTE') continue;
    const arp = arpsPorControle.get(r.numeroControlePncp);
    if (!arp) continue; // só atas vigentes da carteira em tela
    const compra = r.numeroCompra && r.anoCompra ? `${r.numeroCompra}/${r.anoCompra}` : arp.numeroCompra && arp.anoCompra ? `${arp.numeroCompra}/${arp.anoCompra}` : 'não informada';
    const pendente = r.estado === 'PENDENTE';
    items.push({
      id: `ATT-FORNECEDOR-${r.numeroControlePncp}`,
      category: 'FORNECEDOR_PNCP',
      severity: pendente ? 'ATENCAO' : 'URGENTE',
      title: pendente ? 'Fornecedor não informado pelo PNCP' : 'Fornecedor indicado diverge do Compras.gov.br',
      description: pendente
        ? `Ata ${arp.numeroAtaRegistroPreco} — a compra ${compra} gerou ${r.atasNaCompra ?? 'mais de uma'} ${r.atasNaCompra === 1 ? 'ata' : 'atas'} e o PNCP não diz qual fornecedor é desta; sem itens até a indicação`
        : `Ata ${arp.numeroAtaRegistroPreco} — indicado ${r.fornecedorNome || r.fornecedorIdentificador}; o Compras.gov.br publicou ${r.fonteFornecedorNome || r.fonteFornecedorIdentificador}`,
      arpKey: `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`,
      numeroAta: arp.numeroAtaRegistroPreco,
      objetoItem: arp.objeto,
      fornecedorNome: pendente ? undefined : r.fornecedorNome,
      targetUrl: `/atas/detalhe/${encodeURIComponent(`${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`)}?aba=acoes`,
      badgeLabel: pendente ? 'sem itens' : 'conferir itens'
    });
  }


  // 0a. Prazo de entrega lido do TR ainda não confirmado (migration 301): o gestor da ata (ou o coordenador) confere
  // na Ata 360. Sem "Resolvido": some ao confirmar.
  const prazoPorAta = new Map(prazosAta.filter((p) => !p.confirmadoEm || !p.recebimentoConfirmadoEm).map((p) => [p.ataKey, p]));
  for (const arp of arps) {
    const p = prazoPorAta.get(chaveGestaoDaArp(arp));
    if (!p) continue;
    // Prazo de entrega já confirmado: falta o do recebimento (TRP e TRD, migration 305).
    if (p.confirmadoEm) {
      const arpKeyR = `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`;
      const rec = p.recebimentoSugerido ? textoDaRegraDeRecebimento(p.recebimentoSugerido as RegraDoRecebimento) : null;
      items.push({
        id: `ATT-PRAZO-RECEB-${arpKeyR}`,
        category: 'PRAZO_ENTREGA',
        severity: rec ? 'INFO' : 'ATENCAO',
        title: rec ? 'Confirmar o prazo de recebimento lido do TR' : 'Informar o prazo de recebimento',
        description: `Ata ${arp.numeroAtaRegistroPreco} — ${rec ?? 'o TR não traz o TRP e o TRD, ou não foi lido'}; os contratos da ata herdam o prazo`,
        arpKey: arpKeyR,
        numeroAta: arp.numeroAtaRegistroPreco,
        objetoItem: arp.objeto,
        targetUrl: `/atas/detalhe/${encodeURIComponent(arpKeyR)}?aba=acoes`,
        badgeLabel: rec ? 'a confirmar' : 'a informar'
      });
      continue;
    }
    const sugerido = p.sugeridoDias && p.sugeridoInicio ? textoDaRegra({ dias: p.sugeridoDias, contagem: p.sugeridoContagem ?? 'CORRIDOS', inicio: p.sugeridoInicio }) : null;
    const arpKey = `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`;
    items.push({
      id: `ATT-PRAZO-${arpKey}`,
      category: 'PRAZO_ENTREGA',
      severity: p.leitura === 'CLARO' ? 'INFO' : 'ATENCAO',
      title: p.leitura === 'CLARO' ? 'Confirmar o prazo de entrega lido do TR' : p.leitura === 'CONFERIR' ? 'Conferir o prazo de entrega no TR' : 'Informar o prazo de entrega',
      description: `Ata ${arp.numeroAtaRegistroPreco} — ${p.leitura === 'CLARO' && sugerido ? sugerido : p.leitura === 'CONFERIR' ? p.leituraMotivo ?? 'trechos do TR a conferir' : p.leitura ? 'o TR publicado no PNCP não traz a cláusula' : 'ata nova: informe o prazo do TR'}; os contratos da ata herdam o prazo`,
      arpKey,
      numeroAta: arp.numeroAtaRegistroPreco,
      objetoItem: arp.objeto,
      targetUrl: `/atas/detalhe/${encodeURIComponent(arpKey)}?aba=acoes`,
      badgeLabel: p.leitura === 'CLARO' ? 'a confirmar' : p.leitura === 'CONFERIR' ? 'a conferir' : 'a informar'
    });
  }

  // 0b. Vínculo automático desmentido pela fonte com trabalho do gestor (migration 112): o cron não o apaga, e o
  // gestor da ata e do contrato precisa saber. O coordenador decide manter ou retirar; o gestor pode marcar o aviso
  // como resolvido (só esconde, não decide).
  const arpsDoPainel = new Set(arps.map((a) => `${a.numeroAtaRegistroPreco}|${a.codigoUnidadeGerenciadora}`));
  for (const v of vinculosAConferir) {
    if (!v.numeroAta || !arpsDoPainel.has(`${v.numeroAta}|${v.uasg}`)) continue; // só atas da carteira em tela
    const trabalho = trabalhoDoGestor(v);
    const numeroContrato = numeroDoContrato(v.contractKey);
    items.push({
      id: `ATT-VINCULO-${v.itemKey}-${v.contractKey}`,
      category: 'VINCULO_A_CONFERIR',
      severity: 'URGENTE',
      avisoChave: chaveAvisoVinculo(v.numeroAta, v.uasg, v.numeroItem, v.contractKey, v.motivo, v.detectadoEm),
      title: 'Vínculo automático desmentido pela fonte',
      description: `Ata ${v.numeroAta} — Item ${Number(v.numeroItem) || v.numeroItem}, contrato ${numeroContrato}: ${textoDoMotivoVinculo(v.motivo)}. Mantido porque tem ${trabalho || 'trabalho do gestor'}; o coordenador decide`,
      arpKey: `${v.numeroAta}-${v.uasg}`,
      numeroAta: v.numeroAta,
      contractKey: v.contractKey,
      numeroContrato,
      targetUrl: `/atas/detalhe/${encodeURIComponent(`${v.numeroAta}-${v.uasg}`)}/itens/${encodeURIComponent(String(Number(v.numeroItem) || v.numeroItem))}?aba=contratos`,
      badgeLabel: 'a conferir'
    });
  }

  // 0c. Nota ou fatura que o Contratos.gov.br deixou de listar e que tem trabalho da equipe (migration 113): a
  // sincronização não a apaga. O coordenador decide manter ou retirar; o ✓ só esconde o aviso.
  const contratosDoPainel = new Map(contracts.map((c) => [c.id, c]));
  for (const a of ausentesDaFonte) {
    const contrato = contratosDoPainel.get(a.contractKey);
    if (!contrato) continue; // só contratos da carteira em tela
    const numeroContrato = contrato.numeroFormatado || `${contrato.numero}/${contrato.ano}`;
    const rotulo = rotuloAusente(a);
    items.push({
      id: `ATT-FONTE-${a.tipo}-${a.chave}`,
      category: 'FONTE_A_CONFERIR',
      severity: 'URGENTE',
      avisoChave: chaveAvisoFonte(a.contractKey, a.tipo, a.chave, a.detectadoEm),
      ausenteDaFonte: { tipo: a.tipo, chave: a.chave },
      title: `${rotulo.charAt(0).toUpperCase()}${rotulo.slice(1)} saiu do contrato na fonte`,
      description: `Contrato ${numeroContrato}: o Contratos.gov.br deixou de listar a ${a.tipo === 'NOTA' ? 'nota' : 'fatura'}. Mantida porque ${a.tipo === 'NOTA' ? `tem ${trabalhoNaFonte(a)}` : trabalhoNaFonte(a)}; o coordenador decide`,
      contractKey: a.contractKey,
      numeroContrato,
      fornecedorNome: contrato.fornecedorNome,
      badgeLabel: 'a conferir'
    });
  }

  // 0d. Empenhado acima do contratado num item do contrato (migration 133): só aviso, a gravação nunca é bloqueada.
  // Conta só a quantidade real das notas (informada pelo gestor ou da nota no SIAFI).
  for (const a of empenhadoAcima) {
    const contrato = contratosDoPainel.get(a.contractKey);
    if (!contrato) continue; // só contratos da carteira em tela
    const numeroContrato = contrato.numeroFormatado || `${contrato.numero}/${contrato.ano}`;
    const fmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const origem = textoDaOrigem(a.ultimaOrigem);
    const ultima = a.ultimaNota ? ` · última nota: ${a.ultimaNota}${origem ? `, ${origem}` : ''}` : '';
    // Item de serviço: o excesso é de um período de 12 meses da vigência (migration 137).
    const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
    const periodo = a.periodoInicio && a.periodoFim ? ` de ${dataBr(a.periodoInicio)} a ${dataBr(a.periodoFim)}` : '';
    // Quantidade contratada quebrada (valor com desconto ÷ preço da ata): o excesso é em valor (migration 138).
    const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const descricaoExcesso = a.peloValor
      ? `${brl(a.valorEmpenhado)} empenhados${periodo} para ${brl(a.valorContratado)} contratados (${brl(a.valorAcima)} acima; quantidade no contrato quebrada, ${a.quantidadeContratada.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}, comparado pelo valor)`
      : `${fmt(a.quantidadeEmpenhada)} empenhados${periodo} para ${fmt(a.quantidadeContratada)} contratados (${fmt(a.quantidadeAcima)} acima)`;
    items.push({
      id: `ATT-ACIMA-${a.contractKey}-${a.numeroItem}`,
      category: 'EMPENHO_ACIMA',
      severity: 'ATENCAO',
      avisoChave: chaveAvisoEmpenhoAcima(a.contractKey, a.numeroItem, a.peloValor ? a.valorEmpenhado : a.quantidadeEmpenhada),
      title: 'Empenhado acima do contratado',
      // Contratado já soma as renovações (migration 349); contrato com vigência de mais de um ano sugere registrar a
      // renovação na prorrogação (D6).
      description: `Item ${a.numeroItem}: ${descricaoExcesso}${a.quantidadeRenovada > 0 ? ` (o contratado inclui ${fmt(a.quantidadeRenovada)} renovados)` : ''}${ultima}${a.prorrogado ? ' · contrato prorrogado: se o termo aditivo renovou as quantidades, registre a renovação no Contrato 360 › Itens' : ''}`,
      contractKey: a.contractKey,
      numeroContrato,
      fornecedorNome: contrato.fornecedorNome,
      objetoItem: a.descricao || undefined,
      // Sem prazo: a coluna Prazo mostra "—". A linha abre a aba Financeiro na última nota (prorrogado: a aba Itens).
      targetUrl: a.prorrogado
        ? `/contratos/${encodeURIComponent(a.contractKey)}?aba=itens`
        : `/contratos/${encodeURIComponent(a.contractKey)}?aba=financeiro${a.ultimaNota ? `&abrir=${encodeURIComponent(a.ultimaNota)}` : ''}`,
      badgeLabel: a.peloValor ? `${brl(a.valorAcima)} acima` : `${fmt(a.quantidadeAcima)} acima`
    });
  }

  // 1. Tarefas Atrasadas e Próximas da Central de Prazos
  //
  // Restrito a tipoItem === 'TAREFA_HUMANA': apenas tarefas e providências
  // efetivamente cadastradas por um usuário no plano de trabalho do contrato
  // alimentam o funil de "Ações Imediatas". Os GATILHO_OPERACIONAL (marcos
  // preventivos de 180d/90d/60d calculados em memória a partir da vigência,
  // sem qualquer noção de conclusão) NUNCA fecham sozinhos e por isso não
  // devem virar "Tarefa Atrasada" crítica permanente — eles são exibidos
  // como lembretes de planejamento na Visão 360 do próprio contrato/ata.
  const tarefasHumanas = prazosItems.filter((pItem) => pItem.tipoItem === 'TAREFA_HUMANA');

  for (const pItem of tarefasHumanas) {
    if (pItem.estadoTemporal === 'ATRASADO' && pItem.aguardandoResposta) {
      // Pedido enviado e resposta vencida: o que falta é cobrar, não fazer (migration 225).
      const atraso = Math.abs(pItem.diasRestantes);
      items.push({
        id: `ATT-TASK-COBRAR-${pItem.id}`,
        category: 'COBRAR_RESPOSTA',
        severity: atraso >= COBRAR_CRITICO_DIAS ? 'CRITICA' : 'URGENTE',
        title: pItem.acaoDescricao || 'Cobrar resposta',
        description: `${pItem.identificadorFormatado} — ${textoCobrarResposta({ pedidoEnviadoEm: pItem.pedidoEnviadoEm, pedidoSei: pItem.pedidoSei, prazoResposta: pItem.dataAlvo }, atraso)}`,
        contractKey: pItem.contractKey,
        numeroContrato: pItem.identificadorFormatado,
        arpKey: pItem.arpKey,
        taskId: pItem.tarefaId,
        diasRelevantes: pItem.diasRestantes,
        dataAlvo: pItem.dataAlvo,
        targetUrl: pItem.contractKey ? `/contratos/${pItem.contractKey}` : undefined,
        badgeLabel: `Cobrar (${atraso} d.u.)`
      });
    } else if (pItem.estadoTemporal === 'ATRASADO') {
      items.push({
        id: `ATT-TASK-OVERDUE-${pItem.id}`,
        category: 'TAREFA_ATRASADA',
        severity: 'CRITICA',
        title: pItem.acaoDescricao || pItem.regraNome || 'Tarefa Contratual Vencida',
        description: `${pItem.identificadorFormatado}${pItem.fornecedorNome ? ` (${pItem.fornecedorNome})` : ''} — Vencida há ${Math.abs(pItem.diasRestantes)} ${Math.abs(pItem.diasRestantes) === 1 ? 'dia útil' : 'dias úteis'}`,
        contractKey: pItem.contractKey,
        numeroContrato: pItem.identificadorFormatado,
        arpKey: pItem.arpKey,
        taskId: pItem.tarefaId,
        diasRelevantes: pItem.diasRestantes,
        dataAlvo: pItem.dataAlvo,
        targetUrl: pItem.contractKey ? `/contratos/${pItem.contractKey}` : undefined,
        badgeLabel: `Vencida (${pItem.diasRestantes} d.u.)`
      });
    } else if (pItem.estadoTemporal === 'VENCE_HOJE') {
      items.push({
        id: `ATT-TASK-TODAY-${pItem.id}`,
        category: 'TAREFA_PROXIMA',
        severity: 'URGENTE',
        title: pItem.acaoDescricao || pItem.regraNome || 'Tarefa Vencendo Hoje',
        description: `${pItem.identificadorFormatado} — Vence hoje!`,
        contractKey: pItem.contractKey,
        numeroContrato: pItem.identificadorFormatado,
        arpKey: pItem.arpKey,
        taskId: pItem.tarefaId,
        diasRelevantes: 0,
        dataAlvo: pItem.dataAlvo,
        targetUrl: pItem.contractKey ? `/contratos/${pItem.contractKey}` : undefined,
        badgeLabel: 'Vence Hoje'
      });
    } else if (pItem.estadoTemporal !== 'CONCLUIDO' && pItem.diasRestantes > 0 && pItem.diasRestantes <= TAREFA_RULES.urgenteAteDias) {
      items.push({
        id: `ATT-TASK-UPCOMING-${pItem.id}`,
        category: 'TAREFA_PROXIMA',
        severity: 'URGENTE',
        title: pItem.acaoDescricao || pItem.regraNome || 'Tarefa Próxima do Vencimento',
        description: `${pItem.identificadorFormatado} — Vence em ${pItem.diasRestantes} ${pItem.diasRestantes === 1 ? 'dia útil' : 'dias úteis'} (${pItem.marcoEvento})`,
        contractKey: pItem.contractKey,
        numeroContrato: pItem.identificadorFormatado,
        arpKey: pItem.arpKey,
        taskId: pItem.tarefaId,
        diasRelevantes: pItem.diasRestantes,
        dataAlvo: pItem.dataAlvo,
        targetUrl: pItem.contractKey ? `/contratos/${pItem.contractKey}` : undefined,
        badgeLabel: `${pItem.diasRestantes} ${pItem.diasRestantes === 1 ? 'dia útil' : 'dias úteis'}`
      });
    }
  }

  // 1.1 Tarefas de contrato entre 8 e 30 dias (atenção) — mesma regra da fila do Contrato 360.
  for (const pItem of tarefasHumanas) {
    if (pItem.estadoTemporal === 'CONCLUIDO' || pItem.tarefaStatus === 'CONCLUIDA' || pItem.tarefaStatus === 'NAO_APLICAVEL') continue;
    if (pItem.diasRestantes <= TAREFA_RULES.urgenteAteDias || pItem.diasRestantes > TAREFA_RULES.atencaoAteDias) continue;
    items.push({
      id: `ATT-TASK-ATENCAO-${pItem.id}`,
      category: 'TAREFA_PROXIMA',
      severity: 'ATENCAO',
      title: pItem.acaoDescricao || pItem.regraNome || 'Tarefa Próxima do Vencimento',
      description: `${pItem.identificadorFormatado} — Vence em ${pItem.diasRestantes} ${pItem.diasRestantes === 1 ? 'dia útil' : 'dias úteis'} (${pItem.marcoEvento})`,
      contractKey: pItem.contractKey,
      numeroContrato: pItem.identificadorFormatado,
      taskId: pItem.tarefaId,
      diasRelevantes: pItem.diasRestantes,
      dataAlvo: pItem.dataAlvo,
      targetUrl: pItem.contractKey ? `/contratos/${pItem.contractKey}` : undefined,
      badgeLabel: `${pItem.diasRestantes} ${pItem.diasRestantes === 1 ? 'dia útil' : 'dias úteis'}`
    });
  }

  // 1.2 Lembretes de planejamento da vigência (prorrogação/exaustão) — mesma janela e
  // mesma dispensa ("Resolvido") das filas do Contrato 360 (60d) e da Ata 360 (90d).
  const today = new Date(currentDate ?? new Date()).setHours(0, 0, 0, 0);
  const contractsByKey = new Map(contracts.map((c) => [c.id, c]));
  const arpsByKey = new Map(arps.map((a) => [`${a.numeroAtaRegistroPreco}-${a.codigoUnidadeGerenciadora}`, a]));
  for (const pItem of prazosItems) {
    if (pItem.tipoItem !== 'GATILHO_OPERACIONAL') continue;
    const atrasado = pItem.estadoTemporal === 'ATRASADO';
    const isAta = pItem.entidadeOrigem === 'ARP';
    const arpRec = isAta && pItem.arpKey ? arpsByKey.get(pItem.arpKey) : undefined;
    const contractRec = !isAta && pItem.contractKey ? contractsByKey.get(pItem.contractKey) : undefined;
    const fimRaw = isAta ? arpRec?.dataVigenciaFinal : contractRec?.dataVigenciaFim;
    const fim = fimRaw ? parseDateBRT(fimRaw) : null;
    if (fim && fim.getTime() < today) continue; // vigência encerrada: lembrete perde o sentido
    if (!isLembreteNaJanela({ diasRestantes: pItem.diasRestantes, atrasado, isAta })) continue;

    if (!(isAta ? arpRec?.numeroAtaRegistroPreco : pItem.contractKey)) continue;

    const dias = pItem.diasRestantes;
    items.push({
      id: `ATT-LEMBRETE-${pItem.id}`,
      category: 'LEMBRETE',
      severity: 'INFO',
      title: pItem.regraNome,
      description: `${pItem.identificadorFormatado} — ${pItem.acaoDescricao}`,
      avisoChave: chaveAvisoLembrete(pItem.id),
      motivoDetalhe: motivoDoLembrete(pItem.regraNome),
      contractKey: isAta ? undefined : pItem.contractKey,
      numeroContrato: pItem.identificadorFormatado,
      arpKey: isAta ? pItem.arpKey : undefined,
      numeroAta: isAta ? arpRec?.numeroAtaRegistroPreco : undefined,
      diasRelevantes: dias,
      dataAlvo: pItem.dataAlvo,
      badgeLabel: atrasado ? `Janela iniciada há ${Math.abs(dias)} dias` : dias === 0 ? 'Janela inicia hoje' : `Janela em ${dias} dias`
    });
  }

  // 1.3 Pergunta "Vai prorrogar?" (migration 357): um aviso por pregão, na ata que vence primeiro; a janela da Ata 360
  // responde as atas do pregão juntas. Sem Resolvido: some ao responder.
  if (prorrogacaoDasAtas) {
    const porPregao = new Map<string, ProrrogacaoDaAta[]>();
    for (const a of arps) {
      const p = prorrogacaoDasAtas.get(chaveDaProrrogacao(a.numeroAtaRegistroPreco, a.codigoUnidadeGerenciadora));
      if (p?.estado !== 'PERGUNTAR') continue;
      const grupo = `${p.codigoUasg}|${p.compra || p.ataKey}`;
      porPregao.set(grupo, [...(porPregao.get(grupo) ?? []), p]);
    }
    for (const grupo of porPregao.values()) {
      const atas = [...grupo].sort((x, y) => x.fim.localeCompare(y.fim) || x.numeroAta.localeCompare(y.numeroAta));
      const p = atas[0];
      const pergunta = perguntaDeProrrogacao(p, currentDate);
      items.push({
        id: `ATT-PRORROGACAO-${p.codigoUasg}-${p.compra || p.ataKey}-${p.fim}`,
        category: 'PRORROGACAO',
        severity: pergunta.severity,
        title: atas.length > 1 ? `Vai prorrogar as ${atas.length} atas do pregão ${p.compra}?` : `Vai prorrogar a ata ${p.numeroAta}?`,
        description:
          atas.length > 1
            ? `Atas ${atas.map((a) => a.numeroAta).join(', ')} — a primeira vence em ${formatDateBR(p.fim)}`
            : `Ata ${p.numeroAta} — a vigência termina em ${formatDateBR(p.fim)}`,
        arpKey: `${p.numeroAta}-${p.codigoUasg}`,
        numeroAta: p.numeroAta,
        numeroContrato: `ARP ${p.numeroAta}`,
        diasRelevantes: pergunta.diasRelevantes,
        dataAlvo: p.fim,
        badgeLabel: pergunta.badgeLabel
      });
    }
  }

  // 2. Pagamentos com Atenção
  for (const cycle of paymentCycles) {
    const isVencido = cycle.prazos?.statusPrazo === 'VENCIDO' || cycle.prazos?.isVencida;
    const isCritico = cycle.prazos?.statusPrazo === 'CRITICO';
    const isAtrasoCgofi = precisaCobrarCgofi(cycle);

    if (isVencido || isCritico || isAtrasoCgofi) {
      // Severidade canônica (Fase 10-A.2): VENCIDO -> CRITICA; qualquer outro
      // motivo de entrada nesta lista (crítico por proximidade ou atraso de
      // CGOFI) -> URGENTE — comportamento idêntico ao ternário anterior,
      // agora derivado por severityFromPaymentStatusPrazo em vez de inline.
      const severity = severityFromPaymentStatusPrazo(isVencido ? 'VENCIDO' : 'CRITICO');
      const docSei = cycle.input?.documentoAtestoSei || 'Atesto';
      const valorFmt = (cycle.input?.valorAtesto || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

      items.push({
        id: `ATT-PGTO-${cycle.cycleKey || cycle.contractKey}-${cycle.competencia || 'PGTO'}`,
        category: 'PAGAMENTO_CRITICO',
        severity,
        title: isAtrasoCgofi
          ? `Aguardando CGOFI há ${cycle.prazos?.diasSemRespostaCgofi} dias úteis (${docSei})`
          : `Fatura ${isVencido ? 'Vencida' : 'com Vencimento Crítico'} (${docSei})`,
        description: `Contrato ${formatContractKey(cycle.contractKey)} — Competência ${cycle.competencia || 'N/D'} (${valorFmt})`,
        contractKey: cycle.contractKey,
        cycleKey: cycle.cycleKey,
        diasRelevantes: cycle.prazos?.diasUteisAteVencimento,
        targetUrl: `/contratos/${cycle.contractKey}`,
        badgeLabel: isVencido ? 'Fatura Vencida' : `${cycle.prazos?.diasUteisAteVencimento ?? 0} dias úteis`
      });
    }
  }

  // 2b. Prazo da etapa da CGLIC (conferir ou enviar à CGOFI): o prazo que o gestor define em cada ciclo
  // aparece nas Ações e na Central de Atenção. A etapa da CGOFI não entra aqui: é só cobrança (acima).
  for (const cycle of paymentCycles) {
    const etapa = cycle.etapaAtual;
    if (!etapa || etapa.dono !== 'CGLIC') continue;
    const dias = etapa.diasUteisRestantes;
    const atrasada = etapa.atrasado;
    if (!atrasada && dias > PAGAMENTO_RULES.etapaAvisoAteDiasUteis) continue;

    const docSei = cycle.input?.documentoAtestoSei || 'Atesto';
    const acao = etapa.etapa === 'ENVIO' ? 'Enviar à CGOFI' : cycle.status === 'COM_PENDENCIA' ? 'Retomar a conferência' : 'Conferir a documentação';
    const abs = Math.abs(dias);
    const unidade = abs === 1 ? 'dia útil' : 'dias úteis';

    items.push({
      id: `ATT-PGTO-ETAPA-${cycle.cycleKey || cycle.contractKey}-${etapa.etapa}`,
      category: 'PAGAMENTO_CRITICO',
      severity: atrasada ? 'URGENTE' : 'ATENCAO',
      title: `${acao} (${docSei}): ${atrasada ? `atrasada há ${abs} ${unidade}` : dias === 0 ? 'prazo é hoje' : `prazo em ${abs} ${unidade}`}`,
      description: `Contrato ${formatContractKey(cycle.contractKey)} — prazo da etapa ${etapa.dataAlvo.split('-').reverse().join('/')}`,
      contractKey: cycle.contractKey,
      cycleKey: cycle.cycleKey,
      diasRelevantes: dias,
      dataAlvo: etapa.dataAlvo,
      targetUrl: `/contratos/${cycle.contractKey}`,
      badgeLabel: atrasada ? `${abs}d úteis de atraso` : dias === 0 ? 'Vence hoje' : `${abs} ${unidade}`
    });
  }

  // 3. Radars de Reajuste / Repactuação
  for (const alert of (radarsReajuste || []).filter(Boolean)) {
    if (!alert) continue;
    // Severidade canônica (Fase 10-A.2) — mesmo mapeamento de antes, agora via
    // severityFromReajusteRadarNivel em vez de ternário duplicado inline.
    const severity = severityFromReajusteRadarNivel(alert.nivel);
    const numDisplay = alert.numeroContrato
      ? formatContractNumber({ numero: alert.numeroContrato, ano: alert.anoContrato })
      : alert.contractKey;

    items.push({
      id: `ATT-REAJUSTE-${alert.contractKey}-${alert.ciclo}`,
      category: 'REAJUSTE_RADAR',
      avisoChave: chaveAvisoReajuste(alert.contractKey, alert.ciclo),
      motivoDetalhe: motivoDoReajuste(alert.nivel),
      severity,
      title: alert.titulo || 'Radar de Reajuste / Repactuação',
      description: `Contrato ${numDisplay} — ${alert.descricao || ''}`,
      contractKey: alert.contractKey,
      numeroContrato: numDisplay,
      diasRelevantes: alert.diasRestantes,
      dataAlvo: alert.dataAniversario,
      targetUrl: `/contratos/${alert.contractKey}`,
      badgeLabel: alert.nivel === 'VENCIDA' ? 'Data-Base Vencida' : `${alert.diasRestantes} dias`
    });
  }

  // 4. Atas com Consumo Crítico (> 80%)
  for (const aItem of atasCriticas as any[]) {
    const rawPerc = aItem.percentual_consumido ?? aItem.percentualConsumido;
    // Classificação canônica única (Fase 10-A.2) — balanceService.classifyArpItemSaldo.
    const saldoClass = classifyArpItemSaldo(Number(rawPerc) || 0);
    const roundedPerc = saldoClass.percentualConsumido;
    const severity = saldoClass.severity;
    const numAta = aItem.numero_ata || aItem.numeroAta;
    const numItem = aItem.numero_item || aItem.numeroItem;
    const descItem = aItem.descricao_item || aItem.descricaoItem || 'Item de ARP';
    const uasgItem = aItem.codigo_uasg || aItem.codigoUasg || aItem.uasg || '200331';
    const itemKey = aItem.item_key || aItem.itemKey || (numAta && numItem ? `${numAta}-${uasgItem}-${numItem}` : aItem.id || `ITEM-${Math.random()}`);

    items.push({
      id: `ATT-ARP-ITEM-${itemKey}`,
      category: 'ATA_CRITICA',
      severity,
      avisoChave: numAta && numItem ? chaveAvisoSaldo(numAta, uasgItem, numItem, severity) : undefined,
      title: `Consumo Crítico em Ata (${roundedPerc.toFixed(1)}%)`,
      description: `Ata ${numAta || 's/n'} — Item ${numItem || 's/n'}: ${descItem}${naGerenciadoraTexto(aItem)}`,
      arpKey: itemKey,
      numeroAta: numAta,
      objetoItem: descItem,
      fornecedorNome: aItem.fornecedor_razao_social || aItem.fornecedorRazaoSocial,
      contractKey: aItem.contract_key || aItem.contractKey,
      diasRelevantes: 0,
      targetUrl: numAta ? `/atas/detalhe/${encodeURIComponent(`${numAta}-${uasgItem}`)}` : undefined,
      badgeLabel: `${roundedPerc.toFixed(1)}% consumido`
    });
  }

  // 5. Saldo de item de Ata em atenção (50% a 80%) — mesmo critério da
  // fila da Ata 360 (classifyArpItemSaldo), que já mostra esses itens como "atenção".
  for (const aItem of (arpItems || []) as any[]) {
    const rawPerc = aItem.percentual_consumido ?? aItem.percentualConsumido;
    const saldoClass = classifyArpItemSaldo(Number(rawPerc) || 0);
    if (!saldoClass.isProximoLimite) continue;
    const numAta = aItem.numero_ata || aItem.numeroAta;
    const numItem = aItem.numero_item || aItem.numeroItem;
    const descItem = aItem.descricao_item || aItem.descricaoItem || 'Item de ARP';
    const uasgItem = aItem.codigo_uasg || aItem.codigoUasg || aItem.uasg || '200331';
    const itemKey = aItem.item_key || aItem.itemKey || (numAta && numItem ? `${numAta}-${uasgItem}-${numItem}` : aItem.id || `ITEM-${Math.random()}`);

    items.push({
      id: `ATT-ARP-ITEM-${itemKey}`,
      category: 'ATA_CRITICA',
      severity: saldoClass.severity,
      avisoChave: numAta && numItem ? chaveAvisoSaldo(numAta, uasgItem, numItem, saldoClass.severity) : undefined,
      title: `Saldo em atenção em Ata (${saldoClass.percentualConsumido.toFixed(1)}%)`,
      description: `Ata ${numAta || 's/n'} — Item ${numItem || 's/n'}: ${descItem}`,
      arpKey: itemKey,
      numeroAta: numAta,
      objetoItem: descItem,
      fornecedorNome: aItem.fornecedor_razao_social || aItem.fornecedorRazaoSocial,
      contractKey: aItem.contract_key || aItem.contractKey,
      diasRelevantes: 0,
      badgeLabel: `${saldoClass.percentualConsumido.toFixed(1)}% consumido`
    });
  }

  // 5b. Contratado por unidade interna (migration 103): no item que já tem unidade alocada, o contratado ainda sem
  // unidade e a divisão de contrato a conferir. Item sem nenhuma alocação fica de fora: a pendência dele é alocar
  // (fila Alocação › Itens às unidades), não dividir o contrato.
  for (const aItem of (arpItems || []) as any[]) {
    if (!aItem.tem_alocacao) continue;
    const semUnidade = Number(aItem.quantidade_contratada_sem_unidade) || 0;
    const aConferir = Number(aItem.total_contratos_a_conferir) || 0;
    if (semUnidade <= 0 && aConferir <= 0) continue;
    const numAta = aItem.numero_ata || aItem.numeroAta;
    const numItem = aItem.numero_item || aItem.numeroItem;
    const uasgItem = aItem.codigo_uasg || aItem.codigoUasg || aItem.uasg || '200331';
    const itemKey = aItem.item_key || aItem.itemKey || (numAta && numItem ? `${numAta}-${uasgItem}-${numItem}` : '');
    if (!itemKey) continue;
    const descItem = aItem.descricao_item || aItem.descricaoItem || 'Item de ARP';
    const conferir = aConferir > 0;
    const fmt = (n: number) => n.toLocaleString('pt-BR');
    items.push({
      id: `ATT-UNIDADE-${itemKey}`,
      category: 'UNIDADE_PENDENTE',
      severity: conferir ? 'URGENTE' : 'ATENCAO',
      avisoChave: numAta && numItem ? chaveAvisoUnidade(numAta, uasgItem, numItem, conferir ? 'CONFERIR' : 'SEM_UNIDADE', conferir ? aConferir : semUnidade) : undefined,
      title: conferir ? 'Divisão do contratado entre unidades a conferir' : 'Contratado sem unidade interna',
      description: conferir
        ? `Ata ${numAta || 's/n'} — Item ${numItem || 's/n'}: ${aConferir} ${aConferir === 1 ? 'contrato com divisão' : 'contratos com divisão'} a conferir`
        : `Ata ${numAta || 's/n'} — Item ${numItem || 's/n'}: ${fmt(semUnidade)} un contratados ainda sem unidade interna`,
      arpKey: itemKey,
      numeroAta: numAta,
      objetoItem: descItem,
      fornecedorNome: aItem.fornecedor_razao_social || aItem.fornecedorRazaoSocial,
      // Sem prazo: a coluna Prazo mostra "—".
      targetUrl: numAta && numItem
        ? `/atas/detalhe/${encodeURIComponent(`${numAta}-${uasgItem}`)}/itens/${encodeURIComponent(String(numItem))}?aba=contratos`
        : undefined,
      badgeLabel: conferir ? `${aConferir} a conferir` : `${fmt(semUnidade)} sem unidade`
    });
  }

  // 5c. Quantitativos do item a conferir (migration 109): só nos itens com a ata assinada informada. Pendência do
  // gestor de saldo; cota própria negativa é crítica (a SENASP repassou quantidade de órgão que não abriu mão).
  for (const aItem of (arpItems || []) as any[]) {
    if (!aItem.ata_assinada_informada && !((Number(aItem.gerenciado_pela_gerenciadora) || 0) > 0) && alocadoAcimaDoLimite(aItem) <= 0) continue;
    const motivos = motivosDosQuantitativos(aItem);
    if (motivos.length === 0) continue;
    const numAta = aItem.numero_ata || aItem.numeroAta;
    const numItem = aItem.numero_item || aItem.numeroItem;
    const uasgItem = aItem.codigo_uasg || aItem.codigoUasg || aItem.uasg || '200331';
    const itemKey = aItem.item_key || aItem.itemKey || (numAta && numItem ? `${numAta}-${uasgItem}-${numItem}` : '');
    if (!itemKey) continue;
    const critico = motivos.some((m) => m.critico);
    const remanejar = motivos.some((m) => m.chave.startsWith('CTR'));
    items.push({
      id: `ATT-QUANTITATIVOS-${itemKey}`,
      category: 'QUANTITATIVOS',
      severity: critico ? 'CRITICA' : 'ATENCAO',
      avisoChave: numAta && numItem ? chaveAvisoQuantitativos(numAta, uasgItem, numItem, motivos.map((m) => m.chave).join('|')) : undefined,
      // Separa no filtro Motivo da aba Saldos o que pede remanejamento (contratado acima da cota) do resto.
      motivoDetalhe: remanejar ? MOTIVO_CONTRATADO_ACIMA_DA_COTA : MOTIVO_QUANTITATIVOS_A_CONFERIR,
      title: critico
        ? 'Cota própria da SENASP negativa'
        : remanejar ? 'Contratado acima da cota: pedir remanejamento'
        : motivos.every((m) => m.chave.startsWith('GER')) ? 'Pedir remanejamento à gerenciadora' : 'Quantitativos do item a conferir',
      description: `Ata ${numAta || 's/n'} — Item ${numItem || 's/n'}: ${motivos.map((m) => m.texto).join('; ')}`,
      arpKey: itemKey,
      numeroAta: numAta,
      objetoItem: aItem.descricao_item || aItem.descricaoItem || 'Item de ARP',
      fornecedorNome: aItem.fornecedor_razao_social || aItem.fornecedorRazaoSocial,
      targetUrl: numAta && numItem
        ? `/atas/detalhe/${encodeURIComponent(`${numAta}-${uasgItem}`)}/itens/${encodeURIComponent(String(numItem))}`
        : undefined,
      badgeLabel: motivos.length === 1 ? motivos[0].selo : `${motivos.length} pontos a conferir`
    });
  }

  // 5c'. Registrado acima do homologado (migration 142): a soma do registrado no Compras.gov.br passa do homologado do
  // item. Enquanto aberto, a parte da SENASP sai da base do saldo (a view já desconta). Pendência do gestor da ata e do
  // coordenador; o gestor de saldo só vê o aviso dentro do item.
  for (const aItem of (arpItems || []) as any[]) {
    const chave = aItem.registrado_acima_chave;
    if (!chave) continue;
    const numAta = aItem.numero_ata || aItem.numeroAta;
    const numItem = aItem.numero_item || aItem.numeroItem;
    const uasgItem = aItem.codigo_uasg || aItem.codigoUasg || aItem.uasg || '200331';
    const itemKey = aItem.item_key || aItem.itemKey || (numAta && numItem ? `${numAta}-${uasgItem}-${numItem}` : '');
    if (!itemKey) continue;
    // Ata prorrogada com termo "só o saldo" (migration 222): o termo explica o excedente; o desconto continua.
    if (params.atasComProrrogacaoSoSaldo?.has(chaveDaAtaDoTermo(numAta, uasgItem))) continue;
    // Gestor da ata decidiu manter fora do saldo (ou aceitar) (migration 223).
    if (params.registradoAcimaDecididos?.has(chave)) continue;
    items.push(itemRegistradoAcima(aItem, itemKey, numAta, uasgItem, numItem, chave));
  }

  // 5d. Qtd. da ata assinada a informar (migration 116), uma pendência por ata: só na ata da CGLIC vigente que já tem
  // item alocado com o limite provisório (outros órgãos registrados e ata assinada não informada). As demais atas sem
  // a quantidade ficam no filtro "Qtd. assinada" da Carteira › Atas. Pendência do gestor da ata e do coordenador.
  type AtaProvisoria = { numAta: string; uasg: string; alocados: any[]; comOutros: number; descricao?: string; fornecedor?: string };
  const provisoriosPorAta = new Map<string, AtaProvisoria>();
  for (const aItem of (arpItems || []) as any[]) {
    if (!limiteProvisorio(aItem)) continue;
    const numAta = aItem.numero_ata || aItem.numeroAta;
    const uasgItem = aItem.codigo_uasg || aItem.codigoUasg || aItem.uasg || '200331';
    if (!numAta) continue;
    const chave = `${numAta}-${uasgItem}`;
    const grupo: AtaProvisoria = provisoriosPorAta.get(chave) ?? { numAta, uasg: uasgItem, alocados: [], comOutros: 0 };
    grupo.comOutros += 1;
    if ((Number(aItem.total_alocado_unidades) || 0) > 0) {
      grupo.alocados.push(aItem);
      grupo.descricao ??= aItem.descricao_item || aItem.descricaoItem;
      grupo.fornecedor ??= aItem.fornecedor_razao_social || aItem.fornecedorRazaoSocial;
    }
    provisoriosPorAta.set(chave, grupo);
  }
  for (const [ataKey, g] of provisoriosPorAta) {
    if (g.alocados.length === 0) continue;
    const primeiro = [...g.alocados].sort((a, b) => Number(a.numero_item) - Number(b.numero_item))[0];
    const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
    items.push({
      id: `ATT-ATA-ASSINADA-${ataKey}`,
      category: 'ATA_ASSINADA',
      severity: 'INFO',
      avisoChave: chaveAvisoAtaAssinada(g.numAta, g.uasg, g.alocados.length),
      title: 'Informar qtd. da ata assinada',
      description: `Ata ${g.numAta}: ${plural(g.alocados.length, 'item já alocado', 'itens já alocados')} com limite provisório (registrado da SENASP); ${plural(g.comOutros, 'item', 'itens')} com outros órgãos registrados`,
      arpKey: ataKey,
      numeroAta: g.numAta,
      objetoItem: g.descricao || 'Item de ARP',
      fornecedorNome: g.fornecedor,
      targetUrl: `/atas/detalhe/${encodeURIComponent(ataKey)}/itens/${encodeURIComponent(String(primeiro.numero_item ?? primeiro.numeroItem))}?aba=quantitativos`,
      badgeLabel: 'sem ata assinada'
    });
  }

  // Reajuste dos preços registrados das atas (migrations 158 e 159): só as atas que estão no painel (escopo do perfil).
  items.push(...avisosDoReajusteDasAtas(reajustesAtas, arps, currentDate));

  // 6. Tarefas do plano de gestão das Atas — mesma regra das tarefas de contrato
  // (vencida = crítica, vence hoje ou em até 7 dias = urgente). Sem isso, o que a
  // Ata 360 mostra na aba "Ações" nunca chegava à visão global.
  for (const arp of arps) {
    const numAta = arp.numeroAtaRegistroPreco;
    const plan = numAta ? ataPlans[chaveGestaoDaArp(arp)] : undefined;
    if (!plan) continue;
    for (const macro of plan.macrotarefas) {
      for (const task of macro.tarefas) {
        if (task.status === 'CONCLUIDA' || task.status === 'NAO_APLICAVEL') continue;
        // Orientar com pedido enviado: conta pela resposta esperada (migration 210).
        const prazoTarefa = prazoEfetivo(task);
        const prazo = prazoTarefa ? parseDateBRT(prazoTarefa) : null;
        if (!prazo) continue;
        const dias = differenceInBusinessDays(prazo, currentDate);
        const nivelPrazo = classifyTarefaPrazo(dias);
        if (nivelPrazo === 'DISTANTE') continue;
        const du = (n: number) => `${n} ${n === 1 ? 'dia útil' : 'dias úteis'}`;
        if (dias < 0 && aguardandoResposta(task)) {
          // Pedido enviado e resposta vencida: "Cobrar resposta" (migration 225).
          items.push({
            id: `ATT-ATA-TASK-${task.id}`,
            category: 'COBRAR_RESPOSTA',
            severity: Math.abs(dias) >= COBRAR_CRITICO_DIAS ? 'CRITICA' : 'URGENTE',
            title: task.nome,
            description: `ARP ${numAta} — ${textoCobrarResposta(task, Math.abs(dias))}`,
            arpKey: `${numAta}-${arp.codigoUnidadeGerenciadora}`,
            numeroAta: numAta,
            numeroContrato: `ARP ${numAta}`,
            taskId: task.id,
            diasRelevantes: dias,
            dataAlvo: prazoTarefa,
            badgeLabel: `Cobrar (${Math.abs(dias)} d.u.)`
          });
          continue;
        }
        items.push({
          id: `ATT-ATA-TASK-${task.id}`,
          category: nivelPrazo === 'VENCIDA' ? 'TAREFA_ATRASADA' : 'TAREFA_PROXIMA',
          severity: nivelPrazo === 'VENCIDA' ? 'CRITICA' : nivelPrazo === 'URGENTE' ? 'URGENTE' : 'ATENCAO',
          title: task.nome,
          description: `ARP ${numAta} — ${macro.nome}${dias < 0 ? ` — Vencida há ${du(Math.abs(dias))}` : dias === 0 ? ' — Vence hoje!' : ` — Vence em ${du(dias)}`}`,
          arpKey: `${numAta}-${arp.codigoUnidadeGerenciadora}`,
          numeroAta: numAta,
          numeroContrato: `ARP ${numAta}`,
          taskId: task.id,
          diasRelevantes: dias,
          dataAlvo: prazoTarefa,
          badgeLabel: dias < 0 ? `Vencida (${dias} d.u.)` : dias === 0 ? 'Vence Hoje' : du(dias)
        });
      }
    }
  }

  // Deduplicação determinística rigorosa
  const deduplicatedItems: import('../types/managementDashboard').DashboardAttentionItem[] = [];
  const resolvidos: import('../types/managementDashboard').DashboardAttentionItem[] = [];
  const seenAttentionIds = new Set<string>();
  for (const it of items) {
    if (!seenAttentionIds.has(it.id)) {
      seenAttentionIds.add(it.id);
      (it.avisoChave && avisosResolvidos.has(it.avisoChave) ? resolvidos : deduplicatedItems).push(it);
    }
  }

  // Ordenação determinística: Severidade (CRITICA=1, URGENTE=2, ATENCAO=3, INFO=4) -> diasRelevantes asc -> id asc
  const severityRank: Record<string, number> = {
    CRITICA: 1,
    URGENTE: 2,
    ATENCAO: 3,
    INFO: 4
  };

  deduplicatedItems.sort((a, b) => {
    const rankA = severityRank[a.severity] || 99;
    const rankB = severityRank[b.severity] || 99;
    if (rankA !== rankB) return rankA - rankB;

    const daysA = a.diasRelevantes ?? 9999;
    const daysB = b.diasRelevantes ?? 9999;
    if (daysA !== daysB) return daysA - daysB;

    return a.id.localeCompare(b.id);
  });

  let criticalCount = 0;
  for (const item of deduplicatedItems) {
    if (item.severity === 'CRITICA' || item.severity === 'URGENTE') {
      criticalCount++;
    }
  }

  const totalAlertasAtivos = deduplicatedItems.length;

  return {
    totalAlertasAtivos,
    criticalCount,
    overdueTasksCount,
    upcomingTasksCount,
    paymentAlertsCount,
    reajusteAlertsCount,
    atasCriticasCount,
    radarsReajuste: radarsReajuste.filter(Boolean) as any[],
    radarsUrgentesCount,
    pagamentosCriticosCount,
    tarefasVencidasCount,
    prazosKpis,
    items: deduplicatedItems,
    resolvidos
  };
}

/**
 * 4. Cálculo puro da Execução Financeira Oficial (Empenhos, Liquidações, Pagamentos, RP)
 */
export function calculateFinancialSummary(
  empenhos: Array<{
    empenho_key?: string;
    numero_empenho?: string;
    ano_empenho?: number | string;
    numero_contrato?: string;
    fornecedor_nome?: string;
    fornecedor_razao_social?: string;
    valor_empenhado?: number;
    valor_liquidado?: number;
    valor_pago?: number;
    valor_rpinscrito?: number;
    valor_rp_pago?: number;
    valor_rpp_inscrito?: number;
    valor_rpp_pago?: number;
    valor_rpnp_inscrito?: number;
    valor_rpnp_pago?: number;
  }> = []
): ManagementDashboardFinancialSummary {
  let totalEmpenhado = 0;
  let totalLiquidado = 0;
  let totalPago = 0;
  let totalRpInscrito = 0;
  let totalRpPago = 0;
  let rppInscrito = 0;
  let rppPago = 0;
  let rpnpInscrito = 0;
  let rpnpPago = 0;

  const empenhoDetails: import('../types/managementDashboard').ManagementDashboardEmpenhoDetail[] = [];
  const seenKeys = new Set<string>();

  for (let idx = 0; idx < empenhos.length; idx++) {
    const emp = empenhos[idx];
    const empAny = emp as any;
    const empNum = empAny.numero_oficial || empAny.numero_empenho || empAny.numero || empAny.id || '';
    const anoNum = typeof empAny.ano_exercicio === 'number'
      ? empAny.ano_exercicio
      : (typeof empAny.ano_empenho === 'number'
          ? empAny.ano_empenho
          : parseInt(String(empAny.ano_empenho || empAny.ano_exercicio || '0'), 10) || undefined);
    const empKey = empAny.canonical_key || empAny.empenho_key || (empNum ? `${empNum}-${anoNum || ''}` : (empAny.id || `anon_${idx}`));

    if (!seenKeys.has(empKey)) {
      seenKeys.add(empKey);

      const vEmp = Number(emp.valor_empenhado || 0);
      const vLiq = Number(emp.valor_liquidado || 0);
      const vPag = Number(emp.valor_pago || 0);
      const vRpIns = Number(emp.valor_rpinscrito || 0);
      const vRpPag = Number(emp.valor_rp_pago || 0);

      totalEmpenhado += vEmp;
      totalLiquidado += vLiq;
      totalPago += vPag;
      totalRpInscrito += vRpIns;
      totalRpPago += vRpPag;

      rppInscrito += Number(emp.valor_rpp_inscrito || 0);
      rppPago += Number(emp.valor_rpp_pago || 0);
      rpnpInscrito += Number(emp.valor_rpnp_inscrito || 0);
      rpnpPago += Number(emp.valor_rpnp_pago || 0);
      const saldoALiq = Math.max(0, vEmp - vLiq);
      const saldoAPag = Math.max(0, vLiq - vPag);
      const saldoNaoExec = Math.max(0, vEmp - vPag);
      const percExec = vEmp > 0 ? Number(((vPag / vEmp) * 100).toFixed(2)) : 0;

      const contNum = empAny.numero_contrato || empAny.contract_key || (empAny.contract_keys && empAny.contract_keys.length > 0 ? empAny.contract_keys[0] : undefined);
      const fornNome = empAny.credor_nome || empAny.fornecedor_nome || empAny.fornecedor_razao_social || empAny.credor;

      empenhoDetails.push({
        empenhoKey: empKey,
        numeroEmpenho: empNum,
        ano: anoNum,
        contratoNumero: contNum,
        fornecedorNome: fornNome,
        valorEmpenhado: Number(vEmp.toFixed(2)),
        valorLiquidado: Number(vLiq.toFixed(2)),
        valorPago: Number(vPag.toFixed(2)),
        saldoALiquidar: Number(saldoALiq.toFixed(2)),
        saldoAPagar: Number(saldoAPag.toFixed(2)),
        saldoNaoExecutado: Number(saldoNaoExec.toFixed(2)),
        percentualExecutado: percExec
      });
    }
  }

  const balances = calculateFinancialBalances(
    totalEmpenhado,
    totalLiquidado,
    totalPago,
    totalRpInscrito,
    totalRpPago
  );

  empenhoDetails.sort((a, b) => b.valorEmpenhado - a.valorEmpenhado);

  const taxaPagamentoSobreEmpenhadoPercentual = totalEmpenhado > 0
    ? Number(((totalPago / totalEmpenhado) * 100).toFixed(2))
    : 0;

  return {
    totalEmpenhado: Number(totalEmpenhado.toFixed(2)),
    totalLiquidado: Number(totalLiquidado.toFixed(2)),
    totalPago: Number(totalPago.toFixed(2)),
    saldoALiquidar: Number(balances.saldoALiquidar.toFixed(2)),
    saldoAPagar: Number(balances.saldoAPagar.toFixed(2)),
    saldoNaoExecutado: Number(balances.saldoNaoExecutado.toFixed(2)),
    totalRpInscrito: Number(totalRpInscrito.toFixed(2)),
    totalRpPago: Number(totalRpPago.toFixed(2)),
    saldoRpPendente: Number(balances.saldoRpPendente.toFixed(2)),
    rppInscrito: Number(rppInscrito.toFixed(2)),
    rppPago: Number(rppPago.toFixed(2)),
    rpnpInscrito: Number(rpnpInscrito.toFixed(2)),
    rpnpPago: Number(rpnpPago.toFixed(2)),
    taxaLiquidacaoPercentual: balances.taxaLiquidacaoPercentual,
    taxaPagamentoPercentual: balances.taxaPagamentoPercentual,
    taxaPagamentoSobreEmpenhadoPercentual,
    topEmpenhos: empenhoDetails,
    burnRateMensalDisponivel: false // Marcado como GAP futuro para Fase 8-F
  };
}

export function calculateArpSummary(
  arps: ArpRecord[] = [],
  itemsSaldo: Array<{
    item_key?: string;
    numero_ata?: string;
    codigo_uasg?: string;
    numero_item?: number | string;
    descricao_item?: string;
    fornecedor_razao_social?: string;
    quantidade_homologada?: number;
    quantidade_senasp?: number | null;
    quantidade_base_senasp?: number | null;
    quantidade_consumida?: number;
    saldo_disponivel?: number;
    percentual_consumido?: number;
    total_empenhos_vinculados?: number;
    contract_key?: string;
  }> = []
): ManagementDashboardArpSummary {
  const totalAtas = arps.length;
  const totalItens = itemsSaldo.length;

  let quantidadeHomologadaTotal = 0;
  let quantidadeEmpenhadaTotal = 0;

  const itemSummaries: ManagementDashboardArpItemSummary[] = itemsSaldo.map((item, idx) => {
    const qtdHomologada = quantidadeBaseSenasp(item);
    const qtdConsumida = Number(item.quantidade_consumida || 0);
    const saldo = Number(typeof item.saldo_disponivel === 'number' ? item.saldo_disponivel : (qtdHomologada - qtdConsumida));
    const percentual = Number(
      typeof item.percentual_consumido === 'number'
        ? item.percentual_consumido
        : (qtdHomologada > 0 ? (qtdConsumida / qtdHomologada) * 100 : 0)
    );

    quantidadeHomologadaTotal += qtdHomologada;
    quantidadeEmpenhadaTotal += qtdConsumida;

    // Classificação canônica única (Fase 10-A.2) — balanceService.classifyArpItemSaldo.
    const saldoClass = classifyArpItemSaldo(percentual);
    const roundedPercentual = saldoClass.percentualConsumido;
    const isCritico = saldoClass.isCritico;
    const isProximoLimite = saldoClass.isProximoLimite;

    return {
      itemKey: item.item_key || `ITEM-${idx + 1}`,
      numeroAta: item.numero_ata || 'N/D',
      codigoUasg: item.codigo_uasg,
      numeroItem: item.numero_item || idx + 1,
      descricaoItem: item.descricao_item,
      fornecedorNome: item.fornecedor_razao_social,
      quantidadeHomologada: qtdHomologada,
      quantidadeConsumida: qtdConsumida,
      saldoDisponivel: saldo,
      percentualConsumido: roundedPercentual,
      isCritico,
      isProximoLimite,
      totalEmpenhosVinculados: item.total_empenhos_vinculados,
      contractKey: item.contract_key
    };
  });

  const itensCriticosCount = itemSummaries.filter((i) => i.isCritico).length;
  const itensProximosLimiteCount = itemSummaries.filter((i) => i.isProximoLimite).length;

  const saldoFisicoTotal = quantidadeHomologadaTotal - quantidadeEmpenhadaTotal;
  const percentualConsumoGlobal = quantidadeHomologadaTotal > 0
    ? Number(((quantidadeEmpenhadaTotal / quantidadeHomologadaTotal) * 100).toFixed(2))
    : 0;

  // Ordenação determinística:
  // 1. Maior percentual de consumo desc
  // 2. Menor saldo físico asc
  // 3. Identificação do item asc
  const sortedItems = [...itemSummaries].sort((a, b) => {
    if (b.percentualConsumido !== a.percentualConsumido) {
      return b.percentualConsumido - a.percentualConsumido;
    }
    if (a.saldoDisponivel !== b.saldoDisponivel) {
      return a.saldoDisponivel - b.saldoDisponivel;
    }
    return a.itemKey.localeCompare(b.itemKey);
  });

  const topItensConsumidos = sortedItems.slice(0, 10);
  const itensCriticosDetalhe = sortedItems.filter((i) => i.isCritico || i.isProximoLimite);

  return {
    totalAtas,
    totalItens,
    itensCriticosCount,
    itensProximosLimiteCount,
    quantidadeHomologadaTotal,
    quantidadeEmpenhadaTotal,
    saldoFisicoTotal,
    percentualConsumoGlobal,
    topItensConsumidos,
    itensCriticosDetalhe: itensCriticosDetalhe.length > 0 ? itensCriticosDetalhe : topItensConsumidos
  };
}

/** Processo na CGOFI além da data de cobrança, sem ordem bancária: a CGLIC deve cobrar. */
function precisaCobrarCgofi(cycle: PaymentFollowUpCycle): boolean {
  return cycle.alerts?.some((a) => a.tipo === 'CGOFI_SEM_RESPOSTA') ?? false;
}

/**
 * 6. Cálculo puro do Acompanhamento de Faturamento e Pagamentos
 */
export function calculatePaymentsSummary(
  cycles: PaymentFollowUpCycle[] = []
): ManagementDashboardPaymentsSummary {
  const totalCiclos = cycles.length;
  let ciclosAbertosCount = 0;
  let ciclosConcluidosCount = 0;
  let ciclosCriticosCount = 0;
  let ciclosAtrasoCgofiCount = 0;
  let faturasVencidasCount = 0;
  let faturasVenceHojeCount = 0;
  let faturasProximasVencimentoCount = 0;
  let envioCgofiAtrasadoCount = 0;
  let documentacaoPendenteCount = 0;
  let margemEnvioEstreitaCount = 0;

  const distribuicaoPorEstado: Record<string, number> = {
    RECEBIDO: 0,
    COM_PENDENCIA: 0,
    CONFERIDO: 0,
    ENVIADO_CGOFI: 0,
    DEVOLVIDO: 0,
    PAGO: 0,
    CANCELADO: 0
  };

  let totalDiasCgofi = 0;
  let countCgofi = 0;

  for (const cycle of cycles) {
    const status = cycle.status || 'RECEBIDO';
    distribuicaoPorEstado[status] = (distribuicaoPorEstado[status] || 0) + 1;

    const isFinalizado = status === 'PAGO' || status === 'CANCELADO';
    // Enquanto o ciclo está com a CGLIC (conferir ou enviar); depois do envio o processo é da CGOFI.
    const comACglic = status === 'RECEBIDO' || status === 'COM_PENDENCIA' || status === 'CONFERIDO' || status === 'DEVOLVIDO';

    if (isFinalizado) {
      ciclosConcluidosCount++;
    } else {
      ciclosAbertosCount++;
    }

    if (status === 'COM_PENDENCIA') {
      documentacaoPendenteCount++;
    }

    const isVencida = cycle.prazos?.statusPrazo === 'VENCIDO' || cycle.prazos?.isVencida;
    const diasUteisAteVencimento = cycle.prazos?.diasUteisAteVencimento;

    if (!isFinalizado) {
      if (isVencida) {
        faturasVencidasCount++;
      } else if (diasUteisAteVencimento === 0) {
        faturasVenceHojeCount++;
      } else if (diasUteisAteVencimento !== undefined && diasUteisAteVencimento > 0 && diasUteisAteVencimento <= PAGAMENTO_RULES.criticoAteDiasUteis) {
        faturasProximasVencimentoCount++;
      }

      if (cycle.prazos?.statusPrazo === 'CRITICO' || isVencida) {
        ciclosCriticosCount++;
      }

      if (precisaCobrarCgofi(cycle)) {
        ciclosAtrasoCgofiCount++;
      }

      // Etapa da CGLIC (conferir ou enviar) fora do prazo, ou fatura já vencida sem ter ido à CGOFI
      if (comACglic && (cycle.etapaAtual?.atrasado || isVencida)) {
        envioCgofiAtrasadoCount++;
      }

      // Ainda na CGLIC e a fatura vence em até 2 dias úteis
      if (comACglic && !isVencida && diasUteisAteVencimento !== undefined && diasUteisAteVencimento >= 0 && diasUteisAteVencimento <= 2) {
        margemEnvioEstreitaCount++;
      }
    }

    // Cálculo do tempo médio CGOFI para ciclos com envio e OB/conclusão
    if (cycle.input?.dataEnvioCgofi && (cycle.input?.dataOrdemBancaria || cycle.concluidoEm)) {
      const diasResposta = cycle.prazos?.diasSemRespostaCgofi;
      if (typeof diasResposta === 'number' && diasResposta >= 0) {
        totalDiasCgofi += diasResposta;
        countCgofi++;
      }
    }
  }

  const tempoMedioCgofiDisponivel = countCgofi > 0;
  const tempoMedioCgofiDias = tempoMedioCgofiDisponivel
    ? Number((totalDiasCgofi / countCgofi).toFixed(1))
    : undefined;

  const ciclosRecentes = [...cycles]
    .sort((a, b) => (b.atualizadoEm || '').localeCompare(a.atualizadoEm || ''))
    .slice(0, 5);

  const severityRank: Record<string, number> = {
    VENCIDO: 1,
    CRITICO: 2,
    ATENCAO: 3,
    NORMAL: 4
  };

  const openCycles = cycles.filter(
    (c) => c.status !== 'PAGO' && c.status !== 'CANCELADO'
  );

  const ciclosAbertosDetalhe = [...openCycles].sort((a, b) => {
    const rankA = severityRank[a.prazos?.statusPrazo || 'NORMAL'] || 99;
    const rankB = severityRank[b.prazos?.statusPrazo || 'NORMAL'] || 99;
    if (rankA !== rankB) return rankA - rankB;

    const daysA = a.prazos?.diasUteisAteVencimento ?? 9999;
    const daysB = b.prazos?.diasUteisAteVencimento ?? 9999;
    if (daysA !== daysB) return daysA - daysB;

    const cgofiA = a.prazos?.diasSemRespostaCgofi ?? 0;
    const cgofiB = b.prazos?.diasSemRespostaCgofi ?? 0;
    if (cgofiA !== cgofiB) return cgofiB - cgofiA;

    return (a.cycleKey || '').localeCompare(b.cycleKey || '');
  });

  return {
    totalCiclos,
    ciclosAbertosCount,
    ciclosConcluidosCount,
    ciclosCriticosCount,
    ciclosAtrasoCgofiCount,
    faturasVencidasCount,
    faturasVenceHojeCount,
    faturasProximasVencimentoCount,
    envioCgofiAtrasadoCount,
    documentacaoPendenteCount,
    margemEnvioEstreitaCount,
    distribuicaoPorEstado,
    ciclosRecentes,
    ciclosAbertosDetalhe,
    tempoMedioCgofiDisponivel,
    tempoMedioCgofiDias
  };
}

/**
 * Constrói o Read Model unificado determinístico
 */
export function buildManagementDashboardReadModel(params: {
  uasg?: string;
  contracts?: ContractDashboardRecord[];
  arps?: ArpRecord[];
  managers?: Record<string, ContractManager>;
  plans?: Record<string, ContractTaskPlan>;
  ataPlans?: Record<string, AtaTaskPlan>;
  avisosResolvidos?: ReadonlySet<string>;
  eventsMap?: Record<string, ContractEvent[]>;
  empenhos?: Array<any>;
  itemsSaldo?: Array<any>;
  paymentCycles?: PaymentFollowUpCycle[];
  fornecedoresPncp?: RegistroFornecedorPncp[];
  prazosAta?: PrazoDaAta[];
  vinculosAConferir?: VinculoAConferir[];
  ausentesDaFonte?: AusenteDaFonte[];
  empenhadoAcima?: EmpenhadoAcima[];
  reajustesAtas?: ResumoReajusteAta[];
  atasComProrrogacaoSoSaldo?: ReadonlySet<string>;
  registradoAcimaDecididos?: ReadonlySet<string>;
  /** Contratos com escopo cumprido confirmado (migration 314). */
  contratosExecutados?: ReadonlySet<string>;
  /** Pergunta "Vai prorrogar?" das atas (migration 357). */
  prorrogacaoDasAtas?: ReadonlyMap<string, ProrrogacaoDaAta>;
  syncInfo?: SyncMetadata;
  currentDate?: Date;
  filters?: ManagementDashboardFilters;
}): ManagementDashboardReadModel {
  const uasg = params.filters?.uasg || params.uasg || '200331';
  const currentDate = params.currentDate || new Date();
  const dataCalculo = currentDate.toISOString();

  // 1. Extração dos Filtros Disponíveis (a partir da base total não-filtrada para a UASG)
  const rawContracts = params.contracts || [];
  const rawArps = params.arps || [];
  const rawItemsSaldo = params.itemsSaldo || [];
  const rawEmpenhos = params.empenhos || [];
  const rawPaymentCycles = params.paymentCycles || [];
  const rawEventsMap = params.eventsMap || {};
  const rawManagers = params.managers || {};
  const rawPlans = params.plans || {};
  const rawAtaPlans = params.ataPlans || {};

  const availableContracts: ManagementDashboardFilterOption[] = rawContracts.map((c) => {
    const key = c.id || `${c.numero || ''}${c.ano ? `/${c.ano}` : ''}`;
    const num = c.numero ? `${c.numero}${c.ano ? `/${c.ano}` : ''}` : key;
    return {
      key,
      label: `Contrato ${num}`,
      sublabel: c.fornecedorNome || c.objeto
    };
  });

  // Filtro "Ata" pela chave de gestão: atas de outros órgãos repetem números de atas da CGLIC (migration 106).
  const seenAtas = new Set<string>();
  const availableAtas: ManagementDashboardFilterOption[] = [];
  for (const a of rawArps) {
    const num = a.numeroAtaRegistroPreco || (a as any).numeroAta || (a as any).numero || (a as any).id;
    const chave = num ? chaveGestaoAta(num, a.codigoUnidadeGerenciadora) : '';
    if (chave && !seenAtas.has(chave)) {
      seenAtas.add(chave);
      availableAtas.push({
        key: chave,
        label: `Ata ${rotuloChaveGestao(chave)}`,
        sublabel: a.objeto
      });
    }
  }
  for (const item of rawItemsSaldo) {
    const chave = chaveDoSaldo(item);
    if (chave && !seenAtas.has(chave)) {
      seenAtas.add(chave);
      availableAtas.push({
        key: chave,
        label: `Ata ${rotuloChaveGestao(chave)}`,
        sublabel: item.descricao_item
      });
    }
  }

  // 2. Aplicação Determinística dos Filtros
  const f = params.filters || {};
  let filteredContracts = rawContracts;
  let filteredArps = rawArps;
  let filteredItemsSaldo = rawItemsSaldo;
  // v_empenhos_resumo é global (não filtra por UASG) e o Início soma os read models
  // das duas UASGs: sem este recorte, cada empenho entrava uma vez por UASG (valor em dobro).
  // Fica o que a UASG emitiu OU o que está ligado a um contrato/ata dela; sem
  // `uasg_emitente` informado (dado legado), mantém — nunca descarta o que não sabe classificar.
  const uasgContractKeys = new Set(
    rawContracts.flatMap((c) => [c.id, c.numero, `${c.numero}/${c.ano}`]).filter(Boolean)
  );
  const uasgAtaNumbers = new Set(rawArps.map((a) => a.numeroAtaRegistroPreco));
  let filteredEmpenhos = rawEmpenhos.filter((emp) => {
    const emitente = String(emp.uasg_emitente ?? '').trim();
    if (!emitente || emitente === uasg) return true;
    const contractKeysList: string[] = Array.isArray(emp.contract_keys) ? emp.contract_keys : emp.contract_key ? [emp.contract_key] : [];
    const empContrato = emp.numero_contrato || emp.contrato_id || emp.contratoNumero;
    return (
      contractKeysList.some((k) => uasgContractKeys.has(k)) ||
      Boolean(empContrato && uasgContractKeys.has(empContrato)) ||
      Boolean((emp.numero_ata || emp.arp_id) && uasgAtaNumbers.has(emp.numero_ata || emp.arp_id))
    );
  });
  let filteredPaymentCycles = rawPaymentCycles;
  let filteredEventsMap = rawEventsMap;
  let filteredManagers = rawManagers;
  let filteredPlans = rawPlans;

  // Escopo ASSIGNED do perfil "gestor": recorta a base inteira (contratos,
  // empenhos, ciclos de pagamento, itens de ARP vinculados, planos e eventos)
  // para as chaves atribuídas ao usuário logado ANTES de qualquer outro
  // filtro — assim os blocos agregados abaixo (executive/financial/arp/
  // payments/attention) já nascem recortados, e não só a lista de exibição.
  // Mesmo princípio já aplicado à listagem crua em ContractsRoute.tsx.
  //
  // `assignedAtaKeys` (Atas atribuídas via ata_managers, já incluindo as Atas
  // dos contratos atribuídos diretamente — useAssignedManagementScope) recorta
  // os itens físicos de ARP pela Ata INTEIRA, não só pelos itens ligados ao
  // contrato do gestor — sem isso, um gestor só via a fatia da Ata que casava
  // com o seu contrato, nunca os demais itens da mesma Ata.
  //
  // Checagem por `!== undefined` (não por `.length > 0`): um gestor sem NENHUM
  // contrato/Ata atribuído ainda precisa ver a base zerada, nunca a base
  // inteira sem recorte — só `undefined` (perfil sem escopo, ex. admin/leitor)
  // pula o bloco.
  if (f.assignedContractKeys !== undefined || f.assignedAtaKeys !== undefined) {
    const assignedSet = new Set(f.assignedContractKeys || []);
    const assignedAtaSet = new Set(f.assignedAtaKeys || []);

    filteredContracts = filteredContracts.filter((c) => assignedSet.has(c.id));

    const scopedContractKeys = new Set(
      filteredContracts.flatMap((c) => [c.id, c.numero, `${c.numero}/${c.ano}`]).filter(Boolean)
    );

    filteredEmpenhos = filteredEmpenhos.filter((emp) => {
      const empContrato = emp.numero_contrato || emp.contrato_id || emp.contratoNumero || emp.contract_key;
      const contractKeysList: string[] = Array.isArray(emp.contract_keys)
        ? emp.contract_keys
        : emp.contract_key ? [emp.contract_key] : [];
      return (
        (empContrato && scopedContractKeys.has(empContrato)) ||
        contractKeysList.some((k: string) => scopedContractKeys.has(k))
      );
    });

    filteredPaymentCycles = filteredPaymentCycles.filter((cycle) => scopedContractKeys.has(cycle.contractKey));

    filteredItemsSaldo = filteredItemsSaldo.filter((item) => {
      const itemContract = item.contract_key || item.contractKey;
      const itemAta = chaveDoSaldo(item);
      return Boolean(
        (itemContract && scopedContractKeys.has(itemContract)) ||
        (itemAta && assignedAtaSet.has(itemAta))
      );
    });

    filteredArps = filteredArps.filter((arp) => assignedAtaSet.has(chaveGestaoDaArp(arp)));

    filteredManagers = Object.fromEntries(
      Object.entries(filteredManagers).filter(([k]) => scopedContractKeys.has(k))
    );
    filteredPlans = Object.fromEntries(
      Object.entries(filteredPlans).filter(([k]) => scopedContractKeys.has(k))
    );
    filteredEventsMap = Object.fromEntries(
      Object.entries(filteredEventsMap).filter(([k]) => scopedContractKeys.has(k))
    );
  }

  if (f.contractKey) {
    filteredContracts = filteredContracts.filter((c) => {
      const key = c.id || `${c.numero || ''}${c.ano ? `/${c.ano}` : ''}`;
      const num = c.numero ? `${c.numero}${c.ano ? `/${c.ano}` : ''}` : '';
      return key === f.contractKey || num === f.contractKey || c.id === f.contractKey || c.numero === f.contractKey;
    });

    const activeContractKeys = new Set(
      filteredContracts.flatMap((c) => [c.id, c.numero, `${c.numero}/${c.ano}`]).filter(Boolean)
    );

    // Empenhos vinculados ao contrato
    filteredEmpenhos = filteredEmpenhos.filter((emp) => {
      const empContrato = emp.numero_contrato || emp.contrato_id || emp.contratoNumero || emp.contract_key;
      const contractKeysList: string[] = Array.isArray(emp.contract_keys)
        ? emp.contract_keys
        : emp.contract_key ? [emp.contract_key] : [];
      return (
        (empContrato && (activeContractKeys.has(empContrato) || empContrato === f.contractKey)) ||
        contractKeysList.some((k: string) => activeContractKeys.has(k) || k === f.contractKey)
      );
    });

    // Ciclos de pagamento vinculados ao contrato
    filteredPaymentCycles = filteredPaymentCycles.filter((cycle) => {
      return cycle.contractKey === f.contractKey || activeContractKeys.has(cycle.contractKey);
    });

    // Itens de ARP vinculados ao contrato
    filteredItemsSaldo = filteredItemsSaldo.filter((item) => {
      const itemContract = item.contract_key || item.contractKey;
      return itemContract && (itemContract === f.contractKey || activeContractKeys.has(itemContract));
    });

    // Planos, gestores e eventos
    filteredManagers = Object.fromEntries(
      Object.entries(rawManagers).filter(([k]) => k === f.contractKey || activeContractKeys.has(k))
    );
    filteredPlans = Object.fromEntries(
      Object.entries(rawPlans).filter(([k]) => k === f.contractKey || activeContractKeys.has(k))
    );
    filteredEventsMap = Object.fromEntries(
      Object.entries(rawEventsMap).filter(([k]) => k === f.contractKey || activeContractKeys.has(k))
    );
  }

  if (f.numeroAta) {
    // f.numeroAta é a chave de gestão (filtro "Ata"): o número nas atas da CGLIC, número-UASG nas de outros órgãos.
    filteredArps = filteredArps.filter((a) => chaveGestaoAta(a.numeroAtaRegistroPreco || (a as any).numeroAta || (a as any).numero || (a as any).id, a.codigoUnidadeGerenciadora) === f.numeroAta);
    filteredItemsSaldo = filteredItemsSaldo.filter((item) => chaveDoSaldo(item) === f.numeroAta);

    // Empenhos vinculados aos itens desta Ata
    const matchingItemKeys = new Set(filteredItemsSaldo.map((i) => i.item_key || i.itemKey));
    filteredEmpenhos = filteredEmpenhos.filter((emp) => {
      const ataNum = emp.numero_ata || emp.arp_id;
      const itemKey = emp.item_key || emp.itemKey;
      return ataNum === f.numeroAta || (itemKey && matchingItemKeys.has(itemKey));
    });
  }

  if (f.statusContrato && f.statusContrato !== 'TODOS') {
    filteredContracts = filteredContracts.filter((c) => {
      const statusVig = (c.statusVigencia || (c as any).status || '').toUpperCase();
      const isAtivo = statusVig === 'VIGENTE' || statusVig.includes('VENCER') || statusVig === 'ATIVO' || !statusVig;
      const isEncerrado = statusVig === 'EXPIRADO' || statusVig === 'NÃO INFORMADO' || statusVig.includes('ENCERRAD') || statusVig.includes('RESCINDID') || statusVig === 'CONCLUIDO';

      if (f.statusContrato === 'ATIVO') return isAtivo && !isEncerrado;
      if (f.statusContrato === 'ENCERRADO') return isEncerrado;
      if (f.statusContrato === 'EM_PRORROGACAO') {
        const events = filteredEventsMap[c.id] || [];
        const hasProrrog = events.some(e => e.tipoEvento === 'PRORROGACAO') || (c as any).emProrrogacao;
        return Boolean(hasProrrog);
      }
      return true;
    });
  }

  // 3. Recalcula todos os blocos determinísticos sobre os dados filtrados
  // Só Atas vigentes entram no Início (mesma definição da Carteira de Atas): Atas vencidas,
  // canceladas ou sem data não contam no total, nem no saldo, nem nas tarefas e lembretes.
  const encerradasAtaNumbers = new Set<string>();
  filteredArps = filteredArps.filter((arp) => {
    const dias = getArpVigenciaStatus(arp.dataVigenciaFinal, currentDate)?.diasRestantes ?? null;
    const faixa = classifyPrazo(dias, Boolean(arp.isCanceladaPncp));
    const vigente = faixa !== 'EXPIRADO' && faixa !== 'SEM_DATA';
    if (!vigente) encerradasAtaNumbers.add(chaveGestaoDaArp(arp));
    return vigente;
  });
  // Pela chave de gestão: uma ata encerrada não esconde os itens de outra de mesmo número (migration 106).
  filteredItemsSaldo = filteredItemsSaldo.filter((item) => !encerradasAtaNumbers.has(chaveDoSaldo(item)));

  // Planos de Ata (chave = ata_task_plans.ata_key, a chave de gestão) só dos instrumentos que sobraram.
  const visibleAtaNumbers = new Set(filteredArps.map((a) => chaveGestaoDaArp(a)));
  const filteredAtaPlans = Object.fromEntries(
    Object.entries(rawAtaPlans).filter(([k]) => visibleAtaNumbers.has(k))
  );

  const executive = calculateExecutiveKPIs(filteredContracts, filteredEventsMap);
  const deadlines = calculateDeadlinesSummary(filteredContracts, currentDate, params.contratosExecutados);
  const attention = calculateAttentionSummary({
    contracts: filteredContracts,
    arps: filteredArps,
    managers: filteredManagers,
    plans: filteredPlans,
    ataPlans: filteredAtaPlans,
    avisosResolvidos: params.avisosResolvidos,
    eventsMap: filteredEventsMap,
    paymentCycles: filteredPaymentCycles,
    arpItems: filteredItemsSaldo,
    fornecedoresPncp: params.fornecedoresPncp,
    prazosAta: params.prazosAta,
    vinculosAConferir: params.vinculosAConferir,
    ausentesDaFonte: params.ausentesDaFonte,
    empenhadoAcima: params.empenhadoAcima,
    reajustesAtas: params.reajustesAtas,
    atasComProrrogacaoSoSaldo: params.atasComProrrogacaoSoSaldo,
    registradoAcimaDecididos: params.registradoAcimaDecididos,
    contratosExecutados: params.contratosExecutados,
    prorrogacaoDasAtas: params.prorrogacaoDasAtas,
    currentDate
  });
  const financial = calculateFinancialSummary(filteredEmpenhos);
  const arp = calculateArpSummary(filteredArps, filteredItemsSaldo);
  const payments = calculatePaymentsSummary(filteredPaymentCycles);

  return {
    uasg,
    dataCalculo,
    executive,
    deadlines,
    attention,
    financial,
    arp,
    payments,
    filtersApplied: f,
    availableFilters: {
      contracts: availableContracts,
      atas: availableAtas
    },
    syncInfo: params.syncInfo
  };
}

/**
 * Leituras do painel que a página e o menu também fazem (contratos, gestores, atas, saldo dos itens, avisos resolvidos e
 * alocações; os três últimos desde 18/11/2026, quando a Carteira de Contratos os lia duas vezes). O hook do painel
 * (useManagementDashboard) as passa lendo pelo
 * cache do React Query, com as mesmas chaves e opções das outras telas: o que já foi lido e ainda vale não é lido de
 * novo, e o que está sendo lido é aproveitado. Sem elas (chamada direta), o painel lê do banco como antes.
 */
export interface FontesDoPainelNoCache {
  contratos: (uasg: string) => Promise<ContractDashboardRecord[]>;
  gestores: (uasg: string) => Promise<Record<string, ContractManager>>;
  atas: (uasg: string) => Promise<{ arps: ArpRecord[]; syncInfo: SyncMetadata }>;
  /** Saldo dos itens com todas as colunas (a mesma leitura do saldo de uma ata). */
  saldoItens: (uasg: string) => Promise<any[]>;
  /** Avisos resolvidos (a mesma leitura das telas). */
  avisosResolvidos: () => Promise<Array<{ chave: string }>>;
  /** Alocações às unidades internas (a mesma leitura das carteiras de Itens e Alocação). */
  alocacoes: () => Promise<Array<{ itemKey: string }>>;
}

/** Rótulo da fonte "saldo dos itens" em `fontesComFalha`: o Início troca as contagens de saldo por "não carregou". */
export const ROTULO_FONTE_SALDO_ITENS = 'saldo dos itens';

/**
 * 7. Consulta assíncrona consolidada via Supabase / Serviços oficiais (Promise.all)
 */
export async function fetchManagementDashboardData(
  filtersOrUasg: string | ManagementDashboardFilters = '200331',
  currentDate?: Date,
  cache?: FontesDoPainelNoCache
): Promise<ManagementDashboardReadModel> {
  const filters: ManagementDashboardFilters = typeof filtersOrUasg === 'string'
    ? { uasg: filtersOrUasg.trim() || '200331' }
    : { ...filtersOrUasg, uasg: (filtersOrUasg.uasg || '200331').trim() };

  const cleanUasg = filters.uasg || '200331';

  // Execução paralela das fontes soberanas. Uma fonte que falha (ex.: consulta
  // estourando o tempo limite) não derruba o painel: usa a última leitura boa
  // dela, ou fica vazia, e entra em `fontesComFalha` para a tela avisar.
  const falhas: FonteComFalha[] = [];
  // A fila (no máximo 12 leituras de cada vez) e a repetição no tempo esgotado ficam no cliente do banco
  // (filaDoBanco.ts) e valem para o site inteiro.
  const ler = <T,>(nome: string, rotulo: string, buscar: () => Promise<T>, vazio: T) =>
    lerFonte(`${cleanUasg}:${nome}`, rotulo, buscar(), vazio, falhas);
  // Fontes que não dependem da UASG: o Início abre as duas UASGs ao mesmo tempo e lia cada uma em dobro.
  // Agora as duas chamadas dividem a mesma leitura; o recorte por UASG é feito depois, no read model.
  const lerSemUasg = <T,>(nome: string, rotulo: string, buscar: () => Promise<T>, vazio: T) =>
    lerFonte(`todas:${nome}`, rotulo, lerUmaVez(nome, buscar), vazio, falhas);

  // Os ciclos de pagamento dependem só dos contratos: saem assim que eles chegam, sem esperar as demais leituras
  // (medição de 04/12/2026: esperavam os empenhos e fechavam o painel ~3 s depois).
  const contratosLidos = ler('contratos', 'contratos', () => (cache ? cache.contratos(cleanUasg) : fetchContratosParaTela(cleanUasg)), [] as ContractDashboardRecord[]);
  const ciclosLidos = contratosLidos.then((lista) => ler('ciclos', 'ciclos de pagamento', () => fetchAllPaymentCyclesForDashboard(lista), [] as PaymentFollowUpCycle[]));
  const [
    contracts,
    arpsRes,
    managers,
    plans,
    ataPlans,
    avisosResolvidos,
    empenhosResumo,
    arpItemsSaldo,
    itensComAlocacao,
    fornecedoresPncp,
    prazosAta,
    vinculosAConferir,
    ausentesDaFonte,
    empenhadoAcima,
    reajustesAtas,
    atasComProrrogacaoSoSaldo,
    registradoAcimaDecididos,
    contratosExecutados,
    prorrogacaoDasAtas
  ] = await Promise.all([
    contratosLidos,
    ler('arps', 'atas (ARPs)', () => (cache ? cache.atas(cleanUasg) : fetchArpsFromDb(cleanUasg)), { arps: [], syncInfo: { isCachedInDb: false } }),
    // Rótulos iguais aos das leituras da tela (ROTULO_GESTORES_CONTRATOS, ROTULO_AVISOS_RESOLVIDOS): a faixa junta numa linha.
    ler('gestores', 'gestores dos contratos', () => (cache ? cache.gestores(cleanUasg) : fetchAllContractManagers(cleanUasg)), {} as Record<string, ContractManager>),
    ler('planos', 'planos de tarefas dos contratos', () => fetchAllContractTaskPlans(cleanUasg), {} as Record<string, ContractTaskPlan>),
    lerSemUasg('planosAtas', 'planos de gestão das atas', fetchAllAtaTaskPlans, {} as Record<string, AtaTaskPlan>),
    lerSemUasg('avisosResolvidos', 'avisos resolvidos e notas deixadas como estão', () => (cache ? cache.avisosResolvidos() : fetchAvisosResolvidos()).then((lista) => new Set(lista.map((a) => a.chave))), new Set<string>()),
    lerSemUasg('empenhos', 'empenhos', fetchEmpenhosResumoFromDb, [] as any[]),
    ler('saldoItens', ROTULO_FONTE_SALDO_ITENS, () => (cache ? cache.saldoItens(cleanUasg) : fetchArpItemSaldosFromDb(cleanUasg)), [] as any[]),
    lerSemUasg('alocacao', 'alocação interna dos itens', () => (cache ? cache.alocacoes().then((lista) => new Set(lista.map((a) => a.itemKey).filter(Boolean))) : fetchItensComAlocacao()), new Set<string>()),
    lerSemUasg('fornecedorPncp', 'atas sem fornecedor no PNCP', fetchRegistrosFornecedorPncp, [] as RegistroFornecedorPncp[]),
    lerSemUasg('prazosAta', 'prazo de entrega das atas', fetchPrazosAConfirmar, [] as PrazoDaAta[]),
    lerSemUasg('vinculos', 'vínculos a conferir', fetchVinculosAConferir, [] as VinculoAConferir[]),
    lerSemUasg('ausentes', 'notas e faturas a conferir', fetchAusentesDaFonte, [] as AusenteDaFonte[]),
    lerSemUasg('empenhadoAcima', 'empenhado acima do contratado', fetchEmpenhadoAcima, [] as EmpenhadoAcima[]),
    lerSemUasg('reajusteAtas', 'reajuste das atas', fetchResumoReajusteAtas, [] as ResumoReajusteAta[]),
    lerSemUasg('termosProrrogacao', 'termos de prorrogação das atas', fetchAtasComProrrogacaoSoSaldo, new Set<string>()),
    lerSemUasg('decisoesRegistradoAcima', 'decisões do registrado acima do homologado', () => fetchDecisoesRegistradoAcima().then((l) => new Set(l.map((d) => d.chave))), new Set<string>()),
    lerSemUasg('contratosExecutados', 'contratos com escopo cumprido', fetchContratosExecutados, new Set<string>()),
    // Sem a leitura (falha), fica undefined: os lembretes de prorrogação voltam como antes, em vez de sumirem calados.
    lerSemUasg('prorrogacaoAtas', 'pergunta de prorrogação das atas', () => fetchProrrogacaoDasAtas().then(mapaDaProrrogacao), undefined as ReadonlyMap<string, ProrrogacaoDaAta> | undefined)
  ]);
  // Marca nos saldos os itens que já têm unidade alocada (pendência de contratado sem unidade, migration 103).
  const arpItemsSaldoComAlocacao = arpItemsSaldo.map((r: any) => ({ ...r, tem_alocacao: itensComAlocacao.has(r.item_key) }));

  const paymentCycles = await ciclosLidos;

  const readModel = buildManagementDashboardReadModel({
    uasg: cleanUasg,
    contracts,
    arps: arpsRes.arps,
    managers,
    plans,
    ataPlans,
    avisosResolvidos,
    empenhos: empenhosResumo,
    itemsSaldo: arpItemsSaldoComAlocacao,
    paymentCycles,
    fornecedoresPncp,
    prazosAta,
    vinculosAConferir,
    ausentesDaFonte,
    empenhadoAcima,
    reajustesAtas,
    atasComProrrogacaoSoSaldo,
    registradoAcimaDecididos,
    contratosExecutados,
    prorrogacaoDasAtas,
    filters,
    syncInfo: arpsRes.syncInfo,
    currentDate
  });
  return falhas.length > 0 ? { ...readModel, fontesComFalha: falhas } : readModel;
}

/** Última leitura boa de cada fonte do painel (por UASG, ou `todas:` nas fontes sem UASG), guardada na memória da aba. */
const ultimaLeituraBoa = new Map<string, unknown>();

/**
 * Por quanto tempo uma leitura em andamento pode ser aproveitada por outra chamada. As duas UASGs do Início
 * pedem juntas (milissegundos de diferença); a janela curta evita que uma releitura pedida depois de uma
 * gravação (ex.: aviso resolvido) pegue a leitura antiga, que começou antes da gravação.
 */
const JANELA_LEITURA_COMPARTILHADA_MS = 1000;
const leiturasEmAndamento = new Map<string, { promessa: Promise<unknown>; inicio: number }>();

/**
 * Busca uma fonte sem UASG uma vez só para as chamadas que chegam juntas: quem chega enquanto a leitura
 * está em andamento (e começou há menos de 1 s) recebe a mesma promessa. Terminada (com dado ou falha),
 * a próxima chamada lê de novo — nada fica guardado aqui além da leitura em andamento.
 */
export function lerUmaVez<T>(nome: string, buscar: () => Promise<T>): Promise<T> {
  const agora = Date.now();
  const atual = leiturasEmAndamento.get(nome);
  if (atual && agora - atual.inicio < JANELA_LEITURA_COMPARTILHADA_MS) return atual.promessa as Promise<T>;
  let promessa: Promise<T>;
  try {
    promessa = buscar();
  } catch (err) {
    promessa = Promise.reject(err);
  }
  const entrada = { promessa, inicio: agora };
  leiturasEmAndamento.set(nome, entrada);
  const terminar = () => {
    if (leiturasEmAndamento.get(nome) === entrada) leiturasEmAndamento.delete(nome);
  };
  promessa.then(terminar, terminar);
  return promessa;
}

/**
 * Lê uma fonte do painel sem deixar a falha dela derrubar a tela. Se a leitura falhar,
 * devolve a última leitura boa (DESATUALIZADA) ou, sem ela, o vazio (NAO_CARREGOU),
 * e registra a falha para o aviso. Nunca devolve vazio calado: era o que fazia os
 * avisos "sumirem" da tela quando uma consulta estourava o tempo limite.
 */
async function lerFonte<T>(chave: string, rotulo: string, p: Promise<T>, vazio: T, falhas: FonteComFalha[]): Promise<T> {
  try {
    const valor = await p;
    ultimaLeituraBoa.set(chave, valor);
    return valor;
  } catch (err) {
    console.error(`Erro ao consultar ${rotulo} para o painel:`, err);
    const anterior = ultimaLeituraBoa.get(chave) as T | undefined;
    falhas.push({
      rotulo,
      situacao: anterior !== undefined ? 'DESATUALIZADA' : 'NAO_CARREGOU',
      mensagem: err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err)
    });
    return anterior !== undefined ? anterior : vazio;
  }
}

/**
 * Consulta consolidada dos ciclos de pagamento persistidos (contract_payment_cycles)
 * para todos os contratos do Dashboard Gerencial.
 *
 * Fase 10-A.2.1 — GAP encontrado no fechamento de pendências: a Fase 10-A.2
 * migrou a visão POR CONTRATO (useContractPaymentFollowUp) para Supabase, mas
 * esta visão CONSOLIDADA ainda lia exclusivamente de localStorage
 * (`saldoarp:payment-cycles:*`), o que deixava o Dashboard Gerencial
 * mostrando dados desatualizados/vazios em relação ao que o Contrato 360 já
 * exibia corretamente. Corrigido para usar a mesma fonte canônica.
 */
export async function fetchAllPaymentCyclesForDashboard(contracts?: ContractDashboardRecord[]): Promise<PaymentFollowUpCycle[]> {
  if (!contracts || contracts.length === 0) return [];

  const contractKeys = contracts
    .map((c) => c?.id || (c as any)?.contractKey || `${c?.numero || ''}${c?.ano ? `/${c.ano}` : ''}`)
    .filter(Boolean);

  // Falha vira erro: o painel (lerFonte) usa a última leitura boa e avisa, em vez de sumir com os ciclos.
  const rows = await fetchPaymentCyclesForContracts(contractKeys);
  return rows.map((row) => rowToPaymentFollowUpCycle(row));
}

/**
 * Colunas de v_empenhos_resumo que o Início usa: as somas de calculateFinancialSummary (valores, número, ano, credor)
 * e o recorte por UASG e por contrato de buildManagementDashboardReadModel (uasg_emitente; o contrato vem de
 * contrato_empenhos). As demais colunas da view não entram em nenhum número da tela.
 */
export const COLUNAS_EMPENHOS_PAINEL = [
  'empenho_id',
  'canonical_key',
  'numero_oficial',
  'ano_exercicio',
  'uasg_emitente',
  'valor_empenhado',
  'valor_liquidado',
  'valor_pago',
  'valor_rpinscrito',
  'credor_nome'
] as const;

/**
 * Empenhos de v_empenhos_resumo (a view não depende da UASG) com os contratos de cada um (contrato_empenhos).
 * As duas leituras vão em páginas de mil com ordem fixa pela chave única, para nenhuma linha repetir ou faltar
 * entre páginas. Falha em qualquer página vira erro: uma lista pela metade mostrava um "Empenhado" errado sem aviso.
 */
export async function fetchEmpenhosResumoFromDb(): Promise<any[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const db = supabase;
  const PAGINA = 1000;

  // As duas leituras saem juntas (antes os vínculos esperavam a última página dos empenhos).
  const lerEmpenhos = async () => {
    const lista: any[] = [];
    for (let from = 0; ; from += PAGINA) {
      const { data, error } = await db
        .from('v_empenhos_resumo')
        .select(COLUNAS_EMPENHOS_PAINEL.join(','))
        .order('empenho_id', { ascending: true })
        .range(from, from + PAGINA - 1);
      if (error) throw new Error(`Não foi possível ler os empenhos: ${error.message}`);
      lista.push(...(data ?? []));
      if (!data || data.length < PAGINA) break;
    }
    return lista;
  };
  const lerVinculos = async () => {
    const porEmpenho = new Map<string, string[]>();
    for (let from = 0; ; from += PAGINA) {
      const { data: links, error } = await db
        .from('contrato_empenhos')
        .select('empenho_id, contract_key')
        .order('id', { ascending: true })
        .range(from, from + PAGINA - 1);
      if (error) throw new Error(`Não foi possível ler os vínculos dos empenhos aos contratos: ${error.message}`);
      for (const l of links ?? []) {
        const key = String(l.empenho_id);
        const lista = porEmpenho.get(key) ?? [];
        if (l.contract_key && !lista.includes(l.contract_key)) lista.push(l.contract_key);
        porEmpenho.set(key, lista);
      }
      if (!links || links.length < PAGINA) break;
    }
    return porEmpenho;
  };
  const [allEmpenhos, linksByEmpenho] = await Promise.all([lerEmpenhos(), lerVinculos()]);
  if (allEmpenhos.length === 0) return [];

  return allEmpenhos.map((item: any) => {
    const contractKeys = linksByEmpenho.get(String(item.empenho_id || '')) || [];
    return {
      ...item,
      contract_keys: contractKeys,
      contract_key: contractKeys[0] || undefined
    };
  });
}

/** Chaves dos itens de ata com alguma unidade interna alocada (arp_allocations), em páginas de 1000. */
export async function fetchItensComAlocacao(): Promise<Set<string>> {
  const chaves = new Set<string>();
  if (!isSupabaseConfigured || !supabase) return chaves;
  const PAGINA = 1000;
  for (let from = 0; ; from += PAGINA) {
    const { data, error } = await supabase.from('arp_allocations').select('item_key').order('id', { ascending: true }).range(from, from + PAGINA - 1);
    if (error) throw error;
    for (const r of data ?? []) if (r.item_key) chaves.add(r.item_key);
    if (!data || data.length < PAGINA) break;
  }
  return chaves;
}

/**
 * Colunas de v_arp_item_saldo_detalhado que as carteiras de Atas e de Itens usam (buildCarteiraItemRows,
 * buildAtaSaldoStats, situacaoAtaAssinada, limiteProvisorio, quantidadeBaseSenasp). Pedir só estas deixa a
 * consulta da carteira bem mais leve: a view inteira chegou perto do tempo limite do banco (16/10/2026).
 */
export const COLUNAS_SALDO_CARTEIRA = [
  'numero_ata',
  'codigo_uasg',
  'numero_item',
  'papel_senasp',
  'quantidade_base_senasp',
  'quantidade_senasp',
  'quantidade_homologada',
  'quantidade_consumida',
  'percentual_consumido',
  'quantidade_contratada_sem_unidade',
  'ata_assinada_informada',
  'assinada_senasp_participante',
  'outros_orgaos_registrados'
] as const;

/**
 * Saldo por item da view v_arp_item_saldo_detalhado (todas as colunas, ou só as pedidas).
 * Falha da consulta vira erro: um vazio aqui parecia "nenhum item informado" e zerava os filtros da carteira.
 * Lê em páginas de mil (o PostgREST corta em mil sem avisar; a 200331 tinha 667 itens em 17/10/2026), na ordem de
 * item_key (um item por linha); item_ata_id desempata se dois números de item derem a mesma chave. Falha em qualquer
 * página vira erro, nunca lista pela metade.
 */
export async function fetchArpItemSaldosFromDb(uasg?: string, colunas?: readonly string[]): Promise<any[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const db = supabase;
  try {
    return await lerTodasAsPaginas<any>((de, ate) => {
      let query = db.from('v_arp_item_saldo_detalhado').select(colunas?.length ? colunas.join(',') : '*');
      if (uasg) {
        // Carteira da CGLIC inclui as atas de outros órgãos em que a SENASP participa (migration 106).
        query = query.eq(colunaDaUasgDaAta(uasg), uasg);
      }
      return query.order('item_key', { ascending: true }).order('item_ata_id', { ascending: true }).range(de, ate);
    });
  } catch (error: any) {
    console.error('Erro ao consultar v_arp_item_saldo_detalhado:', error);
    throw new Error(`Não foi possível ler o saldo dos itens: ${error?.message ?? error}`);
  }
}
