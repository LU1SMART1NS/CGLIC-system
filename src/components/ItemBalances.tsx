import React, { useState, useEffect, useMemo } from 'react';
import { mensagemDesvincular } from '../utils/vinculoAutomatico';
import { OrigemVinculoBadge } from './vinculos/OrigemVinculoBadge';
import { VinculoAConferirAviso } from './vinculos/VinculoAConferirAviso';
import { useNavigateWithOrigin } from '../hooks/useDetailOrigin';
import { Building2, ExternalLink } from 'lucide-react';
import { getCanonicalContractKey } from '../services/api';
import { calculateItemCardMetrics } from '../services/balanceService';
import { useItemUnidades } from '../hooks/useItemUnidades';
import { useCadastroUasgs } from '../hooks/useCadastroUasgs';
import { localDaUasg } from '../services/cadastroUasgsSyncService';
import { escolherAdesoes, useItemAdesoes } from '../hooks/useItemAdesoes';
import { FontesComFalhaAviso } from './fonte/FontesComFalhaAviso';
import { naoCarregou, useLeiturasComFalha, type LeituraDaTela } from './fonte/useLeiturasComFalha';
import { ROTULO_SALDO_ITENS } from '../hooks/useAtasPortfolio';
import { ROTULO_GRUPOS_UASGS } from '../hooks/useGruposGti';
import { ROTULO_CONTRATOS_DO_ITEM } from '../hooks/useEmpenhoDoItem';
import { useDepartments } from '../hooks/useDepartments';
import { useItemAllocations } from '../hooks/useItemAllocations';
import { useItemEmpenhoLinks } from '../hooks/useItemEmpenhoLinks';
import { useSaveEmpenhoLinks } from '../hooks/useSaveEmpenhoLinks';
import { useItemContractLinks } from '../hooks/useItemContractLinks';
import { useUnlinkContractFromItem } from '../hooks/useUnlinkContractFromItem';
import { useDismissedContractSuggestions } from '../hooks/useDismissedContractSuggestions';
import { useArpItemContractLinks } from '../hooks/useAtaManagers';
import { useContratosSemAta } from '../hooks/useContratosSemAta';
import { useSyncContractItemQuantity } from '../hooks/useSyncContractItemQuantity';
import { useEmpenhoDoItem } from '../hooks/useEmpenhoDoItem';
import { useRenovadoDoItem } from '../hooks/useRenovacaoContrato';
import { nomeDoTermo, renovadoPorUnidade } from '../utils/renovacaoContrato';
import { useContratadoDoItem } from '../hooks/useContratadoDoItem';
import { alocacoesPorContrato, contratadoPorNomeDaUnidade } from '../utils/contratadoPorUnidade';
import { UNIDADE_DAS_EMENDAS, normUnidade, reservaForaDoContratado } from '../utils/alocacaoEdicao';
import { useReservaDoItem } from '../hooks/useReservaDoItem';
import { AjustarQuantidadeModal, type ContratoParaAjustar } from './item-balances/AjustarQuantidadeModal';
import { UnidadesDoContratoModal, type ContratoParaDividir } from './item-balances/UnidadesDoContratoModal';
import { QuantidadeContratadaCelula, UnidadesDoContratoCelula } from './item-balances/ContratadoCells';
import { VincularAosItensDialog } from './vinculacao/VincularAosItensDialog';
import { useAcoesDistribuicaoEmpenho } from '../hooks/useDistribuicaoEmpenhos';
import type { ParcelaDoItem } from '../utils/empenhoDoItem';
import { ROTAS_VINCULACAO } from './vinculacao/vinculacaoConfig';
import type { DistribuicaoDoEmpenho } from '../services/distribuicaoEmpenhoService';
import {
  summarizeContractExecution,
  summarizeItemExecution,
  comprasGovConsumido,
  compareWithComprasGov
} from '../utils/itemExecutionSummary';
import { useDismissContractSuggestion } from '../hooks/useDismissContractSuggestion';
import { useRestoreContractSuggestion } from '../hooks/useRestoreContractSuggestion';
import { useContractsDashboard } from '../hooks/useContractsDashboard';
import { useContratosPorChave } from '../hooks/useContratosPorChave';
import { useItemNosContratos } from '../hooks/useItensDoContrato';
import { enrichContractLinks } from '../services/arpContractLinkService';
import { normalizeItemKey } from '../utils/itemKeyUtils';
import { MENSAGEM_CONFLITO_EDICAO } from '../utils/conflitoEdicao';
import {
  buildItemContractSuggestions,
  buildItemSuggestionCriteria,
  contratosCandidatosDoItem,
  suggestionToContractRecord,
  type ItemContractSuggestion
} from '../utils/itemContractSuggestions';
import { itensEmOutraAta, outrasAtasPorContrato, podeEntrarEmMaisUmaAta } from '../utils/contratoVariasAtas';
import { chaveDoContrato as contractKeyOf } from '../utils/contractKeyUtils';
import { ActionButton, AppButton, EmptyState, NoticeBar, SectionHeader } from '../design-system';

import { LinkContractModal } from './modals/LinkContractModal';
import { ContractSuggestionsPanel } from './item-balances/ContractSuggestionsPanel';
import { ItemHero, type ItemTab } from './item-balances/ItemHero';
import { ContractEmpenhosPanel } from './item-balances/ContractEmpenhosPanel';
import { Instrument360Page } from './instrument360/Instrument360Page';
import { Instrument360TabPanel } from './instrument360/Instrument360TabPanel';
import { useInstrumentTab } from './instrument360/useInstrumentTab';
import { AllocationsTab, type AllocationRow } from './item-balances/AllocationsTab';
import { limpezaDeVinculosDoItem, summarizeAllocationExecution } from '../utils/allocationExecution';
import { ItemExecutionSummaryStrip } from './item-balances/ItemExecutionSummaryStrip';
import { Instrument360Head } from './instrument360/Instrument360Head';
import { Instrument360Tabs } from './instrument360/Instrument360Tabs';
import { useAuth } from '../context/AuthContext';
import { semContratos } from '../types/rbac';
import { useToast, useConfirmDialog, StatusBadge } from '../design-system';
import { useSyncItemSenasp } from '../hooks/useSyncItemSenasp';
import { isUnidadeSenasp, quantidadeBaseSenasp, quantitativoSenasp } from '../utils/quantitativoSenasp';
import { useAtaItemSaldos } from '../hooks/useAta';
import { QuantitativosTab } from './item-balances/QuantitativosTab';
import { ataFoiProrrogada, registradoAcimaDoSaldo } from '../utils/registradoAcima';
import { formatPncpAtaPdfUrl } from '../utils/pncpUtils';
import { useInteresseGti } from './item-balances/InteresseGti';
import { EXPLICACAO_GTI, InteresseGtiBotao, InteresseGtiNoTopo } from './gti/InteresseGti';
import { QuantitativosOutroOrgaoTab } from './item-balances/QuantitativosOutroOrgaoTab';
import { adesoesDaSenasp, papelDoItem } from '../utils/quantitativosOutroOrgao';
import { useQuantitativosDoItem } from '../hooks/useQuantitativosDoItem';
import { adesoesNoLimite, usadoNoLimite } from '../utils/remanejamentoNaoParticipante';
import { AdesoesTab } from './item-balances/AdesoesTab';
import { InformarPrecoDoTermoModal } from './item-balances/InformarPrecoDoTermoModal';
import { OrigemDoPreco, TermoSemPrecoAviso } from './item-balances/OrigemDoPreco';
import { ROTULO_PRECO_DO_ITEM, usePrecoDoItem } from '../hooks/usePrecoDoItem';
import { EmendasDoItemTab } from './item-balances/EmendasDoItemTab';
import { formatNumber, formatDate, isGerenciadoraUasg, getContractPncpUrl } from './item-balances/itemBalanceUtils';
import { formatCnpj } from '../utils/format';
import { abrirAoClicarNaLinha, CarteiraIdLink } from './carteira/CarteiraRowLink';
import type { ArpRecord, ArpItemRecord, InternalAllocation, PncpContract, UnidadeItemRecord } from '../types';
import { STATUS_A_VENCER, formatStatusVigencia } from '../utils/statusVigencia';
import { ataDeOutroOrgao, carteiraDaAta, chaveGestaoDaArp, papelSenaspDaAta } from '../utils/ataIdentidade';

interface ItemBalancesProps {
  arp: ArpRecord;
  item: ArpItemRecord;
  onBack: () => void;
  /** Texto do botão Voltar (já com a origem: "Voltar para Pagamentos"). */
  backLabel?: string;
  /** Abre a ata do item; sem ele, o link da ata no cartão não aparece. */
  onOpenAta?: () => void;
}

const ITEM_TABS: ItemTab[] = ['quantitativos', 'contratos', 'adesoes'];
// Gestor de saldo não vê contratos: fica com os quantitativos (empenhado por unidade incluído) e as adesões.
const SALDOS_ITEM_TABS: ItemTab[] = ['quantitativos', 'adesoes'];
/** Perfis que leem as emendas (emendas.view: migrations 155, 180 e 198, esta para o gestor de atas e contratos). */
const LEEM_EMENDAS = new Set(['admin', 'gestor', 'gestor_emendas', 'gestor_saldos', 'leitor']);
const EMPTY_ALLOCATIONS: InternalAllocation[] = [];
const EMPTY_RECORD: Record<string, string> = {};
const EMPTY_UNIDADES: UnidadeItemRecord[] = [];

export const ItemBalances: React.FC<ItemBalancesProps> = ({ arp, item, onBack, backLabel, onOpenAta }) => {

  const {
    data: unidadesDoItem,
    isLoading: loading,
    conferindo: conferindoUnidades,
    copia: copiaDoItem,
    relatorio: relatorioContratos,
    error: unidadesQueryError
  } = useItemUnidades(
    arp.numeroAtaRegistroPreco,
    arp.codigoUnidadeGerenciadora,
    item.numeroItem
  );
  const unidades = unidadesDoItem?.unidades ?? EMPTY_UNIDADES;
  // Nome, cidade e UF dos órgãos no cadastro de UASGs (o nome da ata vem cortado em 45 letras).
  const cadastroUasgs = useCadastroUasgs(unidades.map((u) => String(u.codigoUnidade ?? '').replace(/\D/g, '')));
  const { saldos: saldosDaAta, consulta: saldosDaAtaQuery } = useAtaItemSaldos(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora);
  const error = unidadesQueryError ? (unidadesQueryError.message || 'Erro ao buscar saldos por unidade.') : null;

  const adesoesQuery = useItemAdesoes(
    arp.numeroAtaRegistroPreco,
    arp.codigoUnidadeGerenciadora,
    item.numeroItem
  );
  const { data: leituraAdesoes, isLoading: adesoesAoVivoLoading, error: adesoesQueryError } = adesoesQuery;
  // A resposta vazia só vale como "nenhuma adesão" quando os órgãos do item vieram da API agora. Enquanto o
  // Compras.gov.br não responde, vale a cópia do servidor (com a data), como nos órgãos.
  const copiaAdesoes = copiaDoItem?.adesoes ?? null;
  const adesoesDoItem = React.useMemo(
    () => escolherAdesoes(leituraAdesoes, loading ? undefined : unidadesDoItem?.origem, copiaAdesoes),
    [leituraAdesoes, loading, unidadesDoItem?.origem, copiaAdesoes]
  );
  const adesoesLoading = adesoesAoVivoLoading && !adesoesDoItem.conferindo;
  const adesoes = adesoesDoItem.adesoes;
  const adesoesError = adesoesQueryError ? (adesoesQueryError.message || 'Falha ao buscar as adesões do item.') : null;

  // Aba no endereço (?aba=), com o mesmo comportamento das telas de Ata e Contrato.
  // 'empenhos' era uma aba própria; os empenhos agora ficam dentro de cada contrato.
  const navigate = useNavigateWithOrigin();
  const { role } = useAuth();
  const verContratos = !semContratos(role);
  // Aba Emendas (decisão de 24/10/2026): só em item com alocação à CAEP, para quem lê as emendas.
  const alocacoesParaAba = useItemAllocations(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora, item.numeroItem);
  const temCaep = Boolean(alocacoesParaAba.data?.allocations.some((a) => a.unitName === UNIDADE_DAS_EMENDAS && a.allocatedQty > 0));
  const comEmendas = temCaep && Boolean(role) && LEEM_EMENDAS.has(role as string);
  const abasDoItem = useMemo<ItemTab[]>(() => [...(verContratos ? ITEM_TABS : SALDOS_ITEM_TABS), ...(comEmendas ? (['emendas'] as ItemTab[]) : [])], [verContratos, comEmendas]);
  const { activeTab, goToTab: setActiveTab, tabsRef } = useInstrumentTab<ItemTab>({
    tabs: abasDoItem,
    defaultTab: 'quantitativos',
    // Órgãos participantes e Alocação interna viraram a aba Órgãos e quantitativos (migration 109).
    aliases: { empenhos: 'contratos', unidades: 'quantitativos', alocacao: 'quantitativos' }
  });

  // Mesmas regras do backend: alocações exigem allocations.manage (admin e gestor de saldos); escolher a unidade
  // interna da nota é do gestor e do coordenador (allocations.link_empenho, migration 98); contratos e empenhos
  // manuais, admin e gestor.
  const toast = useToast();
  const confirm = useConfirmDialog();
  const canManageAllocations = role === 'admin' || role === 'gestor_saldos';
  const canLinkEmpenhos = role === 'admin' || role === 'gestor';
  const canEditData = role === 'admin' || role === 'gestor';
  // Quantitativo SENASP do item (base do saldo na Ata, nos dashboards e na central de prazos): é gravado em
  // segundo plano para todos os itens; aqui só o botão Atualizar relê o deste item.
  const { mutate: syncSenasp } = useSyncItemSenasp();

  // Atas de outros órgãos: o termo que mudou o preço (migration 359). Nas da CGLIC, fica na aba Reajuste da ata.
  const precoPorTermo = ataDeOutroOrgao(arp);
  const { preco: precoDoItem, consulta: precoDoItemQuery } = usePrecoDoItem(
    arp.numeroAtaRegistroPreco,
    arp.codigoUnidadeGerenciadora,
    String(item.numeroItem),
    { enabled: precoPorTermo }
  );
  const [informandoPreco, setInformandoPreco] = useState(false);
  const abrirPreco = precoPorTermo && canEditData && !naoCarregou(precoDoItemQuery) ? () => setInformandoPreco(true) : undefined;

  const [expandedContracts, setExpandedContracts] = useState<Record<string, boolean>>({});

  // Alocações e vínculos nota → unidade vêm só do banco: falha vira erro (aviso com "Tentar de novo"), nunca a cópia do
  // navegador. Sem as duas leituras certas, a limpeza automática dos vínculos não roda.
  const {
    data: allocationsState,
    isSuccess: alocacoesCarregadas,
    isError: alocacoesComErro,
    isFetching: relendoAlocacoes,
    refetch: relerAlocacoes
  } = useItemAllocations(
    arp.numeroAtaRegistroPreco,
    arp.codigoUnidadeGerenciadora,
    item.numeroItem
  );
  const allocations = allocationsState?.allocations ?? EMPTY_ALLOCATIONS;

  const {
    data: empenhoLinksState,
    isSuccess: empenhoLinksCarregados,
    isError: empenhoLinksComErro,
    isFetching: relendoEmpenhoLinks,
    refetch: relerEmpenhoLinks
  } = useItemEmpenhoLinks(
    arp.numeroAtaRegistroPreco,
    arp.codigoUnidadeGerenciadora,
    item.numeroItem
  );
  const empenhoLinks = empenhoLinksState?.links ?? EMPTY_RECORD;
  const empenhoLinkVersion = empenhoLinksState?.version ?? 1;
  const unidadesNaoCarregaram = alocacoesComErro || empenhoLinksComErro;
  const relerUnidades = () => {
    if (alocacoesComErro) void relerAlocacoes();
    if (empenhoLinksComErro) void relerEmpenhoLinks();
  };

  const saveEmpenhoLinksMutation = useSaveEmpenhoLinks();

  const [allocationError, setAllocationError] = useState<string | null>(null);

  // Estados Locais de Formulários e Modais (UI State)
  const canonicalItemKey = normalizeItemKey(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora, item.numeroItem);

  // Contratado por unidade (migration 103): quantidade de cada contrato (fonte, ajuste) e a divisão entre as unidades.
  const { data: contratadoDoItem, consulta: contratadoDoItemQuery } = useContratadoDoItem(canonicalItemKey);
  const quantidadePorContrato = useMemo(
    () => new Map(contratadoDoItem.contratos.map((c) => [c.contractKey, c])),
    [contratadoDoItem.contratos]
  );
  const unidadesPorContrato = useMemo(() => alocacoesPorContrato(contratadoDoItem.contratos, allocations), [contratadoDoItem.contratos, allocations]);
  const [contratoAjustando, setContratoAjustando] = useState<ContratoParaAjustar | null>(null);
  const [contratoDividindo, setContratoDividindo] = useState<ContratoParaDividir | null>(null);

  // Vínculos Oficiais com Contratos do CGLIC (Fase 6.2)
  const contractLinksQuery = useItemContractLinks(
    arp.numeroAtaRegistroPreco,
    arp.codigoUnidadeGerenciadora,
    item.numeroItem,
    canonicalItemKey
  );
  const { data: contractLinks = [] } = contractLinksQuery;
  // Contratos dos vínculos deste item: só eles (antes, a carteira inteira de contratos da UASG em qualquer aba).
  const chavesVinculadas = useMemo(() => (contractLinksQuery.data ? contractLinksQuery.data.map((l) => l.contractKey) : undefined), [contractLinksQuery.data]);
  const contratosVinculadosQuery = useContratosPorChave(carteiraDaAta(arp), chavesVinculadas);
  const { data: contratosVinculados = [] } = contratosVinculadosQuery;
  // A carteira inteira de contratos só serve às sugestões, que ficam na aba Contratos: lida quando a aba abre.
  const abaContratos = verContratos && activeTab === 'contratos';
  const officialContractsQuery = useContractsDashboard(carteiraDaAta(arp), { enabled: abaContratos });
  const { data: officialDashboardContracts = [], isLoading: officialContractsLoading } = officialContractsQuery;
  const unlinkContractMutation = useUnlinkContractFromItem();
  const [isLinkContractModalOpen, setIsLinkContractModalOpen] = useState<boolean>(false);
  const [linkingSuggestion, setLinkingSuggestion] = useState<ItemContractSuggestion | null>(null);



  const handleUnlinkOfficialContract = async (linkId: string, contractKey?: string, numeroContrato?: string, origem?: string) => {
    if (await confirm({ title: 'Desvincular contrato', message: mensagemDesvincular(numeroContrato || contractKey || '', String(item.numeroItem ?? ''), origem), tone: 'danger', confirmLabel: 'Desvincular' })) {
      try {
        await unlinkContractMutation.mutateAsync({
          linkId,
          itemKey: canonicalItemKey,
          contractKey
        });
      } catch (err: any) {
        console.error('Erro ao desvincular contrato oficial:', err);
        if (err?.code === 'UNAUTHORIZED' || err?.sqlState === '42501') {
          toast.error('Acesso negado: operação restrita a gestores e administradores do CGLIC.');
        } else {
          toast.error(`Erro ao desvincular contrato oficial: ${err?.message || 'Erro desconhecido'}`);
        }
      }
    }
  };

  // Cadastro de Unidades Oficiais
  const {
    data: departments = [],
    isLoading: departmentsLoading
  } = useDepartments();


  // Sugestões de contrato: só do banco (contratos da UASG com a mesma compra e o mesmo fornecedor), filtradas pelo
  // número do item nos itens gravados dos contratos. A consulta ao vivo ao PNCP/Compras.gov saiu: na medição de
  // 07/10/2026 ela não achou contrato da CGLIC além do banco e sugeria contratos de outros órgãos.
  const criteriosSugestao = useMemo(() => buildItemSuggestionCriteria(arp, item), [arp, item]);
  const chavesCandidatas = useMemo(
    () => contratosCandidatosDoItem(officialDashboardContracts, criteriosSugestao).map((c) => contractKeyOf(c)),
    [officialDashboardContracts, criteriosSugestao]
  );
  const {
    data: itemNosContratos,
    isLoading: itemNosContratosLoading,
    error: itemNosContratosError,
    refetch: refetchItemNosContratos
  } = useItemNosContratos(chavesCandidatas, parseInt(String(item.numeroItem ?? ''), 10));
  const contractsLoading = officialContractsLoading || itemNosContratosLoading;
  const contractsError = itemNosContratosError ? (itemNosContratosError.message || 'Falha ao ler os itens dos contratos.') : null;

  // Vínculos confirmados; a quantidade do item no contrato é a gravada no vínculo (relida pelo servidor a cada 6 horas),
  // a mesma das telas de Ata e dos painéis.
  const enrichedOfficialLinks = useMemo(() => {
    return enrichContractLinks(contractLinks, contratosVinculados);
  }, [contractLinks, contratosVinculados]);

  // Empenho do item: as parcelas deste item nas notas vinculadas aos itens dos contratos (migration 94) e as notas que
  // ainda faltam vincular. As notas dos contratos chegam pela sincronização do servidor, de hora em hora.
  const { data: empenhoDoItem, isLoading: vinculosLoading, isReady: empenhoDoItemPronto, leituras: leiturasDoEmpenho } = useEmpenhoDoItem(canonicalItemKey);
  // Renovação na prorrogação (migration 349): o renovado deste item em cada contrato vinculado. Soma no a empenhar
  // do contrato e das unidades, nunca no consumo da ata.
  const numeroDoItem = parseInt(String(item.numeroItem), 10);
  const { data: renovadoDoItem } = useRenovadoDoItem(contratadoDoItem.contratos.map((c) => c.contractKey), numeroDoItem);
  const renovadoDoContrato = (contractKey: string | null | undefined) => (contractKey ? renovadoDoItem.get(contractKey)?.quantidade ?? 0 : 0);
  const [notaParaVincular, setNotaParaVincular] = useState<DistribuicaoDoEmpenho | null>(null);
  // Quantidade da nota no item (migration 104): gravar, conferir e, se a nova quantidade não cabe na unidade, tirar a
  // nota de lá e avisar.
  const acoesQuantidade = useAcoesDistribuicaoEmpenho();
  const [saidasDaUnidade, setSaidasDaUnidade] = useState<Array<{ numero: string; unidade: string; quantidade: number }>>([]);

  // Relê da API, para cada contrato vinculado, a quantidade contratada (que entra no saldo). Só roda pelo botão
  // Atualizar: abrir o item não consulta as APIs. A quantidade contratada também é relida em segundo plano para todos
  // os itens (saldosItensSyncService).
  const syncContractQuantityMutation = useSyncContractItemQuantity();
  const [syncingContracts, setSyncingContracts] = useState(false);

  const syncLinkedContracts = async (): Promise<{ total: number; falhas: number }> => {
    const targets = enrichedOfficialLinks.filter((l) => l.contract);

    let falhas = 0;
    for (const l of targets) {
      const contract = l.contract!;
      let falhou = false;

      try {
        await syncContractQuantityMutation.mutateAsync({
          numeroAta: arp.numeroAtaRegistroPreco,
          uasg: arp.codigoUnidadeGerenciadora,
          numeroItem: item.numeroItem,
          contractKey: l.contractKey,
          contract
        });
      } catch (err) {
        falhou = true;
        console.warn('Quantidade contratada não sincronizada:', l.contractKey, err);
      }
      if (falhou) falhas++;
    }
    return { total: targets.length, falhas };
  };

  const handleRefresh = async () => {
    refetchItemNosContratos();
    if (!canEditData) return;
    // Quantitativo SENASP deste item (as demais leituras são em segundo plano).
    syncSenasp({ numeroAta: arp.numeroAtaRegistroPreco, uasg: arp.codigoUnidadeGerenciadora, numeroItem: item.numeroItem });
    if (enrichedOfficialLinks.length === 0) return;
    setSyncingContracts(true);
    try {
      const { total, falhas } = await syncLinkedContracts();
      if (total === 0) return;
      if (falhas > 0) {
        toast.error(`${falhas} de ${total} ${total === 1 ? 'contrato não pôde ser atualizado' : 'contratos não puderam ser atualizados'} pelo Contratos.gov.br. Tente novamente em instantes.`);
      } else {
        toast.success(total === 1 ? 'Contrato e empenhos atualizados.' : `${total} contratos e seus empenhos atualizados.`);
      }
    } finally {
      setSyncingContracts(false);
    }
  };

  // Sugestões de contrato (catálogo do banco), sem os já vinculados nem os descartados
  const { data: dismissedSuggestions = [] } = useDismissedContractSuggestions(canonicalItemKey);
  // Não sugerir: contrato já vinculado a ata de outra compra, ou com este item em outra ata (cada item do contrato
  // pertence a uma só ata, migration 86), ou marcado pelo coordenador como "não pertence a ata".
  // Vínculos de todas as atas e marcas "não pertence": só para as sugestões (aba Contratos).
  const { data: todosVinculos = [] } = useArpItemContractLinks(abaContratos);
  const { data: contratosSemAta = {} } = useContratosSemAta({ enabled: abaContratos });
  const naoSugerir = useMemo(() => {
    const chaveDaAta = arp ? chaveGestaoDaArp(arp) : '';
    const compra = arp ? buildItemSuggestionCriteria(arp, item).compra : undefined;
    const esteItem = parseInt(String(item?.numeroItem ?? ''), 10);
    const porChave = new Map(officialDashboardContracts.map((c) => [contractKeyOf(c).toUpperCase(), c]));
    const fora: string[] = [];
    for (const [key, outras] of outrasAtasPorContrato(chaveDaAta, todosVinculos)) {
      const contrato = porChave.get(key);
      const podeEntrar = Boolean(contrato) && podeEntrarEmMaisUmaAta(contrato!, compra, outras) && !itensEmOutraAta(outras).has(esteItem);
      if (!podeEntrar) fora.push(key);
    }
    return [...fora, ...Object.keys(contratosSemAta)];
  }, [todosVinculos, contratosSemAta, arp, item, officialDashboardContracts]);
  const dismissSuggestionMutation = useDismissContractSuggestion();
  const restoreSuggestionMutation = useRestoreContractSuggestion();
  const { suggestions: contractSuggestions, dismissed: dismissedContractSuggestions } = useMemo(
    () => buildItemContractSuggestions({
      officialContracts: officialDashboardContracts,
      itemNosContratos,
      criteria: criteriosSugestao,
      linkedContractKeys: contractLinks.map((l) => l.contractKey),
      dismissedContractKeys: dismissedSuggestions.map((d) => d.contractKey),
      excludedContractKeys: naoSugerir
    }),
    [officialDashboardContracts, itemNosContratos, criteriosSugestao, contractLinks, dismissedSuggestions, naoSugerir]
  );

  const handleSuggestionMutationError = (action: string, err: any) => {
    if (err?.code === 'UNAUTHORIZED' || err?.sqlState === '42501') {
      toast.error('Acesso negado: operação restrita a gestores e administradores do CGLIC.');
    } else {
      toast.error(`Erro ao ${action}: ${err?.message || 'Erro desconhecido'}`);
    }
  };

  const handleDismissSuggestion = async (s: ItemContractSuggestion) => {
    try {
      await dismissSuggestionMutation.mutateAsync({ itemKey: canonicalItemKey, contractKey: s.contractKey });
    } catch (err: any) {
      handleSuggestionMutationError('descartar sugestão', err);
    }
  };

  const handleRestoreSuggestion = async (s: ItemContractSuggestion) => {
    try {
      await restoreSuggestionMutation.mutateAsync({ itemKey: canonicalItemKey, contractKey: s.contractKey });
    } catch (err: any) {
      handleSuggestionMutationError('restaurar sugestão', err);
    }
  };

  const handleLinkSuggestion = (s: ItemContractSuggestion) => {
    setLinkingSuggestion(s);
    setIsLinkContractModalOpen(true);
  };

  const handleCloseLinkContractModal = () => {
    setIsLinkContractModalOpen(false);
    setLinkingSuggestion(null);
  };

  // Expande ou recolhe um contrato na tabela Vinculados; as notas dele vêm do vínculo aos itens (useEmpenhoDoItem).
  const toggleContractExpansion = (contrato: PncpContract) => {
    const key = contrato.numeroContrato;
    const canKey = getCanonicalContractKey(contrato.numeroContrato, contrato.anoContrato, contrato.numeroControlePncp);
    const isCurrentlyExpanded = !!expandedContracts[key] || !!expandedContracts[canKey];
    setExpandedContracts(prev => ({ ...prev, [key]: !isCurrentlyExpanded, [canKey]: !isCurrentlyExpanded }));
  };

  // Guarda no navegador o resumo do item (outras telas usam). A ata e os itens no banco são gravados só pelo
  // servidor (sincronização agendada); abrir um item não grava mais nada lá.
  useEffect(() => {
    try {
      const meta = JSON.stringify({ valorUnitario: item.valorUnitario, descricaoItem: item.descricaoItem });
      localStorage.setItem(`saldoarp-item-meta-${arp.numeroAtaRegistroPreco}-${item.numeroItem}`, meta);
      localStorage.setItem(`saldoarp-item-meta-${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}-${item.numeroItem}`, meta);
    } catch {}
  }, [item]);

  // Quantitativo SENASP: base única de saldo, régua e alocação (o total da ata é só referência).
  // Sem os órgãos do item (API de unidades vazia), vale o quantitativo SENASP gravado no banco, o mesmo
  // da aba Itens da ata; o homologado da ata só entra se o item nunca foi sincronizado.
  const saldoDoItem = saldosDaAta.find((s: any) => Number(s.numero_item) === Number(item.numeroItem));
  // Registrado acima do homologado (migration 142): com o aviso aberto, a view já tira da base a parte da SENASP.
  const registradoAcima = registradoAcimaDoSaldo(saldoDoItem);
  const descontoRegistradoAcima = registradoAcima?.desconto ?? 0;
  const totalUGQty = quantitativoSenasp(
    unidades,
    arp.codigoUnidadeGerenciadora,
    // Sem os órgãos do item, vale o registrado gravado na view; a base da view já é a cota (sem gerenciado, remanejado e
    // desconto), e descontar de novo aqui contaria duas vezes.
    saldoDoItem
      ? (saldoDoItem.quantidade_registrada_senasp != null ? Number(saldoDoItem.quantidade_registrada_senasp) || 0 : quantidadeBaseSenasp(saldoDoItem) + descontoRegistradoAcima)
      : Number(item.quantidadeHomologadaItem) || 0
  );
  // Com a ata assinada informada (migration 109), a base do saldo e o limite da alocação são a cota própria:
  // o registrado da SENASP menos o que ela gerencia para os órgãos participantes.
  const { data: quantitativos, isLoading: quantitativosLoading, consulta: quantitativosQuery } = useQuantitativosDoItem(canonicalItemKey);
  // Só na ata da SENASP: na ata de outro órgão (migration 114) a base continua o registrado (ou o aprovado na adesão).
  const cotaPropriaInformada = !ataDeOutroOrgao(arp) && quantitativos.informado;
  // O remanejado da cota SENASP a não participantes (migration 219) sai da cota até o Compras.gov.br mostrar a queda
  // (o banco já desconta: saida_nao_participante é só a parte que a fonte ainda não reflete).
  const saidaNaoParticipante = ataDeOutroOrgao(arp) ? 0 : quantitativos.saidaNaoParticipante;
  const baseSaldo = (cotaPropriaInformada ? totalUGQty - quantitativos.gerenciadoParticipantes : totalUGQty) - saidaNaoParticipante - descontoRegistradoAcima;
  // Ata da SENASP sem a ata assinada e com outros órgãos registrados: o limite da alocação é provisório (migration 116,
  // só aviso). Enquanto os quantitativos carregam não avisa, para não piscar.
  const outrosOrgaosRegistrados = unidades.filter((u) => !isUnidadeSenasp(u, arp.codigoUnidadeGerenciadora) && (Number(u.quantidadeRegistrada) || 0) > 0).length;
  const limiteProvisorioOutrosOrgaos = !ataDeOutroOrgao(arp) && !quantitativosLoading && !quantitativos.informado ? outrosOrgaosRegistrados : 0;

  const handleLinkEmpenho = async (empenhoUnidade: string, departmentId: string) => {
    // Sem os vínculos lidos do banco, gravar a lista nova apagaria os que não chegaram à tela.
    if (!empenhoLinksCarregados) {
      setAllocationError('Os vínculos das notas às unidades não carregaram. Tente de novo antes de mudar a unidade da nota.');
      return;
    }
    const itemKey = `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}-${item.numeroItem}`;
    const updatedLinks = {
      ...empenhoLinks,
      [empenhoUnidade]: departmentId
    };
    if (!departmentId) {
      delete updatedLinks[empenhoUnidade];
    }
    try {
      setAllocationError(null);
      await saveEmpenhoLinksMutation.mutateAsync({
        itemKey,
        links: updatedLinks,
        expectedVersion: empenhoLinkVersion
      });
    } catch (err: any) {
      if (err?.code === 'CONCURRENT_MODIFICATION_ERROR' || err?.sqlState === '40001') {
        setAllocationError(MENSAGEM_CONFLITO_EDICAO);
      } else {
        setAllocationError(err?.message || 'Erro ao salvar vínculo de empenho.');
      }
    }
  };





  // Calculate totals
  const totalRegistrado = unidades.reduce((acc, curr) => acc + curr.quantidadeRegistrada, 0);
  const gerenciadoraUnit = unidades.find(u => u.tipoUnidade === 'GERENCIADORA' || isGerenciadoraUasg(u.codigoUnidade));

  // Limite de adesão usado (migration 219): adesões que contam + remanejamentos a não participantes. Adesão que
  // apareceu depois de um remanejamento para a mesma UASG fica a conferir e não conta até o gestor decidir.
  const adesoesDoLimite = React.useMemo(
    () => adesoesNoLimite(adesoes, quantitativos.remanejamentosNaoParticipante, quantitativos.adesoesConferidas),
    [adesoes, quantitativos.remanejamentosNaoParticipante, quantitativos.adesoesConferidas]
  );
  const totalAdesaoAprovada = usadoNoLimite(adesoesDoLimite, quantitativos.remanejamentosNaoParticipante).total;

  // Fórmula Oficial do Saldo: Saldo = QuantidadeRegistrada - ∑ Empenhos

  // Execução do item: o consumo da ata é o contratado (quantidade lida da API nos contratos vinculados);
  // o empenho é a execução desse contratado. O Compras.gov é só referência.
  const executionSummary = React.useMemo(
    () => summarizeItemExecution({
      homologado: baseSaldo,
      contratados: enrichedOfficialLinks.map((l) => l.quantidadeContratada ?? null),
      empenho: empenhoDoItem,
      renovado: [...renovadoDoItem.values()].reduce((soma, r) => soma + r.quantidade, 0)
    }),
    [baseSaldo, enrichedOfficialLinks, empenhoDoItem, renovadoDoItem]
  );
  // Abre a filos Vínculos › Empenhos aos itens; com um contrato só, já filtrada por ele.
  const abrirVinculacaoDoItem = () => {
    const contratos = [...empenhoDoItem.porContrato.values()].filter((e) => e.aVincular.length > 0);
    const numero = contratos.length === 1 ? enrichedOfficialLinks.find((l) => l.contractKey === contratos[0].contractKey)?.numeroContratoFormatado : undefined;
    navigate(`${ROTAS_VINCULACAO.empenhosItens}${numero ? `?busca=${encodeURIComponent(numero)}` : ''}`);
  };
  const comprasGovReferencia = React.useMemo(() => {
    const consumido = comprasGovConsumido(unidades);
    return { ...compareWithComprasGov(consumido, executionSummary.contratado), consumido };
  }, [unidades, executionSummary.contratado]);

  // Cálculo seguro e sem duplicidade das métricas dos cards de resumo
  const cardMetrics = calculateItemCardMetrics({
    quantidadeHomologada: baseSaldo,
    quantidadeTotalAta: item.quantidadeHomologadaItem || totalRegistrado,
    totalEmpenhado: executionSummary.contratado,
    maximoAdesaoItem: item.maximoAdesao,
    totalAdesaoConsumida: totalAdesaoAprovada,
    valorUnitario: item.valorUnitario,
    gerenciadoraLimiteAdesao: gerenciadoraUnit?.qtdLimiteAdesao
  });

  const {
    officialSaldo: officialCalculatedSaldo,
    totalEmpenhado: totalConsumidoEmpenho,
    itemTotalQty,
    empenhoConsumidoPercent,
    rawEmpenhoPercentRestante,
    limiteAdesao: totalLimiteAdesao,
    saldoAdesoes: totalSaldoAdesoes,
    valorFinanceiroDisponivel,
    valorFinanceiroConsumido
  } = cardMetrics;

  // Alocação interna: o empenhado de cada unidade vem das parcelas deste item nas notas ligadas a ela.
  const allocationExecution = React.useMemo(
    () => summarizeAllocationExecution(allocations, empenhoDoItem, empenhoLinks, unidadesPorContrato),
    [allocations, empenhoDoItem, empenhoLinks, unidadesPorContrato]
  );
  const contratadoPorUnidade = useMemo(() => contratadoPorNomeDaUnidade(contratadoDoItem.unidades), [contratadoDoItem.unidades]);
  // Reserva a parlamentares (só com a CAEP no item): na CAEP, o que ainda não está no contratado sai do livre.
  const reservaDoItem = useReservaDoItem(canonicalItemKey, { enabled: temCaep });
  const renovadoNasUnidades = useMemo(
    () =>
      renovadoPorUnidade(
        contratadoDoItem.contratos.map((c) => ({
          renovado: renovadoDoItem.get(c.contractKey)?.quantidade ?? 0,
          quantidadeUsada: c.quantidadeContratada ?? 0,
          unidades: c.unidades
        }))
      ),
    [contratadoDoItem.contratos, renovadoDoItem]
  );
  const allocationRows: AllocationRow[] = React.useMemo(
    () => allocations.map((a) => {
      const exec = allocationExecution.porAlocacao.get(a.id);
      const renovado = renovadoNasUnidades.get(a.unitName.trim().toLowerCase()) ?? 0;
      const contratado = contratadoPorUnidade.get(a.unitName.trim().toLowerCase()) ?? 0;
      const reserva =
        reservaDoItem.data && normUnidade(a.unitName) === normUnidade(UNIDADE_DAS_EMENDAS)
          ? reservaForaDoContratado(reservaDoItem.data, contratado)
          : null;
      return {
        id: a.id,
        unitName: a.unitName,
        allocatedQty: a.allocatedQty,
        contratado,
        empenhado: exec?.empenhado ?? 0,
        ...(renovado > 0 ? { renovado } : {}),
        vinculados: exec?.vinculados ?? 0,
        ...(reserva ? { reservado: reserva.reservado, reservadoEmContratoSemUnidade: reserva.emContratoSemUnidade } : {})
      };
    }),
    [allocations, allocationExecution, contratadoPorUnidade, reservaDoItem.data, renovadoNasUnidades]
  );
  const contratadoSemUnidade = useMemo(() => {
    const comFalta = contratadoDoItem.contratos.filter((c) => c.quantidadeSemUnidade > 0);
    return { quantidade: comFalta.reduce((s, c) => s + c.quantidadeSemUnidade, 0), contratos: comFalta.length };
  }, [contratadoDoItem.contratos]);
  const contratosAConferir = contratadoDoItem.contratos.filter((c) => c.situacao === 'CONFERIR' || c.fonteMudouAposAjuste).length;
  const tituloItem = `Ata ${arp.numeroAtaRegistroPreco} · item ${item.numeroItem}${item.descricaoItem ? ` · ${item.descricaoItem}` : ''}`;

  // Nota sem quantidade neste item (saiu do item, voltou a vincular, item sem preço) não fica em unidade interna:
  // com tudo lido sem erro, quem pode mexer no vínculo desfaz a ligação e a aba avisa quais notas saíram.
  const [vinculosDesfeitos, setVinculosDesfeitos] = useState<Array<{ numero: string; unidade: string }>>([]);
  const limpezaTentada = React.useRef<string | null>(null);
  useEffect(() => {
    const limpeza = limpezaDeVinculosDoItem({
      alocacoesCarregadas,
      vinculosCarregados: empenhoLinksCarregados,
      empenhoDoItemPronto,
      podeMexer: canLinkEmpenhos || canManageAllocations,
      gravando: saveEmpenhoLinksMutation.isPending,
      links: empenhoLinks,
      parcelas: empenhoDoItem.parcelas
    });
    if (!limpeza) return;
    const assinatura = `${empenhoLinkVersion}:${limpeza.removidos.map((r) => r.numero).join(',')}`;
    if (limpezaTentada.current === assinatura) return;
    limpezaTentada.current = assinatura;
    const nomes = new Map(allocations.map((a) => [a.id, a.unitName]));
    const itemKey = `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}-${item.numeroItem}`;
    saveEmpenhoLinksMutation
      .mutateAsync({ itemKey, links: limpeza.restantes, expectedVersion: empenhoLinkVersion })
      .then(() => setVinculosDesfeitos((antes) => [...antes, ...limpeza.removidos.map((r) => ({ numero: r.numero, unidade: nomes.get(r.allocationId) ?? 'unidade removida' }))]))
      // Conflito (outra pessoa mexeu nos vínculos): a mutação relê os vínculos; com a versão nova, a limpeza tenta de
      // novo com o que está gravado agora.
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empenhoDoItemPronto, empenhoLinksCarregados, alocacoesCarregadas, empenhoLinks, empenhoLinkVersion, empenhoDoItem, canLinkEmpenhos, canManageAllocations]);

  const handleInformarQuantidade = (p: ParcelaDoItem, quantidade: number | null, sairDaUnidade: string | null) =>
    acoesQuantidade.informar.mutate(
      { contratoEmpenhoId: p.contratoEmpenhoId, numeroItem: p.numeroItem, quantidade, versao: p.versao },
      {
        onSuccess: async () => {
          toast.success(quantidade == null ? `${p.numeroOficial}: quantidade voltou à calculada.` : `${p.numeroOficial}: ${formatNumber(quantidade)} un neste item.`);
          if (sairDaUnidade && quantidade != null) {
            const unidade = allocations.find((a) => a.id === sairDaUnidade)?.unitName ?? 'unidade';
            await handleLinkEmpenho(p.numeroOficial, '');
            setSaidasDaUnidade((antes) => [...antes.filter((x) => x.numero !== p.numeroOficial), { numero: p.numeroOficial, unidade, quantidade }]);
          }
        },
        onError: (err: any) => toast.error(err?.message || 'Não foi possível gravar a quantidade.')
      }
    );
  const handleConferirQuantidades = (p: ParcelaDoItem) =>
    acoesQuantidade.conferir.mutate(p.contratoEmpenhoId, {
      onSuccess: () => toast.success(`${p.numeroOficial}: quantidade conferida.`),
      onError: (err: any) => toast.error(err?.message || 'Não foi possível registrar a conferência.')
    });

  const totalAllocatedSum = allocations.reduce((acc, curr) => acc + curr.allocatedQty, 0);
  const remainingUGQty = baseSaldo - totalAllocatedSum;
  const percentAllocated = baseSaldo > 0 ? (totalAllocatedSum / baseSaldo) * 100 : 0;

  // Normaliza e ordena unidades considerando UASGs 200331 e 200330 como GERENCIADORA (só nas atas da CGLIC: na ata
  // de outro órgão a SENASP é participante, e a gerenciadora é o outro órgão).
  const ataDaCglic = !ataDeOutroOrgao(arp);
  const sortedUnidades = [...unidades].map(uni => {
    const cleanUasg = String(uni.codigoUnidade || '').replace(/\D/g, '');
    const isUG = uni.tipoUnidade === 'GERENCIADORA' || (ataDaCglic && isGerenciadoraUasg(cleanUasg));
    return {
      ...uni,
      tipoUnidade: (isUG ? 'GERENCIADORA' : (uni.tipoUnidade || 'PARTICIPANTE')) as 'GERENCIADORA' | 'PARTICIPANTE'
    };
  }).sort((a, b) => {
    if (a.tipoUnidade === 'GERENCIADORA' && b.tipoUnidade !== 'GERENCIADORA') return -1;
    if (a.tipoUnidade !== 'GERENCIADORA' && b.tipoUnidade === 'GERENCIADORA') return 1;
    return (a.codigoUnidade || '').localeCompare(b.codigoUnidade || '');
  });

  // Interesse por GTI (só na ata da SENASP): botão no cartão do topo e gaveta entre o cartão e as abas, como no Início.
  const { fatias: fatiasGti, consulta: gruposGtiQuery } = useInteresseGti({ unidades, quantitativos, ataDaCglic });
  const [gtiAberto, setGtiAberto] = React.useState(false);

  // Uma fonte que falha não vira "0% consumido", "nenhuma adesão" ou contratado e empenhado zerados: a faixa diz o
  // que não carregou. Alocações e vínculos das notas às unidades têm o aviso próprio, dentro da aba.
  const leiturasDaTela: LeituraDaTela[] = [
    { rotulo: ROTULO_SALDO_ITENS, query: saldosDaAtaQuery },
    { rotulo: 'ata assinada e órgãos do item', query: quantitativosQuery },
    { rotulo: 'quantidade contratada do item', query: contratadoDoItemQuery },
    { rotulo: 'adesões do item no Compras.gov.br', query: adesoesQuery },
    // A API falhou e a tela mostra a cópia guardada pelo servidor: "não atualizou — mostrando a última leitura".
    ...(leituraAdesoes?.falhaAoVivo && leituraAdesoes.copia
      ? [{ rotulo: 'adesões do item no Compras.gov.br', query: { data: leituraAdesoes, isError: true, error: new Error(leituraAdesoes.falhaAoVivo), refetch: adesoesQuery.refetch } }]
      : []),
    ...(precoPorTermo ? [{ rotulo: ROTULO_PRECO_DO_ITEM, query: precoDoItemQuery }] : []),
    ...(ataDaCglic ? [{ rotulo: ROTULO_GRUPOS_UASGS, query: gruposGtiQuery }] : []),
    ...(verContratos
      ? [
          { rotulo: ROTULO_CONTRATOS_DO_ITEM, query: contractLinksQuery },
          { rotulo: `contratos da UASG ${carteiraDaAta(arp)}`, query: contratosVinculadosQuery },
          { rotulo: `contratos da UASG ${carteiraDaAta(arp)}`, query: officialContractsQuery },
          ...leiturasDoEmpenho
        ]
      : [])
  ];
  const leituras = useLeiturasComFalha(leiturasDaTela);
  // Nada que grava roda sobre leitura que falhou: sem o saldo ou a ata assinada, o limite da alocação (a cota própria)
  // ficaria errado; sem a ata assinada, informar ou remanejar partiria de um quadro vazio.
  const quantitativosNaoCarregaram = naoCarregou(quantitativosQuery);
  const limiteDaAlocacaoNaoCarregou = naoCarregou(saldosDaAtaQuery) || quantitativosNaoCarregaram;

  // Papel da SENASP neste item (ata de outro órgão: participante ou adesão, migration 114).
  const papelDoAItem = papelDoItem(papelSenaspDaAta(arp), unidades, adesoesDaSenasp(adesoes));
  const avisoUnidadesNaoCarregaram = unidadesNaoCarregaram ? (
    <NoticeBar
      tone="danger"
      testId="item-unidades-falha"
      action={
        <AppButton variant="secondary" size="sm" onClick={relerUnidades} disabled={relendoAlocacoes || relendoEmpenhoLinks}>
          {relendoAlocacoes || relendoEmpenhoLinks ? 'Carregando…' : 'Tentar de novo'}
        </AppButton>
      }
    >
      Não foi possível carregar {alocacoesComErro ? 'as alocações às unidades internas' : 'os vínculos das notas às unidades internas'} deste item.
      Os números de alocação e a unidade de cada nota não aparecem até carregar.
    </NoticeBar>
  ) : null;
  const unidadesInternasDoItem = unidadesNaoCarregaram ? avisoUnidadesNaoCarregaram : (
    <>
    {limiteDaAlocacaoNaoCarregou && (
      <NoticeBar tone="warning" testId="item-alocar-fechado">
        O saldo ou a ata assinada do item não carregou: sem eles o limite da alocação ficaria errado. Dá para ver as
        alocações, mas alocar fica fechado até carregar (use “Tentar novamente” no aviso acima).
      </NoticeBar>
    )}
    <AllocationsTab
      ugUasg={arp.codigoUnidadeGerenciadora}
      item={{
        numeroAta: arp.numeroAtaRegistroPreco,
        uasg: arp.codigoUnidadeGerenciadora,
        numeroItem: String(item.numeroItem),
        descricao: item.descricaoItem,
        quantitativoSenasp: baseSaldo,
        limiteProvisorioOutrosOrgaos,
        rotuloLimite: cotaPropriaInformada ? 'Cota própria da SENASP' : papelDoAItem === 'ADESAO' ? 'Quantidade aprovada da SENASP' : papelDoAItem === 'PARTICIPANTE' ? 'Quantidade registrada da SENASP' : undefined
      }}
      totalUG={baseSaldo}
      totalAllocated={totalAllocatedSum}
      remaining={remainingUGQty}
      percentAllocated={percentAllocated}
      rows={allocationRows}
      semUnidade={allocationExecution.semUnidade}
      contratadoItem={executionSummary.contratado}
      contratadoSemUnidade={contratadoSemUnidade}
      contratosAConferir={contratosAConferir}
      departments={departments}
      departmentsLoading={departmentsLoading}
      canManage={canManageAllocations && !limiteDaAlocacaoNaoCarregou}
      canInformUnits={canEditData && !limiteDaAlocacaoNaoCarregou}
      error={allocationError}
      onGoToContracts={() => setActiveTab('contratos')}
    />
    </>
  );

  const linkedContractsCount = enrichedOfficialLinks.length;
  const contractsCount = linkedContractsCount;

  return (
    <Instrument360Page>
      <Instrument360Head resumoNoCelular>
      <ItemHero
        arp={arp}
        item={item}
        onBack={onBack}
        backLabel={backLabel}
        isRefreshing={loading || conferindoUnidades || Boolean(adesoesDoItem.conferindo) || contractsLoading || syncingContracts}
        onRefresh={handleRefresh}
        metrics={{
          officialSaldo: officialCalculatedSaldo,
          itemTotalQty,
          totalEmpenhado: totalConsumidoEmpenho,
          empenhoConsumidoPercent,
          rawEmpenhoPercentRestante,
          saldoAdesoes: totalSaldoAdesoes,
          limiteAdesao: totalLimiteAdesao,
          valorFinanceiroDisponivel,
          valorFinanceiroConsumido,
          notasAVincular: leiturasDoEmpenho.some((l) => naoCarregou(l.query)) ? null : executionSummary.notasAVincular,
          notasCarregando: vinculosLoading,
          quantidadeAlocada: alocacoesComErro ? null : totalAllocatedSum,
          quantidadeTotalAta: item.quantidadeHomologadaItem || totalRegistrado,
          orgaosParticipantes: unidades.length,
          adesoesSemDados: !loading && !adesoesLoading && adesoesDoItem.origem === 'SEM_DADOS'
        }}
        referencia={comprasGovReferencia}
        onGoTo={(tab) => setActiveTab(tab)}
        verContratos={verContratos}
        onOpenAta={onOpenAta}
        origemDoPreco={precoPorTermo ? <OrigemDoPreco preco={precoDoItem} onInformar={abrirPreco} /> : undefined}
        verMais={ataDaCglic ? <InteresseGtiBotao fatias={fatiasGti} aberto={gtiAberto} onToggle={() => setGtiAberto((v) => !v)} /> : undefined}
      />

      {/* Gaveta entre o cartão e as abas; some junto com o cartão quando ele encolhe ao rolar. */}
      {ataDaCglic && <InteresseGtiNoTopo fatias={fatiasGti} aberto={gtiAberto} onFechar={() => setGtiAberto(false)} explicacao={EXPLICACAO_GTI.item} />}

      <Instrument360Tabs
        ref={tabsRef}
        tabs={[
          { id: 'quantitativos', label: 'Órgãos e quantitativos' },
          ...(verContratos ? [{ id: 'contratos' as const, label: `Contratos e empenhos (${contractsCount})` }] : []),
          { id: 'adesoes', label: adesoesDoItem.origem === 'SEM_DADOS' ? 'Adesões' : `Adesões (${adesoes.length})` },
          ...(comEmendas ? [{ id: 'emendas' as const, label: 'Emendas' }] : [])
        ]}
        active={activeTab}
        onSelect={(tab) => setActiveTab(tab)}
        idPrefix="item"
        ariaLabel="Seções do item"
      />
      </Instrument360Head>

      <FontesComFalhaAviso falhas={leituras.falhas} onTentar={() => void leituras.tentarDeNovo()} tentando={leituras.tentando} onde="do item" testIdPrefix="item360-fontes" />
      <TermoSemPrecoAviso preco={precoDoItem} onInformar={abrirPreco} />

      <Instrument360TabPanel idPrefix="item" activeTab={activeTab}>
        {activeTab === 'quantitativos' ? (
          ataDaCglic ? (
            <QuantitativosTab
              itemKey={canonicalItemKey}
              tituloItem={tituloItem}
              ataDaCglic={ataDaCglic}
              homologado={Number(item.quantidadeHomologadaItem) || 0}
              unidades={sortedUnidades}
              loading={loading || quantitativosLoading}
              error={error}
              origem={unidadesDoItem?.origem ?? 'API'}
              copiadoEm={unidadesDoItem?.copiadoEm ?? null}
              conferindo={conferindoUnidades}
              registradoSenasp={totalUGQty}
              baseSaldo={baseSaldo}
              contratadoSenasp={executionSummary.contratado}
              quantitativos={quantitativos}
              registradoAcima={registradoAcima}
              pdfDaAta={formatPncpAtaPdfUrl(arp.numeroControlePncpAta)}
              numeroAta={arp.numeroAtaRegistroPreco}
              uasgAta={arp.codigoUnidadeGerenciadora}
              ataProrrogada={ataFoiProrrogada(arp.dataVigenciaInicial, arp.dataVigenciaFinal)}
              pregaoItem={`${arp.numeroCompra ? `Pregão ${arp.numeroCompra}${arp.anoCompra ? `/${arp.anoCompra}` : ''} · ` : ''}item ${Number(item.numeroItem) || item.numeroItem}`}
              podeInformar={canEditData && !quantitativosNaoCarregaram}
              podeRemanejar={canManageAllocations && !quantitativosNaoCarregaram}
              alocado={alocacoesComErro ? null : totalAllocatedSum}
              totalUnidadesInternas={allocations.length}
              unidadesInternas={unidadesInternasDoItem}
              unidadesAlocadas={alocacoesComErro ? undefined : allocationRows}
              adesoes={adesoes}
              limiteAdesao={totalLimiteAdesao}
              relatorioContratos={relatorioContratos}
            />
          ) : (
            <QuantitativosOutroOrgaoTab
              itemKey={canonicalItemKey}
              tituloItem={tituloItem}
              papel={papelDoAItem === 'ADESAO' ? 'ADESAO' : 'PARTICIPANTE'}
              uasgGerenciadora={arp.codigoUnidadeGerenciadora}
              uasgSenasp={carteiraDaAta(arp)}
              unidades={sortedUnidades}
              loading={loading || quantitativosLoading || adesoesLoading}
              error={error}
              origem={unidadesDoItem?.origem ?? 'API'}
              copiadoEm={unidadesDoItem?.copiadoEm ?? null}
              conferindo={conferindoUnidades}
              quantidadeSenasp={totalUGQty}
              contratadoSenasp={executionSummary.contratado}
              quantitativos={quantitativos}
              adesoes={adesoes}
              podeInformar={canEditData && !quantitativosNaoCarregaram}
              podeRemanejar={canManageAllocations && !quantitativosNaoCarregaram}
              alocado={alocacoesComErro ? null : totalAllocatedSum}
              totalUnidadesInternas={allocations.length}
              unidadesInternas={unidadesInternasDoItem}
            />
          )
        ) : activeTab === 'contratos' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }} data-testid="contratos-tab">
              <div>
                <ItemExecutionSummaryStrip
                  summary={executionSummary}
                  referencia={comprasGovReferencia}
                  loading={contractsLoading && enrichedOfficialLinks.length === 0}
                  onVincularAosItens={canEditData ? abrirVinculacaoDoItem : undefined}
                />
              </div>

              {vinculosDesfeitos.length > 0 && (
                <NoticeBar tone="info" testId="vinculos-unidade-desfeitos">
                  {vinculosDesfeitos.length === 1 ? 'Esta nota ficou' : 'Estas notas ficaram'} sem quantidade neste item e
                  {vinculosDesfeitos.length === 1 ? ' saiu da unidade interna' : ' saíram da unidade interna'}:{' '}
                  {vinculosDesfeitos.map((v) => `${v.numero} (${v.unidade})`).join(', ')}. Defina a quantidade antes de escolher a unidade de novo.
                </NoticeBar>
              )}
              {saidasDaUnidade.length > 0 && (
                <NoticeBar tone="warning" testId="nota-saiu-da-unidade">
                  {saidasDaUnidade.map((x) => `A nota ${x.numero} saiu da unidade ${x.unidade}: a nova quantidade (${formatNumber(x.quantidade)} un) não cabe no saldo dela.`).join(' ')}
                </NoticeBar>
              )}
              {avisoUnidadesNaoCarregaram}
              {allocationError && (
                <NoticeBar tone="danger" testId="vinculo-unidade-erro">{allocationError}</NoticeBar>
              )}

              <ContractSuggestionsPanel
                suggestions={contractSuggestions}
                dismissed={dismissedContractSuggestions}
                loading={contractsLoading}
                error={contractsError}
                canEdit={canEditData}
                busy={dismissSuggestionMutation.isPending || restoreSuggestionMutation.isPending}
                onLink={handleLinkSuggestion}
                onDismiss={handleDismissSuggestion}
                onRestore={handleRestoreSuggestion}
              />

              <SectionHeader
                title="Vinculados"
                icon={<Building2 size={16} />}
                countBadge={linkedContractsCount}
                actions={canEditData ? (
                  <ActionButton action="vincular"
                    size="sm"
                    onClick={() => { setLinkingSuggestion(null); setIsLinkContractModalOpen(true); }}
                    title="Vincular a este item um contrato oficial existente da UASG"
                  >Vincular Contrato</ActionButton>
                ) : undefined}
              />

              {linkedContractsCount === 0 ? (
                <EmptyState
                  title="Nenhum contrato vinculado"
                  description="Vincule um contrato sugerido acima ou escolha um contrato oficial da UASG."
                  icon={<Building2 size={32} color="#94a3b8" />}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  {(() => {
                    const isGerenciadora = (u: string) => isGerenciadoraUasg(u, arp.codigoUnidadeGerenciadora);

                    const officialContractsList = enrichedOfficialLinks.map(oc => {
                      const parts = oc.contractKey.split('-');
                      const ano = parts.length >= 3 ? Number(parts[2]) : undefined;
                      return {
                        numeroContrato: oc.numeroContratoFormatado,
                        anoContrato: ano,
                        uasg: oc.uasg,
                        orgaoNome: oc.orgaoNome,
                        nomeRazaoSocialFornecedor: oc.fornecedorNome,
                        niFornecedor: oc.fornecedorCnpj,
                        numeroControlePncp: undefined,
                        linkVisualizacao: oc.linkPncp,
                        tipoUnidade: isGerenciadora(oc.uasg) ? 'GERENCIADORA' : 'PARTICIPANTE',
                        quantidadeContratada: oc.quantidadeContratada,
                        dataVigenciaFim: oc.dataVigenciaFim,
                        statusVigencia: oc.statusVigencia,
                        _isOfficialLink: true,
                        _linkId: oc.linkId,
                        _origem: oc.origem,
                        contractKey: oc.contractKey
                      };
                    });

                    const deduplicateContractsList = (list: any[]) => {
                      const map = new Map<string, any>();
                      list.forEach((c, idx) => {
                        const canKey = c.contractKey || getCanonicalContractKey(c.numeroContrato, c.anoContrato, c.numeroControlePncp) || `contract-${idx}`;
                        if (!map.has(canKey)) {
                          map.set(canKey, c);
                        } else {
                          const existing = map.get(canKey)!;
                          map.set(canKey, {
                            ...existing,
                            ...c,
                            _isOfficialLink: existing._isOfficialLink || c._isOfficialLink,
                            _linkId: existing._linkId || c._linkId,
                            _origem: existing._origem || c._origem,
                            contractKey: existing.contractKey || c.contractKey,
                            quantidadeContratada: c.quantidadeContratada ?? existing.quantidadeContratada,
                            linkVisualizacao: existing.linkVisualizacao || c.linkVisualizacao
                          });
                        }
                      });
                      return Array.from(map.values());
                    };

                    return [
                      {
                        title: 'Contratos vinculados',
                        list: deduplicateContractsList([
                          ...officialContractsList
                        ])
                      }
                    ];
                  })().map((section, sidx) => (
                    <div key={`contract-sec-${sidx}`} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      {section.list.length === 0 ? (
                        <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem', background: '#ffffff', borderRadius: '6px', border: '1px dashed #cbd5e1' }}>
                          Nenhum contrato localizado para este grupo.
                        </div>
                      ) : (
                        <div className="table-container" style={{ marginTop: 0, overflowX: 'auto', background: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                          <table className="custom-table carteira-stack" style={{ margin: 0 }}>
                            <thead>
                              <tr>
                                <th style={{ width: '40px' }}></th>
                                <th>Número do contrato</th>
                                <th>Unidades internas</th>
                                <th>Qtd. contratada</th>
                                <th>Empenhado</th>
                                <th>A empenhar</th>
                                <th style={{ whiteSpace: 'nowrap' }}>Vigência até</th>
                                <th style={{ textAlign: 'center' }}>Ação</th>
                              </tr>
                            </thead>
                            <tbody>
                              {section.list.map((c: any, idx) => {
                                const contractUrl = c.linkVisualizacao || getContractPncpUrl(c);
                                const canKey = c.contractKey || getCanonicalContractKey(c.numeroContrato, c.anoContrato, c.numeroControlePncp);
                                const isExpanded = !!expandedContracts[c.numeroContrato] || !!expandedContracts[canKey];

                                const displayNumeroContrato = (() => {
                                  const num = c.numeroContrato;
                                  if (!num) return '-';
                                  if (num.includes('/')) return num;
                                  if (/^\d{4}NE/i.test(num)) return num;
                                  return c.anoContrato ? `${num}/${c.anoContrato}` : num;
                                })();

                                const isGer = isGerenciadoraUasg(c.uasg, arp.codigoUnidadeGerenciadora) || c.tipoUnidade === 'GERENCIADORA';
                                const contractUasg = c.uasg || (isGer ? (arp.codigoUnidadeGerenciadora || '200331') : '');
                                const matchedUnit = unidades.find(u => String(u.codigoUnidade).trim() === String(contractUasg).trim());
                                const cadastroDoOrgao = isGer ? undefined : cadastroUasgs.get(String(contractUasg).trim());
                                const resolvedOrgaoName = isGer
                                  ? (arp.nomeOrgao || arp.nomeUnidadeGerenciadora || c.orgaoNome)
                                  : (cadastroDoOrgao?.nome || matchedUnit?.nomeUnidade || (c.orgaoNome && !c.orgaoNome.includes('SECRETARIA NACIONAL') ? c.orgaoNome : `Órgão Participante`));
                                const localDoOrgao = cadastroDoOrgao ? localDaUasg(cadastroDoOrgao) : null;
                                // Matriz e filial contam como o mesmo fornecedor: compara a raiz do CNPJ (8 primeiros dígitos).
                                const raizCnpj = (ni: unknown) => String(ni ?? '').replace(/\D/g, '').slice(0, 8);
                                const raizContrato = raizCnpj(c.niFornecedor);
                                const raizItem = raizCnpj(item.niFornecedor);
                                // Sem CNPJ de um dos lados, compara o nome; na dúvida, mostra o fornecedor.
                                const fornecedorDiferente = raizContrato && raizItem
                                  ? raizContrato !== raizItem
                                  : !!c.nomeRazaoSocialFornecedor && c.nomeRazaoSocialFornecedor.trim().toUpperCase() !== String(item.nomeRazaoSocialFornecedor ?? '').trim().toUpperCase();
                                const qtdDoContrato = c._isOfficialLink && c.contractKey ? quantidadePorContrato.get(c.contractKey) : undefined;

                                return (
                                  <React.Fragment key={`${c.numeroContrato}-${idx}`}>
                                    <tr
                                      data-testid={`vinculado-row-${idx}`}
                                      className={c.contractKey ? 'carteira-row-link' : undefined}
                                      onClick={c.contractKey ? abrirAoClicarNaLinha(() => navigate(`/contratos/${encodeURIComponent(c.contractKey)}`)) : undefined}
                                      style={{ background: isExpanded ? '#f8fafc' : 'transparent' }}
                                    >
                                      <td data-role="expand" style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                                        <ActionButton action={isExpanded ? 'recolher' : 'expandir'} iconOnly label={isExpanded ? "Recolher empenhos" : "Expandir empenhos"}
                                          onClick={() => toggleContractExpansion(c)}
                                          expanded={isExpanded}
                                        />
                                      </td>
                                      <td data-label="Contrato" style={{ fontWeight: 700, fontSize: '0.85rem', whiteSpace: 'nowrap', color: 'var(--primary)' }}>
                                        {c.contractKey ? (
                                          <CarteiraIdLink
                                            onClick={() => navigate(`/contratos/${encodeURIComponent(c.contractKey)}`)}
                                            label={`Abrir o contrato ${displayNumeroContrato}`}
                                            title="Ver detalhes do contrato"
                                            testId={`vinculado-open-${idx}`}
                                          >
                                            {displayNumeroContrato}
                                          </CarteiraIdLink>
                                        ) : (
                                          displayNumeroContrato
                                        )}
                                        {/* Unidade e fornecedor já estão no topo: só aparecem quando diferem (contrato de participante, outra empresa). */}
                                        {!isGer && (
                                          <div style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)', whiteSpace: 'normal', marginTop: '0.15rem' }} data-testid={`vinculado-orgao-local-${idx}`}>
                                            {cadastroDoOrgao || !contractUasg ? resolvedOrgaoName : ''}{contractUasg ? `${cadastroDoOrgao ? ' · ' : ''}UASG ${contractUasg}` : ''}{localDoOrgao ? ` · ${localDoOrgao}` : ''}
                                            <span style={{ marginLeft: '0.35rem' }}>
                                              <StatusBadge label="Participante" variant="neutral" size="sm" dot={false} />
                                            </span>
                                          </div>
                                        )}
                                        {fornecedorDiferente && (
                                          <div style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)', whiteSpace: 'normal', marginTop: '0.15rem' }} data-testid={`vinculado-fornecedor-${idx}`}>
                                            {c.nomeRazaoSocialFornecedor}{c.niFornecedor ? ` · CNPJ ${formatCnpj(c.niFornecedor)}` : ''}
                                          </div>
                                        )}
                                      </td>
                                      <td data-label="Unidades internas" style={{ fontSize: '0.8rem' }}>
                                        {qtdDoContrato ? (
                                          <UnidadesDoContratoCelula
                                            q={qtdDoContrato}
                                            onAbrir={
                                              canLinkEmpenhos
                                                ? () => setContratoDividindo({ contractKey: qtdDoContrato.contractKey, numeroContrato: displayNumeroContrato, quantidade: qtdDoContrato })
                                                : undefined
                                            }
                                          />
                                        ) : (
                                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                                        )}
                                      </td>
                                      <td data-label="Qtd. contratada" style={{ fontFamily: 'monospace', fontSize: '0.88rem', fontWeight: 700, color: c.quantidadeContratada != null ? 'var(--success)' : 'var(--text-muted)' }}>
                                        {qtdDoContrato ? (
                                          <QuantidadeContratadaCelula
                                            q={qtdDoContrato}
                                            onAjustar={
                                              canEditData
                                                ? () => setContratoAjustando({ contractKey: qtdDoContrato.contractKey, numeroContrato: displayNumeroContrato, quantidade: qtdDoContrato, linkPortal: contractUrl || undefined })
                                                : undefined
                                            }
                                          />
                                        ) : c.quantidadeContratada != null ? (
                                          <span>{formatNumber(c.quantidadeContratada)}</span>
                                        ) : (
                                          <span style={{ fontSize: '0.76rem', fontWeight: 500, color: 'var(--text-muted)' }} title="Aguardando sincronização de dados abertos">
                                            N/D (Aguardando sincronização)
                                          </span>
                                        )}
                                        {c.contractKey && renovadoDoItem.get(c.contractKey) && (
                                          <div
                                            data-testid={`vinculado-renovado-${idx}`}
                                            title="Renovado na prorrogação do contrato: entra no a empenhar, não consome a ata"
                                            style={{ fontFamily: 'var(--font-family)', fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-main)', marginTop: '0.15rem' }}
                                          >
                                            {renovadoDoItem.get(c.contractKey)!.termos.map((t) => (
                                              <div key={t.numeroTermo}>
                                                + <b>{formatNumber(t.quantidade)}</b> no {nomeDoTermo(t.numeroTermo)} (SEI {t.numeroSei})
                                              </div>
                                            ))}
                                            {c.quantidadeContratada != null && (
                                              <div style={{ color: 'var(--text-muted)' }}>Total do contrato: {formatNumber(c.quantidadeContratada + renovadoDoContrato(c.contractKey))}</div>
                                            )}
                                          </div>
                                        )}
                                      </td>
                                      {(() => {
                                        const renovado = renovadoDoContrato(c.contractKey);
                                        const exec = summarizeContractExecution(
                                          c.quantidadeContratada == null ? null : c.quantidadeContratada + renovado,
                                          empenhoDoItem.porContrato.get(c.contractKey || '')
                                        );
                                        return (
                                          <>
                                            <td data-label="Empenhado" style={{ fontFamily: 'monospace', fontSize: '0.88rem', fontWeight: 700 }}>
                                              {formatNumber(exec.empenhado)}
                                              {exec.aVincular > 0 && (
                                                <div style={{ fontFamily: 'inherit', fontWeight: 500, fontSize: '0.75rem', color: 'var(--warning)' }}>
                                                  {exec.aVincular} {exec.aVincular === 1 ? 'nota a vincular' : 'notas a vincular'}
                                                </div>
                                              )}
                                              {exec.semItens && (
                                                <div style={{ fontFamily: 'inherit', fontWeight: 500, fontSize: '0.75rem', color: 'var(--text-muted)' }} title="O contrato não tem itens na fonte: as notas não são divididas por item">
                                                  sem divisão por item
                                                </div>
                                              )}
                                            </td>
                                            <td data-label="A empenhar" style={{ fontFamily: 'monospace', fontSize: '0.88rem', fontWeight: 700, color: exec.aEmpenhar != null && exec.aEmpenhar < 0 ? 'var(--danger)' : undefined }}>
                                              {exec.aEmpenhar != null ? formatNumber(exec.aEmpenhar) : <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>N/D</span>}
                                            </td>
                                          </>
                                        );
                                      })()}
                                      <td data-label="Vigência até" style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem' }}>
                                          {c.dataVigenciaFim ? (
                                            <span style={{ color: c.statusVigencia === 'Expirado' ? 'var(--danger)' : 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{formatDate(c.dataVigenciaFim)}</span>
                                          ) : (
                                            <span style={{ color: 'var(--text-muted)' }}>-</span>
                                          )}
                                          {/* Só alertas: contrato vigente mostra apenas a data. */}
                                          {c.dataVigenciaFim && (c.statusVigencia === 'Expirado' || c.statusVigencia === STATUS_A_VENCER) && (
                                            <StatusBadge
                                              label={c.statusVigencia === 'Expirado' ? 'Expirado' : formatStatusVigencia(STATUS_A_VENCER)}
                                              variant={c.statusVigencia === 'Expirado' ? 'danger' : 'warning'}
                                              size="sm"
                                              dot={false}
                                            />
                                          )}
                                          {c._isOfficialLink && <OrigemVinculoBadge origem={c._origem} />}
                                          {c._isOfficialLink && <VinculoAConferirAviso itemKey={canonicalItemKey} contractKey={c.contractKey} formato="selo" />}
                                        </div>
                                      </td>
                                      <td data-role="action" style={{ textAlign: 'center' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                                          {contractUrl ? (
                                            <AppButton
                                              variant="outline"
                                              size="sm"
                                              
                                              icon={<ExternalLink size={15} />}
                                              onClick={() => window.open(contractUrl, '_blank', 'noopener,noreferrer')}
                                              title="Abrir o contrato no portal oficial"
                                            >
                                              <span className="payment-action-label">Portal oficial</span>
                                            </AppButton>
                                          ) : null}
                                          {canEditData && c._isOfficialLink && c._linkId && (
                                            <ActionButton action="desvincular"
                                              size="sm"
                                              onClick={() => handleUnlinkOfficialContract(c._linkId, c.contractKey, c.numeroContrato, c._origem)}
                                              disabled={unlinkContractMutation.isPending}
                                              title="Desvincular contrato deste item"
                                            >
                                              <span className="payment-action-label">Desvincular</span>
                                            </ActionButton>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                    
                                    {isExpanded && (
                                      <tr className="carteira-expanded">
                                        <td colSpan={8} style={{ padding: '0 0 1rem 0', background: '#f8fafc' }}>
                                          <div className="item-expanded-panel" style={{ padding: '1rem', marginLeft: '2.5rem', marginRight: '1rem', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                                            <ContractEmpenhosPanel
                                              numeroItem={parseInt(String(item.numeroItem), 10)}
                                              contratado={c.quantidadeContratada == null ? null : c.quantidadeContratada + renovadoDoContrato(c.contractKey)}
                                              execucao={empenhoDoItem.porContrato.get(c.contractKey || '')}
                                              loading={vinculosLoading}
                                              canLinkEmpenhos={canLinkEmpenhos}
                                              allocationOptions={allocationRows.map((a) => ({
                                                id: a.id,
                                                unitName: a.unitName,
                                                saldoQty: a.allocatedQty - a.empenhado
                                              }))}
                                              unidadesDoContrato={(unidadesPorContrato.get(c.contractKey || '') ?? []).map((id) => {
                                                const unitName = allocations.find((a) => a.id === id)?.unitName ?? '';
                                                const parte = quantidadePorContrato.get(c.contractKey || '')?.unidades.find((u) => u.unidade.trim().toLowerCase() === unitName.trim().toLowerCase());
                                                // A renovação segue a divisão do contrato (D5): a parte da unidade cresce na mesma proporção.
                                                const qc = quantidadePorContrato.get(c.contractKey || '');
                                                const extra = qc
                                                  ? renovadoPorUnidade([{ renovado: renovadoDoContrato(c.contractKey), quantidadeUsada: qc.quantidadeContratada ?? 0, unidades: qc.unidades }]).get(unitName.trim().toLowerCase()) ?? 0
                                                  : 0;
                                                return { id, unitName, contratado: (parte?.quantidade ?? 0) + extra };
                                              })}
                                              linkedAllocationId={(numero) => empenhoLinks[numero] || ''}
                                              onLinkAllocation={handleLinkEmpenho}
                                              onVincularAosItens={canEditData ? setNotaParaVincular : undefined}
                                              onInformarQuantidade={canEditData ? handleInformarQuantidade : undefined}
                                              onConferirQuantidades={canEditData ? handleConferirQuantidades : undefined}
                                              gravandoQuantidade={acoesQuantidade.informar.isPending ? acoesQuantidade.informar.variables?.contratoEmpenhoId : null}
                                              busy={saveEmpenhoLinksMutation.isPending || acoesQuantidade.conferir.isPending}
                                            />
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr style={{ background: '#f8fafc', fontWeight: 700 }} data-testid="vinculados-total">
                                <td colSpan={3} style={{ textAlign: 'right', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total</td>
                                <td style={{ fontFamily: 'monospace' }}>{formatNumber(executionSummary.contratado)}</td>
                                <td style={{ fontFamily: 'monospace' }}>{formatNumber(executionSummary.empenhado)}</td>
                                <td style={{ fontFamily: 'monospace', color: executionSummary.aEmpenhar < 0 ? 'var(--danger)' : undefined }}>
                                  {formatNumber(executionSummary.aEmpenhar)}
                                </td>
                                <td colSpan={2}></td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
          </div>
        ) : activeTab === 'emendas' ? (
          <EmendasDoItemTab itemKey={canonicalItemKey} podeVerContratos={verContratos} />
        ) : (
          <AdesoesTab
            adesoesLoading={adesoesLoading || loading}
            adesoesError={adesoesError}
            adesoes={adesoes}
            origem={adesoesDoItem.origem}
            copiadoEm={adesoesDoItem.copiadoEm}
            conferindo={Boolean(adesoesDoItem.conferindo)}
            item={item}
            totalAdesaoAprovada={totalAdesaoAprovada}
            limiteAdesao={totalLimiteAdesao}
            itemKey={canonicalItemKey}
            quantitativos={quantitativos}
            adesoesNoLimite={adesoesDoLimite}
            podeDecidir={canManageAllocations && !quantitativosNaoCarregaram}
          />
        )}
      </Instrument360TabPanel>

      {/* Modal de Vínculo com Contrato Oficial da UASG (Fase 6.2) */}
      <LinkContractModal
        isOpen={isLinkContractModalOpen}
        onClose={handleCloseLinkContractModal}
        initialContract={linkingSuggestion ? suggestionToContractRecord(linkingSuggestion) : null}
        itemKey={canonicalItemKey}
        numeroAta={arp.numeroAtaRegistroPreco}
        numeroItem={item.numeroItem}
        uasg={arp.codigoUnidadeGerenciadora}
        uasgCarteira={carteiraDaAta(arp)}
        itemUnitPrice={item.valorUnitario}
        existingLinkedContractKeys={enrichedOfficialLinks.map(l => l.contractKey)}
        compraDaAta={buildItemSuggestionCriteria(arp, item).compra}
      />

      {/* Quantidade contratada ajustada e unidades do contrato no item (migration 103). */}
      <AjustarQuantidadeModal
        itemKey={canonicalItemKey}
        tituloItem={tituloItem}
        contrato={contratoAjustando}
        cota={baseSaldo}
        consumoOutros={executionSummary.contratado - (contratoAjustando?.quantidade.quantidadeContratada ?? 0)}
        onFechar={() => setContratoAjustando(null)}
      />
      <UnidadesDoContratoModal
        itemKey={canonicalItemKey}
        tituloItem={tituloItem}
        // O contrato como está agora (depois de um conflito de edição, a leitura nova traz a divisão gravada).
        contrato={
          contratoDividindo
            ? {
                ...contratoDividindo,
                quantidade: contratadoDoItem?.contratos.find((c) => c.contractKey === contratoDividindo.contractKey) ?? contratoDividindo.quantidade
              }
            : null
        }
        allocations={allocations}
        unidades={contratadoDoItem.unidades}
        nomeDaUnidade={(sigla) => departments.find((d) => d.sigla.trim().toLowerCase() === sigla.trim().toLowerCase())?.nomeCompleto}
        podeEditar={canLinkEmpenhos}
        onFechar={() => setContratoDividindo(null)}
      />

      {/* "Vincular aos itens" de uma nota do contrato: a mesma janela do Contrato 360 e de Vínculos. */}
      <VincularAosItensDialog
        nota={notaParaVincular}
        numeroContrato={
          enrichedOfficialLinks.find((l) => l.contractKey === notaParaVincular?.contractKey)?.numeroContratoFormatado ?? notaParaVincular?.contractKey ?? ''
        }
        onFechar={() => setNotaParaVincular(null)}
      />

      <InformarPrecoDoTermoModal
        aberto={informandoPreco}
        itemKey={canonicalItemKey}
        tituloItem={tituloItem}
        precoAtual={Number(item.valorUnitario) || 0}
        seiSugerido={precoDoItem.semLeitura?.sei ?? precoDoItem.vigente?.sei ?? null}
        onFechar={() => setInformandoPreco(false)}
      />
    </Instrument360Page>
  );
};
