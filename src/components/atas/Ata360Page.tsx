import React from 'react';
import { useParams } from 'react-router-dom';
import { useBackTarget, useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { AlertTriangle, Layers, Link2, ListTodo } from 'lucide-react';
import { buildAtaItemPath, uasgFromAtaKey, useAta, useAtaItemSaldos, useAtaLinkedContracts } from '../../hooks/useAta';
import { useAtaTaskPlan } from '../../hooks/useAtaTaskPlan';
import { useAssignedManagementScope } from '../../hooks/useAssignedManagementScope';
import { useAuth } from '../../context/AuthContext';
import { semContratos } from '../../types/rbac';
import { InstrumentPageState } from '../instrument360/InstrumentPageState';
import { Ata360Header } from './Ata360Header';
import { EXPLICACAO_GTI, InteresseGtiBotao, InteresseGtiNoTopo } from '../gti/InteresseGti';
import { ROTULO_GTI_ATAS, useFatiasGtiDaAtaLeitura } from '../../hooks/useGruposGti';
import { useAtaManager } from '../../hooks/useAtaManagers';
import { ROTULO_AVISOS_RESOLVIDOS, useAvisosResolvidos } from '../../hooks/useAvisosResolvidos';
import { useVinculosAConferir } from '../../hooks/useVinculosAConferir';
import { ROTULO_SALDO_ITENS } from '../../hooks/useAtasPortfolio';
import { FontesComFalhaAviso } from '../fonte/FontesComFalhaAviso';
import { naoCarregou, useLeiturasComFalha, type LeituraDaTela } from '../fonte/useLeiturasComFalha';
import { EscopoNaoConferido, escopoNaoConferido } from '../instrument360/EscopoNaoConferido';
import { chaveAtaGti } from '../../config/gruposGti';
import { AtaActionQueue, type Ata360Tab } from './AtaActionQueue';
import { useAtaActionQueue } from '../../hooks/useAtaActionQueue';
import { Instrument360Head } from '../instrument360/Instrument360Head';
import { Instrument360Tabs } from '../instrument360/Instrument360Tabs';
import { AtaItemsTable } from './AtaItemsTable';
import { AtaLinkedContracts } from './AtaLinkedContracts';
import { AtaTasksSection } from './AtaTasksSection';
import { InstrumentSection } from '../instrument360/InstrumentSection';
import { Instrument360Page } from '../instrument360/Instrument360Page';
import { Instrument360TabPanel } from '../instrument360/Instrument360TabPanel';
import { useInstrumentTab } from '../instrument360/useInstrumentTab';
import { LinkContractModal, type LinkableAtaItemOption } from '../modals/LinkContractModal';
import { useUnlinkContractFromItem } from '../../hooks/useUnlinkContractFromItem';
import { ActionButton, AppButton, useToast, useConfirmDialog } from '../../design-system';
import { normalizeItemKey } from '../../utils/itemKeyUtils';
import type { EnrichedArpItemContract } from '../../types/arpContractLinks';
import { UASG_LINK_LEGADO } from '../../config/unidadesGestoras';
import { quantidadeBaseSenasp } from '../../utils/quantitativoSenasp';
import { mensagemDesvincular } from '../../utils/vinculoAutomatico';
import { ataDeOutroOrgao, carteiraDaAta, chaveGestaoDaArp } from '../../utils/ataIdentidade';
import { useFornecedorAtaPncp } from '../../hooks/useFornecedorAtaPncp';
import { IndicarFornecedorModal } from './IndicarFornecedorModal';
import { AtaReajusteTab } from './reajuste/AtaReajusteTab';
import { contarComAcao, quadroDoCartao, type SaldoDoItem } from './reajuste/reajusteRotulos';
import { ROTULO_REAJUSTE_ATAS, useReajusteDaAta } from '../../hooks/useReajusteAtas';
import { FileText, TrendingUp } from 'lucide-react';
import { ROTULO_DOCUMENTOS_ATA, useAjustesDaAta, useDocumentosDaAta } from '../../hooks/useAtaDocumentos';
import { AtaAditivosTab } from './aditivos/AtaAditivosTab';
import { contarPendencias } from '../../services/ataDocumentosService';
import { usePrazoDaAta } from '../../hooks/useAtaPrazoEntrega';
import { PrazoDaAtaModal } from './PrazoDaAtaModal';
import { ImportarRelatorioContratosModal } from './ImportarRelatorioContratosModal';
import { PrazoNoCartaoDaAta, itemDoPrazoDaAta } from './prazoDaAtaPartes';

const TAB_IDS: Ata360Tab[] = ['acoes', 'plano', 'itens', 'contratos', 'reajuste', 'aditivos'];
// Gestor de Saldo (domínio de alocações) só precisa chegar aos itens da ata.
const SALDOS_TAB_IDS: Ata360Tab[] = ['itens'];
// Gestor de emendas: os itens e o reajuste só para consulta, porque o preço previsto do quadro do parlamentar usa
// esse reajuste (decisão de 25/10/2026). Sem ações, plano e contratos.
const EMENDAS_TAB_IDS: Ata360Tab[] = ['itens', 'reajuste'];

interface Ata360PageProps {
  ataKeyOverride?: string;
  uasg?: string;
}

export const Ata360Page: React.FC<Ata360PageProps> = ({ ataKeyOverride, uasg: uasgProp }) => {
  const { ataKey: paramAtaKey } = useParams<{ ataKey: string }>();
  const navigate = useNavigateWithOrigin();
  const back = useBackTarget({ path: '/atas', label: 'Voltar para Carteira' });
  const ataKey = ataKeyOverride || (paramAtaKey ? decodeURIComponent(paramAtaKey) : undefined);
  // A chave canônica é "NUMERO-UASG" (ex.: 00059/2025-200331): sem prop, usa a UASG da chave.
  const uasg = uasgProp || uasgFromAtaKey(ataKey) || UASG_LINK_LEGADO;

  const { arp, itens, isLoading, isError, error, refetch } = useAta(ataKey, uasg);
  // Interesse por GTI da ata (só nas atas da SENASP): a fatia é pelo valor de todos os itens (migration 141).
  // Só as fatias desta ata (antes, as de todas as atas); de outro órgão não tem GTI e nem lê.
  const { fatias: fatiasGtiPorAta, consulta: fatiasGtiQuery } = useFatiasGtiDaAtaLeitura(arp?.numeroAtaRegistroPreco, arp?.codigoUnidadeGerenciadora, {
    enabled: Boolean(arp && !ataDeOutroOrgao(arp))
  });
  const fatiasGti = arp && !ataDeOutroOrgao(arp) ? fatiasGtiPorAta.get(chaveAtaGti(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora)) : undefined;
  const [gtiAberto, setGtiAberto] = React.useState(false);
  const { saldos, isLoading: loadingSaldos, consulta: saldosQuery } = useAtaItemSaldos(arp?.numeroAtaRegistroPreco, uasg);
  const saldoNaoCarregou = naoCarregou(saldosQuery);
  // Carteira da CGLIC da ata (nas de outros órgãos, a UASG da SENASP): dela vêm contratos, gestores e escopo.
  const carteira = arp ? carteiraDaAta(arp) : uasg;
  const chaveGestao = arp ? chaveGestaoDaArp(arp) : '';
  const { linkedContracts, isLoading: loadingLinks, leituras: leiturasDosContratos } = useAtaLinkedContracts(arp?.numeroAtaRegistroPreco, uasg, carteira);
  const taskPlanQuery = useAtaTaskPlan(chaveGestao, Boolean(arp));
  const { data: taskPlan = null, isLoading: loadingTaskPlan } = taskPlanQuery;
  // Mesmas consultas (e o mesmo cache) do cabeçalho e da fila de ações: aqui só para a faixa "não carregou".
  const gestorQuery = useAtaManager(chaveGestao);
  const { consulta: avisosResolvidosQuery } = useAvisosResolvidos();
  const { consulta: vinculosAConferirQuery } = useVinculosAConferir();

  // Ata publicada no PNCP sem fornecedor (atas_fornecedor_pncp): pendência, indicação do coordenador e conferência.
  const fornecedorPncp = useFornecedorAtaPncp();
  const registroFornecedor = arp?.numeroControlePncpAta ? fornecedorPncp.porControle.get(arp.numeroControlePncpAta) ?? null : null;
  const [indicarAberto, setIndicarAberto] = React.useState(false);

  // Escopo ASSIGNED do perfil "gestor" (ata_managers/arp_item_contract_links —
  // ver useAssignedManagementScope.ts), mesma guarda de deep-link já aplicada
  // no Contract360Page para /contratos/:contractKey.
  const queue = useAtaActionQueue(arp, saldos, taskPlan, { registro: registroFornecedor, itensNoBanco: itens.length });

  const { role, user } = useAuth();
  // Prazo de entrega do TR (migrations 301 e 302): o gestor da ata ou o coordenador confirmam; nas atas de outro órgão
  // (participante), o TR é o da gerenciadora e o prazo vale para os contratos da SENASP.
  const prazoQuery = usePrazoDaAta(chaveGestao, Boolean(arp));
  const prazoDaAta = prazoQuery.data ?? null;
  const podeConfirmarPrazo = Boolean(arp) && (role === 'admin' || (role === 'gestor' && Boolean(user?.id) && gestorQuery.data?.gestorUserId === user?.id));
  const [prazoAberto, setPrazoAberto] = React.useState(false);
  const filaComPrazo = React.useMemo(() => {
    const comPrazoNaAta = Boolean(arp) && !prazoQuery.isLoading && !prazoQuery.isError;
    const item = comPrazoNaAta ? itemDoPrazoDaAta(prazoDaAta, linkedContracts.length > 0, chaveGestao) : null;
    return item ? { ...queue, items: [...queue.items, item], counts: { ...queue.counts, [item.severity]: queue.counts[item.severity] + 1 } } : queue;
  }, [queue, prazoDaAta, arp, prazoQuery.isLoading, prazoQuery.isError, linkedContracts.length, chaveGestao]);
  const saldosOnly = semContratos(role);
  const abasDoPerfil = role === 'gestor_emendas' ? EMENDAS_TAB_IDS : SALDOS_TAB_IDS;
  // Reajuste dos preços registrados (migrations 158 e 159): só nas atas gerenciadas pela SENASP, fora do gestor de saldo.
  const comReajuste = Boolean(arp && !ataDeOutroOrgao(arp)) && role !== 'gestor_saldos';
  const reajusteQuery = useReajusteDaAta(arp?.numeroAtaRegistroPreco, arp?.codigoUnidadeGerenciadora, { enabled: comReajuste });
  // Aditivos da ata no PNCP (migration 327): vale para gerenciadora, participante e adesão, fora do gestor de saldo.
  const documentosQuery = useDocumentosDaAta(arp?.numeroAtaRegistroPreco, arp?.codigoUnidadeGerenciadora, { enabled: Boolean(arp) && !saldosOnly });
  const ajustesQuery = useAjustesDaAta(arp?.numeroAtaRegistroPreco, arp?.codigoUnidadeGerenciadora, { enabled: Boolean(arp) && !saldosOnly });
  const pendenciasDosAditivos = contarPendencias(documentosQuery.data);
  const saldosDoReajuste: SaldoDoItem[] = React.useMemo(
    () => (saldos as any[]).map((s) => ({ numeroItem: String(s.numero_item ?? s.numeroItem ?? ''), saldo: Number(s.saldo_disponivel) || 0 })),
    [saldos]
  );
  const { activeTab, goToTab, tabsRef } = useInstrumentTab<Ata360Tab>({
    tabs: saldosOnly ? abasDoPerfil : TAB_IDS,
    defaultTab: saldosOnly ? 'itens' : 'acoes'
  });
  const { ataKeys: assignedAtaKeys, isLoading: loadingScope, leituras: leiturasDoEscopo } = useAssignedManagementScope(carteira);
  const isScopedRole = role === 'gestor';
  const isOwnAta = Boolean(arp && assignedAtaKeys?.includes(chaveGestao));
  // Mesma regra das RPCs link/unlink_contract_to_item_atomic (has_role gestor/admin)
  const canEditLinks = role === 'admin' || role === 'gestor';
  // Relatório da ata do Contratos.gov.br (migration 325): mesma regra da RPC importar_relatorio_ata (has_role gestor).
  const podeImportarRelatorio = role === 'admin' || role === 'gestor';
  const [importandoRelatorio, setImportandoRelatorio] = React.useState(false);
  // O quantitativo SENASP dos itens é gravado em segundo plano (pelo servidor, de hora em hora); a tela só lê.

  // Uma fonte que falha não vira "0% consumido", "sem plano" ou "nenhum contrato": a faixa diz o que não carregou.
  // O gestor de saldo vê só os itens: a faixa fica com o saldo e o GTI.
  const leiturasDaTela: LeituraDaTela[] = [
    { rotulo: ROTULO_SALDO_ITENS, query: saldosQuery },
    { rotulo: ROTULO_GTI_ATAS, query: fatiasGtiQuery },
    ...(saldosOnly
      ? []
      : [
          ...leiturasDosContratos,
          { rotulo: 'plano de gestão da ata', query: taskPlanQuery },
          { rotulo: 'gestor da ata', query: gestorQuery },
          { rotulo: 'atas sem fornecedor no PNCP', query: fornecedorPncp.consulta },
          { rotulo: ROTULO_AVISOS_RESOLVIDOS, query: avisosResolvidosQuery },
          { rotulo: 'vínculos a conferir', query: vinculosAConferirQuery },
          ...(comReajuste ? [{ rotulo: ROTULO_REAJUSTE_ATAS, query: reajusteQuery.consulta }] : []),
          { rotulo: ROTULO_DOCUMENTOS_ATA, query: documentosQuery.consulta },
          { rotulo: 'ajustes dos aditivos', query: ajustesQuery.consulta }
        ])
  ];
  const leituras = useLeiturasComFalha(leiturasDaTela);

  const [isLinkModalOpen, setIsLinkModalOpen] = React.useState(false);
  const unlinkMutation = useUnlinkContractFromItem();
  const toast = useToast();
  const confirm = useConfirmDialog();
  const [unlinkingId, setUnlinkingId] = React.useState<string | null>(null);

  const podeIndicarFornecedor = fornecedorPncp.podeIndicar && Boolean(registroFornecedor);
  const abrirIndicar = podeIndicarFornecedor ? () => setIndicarAberto(true) : undefined;
  const indicarFornecedor = async (input: { fornecedorIdentificador: string; comoConfirmou: string }) => {
    if (!registroFornecedor) return;
    await fornecedorPncp.indicar.mutateAsync({ numeroControlePncp: registroFornecedor.numeroControlePncp, ...input });
    setIndicarAberto(false);
    toast.success('Fornecedor indicado. Os itens entram na próxima sincronização de atas.');
  };
  const desfazerIndicacao = async () => {
    if (!registroFornecedor) return;
    const ok = await confirm({
      title: 'Desfazer indicação do fornecedor',
      message: `A ata ${registroFornecedor.numeroAta} volta a ficar sem fornecedor e sem itens até nova indicação ou até o Compras.gov.br publicar a ata.`,
      confirmLabel: 'Desfazer',
      tone: 'danger'
    });
    if (!ok) return;
    try {
      await fornecedorPncp.desfazer.mutateAsync(registroFornecedor.numeroControlePncp);
      toast.success('Indicação desfeita.');
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível desfazer a indicação.');
    }
  };

  const handleUnlink = async (link: EnrichedArpItemContract) => {
    const ok = await confirm({
      title: 'Desvincular contrato',
      message: mensagemDesvincular(link.numeroContratoFormatado, link.itemKey.split('-').pop() || '', link.origem),
      confirmLabel: 'Desvincular',
      tone: 'danger'
    });
    if (!ok) return;
    setUnlinkingId(link.linkId);
    try {
      await unlinkMutation.mutateAsync({ linkId: link.linkId, itemKey: link.itemKey, contractKey: link.contractKey });
    } catch (err: any) {
      if (err?.code === 'UNAUTHORIZED' || err?.sqlState === '42501') {
        toast.error('Acesso negado: operação restrita a gestores e administradores do CGLIC.');
      } else {
        toast.error(`Erro ao desvincular contrato: ${err?.message || 'Erro desconhecido'}`);
      }
    } finally {
      setUnlinkingId(null);
    }
  };

  if (isLoading) {
    return <InstrumentPageState kind="loading" title="Carregando Visão 360° da Ata..." message="Sincronizando dados oficiais da Ata de Registro de Preços." />;
  }

  if (isError) {
    return (
      <InstrumentPageState
        kind="error"
        title="Falha ao carregar a Ata"
        message={error instanceof Error ? error.message : 'Não foi possível recuperar as informações da Ata.'}
        onRetry={() => refetch()}
        backLabel={back.label}
        onBack={back.back}
      />
    );
  }

  if (!arp) {
    return (
      <InstrumentPageState
        kind="notFound"
        title="Ata não encontrada"
        message={<>A chave informada (<code>{ataKey || 'N/A'}</code>) não corresponde a nenhuma Ata sincronizada na UASG {uasg}.</>}
        backLabel={back.label}
        onBack={back.back}
      />
    );
  }

  if (isScopedRole && loadingScope) {
    return <InstrumentPageState kind="loading" title="Verificando permissão de acesso..." />;
  }

  // A leitura das atribuições falhou: não dá para saber se a ata é do gestor. A faixa, e não "Acesso não autorizado".
  if (!isOwnAta && escopoNaoConferido(isScopedRole, leiturasDoEscopo)) {
    return <EscopoNaoConferido leituras={leiturasDoEscopo ?? []} oQueConferir="esta ata está atribuída a você" backLabel={back.label} onBack={back.back} />;
  }

  if (isScopedRole && !isOwnAta) {
    return (
      <InstrumentPageState
        kind="forbidden"
        title="Acesso não autorizado"
        message="Esta ata não está atribuída a você. Seu perfil de gestor só permite ver a Visão 360° das atas em que você é o gestor titular."
        backLabel={back.label}
        onBack={back.back}
      />
    );
  }

  const saldoByItem = new Map(saldos.map((s: any) => [String(Number(s.numero_item)), s]));
  const linkItemOptions: LinkableAtaItemOption[] = itens.map((item) => {
    const itemKey = normalizeItemKey(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora, item.numeroItem);
    return {
      itemKey,
      numeroItem: item.numeroItem,
      descricao: item.descricaoItem,
      fornecedorNome: item.nomeRazaoSocialFornecedor,
      fornecedorCnpj: item.niFornecedor,
      valorUnitario: item.valorUnitario,
      quantidadeHomologada:
        (saldoByItem.has(String(Number(item.numeroItem))) ? quantidadeBaseSenasp(saldoByItem.get(String(Number(item.numeroItem)))) : undefined) ??
        item.quantidadeHomologadaVencedor ??
        item.quantidadeHomologadaItem,
      linkedContractKeys: linkedContracts.filter((l) => l.itemKey === itemKey).map((l) => l.contractKey)
    };
  });
  const linkSuggestionCriteria = {
    compra: {
      idCompra: arp.idCompra,
      uasg: arp.codigoUnidadeGerenciadora,
      numeroCompra: arp.numeroCompra,
      anoCompra: arp.anoCompra
    },
    fornecedorCnpjs: itens.map((i) => i.niFornecedor).filter(Boolean),
    fornecedorNomes: itens.map((i) => i.nomeRazaoSocialFornecedor).filter(Boolean)
  };
  const linkButton = canEditLinks && itens.length > 0 ? (
    <ActionButton action="vincular" type="button" size="sm" onClick={() => setIsLinkModalOpen(true)}>
      Vincular Contrato
    </ActionButton>
  ) : null;

  const allTabs: { id: Ata360Tab; label: string }[] = [
    { id: 'acoes', label: filaComPrazo.items.length > 0 ? `Ações (${filaComPrazo.items.length})` : 'Ações' },
    { id: 'plano', label: 'Plano de gestão' },
    { id: 'itens', label: `Itens (${itens.length})` },
    { id: 'contratos', label: linkedContracts.length > 0 ? `Contratos vinculados (${linkedContracts.length})` : 'Contratos vinculados' },
    ...(comReajuste && reajusteQuery.data.parametros
      ? [{ id: 'reajuste' as const, label: contarComAcao(reajusteQuery.data.itens) > 0 ? `Reajuste (${contarComAcao(reajusteQuery.data.itens)})` : 'Reajuste' }]
      : []),
    ...(documentosQuery.data.length > 0 || ajustesQuery.data.length > 0 ? [{ id: 'aditivos' as const, label: pendenciasDosAditivos > 0 ? `Aditivos (${pendenciasDosAditivos})` : 'Aditivos' }] : [])
  ];
  const tabs = saldosOnly ? allTabs.filter((t) => abasDoPerfil.includes(t.id)) : allTabs;

  return (
    <Instrument360Page>
      <Instrument360Head resumoNoCelular>
      <Ata360Header
        arp={arp}
        itens={itens}
        saldos={saldos}
        actionItems={filaComPrazo.items}
        linkedContractsCount={linkedContracts.length}
        isLoadingSaldos={loadingSaldos}
        onOpenActions={() => goToTab('acoes')}
        onOpenItens={() => goToTab('itens')}
        onOpenContratos={() => goToTab('contratos')}
        fornecedorPncp={registroFornecedor}
        onIndicarFornecedor={abrirIndicar}
        verMais={<InteresseGtiBotao fatias={fatiasGti} aberto={gtiAberto} onToggle={() => setGtiAberto((v) => !v)} />}
        reajuste={comReajuste && reajusteQuery.data.parametros ? (() => {
          const q = quadroDoCartao(reajusteQuery.data, saldosDoReajuste);
          return q ? { ...q, indice: reajusteQuery.data.parametros?.indice } : null;
        })() : null}
        onOpenReajuste={() => goToTab('reajuste')}
        prazoEntrega={arp ? <PrazoNoCartaoDaAta prazo={prazoDaAta} carregando={prazoQuery.isLoading} podeConfirmar={podeConfirmarPrazo} onAbrir={() => setPrazoAberto(true)} /> : undefined}
      />

      {/* Gaveta entre o cartão e as abas; some junto com o cartão quando ele encolhe ao rolar. */}
      <InteresseGtiNoTopo fatias={fatiasGti} aberto={gtiAberto} onFechar={() => setGtiAberto(false)} explicacao={EXPLICACAO_GTI.ata} />

      <Instrument360Tabs
        ref={tabsRef}
        tabs={tabs}
        active={activeTab}
        onSelect={(tab) => goToTab(tab)}
        idPrefix="ata"
        ariaLabel="Seções da ata"
      />
      </Instrument360Head>

      <FontesComFalhaAviso falhas={leituras.falhas} onTentar={() => void leituras.tentarDeNovo()} tentando={leituras.tentando} onde="da ata" testIdPrefix="ata360-fontes" />

      <Instrument360TabPanel idPrefix="ata" activeTab={activeTab}>
        {activeTab === 'acoes' && (
          <InstrumentSection
            id="ata-attention-section"
            title="Ações da ata"
            subtitle="Saldo dos itens, tarefas do plano e prazos de planejamento em ordem de prioridade"
            icon={AlertTriangle}
          >
            <AtaActionQueue
              queue={filaComPrazo}
              ataKey={chaveGestao}
              plan={taskPlan}
              isLoading={loadingSaldos || loadingTaskPlan}
              onGoTo={(tab) => goToTab(tab)}
              podeIndicarFornecedor={podeIndicarFornecedor}
              onIndicarFornecedor={abrirIndicar}
              onDesfazerIndicacao={desfazerIndicacao}
              onConfirmarPrazo={podeConfirmarPrazo ? () => setPrazoAberto(true) : undefined}
            />
          </InstrumentSection>
        )}

        {activeTab === 'plano' && (
          <InstrumentSection
            id="ata-tasks-section"
            title="Plano de gestão"
            subtitle="Todas as tarefas do modelo de gestão aplicado, com responsável, prazo e situação"
            icon={ListTodo}
          >
            <AtaTasksSection ataKey={chaveGestao} plan={taskPlan} isLoading={loadingTaskPlan} />
          </InstrumentSection>
        )}

        {activeTab === 'itens' && (
          <InstrumentSection
            id="ata-items-section"
            title="Itens da ata"
            subtitle="Saldo físico por item: quantidade homologada, consumida e disponível"
            icon={Layers}
            actions={podeImportarRelatorio && itens.length > 0 ? (
              <AppButton variant="outline" size="sm" onClick={() => setImportandoRelatorio(true)} data-testid="importar-relatorio-contratos">
                Importar relatório do Contratos.gov.br
              </AppButton>
            ) : undefined}
          >
            <AtaItemsTable
              itens={itens}
              saldos={saldos}
              saldoNaoCarregou={saldoNaoCarregou}
              onSelectItem={(item) =>
                navigate(buildAtaItemPath(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora, item.numeroItem))
              }
              emptyDescription={
                registroFornecedor?.estado === 'PENDENTE'
                  ? 'O PNCP publicou esta ata sem dizer o fornecedor, e a compra tem mais de uma ata. Indique o fornecedor para a sincronização trazer os itens.'
                  : registroFornecedor?.estado === 'INDICADO'
                    ? `Fornecedor indicado: ${registroFornecedor.fornecedorNome || registroFornecedor.fornecedorIdentificador}. Os itens entram na próxima sincronização de atas.`
                    : undefined
              }
              emptyAction={
                registroFornecedor?.estado === 'PENDENTE' && abrirIndicar ? (
                  <ActionButton action="indicarFornecedor" type="button" size="sm" onClick={abrirIndicar} />
                ) : undefined
              }
            />
          </InstrumentSection>
        )}

        {activeTab === 'contratos' && (
          <InstrumentSection
            id="ata-linked-contracts-section"
            title="Contratos vinculados"
            subtitle="Contratos oficiais que usam itens desta ata"
            icon={Link2}
            actions={linkedContracts.length > 0 ? linkButton : undefined}
          >
            <AtaLinkedContracts
              linkedContracts={linkedContracts}
              isLoading={loadingLinks}
              emptyAction={linkButton}
              onUnlink={canEditLinks ? handleUnlink : undefined}
              unlinkingId={unlinkingId}
            />
          </InstrumentSection>
        )}
        {activeTab === 'reajuste' && comReajuste && (
          <InstrumentSection
            id="ata-reajuste-section"
            title="Reajuste dos preços registrados"
            subtitle="Reajuste de ofício pelo índice do edital, a cada 12 meses, por apostilamento (ON AGU nº 100/2025)"
            icon={TrendingUp}
          >
            <AtaReajusteTab
              dados={reajusteQuery.data}
              isLoading={reajusteQuery.isLoading}
              numeroAta={arp.numeroAtaRegistroPreco}
              uasg={arp.codigoUnidadeGerenciadora}
              inicioVigencia={String(arp.dataVigenciaInicial ?? '').slice(0, 10)}
              fimVigencia={String(arp.dataVigenciaFinal ?? '').slice(0, 10)}
              itensDaAta={itens}
              saldos={saldosDoReajuste}
              podeEditar={role === 'admin' || (role === 'gestor' && isOwnAta)}
            />
          </InstrumentSection>
        )}
        {activeTab === 'aditivos' && (
          <InstrumentSection
            id="ata-aditivos-section"
            title="Aditivos no PNCP"
            subtitle="Documentos novos da ata: o que cada um altera (preço, quantitativo, descrição) é classificado pelo gestor da ata"
            icon={FileText}
          >
            <AtaAditivosTab
              documentos={documentosQuery.data}
              isLoading={documentosQuery.isLoading}
              ataId={documentosQuery.data[0]?.ataId ?? null}
              numeroAta={arp.numeroAtaRegistroPreco}
              uasg={arp.codigoUnidadeGerenciadora}
              numeroControlePncpAta={arp.numeroControlePncpAta}
              itens={itens.map((i) => {
                const saldo = (saldos as any[]).find((s) => String(s.numero_item ?? s.numeroItem ?? '') === String(i.numeroItem));
                const registrada = saldo?.quantidade_registrada_senasp ?? saldo?.quantidade_senasp;
                return { numeroItem: i.numeroItem, descricao: i.descricaoItem, precoAtual: Number(i.valorUnitario) || 0, quantidadeAtual: registrada == null ? null : Number(registrada) };
              })}
              ajustes={ajustesQuery.data}
              podeEditar={role === 'admin' || (role === 'gestor' && isOwnAta)}
            />
          </InstrumentSection>
        )}
      </Instrument360TabPanel>

      <IndicarFornecedorModal
        key={indicarAberto ? 'indicar-aberto' : 'indicar-fechado'}
        isOpen={indicarAberto}
        registro={registroFornecedor}
        onClose={() => setIndicarAberto(false)}
        onConfirm={indicarFornecedor}
        isSaving={fornecedorPncp.indicar.isPending}
      />

      {prazoAberto && arp && (
        <PrazoDaAtaModal
          ataKey={chaveGestao}
          ata={arp.numeroAtaRegistroPreco}
          compra={arp.numeroCompra && arp.anoCompra ? `${arp.numeroCompra}/${arp.anoCompra}` : null}
          prazo={prazoDaAta}
          itens={itens.map((i) => ({ numero: i.numeroItem, descricao: i.descricaoItem }))}
          onClose={() => setPrazoAberto(false)}
        />
      )}

      {importandoRelatorio && arp && (
        <ImportarRelatorioContratosModal
          onFechar={() => setImportandoRelatorio(false)}
          numeroAta={arp.numeroAtaRegistroPreco}
          uasgAta={arp.codigoUnidadeGerenciadora}
        />
      )}
      {canEditLinks && (
        <LinkContractModal
          isOpen={isLinkModalOpen}
          onClose={() => setIsLinkModalOpen(false)}
          numeroAta={arp.numeroAtaRegistroPreco}
          uasg={arp.codigoUnidadeGerenciadora}
          uasgCarteira={carteira}
          itemOptions={linkItemOptions}
          suggestionCriteria={linkSuggestionCriteria}
        />
      )}
    </Instrument360Page>
  );
};
