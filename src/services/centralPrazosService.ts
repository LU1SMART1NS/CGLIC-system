/**
 * Serviço Agregador da Central de Prazos e Tarefas (CGLIC — Fase 3)
 *
 * Responsável por:
 * 1. Unificar dados oficiais (Contratos.gov.br, Compras.gov.br, PNCP) com governança interna (gestores e tarefas);
 * 2. Gerar Gatilhos Operacionais em memória a partir do Motor Temporal (temporalEngineService);
 * 3. Vincular Tarefas Humanas persistidas no Supabase;
 * 4. Assegurar idempotência determinística em múltiplos ciclos (prorrogações, reajustes, vigências);
 * 5. Calcular KPIs executivos e aplicar filtros operacionais em tempo de execução.
 */

import { formatContractNumber } from '../utils/contractNumber';
import { ESTADOS_SEM_AVISO_DE_FIM, type EstadoProrrogacaoAta } from './prorrogacaoAtaService';
import { toSentenceCaseIfAllCaps } from '../utils/textCase';
import type {
  CentralPrazosItem,
  CentralPrazosKPIs,
  CentralPrazosFilterParams,
  EntidadeOrigemTipo
} from '../types/centralPrazos';
import {
  type ContractDashboardRecord,
  type ArpRecord,
  type ContractManager,
  type ContractTaskPlan,
  isInstrumentoSubstitutivo
} from '../types';
import {
  parseDateBRT,
  differenceInDays,
  differenceInBusinessDays,
  deriveTemporalStatus,
  deriveAtencaoNivel,
  calculateDeadline,
  REGRAS_OPERACIONAIS_PADRAO
} from './temporalEngineService';
import { classifyArpItemSaldo } from './balanceService';
import { SALDO_RULES, TAREFA_RULES, VIGENCIA_RULES } from '../config/alertRules';
import { aguardandoResposta, prazoEfetivo } from '../utils/modeloGestao';

/**
 * Gera chave lógica determinística e canônica de idempotência.
 * Formato: {tipoEntidade}::{idEntidade}::{eventoId}::{regraId}::{cicloRef}
 */
export function generateIdempotentItemId(params: {
  tipoEntidade: EntidadeOrigemTipo;
  idEntidade: string;
  eventoId: string;
  regraId: string;
  cicloRef: string;
}): string {
  const sanitize = (s: string) => s.replace(/\s+/g, '_').toUpperCase();
  return `${params.tipoEntidade}::${params.idEntidade}::${sanitize(params.eventoId)}::${sanitize(params.regraId)}::${sanitize(params.cicloRef)}`;
}

export interface BuildCentralPrazosOptions {
  contracts?: ContractDashboardRecord[];
  /** Contratos com escopo cumprido confirmado (migration 314): sem os gatilhos de prorrogação e término da vigência. */
  contratosExecutados?: ReadonlySet<string>;
  arps?: ArpRecord[];
  managers?: Record<string, ContractManager>;
  managersMap?: Record<string, ContractManager>;
  plans?: Record<string, ContractTaskPlan>;
  taskPlansMap?: Record<string, ContractTaskPlan>;
  arpItems?: Array<{
    item_key?: string;
    itemKey?: string;
    numero_ata?: string;
    numeroAta?: string;
    codigo_uasg?: string;
    codigoUasg?: string;
    uasg?: string;
    numero_item?: number | string;
    numeroItem?: number | string;
    descricao_item?: string;
    descricaoItem?: string;
    quantidade_homologada?: number;
    quantidade_senasp?: number | null;
    quantidade_base_senasp?: number | null;
    quantidadeHomologada?: number;
    quantidade_consumida?: number;
    quantidadeConsumida?: number;
    saldo_disponivel?: number;
    saldoDisponivel?: number;
    percentual_consumido?: number;
    percentualConsumido?: number;
    fornecedor_razao_social?: string;
    fornecedorNome?: string;
  }>;
  currentDate?: Date;
  /**
   * Situação da pergunta "Vai prorrogar?" por ata ("NÚMERO-UASG", migration 357). Quando vem, a pergunta substitui o
   * lembrete de planejamento da prorrogação (180d), que sai de todas as atas; o aviso de fim da vigência (90d) só
   * aparece quando a ata não vai ser prorrogada (já prorrogada, resposta Não, módulo dispensado, outro órgão).
   */
  prorrogacaoDasAtas?: ReadonlyMap<string, { estado: EstadoProrrogacaoAta }>;
}

/**
 * Constrói a lista agregada consolidada de itens da Central de Prazos (Gatilhos Operacionais + Tarefas Humanas).
 * Suporta chamada posicional ou via objeto de opções.
 */
export function buildCentralPrazosItems(
  contractsOrOptions: ContractDashboardRecord[] | BuildCentralPrazosOptions = [],
  arpsParam: ArpRecord[] = [],
  managersMapParam: Record<string, ContractManager> = {},
  taskPlansMapParam: Record<string, ContractTaskPlan> = {},
  currentDateParam?: Date
): CentralPrazosItem[] {
  let contracts: ContractDashboardRecord[] = [];
  let arps: ArpRecord[] = [];
  let managersMap: Record<string, ContractManager> = {};
  let taskPlansMap: Record<string, ContractTaskPlan> = {};
  let arpItems: BuildCentralPrazosOptions['arpItems'] = [];
  let currentDate: Date | undefined;
  let contratosExecutados: ReadonlySet<string> = new Set<string>();
  let prorrogacaoDasAtas: BuildCentralPrazosOptions['prorrogacaoDasAtas'];

  if (Array.isArray(contractsOrOptions)) {
    contracts = contractsOrOptions;
    arps = arpsParam;
    managersMap = managersMapParam;
    taskPlansMap = taskPlansMapParam;
    currentDate = currentDateParam;
  } else if (contractsOrOptions && typeof contractsOrOptions === 'object') {
    contracts = contractsOrOptions.contracts || [];
    arps = contractsOrOptions.arps || [];
    managersMap = contractsOrOptions.managers || contractsOrOptions.managersMap || {};
    taskPlansMap = contractsOrOptions.plans || contractsOrOptions.taskPlansMap || {};
    arpItems = contractsOrOptions.arpItems || [];
    currentDate = contractsOrOptions.currentDate;
    contratosExecutados = contractsOrOptions.contratosExecutados ?? contratosExecutados;
    prorrogacaoDasAtas = contractsOrOptions.prorrogacaoDasAtas;
  }

  const items: CentralPrazosItem[] = [];
  const processedKeys = new Set<string>();

  // 1. Processar Contratos Administrativos
  for (const contract of contracts) {
    const contractKey = contract.id;
    const manager = managersMap[contractKey];
    const plan = taskPlansMap[contractKey];
    const gestorNome = manager?.gestorNome || undefined;
    const numDisplay = `Contrato ${formatContractNumber(contract)}`;

    // A) Tarefas Humanas Persistidas (do plano aplicado ao contrato)
    if (plan && plan.macrotarefas) {
      for (const macro of plan.macrotarefas) {
        for (const task of macro.tarefas) {
          // Orientar com pedido enviado: conta pela resposta esperada (migration 210).
          const prazoTarefa = prazoEfetivo(task);
          if (!prazoTarefa) continue; // Tarefas sem prazo definido não entram como itens de agenda temporal direta

          const targetDate = parseDateBRT(prazoTarefa);
          if (!targetDate) continue;

          const isConcluido = task.status === 'CONCLUIDA' || task.status === 'NAO_APLICAVEL';
          // Prazo de tarefa em dias úteis; gatilhos de vigência abaixo seguem em dias corridos.
          const diasRestantes = differenceInBusinessDays(targetDate, currentDate);
          const estadoTemporal = deriveTemporalStatus(diasRestantes, isConcluido);
          const nivelAtencao = isConcluido ? 'NORMAL' : deriveAtencaoNivel(diasRestantes, estadoTemporal);

          const taskItemId = generateIdempotentItemId({
            tipoEntidade: 'CONTRATO',
            idEntidade: contractKey,
            eventoId: 'TAREFA_PLANO',
            regraId: `TASK_${task.id}`,
            cicloRef: prazoTarefa.replace(/\D/g, '')
          });

          if (!processedKeys.has(taskItemId)) {
            processedKeys.add(taskItemId);
            items.push({
              id: taskItemId,
              tipoItem: 'TAREFA_HUMANA',
              entidadeOrigem: 'CONTRATO',
              contractKey,
              identificadorFormatado: numDisplay,
              uasg: contract.uasg,
              objetoResumido: toSentenceCaseIfAllCaps(contract.objeto),
              fornecedorNome: contract.fornecedorNome,
              fornecedorCnpj: contract.fornecedorCnpjCpf,
              processoNumero: contract.processo,

              marcoEvento: macro.nome || 'Gestão Contratual',
              dataBase: task.criadoEm ? task.criadoEm.split('T')[0] : (contract.dataAssinatura || prazoTarefa),
              fonteDataBase: 'SaldoARP (Plano de Trabalho)',
              regraNome: 'Deadline Operacional de Tarefa',
              regraTipo: 'INTERNA',
              dataAlvo: prazoTarefa,
              diasRestantes,
              estadoTemporal,
              nivelAtencao,

              responsavelNome: task.responsavelNome || gestorNome || 'Não atribuído',
              isGestorContrato: !task.responsavelNome && !!gestorNome,
              acaoDescricao: task.nome,

              tarefaId: task.id,
              tarefaStatus: task.status,
              observacoes: task.observacao,
              aguardandoResposta: aguardandoResposta(task) || undefined,
              pedidoEnviadoEm: task.pedidoEnviadoEm,
              pedidoSei: task.pedidoSei,

              explicabilidade: {
                dataBase: task.criadoEm ? task.criadoEm.split('T')[0] : (contract.dataAssinatura || prazoTarefa),
                fonteDataBase: 'SaldoARP (Plano de Trabalho)',
                regraNome: 'Deadline Operacional de Tarefa',
                regraTipo: 'INTERNA',
                unidadeContagem: 'DIAS_UTEIS',
                offsetDias: 0,
                dataCalculada: prazoTarefa,
                diasRestantes,
                statusTemporal: estadoTemporal,
                nivelAtencao,
                descricaoRegra: `Tarefa operacional "${task.nome}" com deadline estipulado em ${prazoTarefa}.`
              }
            });
          }
        }
      }
    }

    // B) Gatilhos Operacionais em Memória sobre Vigência Oficial (Prorrogação/Término)
    // Escopo cumprido confirmado pelo gestor (migration 314): não há o que prorrogar.
    if (contract.dataVigenciaFim && !contratosExecutados.has(contractKey)) {
      const cicloVigencia = contract.dataVigenciaFim.replace(/\D/g, '');

      // Regra de Instrumentos Substitutivos (Art. 95 da Lei 14.133/2021):
      // Instrumentos substitutivos (ex: Nota de Empenho, Autorização de Compra)
      // que não possuam vigência/obrigação futura continuada (ex: compra com entrega imediata)
      // não devem entrar automaticamente no radar D-180 / D-60 de prorrogação continuada.
      // Se possuir vigência futura formal prolongada (dataVigenciaFim diferente e posterior à data inicial),
      // mantém o comportamento temporal compatível.
      const isSubst = isInstrumentoSubstitutivo(contract.tipoInstrumento);
      const isEntregaImediataSemVigenciaFutura = isSubst && (
        !contract.dataVigenciaInicio || contract.dataVigenciaInicio === contract.dataVigenciaFim
      );

      if (!isEntregaImediataSemVigenciaFutura) {
        // Gatilho 180d: Início do Planejamento de Prorrogação
        const calc180 = calculateDeadline({
          dataBase: contract.dataVigenciaFim,
          fonteDataBase: contract.fonteDados || 'Contratos.gov.br',
          regra: REGRAS_OPERACIONAIS_PADRAO.PRORROGACAO_180D,
          currentDate
        });

        if (calc180) {
          const trigger180Id = generateIdempotentItemId({
            tipoEntidade: 'CONTRATO',
            idEntidade: contractKey,
            eventoId: 'PRORROGACAO',
            regraId: 'GATILHO_180D',
            cicloRef: `VIG_${cicloVigencia}`
          });

          if (!processedKeys.has(trigger180Id)) {
            processedKeys.add(trigger180Id);
            items.push({
              id: trigger180Id,
              tipoItem: 'GATILHO_OPERACIONAL',
              entidadeOrigem: 'CONTRATO',
              contractKey,
              identificadorFormatado: numDisplay,
              uasg: contract.uasg,
              objetoResumido: toSentenceCaseIfAllCaps(contract.objeto),
              fornecedorNome: contract.fornecedorNome,
              fornecedorCnpj: contract.fornecedorCnpjCpf,
              processoNumero: contract.processo,

              marcoEvento: 'Término da Vigência',
              dataBase: contract.dataVigenciaFim,
              fonteDataBase: contract.fonteDados || 'Contratos.gov.br',
              regraNome: calc180.explicabilidade.regraNome,
              regraTipo: calc180.explicabilidade.regraTipo,
              dataAlvo: calc180.dataAlvo,
              diasRestantes: calc180.diasRestantes,
              estadoTemporal: calc180.statusTemporal,
              nivelAtencao: calc180.nivelAtencao,

              responsavelNome: gestorNome || 'Gestor não atribuído',
              isGestorContrato: !!gestorNome,
              acaoDescricao: 'Avaliar viabilidade de prorrogação contratual (Gatilho preventivo)',

              explicabilidade: calc180.explicabilidade
            });
          }
        }

        // Gatilho 60d: Remessa Jurídica / Urgência de Término
        const calc60 = calculateDeadline({
          dataBase: contract.dataVigenciaFim,
          fonteDataBase: contract.fonteDados || 'Contratos.gov.br',
          regra: REGRAS_OPERACIONAIS_PADRAO.REMESSA_JURIDICA_60D,
          currentDate
        });

        if (calc60) {
          const trigger60Id = generateIdempotentItemId({
            tipoEntidade: 'CONTRATO',
            idEntidade: contractKey,
            eventoId: 'VIGENCIA_FINAL',
            regraId: 'GATILHO_60D',
            cicloRef: `VIG_${cicloVigencia}`
          });

          if (!processedKeys.has(trigger60Id)) {
            processedKeys.add(trigger60Id);
            items.push({
              id: trigger60Id,
              tipoItem: 'GATILHO_OPERACIONAL',
              entidadeOrigem: 'CONTRATO',
              contractKey,
              identificadorFormatado: numDisplay,
              uasg: contract.uasg,
              objetoResumido: toSentenceCaseIfAllCaps(contract.objeto),
              fornecedorNome: contract.fornecedorNome,
              fornecedorCnpj: contract.fornecedorCnpjCpf,
              processoNumero: contract.processo,

              marcoEvento: 'Término da Vigência',
              dataBase: contract.dataVigenciaFim,
              fonteDataBase: contract.fonteDados || 'Contratos.gov.br',
              regraNome: calc60.explicabilidade.regraNome,
              regraTipo: calc60.explicabilidade.regraTipo,
              dataAlvo: calc60.dataAlvo,
              diasRestantes: calc60.diasRestantes,
              estadoTemporal: calc60.statusTemporal,
              nivelAtencao: calc60.nivelAtencao,

              responsavelNome: gestorNome || 'Gestor não atribuído',
              isGestorContrato: !!gestorNome,
              acaoDescricao: 'Instrução final de aditamento ou preparativos de encerramento',

              explicabilidade: calc60.explicabilidade
            });
          }
        }
      }
    }
  }

  // 2. Processar Atas de Registro de Preços (ARP)
  for (const arp of arps) {
    if (!arp.dataVigenciaFinal) continue;

    const targetDate = parseDateBRT(arp.dataVigenciaFinal);
    if (!targetDate) continue;

    const arpKey = `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`;
    const cicloAta = arp.dataVigenciaFinal.replace(/\D/g, '');
    const diasAteVencimentoAta = differenceInDays(targetDate, currentDate);
    const isAtaVencida = diasAteVencimentoAta < 0;

    // A) Gatilho 180d: Marco Operacional de Planejamento de Prorrogação da Ata
    // REGRA CARDINAL: Se a Ata já estiver vencida (diasAteVencimentoAta < 0),
    // NÃO gerar gatilho prospectivo de "Planejar prorrogação".
    const estadoProrrogacao = prorrogacaoDasAtas?.get(arpKey)?.estado;
    if (!isAtaVencida && !prorrogacaoDasAtas) {
      const calc180 = calculateDeadline({
        dataBase: arp.dataVigenciaFinal,
        fonteDataBase: arp.linkAtaPNCP ? 'PNCP' : 'Compras.gov.br',
        regra: REGRAS_OPERACIONAIS_PADRAO.ARP_PRORROGACAO_180D,
        currentDate
      });

      if (calc180) {
        const arpTrigger180Id = generateIdempotentItemId({
          tipoEntidade: 'ARP',
          idEntidade: arpKey,
          eventoId: 'PRORROGACAO_ARP',
          regraId: 'GATILHO_180D',
          cicloRef: `VIG_${cicloAta}`
        });

        if (!processedKeys.has(arpTrigger180Id)) {
          processedKeys.add(arpTrigger180Id);
          items.push({
            id: arpTrigger180Id,
            tipoItem: 'GATILHO_OPERACIONAL',
            entidadeOrigem: 'ARP',
            arpKey,
            identificadorFormatado: `ARP ${arp.numeroAtaRegistroPreco}`,
            uasg: arp.codigoUnidadeGerenciadora,
            objetoResumido: toSentenceCaseIfAllCaps(arp.objeto),
            fornecedorNome: undefined,
            processoNumero: arp.numeroCompra ? `${arp.numeroCompra}/${arp.anoCompra}` : undefined,

            marcoEvento: 'Vigência da Ata de Registro de Preços',
            dataBase: arp.dataVigenciaFinal,
            fonteDataBase: arp.linkAtaPNCP ? 'PNCP' : 'Compras.gov.br',
            regraNome: calc180.explicabilidade.regraNome,
            regraTipo: calc180.explicabilidade.regraTipo,
            dataAlvo: calc180.dataAlvo,
            diasRestantes: calc180.diasRestantes,
            estadoTemporal: calc180.statusTemporal,
            nivelAtencao: calc180.nivelAtencao,

            responsavelNome: 'Coordenação de Compras / Gestor da Ata',
            isGestorContrato: false,
            acaoDescricao: `Planejamento e análise de vantajosidade de prorrogação da Ata (Janela preventiva ${VIGENCIA_RULES.gatilhoDias.arpProrrogacao}d)`,

            explicabilidade: calc180.explicabilidade
          });
        }
      }
    }

    // B) Gatilho 90d: Alerta de Exaustão de Vigência da ARP (Preservado da arquitetura existente). Com a pergunta
    // de prorrogação (migration 357), some enquanto a ata vai ser prorrogada ou a pergunta está aberta.
    const calc90 = estadoProrrogacao && ESTADOS_SEM_AVISO_DE_FIM.has(estadoProrrogacao) ? null : calculateDeadline({
      dataBase: arp.dataVigenciaFinal,
      fonteDataBase: arp.linkAtaPNCP ? 'PNCP' : 'Compras.gov.br',
      regra: REGRAS_OPERACIONAIS_PADRAO.ARP_VIGENCIA_90D,
      currentDate
    });

    if (calc90) {
      const arpTrigger90Id = generateIdempotentItemId({
        tipoEntidade: 'ARP',
        idEntidade: arpKey,
        eventoId: 'VIGENCIA_ARP',
        regraId: 'GATILHO_90D',
        cicloRef: `VIG_${cicloAta}`
      });

      if (!processedKeys.has(arpTrigger90Id)) {
        processedKeys.add(arpTrigger90Id);
        items.push({
          id: arpTrigger90Id,
          tipoItem: 'GATILHO_OPERACIONAL',
          entidadeOrigem: 'ARP',
          arpKey,
          identificadorFormatado: `ARP ${arp.numeroAtaRegistroPreco}`,
          uasg: arp.codigoUnidadeGerenciadora,
          objetoResumido: toSentenceCaseIfAllCaps(arp.objeto),
          fornecedorNome: undefined,
          processoNumero: arp.numeroCompra ? `${arp.numeroCompra}/${arp.anoCompra}` : undefined,

            marcoEvento: 'Vigência da Ata de Registro de Preços',
            dataBase: arp.dataVigenciaFinal,
            fonteDataBase: arp.linkAtaPNCP ? 'PNCP' : 'Compras.gov.br',
            regraNome: calc90.explicabilidade.regraNome,
            regraTipo: calc90.explicabilidade.regraTipo,
            dataAlvo: calc90.dataAlvo,
            diasRestantes: calc90.diasRestantes,
            estadoTemporal: calc90.statusTemporal,
            nivelAtencao: calc90.nivelAtencao,

            responsavelNome: 'Coordenação de Compras / Gestor da Ata',
            isGestorContrato: false,
            acaoDescricao: 'Planejar nova licitação ou contratações remanescentes antes da expiração da Ata',

            explicabilidade: calc90.explicabilidade
          });
        }
      }
    }

  // 3. Processar Itens de Ata com Saldo Físico Crítico (> 80%)
  if (arpItems && arpItems.length > 0) {
    for (const item of arpItems) {
      const qtdHomologada = Number(item.quantidade_base_senasp ?? item.quantidade_senasp ?? item.quantidade_homologada ?? item.quantidadeHomologada ?? 0);
      const qtdConsumida = Number(item.quantidade_consumida ?? item.quantidadeConsumida ?? 0);
      const rawPerc = item.percentual_consumido ?? item.percentualConsumido;
      const percentual = Number(
        typeof rawPerc === 'number'
          ? rawPerc
          : (qtdHomologada > 0 ? (qtdConsumida / qtdHomologada) * 100 : 0)
      );
      // Classificação canônica única (Fase 10-A.2) — balanceService.classifyArpItemSaldo,
      // eliminando a duplicação desta mesma regra que antes existia também em
      // dashboardService.ts (3 pontos independentes).
      const saldoClass = classifyArpItemSaldo(percentual);
      const roundedPercentual = saldoClass.percentualConsumido;

      if (saldoClass.isCritico) {
        const numAta = item.numero_ata || item.numeroAta || 'N/D';
        const numItem = item.numero_item || item.numeroItem || 'N/D';
        const uasg = item.codigo_uasg || item.codigoUasg || item.uasg || '200331';
        const itemKey = item.item_key || item.itemKey || `${numAta}-${uasg}-${numItem}`;
        const desc = item.descricao_item || item.descricaoItem || 'Item de Ata de Registro de Preços';
        const fornecedor = item.fornecedor_razao_social || item.fornecedorNome;

        const arpItemTriggerId = generateIdempotentItemId({
          tipoEntidade: 'ARP',
          idEntidade: itemKey,
          eventoId: 'SALDO_CRITICO',
          regraId: 'GATILHO_85PCT',
          cicloRef: 'SALDO'
        });

        if (!processedKeys.has(arpItemTriggerId)) {
          processedKeys.add(arpItemTriggerId);
          items.push({
            id: arpItemTriggerId,
            tipoItem: 'GATILHO_OPERACIONAL',
            entidadeOrigem: 'ARP',
            arpKey: itemKey,
            identificadorFormatado: `Ata ${numAta} — Item ${numItem}`,
            uasg,
            objetoResumido: toSentenceCaseIfAllCaps(desc),
            fornecedorNome: fornecedor,

            marcoEvento: 'Saldo Físico de Ata',
            dataBase: currentDate ? currentDate.toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
            fonteDataBase: 'v_arp_item_saldo_detalhado',
            regraNome: `Consumo Físico em Nível Crítico (>${SALDO_RULES.criticoAcimaDePct}%)`,
            regraTipo: 'OPERACIONAL',
            dataAlvo: '-',
            diasRestantes: 0,
            estadoTemporal: 'VENCE_HOJE',
            nivelAtencao: 'CRITICO',

            responsavelNome: 'Coordenação de Compras / Gestor da Ata',
            isGestorContrato: false,
            acaoDescricao: `Consumo físico atingiu ${roundedPercentual}%. Avaliar novo procedimento licitatório ou encerramento.`,

            explicabilidade: {
              dataBase: currentDate ? currentDate.toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
              fonteDataBase: 'v_arp_item_saldo_detalhado',
              regraNome: `Consumo Físico em Nível Crítico (>${SALDO_RULES.criticoAcimaDePct}%)`,
              regraTipo: 'OPERACIONAL',
              unidadeContagem: 'DIAS_CORRIDOS',
              offsetDias: 0,
              dataCalculada: '-',
              diasRestantes: 0,
              statusTemporal: 'VENCE_HOJE',
              nivelAtencao: 'CRITICO',
              descricaoRegra: `Item com consumo de ${roundedPercentual}% (>${SALDO_RULES.criticoAcimaDePct}% do quantitativo SENASP). Alerta operacional preventivo.`
            }
          });
        }
      }
    }
  }

  // Ordenação prioritária:
  // 1. Atrasadas primeiro (diasRestantes asc)
  // 2. Vence hoje e próximas (diasRestantes asc)
  // 3. Concluídas ao final
  items.sort((a, b) => {
    const isConcluidoA = a.estadoTemporal === 'CONCLUIDO';
    const isConcluidoB = b.estadoTemporal === 'CONCLUIDO';
    if (isConcluidoA !== isConcluidoB) return isConcluidoA ? 1 : -1;
    return a.diasRestantes - b.diasRestantes;
  });

  return items;
}

/**
 * Calcula os KPIs executivos agregados da Central de Prazos.
 */
export function calculateCentralPrazosKPIs(items: CentralPrazosItem[]): CentralPrazosKPIs {
  let atrasadas = 0;
  let venceHoje = 0;
  let proximos7Dias = 0;
  let proximos30Dias = 0;
  let futuras = 0;
  let concluidas = 0;

  for (const item of items) {
    if (item.estadoTemporal === 'CONCLUIDO') {
      concluidas++;
    } else if (item.estadoTemporal === 'ATRASADO') {
      atrasadas++;
    } else if (item.estadoTemporal === 'VENCE_HOJE') {
      venceHoje++;
    } else if (item.diasRestantes > 0 && item.diasRestantes <= TAREFA_RULES.urgenteAteDias) {
      proximos7Dias++;
    } else if (item.diasRestantes > TAREFA_RULES.urgenteAteDias && item.diasRestantes <= TAREFA_RULES.atencaoAteDias) {
      proximos30Dias++;
    } else {
      futuras++;
    }
  }

  return {
    total: items.length,
    atrasadas,
    venceHoje,
    proximos7Dias,
    proximos30Dias,
    futuras,
    concluidas
  };
}

/**
 * Aplica os filtros selecionados pelo usuário à lista de itens da Central de Prazos.
 */
export function filterCentralPrazosItems(
  items: CentralPrazosItem[],
  filters: CentralPrazosFilterParams
): CentralPrazosItem[] {
  return items.filter(item => {
    // 1. Filtro de Aba Temporal
    if (filters.tab === 'ATRASADAS' && item.estadoTemporal !== 'ATRASADO') return false;
    if (filters.tab === 'HOJE' && item.estadoTemporal !== 'VENCE_HOJE') return false;
    if (filters.tab === 'SETE_DIAS') {
      if (item.estadoTemporal === 'CONCLUIDO' || item.estadoTemporal === 'ATRASADO') return false;
      if (item.diasRestantes < 0 || item.diasRestantes > TAREFA_RULES.urgenteAteDias) return false;
    }
    if (filters.tab === 'TRINTA_DIAS') {
      if (item.estadoTemporal === 'CONCLUIDO' || item.estadoTemporal === 'ATRASADO') return false;
      if (item.diasRestantes < 0 || item.diasRestantes > TAREFA_RULES.atencaoAteDias) return false;
    }
    if (filters.tab === 'FUTURAS') {
      if (item.estadoTemporal === 'CONCLUIDO' || item.diasRestantes <= TAREFA_RULES.atencaoAteDias) return false;
    }
    if (filters.tab === 'MINHAS') {
      if (!filters.usuarioAtual || !item.responsavelNome) return false;
      const q = filters.usuarioAtual.trim().toLowerCase();
      if (!item.responsavelNome.toLowerCase().includes(q)) return false;
    }

    // 2. Filtro de Busca Textual (Identificador, Objeto, Fornecedor, Ação, Responsável)
    if (filters.busca && filters.busca.trim()) {
      const q = filters.busca.trim().toLowerCase();
      const matchId = item.identificadorFormatado.toLowerCase().includes(q);
      const matchObj = item.objetoResumido ? item.objetoResumido.toLowerCase().includes(q) : false;
      const matchForn = item.fornecedorNome ? item.fornecedorNome.toLowerCase().includes(q) : false;
      const matchAcao = item.acaoDescricao.toLowerCase().includes(q);
      const matchResp = item.responsavelNome ? item.responsavelNome.toLowerCase().includes(q) : false;
      if (!matchId && !matchObj && !matchForn && !matchAcao && !matchResp) return false;
    }

    // 3. Filtro por Responsável específico
    if (filters.responsavel && filters.responsavel.trim()) {
      if (!item.responsavelNome || !item.responsavelNome.toLowerCase().includes(filters.responsavel.trim().toLowerCase())) {
        return false;
      }
    }

    // 4. Filtro por UASG
    if (filters.uasg && filters.uasg.trim()) {
      if (item.uasg !== filters.uasg.trim()) return false;
    }

    // 5. Filtro por Tipo de Entidade (CONTRATO ou ARP)
    if (filters.entidadeTipo !== 'TODOS') {
      if (item.entidadeOrigem !== filters.entidadeTipo) return false;
    }

    // 6. Filtro por Status da Tarefa
    if (filters.statusTarefa !== 'TODOS') {
      if (filters.statusTarefa === 'SEM_TAREFA' && item.tarefaId) return false;
      if (filters.statusTarefa !== 'SEM_TAREFA' && item.tarefaStatus !== filters.statusTarefa) return false;
    }

    // 7. Filtro por Nível de Atenção
    if (filters.nivelAtencao !== 'TODOS') {
      if (item.nivelAtencao !== filters.nivelAtencao) return false;
    }

    return true;
  });
}
