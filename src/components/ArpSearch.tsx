import React, { useEffect, useMemo, useCallback } from 'react';
import { PageContainer } from '../design-system/components/PageContainer';
import { groupArpsAndItems } from '../utils/ataGrouping';
import { ArpPortfolioHeader } from './atas/ArpPortfolioHeader';
import { ArpPortfolioSummary, type ArpVigenciaFilterOption } from './atas/ArpPortfolioSummary';
import { matchesStatusFilter, comparePrazo } from './carteira/carteiraPrazo';
import { getArpPrazo, useAtasPortfolio } from '../hooks/useAtasPortfolio';
import { useAuth } from '../context/AuthContext';
import { semContratos } from '../types/rbac';
import { useCarteiraItens } from '../hooks/useCarteiraItens';
import { FontesComFalhaAviso } from './fonte/FontesComFalhaAviso';
import { useLeiturasComFalha } from './fonte/useLeiturasComFalha';
import { ListaNaoCarregou } from './fonte/ListaNaoCarregou';
import { passaFiltroNivel, type NivelAtendimento } from '../utils/itemAtendimento';
import { NOME_SEM_UNIDADE, SEM_UNIDADE, TODAS_UNIDADES } from './carteira/CarteiraExecucaoSelects';
import { canAssignManager } from './carteira/ManagerAssign';
import { ArpPortfolioFilters, ARP_FILTER_SCHEMA } from './atas/ArpPortfolioFilters';
import { useCarteiraFilters } from './carteira/carteiraFilters';
import { canFilterByGestor, listGestores, matchesGestorFilter } from './carteira/carteiraGestor';
import { SkeletonLoader } from '../design-system/components/SkeletonLoader';
import { ArpPortfolioList } from './atas/ArpPortfolioList';
import { ErrorState } from '../design-system/components/ErrorState';
import { SincronizacaoFalhaNotice } from './carteira/SincronizacaoFalhaNotice';
import type { ArpRecord, ArpItemRecord } from '../types';
import { AvisoCarregando } from '../design-system';
import { chaveGestaoDaArp, contarPorPapel, passaFiltroPapel } from '../utils/ataIdentidade';
import { ROTULO_GTI_ATAS, useFatiasGtiLeitura } from '../hooks/useGruposGti';
import { ROTULO_NOMES_CURTOS, useNomesCurtosItensLeitura } from '../hooks/useNomesCurtosItens';
import { chaveAtaGti, contarPorGti, passaFiltroGti, pctDoGti } from '../config/gruposGti';
import type { ArpPortfolioFilterState } from './atas/ArpPortfolioFilters';
import { somarValorDasAtas } from './atas/valorDasAtas';
import { FaixaDaUnidade, FaixaDoGti } from './atas/FaixaDoFiltro';

interface ArpSearchProps {
  onSelectArp: (arp: ArpRecord) => void;
  onSelectItem?: (arp: ArpRecord, item: ArpItemRecord) => void;
  onArpsLoaded?: (arps: ArpRecord[], itemsByAta?: Record<string, ArpItemRecord[]>) => void;
}

export const ArpSearch: React.FC<ArpSearchProps> = ({
  onSelectArp,
  onSelectItem,
  onArpsLoaded
}) => {
  // Dados da carteira (atas no escopo do usuário, itens, gestor, saldo, sincronização).
  const {
    arps,
    scopedArps,
    isLoading,
    scopeLoading,
    itemsByAta,
    gestorByAta,
    saldoStatsByAta,
    syncInfo,
    isSyncing,
    syncProgress,
    syncError,
    situacaoSincronizacao,
    triggerSync,
    reload,
    leiturasDasAtas,
    leiturasDosSaldos,
    leituraDosItensNasFontes,
    atasNaoCarregaram
  } = useAtasPortfolio();

  // Alocação, empenho e unidades de cada ata, somados dos itens (filtros e colunas da carteira).
  const { rows: linhasDosItens, resumoPorAta, unidades, saldosComErro, leituras: leiturasDosItens } = useCarteiraItens({
    arps: scopedArps,
    itemsByAta,
    gestorByAta
  });

  useEffect(() => {
    if (onArpsLoaded && scopedArps.length > 0) {
      onArpsLoaded(scopedArps, itemsByAta);
    }
  }, [scopedArps, itemsByAta, onArpsLoaded]);

  // Filtros na URL (?situacao=&alocacao=&empenho=&gestor=&busca=): sobrevivem à ida ao detalhe e permitem link já filtrado.
  const { filters: filterState, setFilter, setFilters, resetFilters: handleResetFilters } =
    useCarteiraFilters(ARP_FILTER_SCHEMA);
  // Sem o saldo dos itens a situação da ata assinada é desconhecida: o filtro "Qtd. assinada" não filtra.
  const filtroAtaAssinada = saldosComErro ? 'TODOS' : filterState.ataAssinada;
  // Tirar o GTI também volta o "Contar" ao padrão (uma só mudança de endereço).
  const handleFilterChange = useCallback(
    <K extends keyof ArpPortfolioFilterState>(key: K, value: ArpPortfolioFilterState[K]) => {
      if (key === 'gti' && value === 'TODOS') setFilters({ gti: 'TODOS', gtiModo: 'PRINCIPAL' });
      else setFilter(key, value);
    },
    [setFilter, setFilters]
  );

  // Fatia de cada GTI do ComprasSUSP nas atas (migration 139): coluna e filtro "GTI".
  const { fatias: fatiasGti, consulta: fatiasGtiQuery } = useFatiasGtiLeitura();
  const { nomes: nomesCurtos, consulta: nomesCurtosQuery } = useNomesCurtosItensLeitura();
  // Uma fonte que falha não some calada: a carteira mostra o que carregou e a faixa diz o que ficou de fora (atas,
  // gestores, recorte do gestor, saldo, alocação, contratado, empenhado, GTI e itens buscados nas fontes oficiais).
  const leituras = useLeiturasComFalha([
    ...(leiturasDasAtas ?? []),
    ...(leiturasDosSaldos ?? []),
    ...(leiturasDosItens ?? []),
    { rotulo: ROTULO_GTI_ATAS, query: fatiasGtiQuery },
    { rotulo: ROTULO_NOMES_CURTOS, query: nomesCurtosQuery },
    ...(leituraDosItensNasFontes ? [leituraDosItensNasFontes] : [])
  ]);
  const fatiasDaArp = useCallback(
    (arp: ArpRecord) => fatiasGti.get(chaveAtaGti(arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora)),
    [fatiasGti]
  );

  const handleSelectStatus = useCallback(
    (status: ArpVigenciaFilterOption) => handleFilterChange('statusVigencia', status),
    [handleFilterChange]
  );

  // Contagens dos segmentos de situação (sobre toda a carteira visível, independentes dos filtros).
  const summaryMetrics = useMemo(() => {
    let vigentes = 0;
    let criticos = 0;
    let atencao = 0;
    let historico = 0;
    for (const arp of scopedArps) {
      const { faixa } = getArpPrazo(arp);
      if (faixa === 'EXPIRADO') historico++;
      else if (faixa !== 'SEM_DATA') {
        vigentes++;
        if (faixa === 'CRITICO') criticos++;
        else if (faixa === 'ATENCAO') atencao++;
      }
    }
    return { total: scopedArps.length, vigentes, criticos, atencao, historico };
  }, [scopedArps]);

  // Quantas atas da situação escolhida cairiam em cada nível de alocação / empenho (contagem no menu do filtro).
  const nivelCounts = useMemo(() => {
    const alocacao: Partial<Record<NivelAtendimento, number>> = {};
    const empenho: Partial<Record<NivelAtendimento, number>> = {};
    const ataAssinada: Partial<Record<'A_INFORMAR' | 'INFORMADA', number>> = {};
    for (const arp of scopedArps) {
      if (!matchesStatusFilter(getArpPrazo(arp).faixa, filterState.statusVigencia)) continue;
      const execucao = resumoPorAta.get(`${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`);
      if (execucao?.nivelAlocacao) alocacao[execucao.nivelAlocacao] = (alocacao[execucao.nivelAlocacao] ?? 0) + 1;
      if (execucao?.nivelEmpenho) empenho[execucao.nivelEmpenho] = (empenho[execucao.nivelEmpenho] ?? 0) + 1;
      if (execucao?.ataAssinada) ataAssinada[execucao.ataAssinada.situacao] = (ataAssinada[execucao.ataAssinada.situacao] ?? 0) + 1;
    }
    return { alocacao, empenho, ataAssinada };
  }, [scopedArps, resumoPorAta, filterState.statusVigencia]);

  // Quantas atas da situação escolhida cairiam em cada papel da SENASP (contagem no menu do filtro).
  const papelCounts = useMemo(
    () => contarPorPapel(scopedArps.filter((arp) => matchesStatusFilter(getArpPrazo(arp).faixa, filterState.statusVigencia))),
    [scopedArps, filterState.statusVigencia]
  );

  // Quantas atas da situação escolhida cada GTI traria no modo de contar escolhido.
  const gtiCounts = useMemo(
    () =>
      contarPorGti(
        scopedArps.filter((arp) => matchesStatusFilter(getArpPrazo(arp).faixa, filterState.statusVigencia)).map(fatiasDaArp),
        filterState.gtiModo
      ),
    [scopedArps, filterState.statusVigencia, filterState.gtiModo, fatiasDaArp]
  );

  const gestoresDisponiveis = useMemo(
    () => listGestores(scopedArps.map((arp) => gestorByAta[chaveGestaoDaArp(arp)])),
    [scopedArps, gestorByAta]
  );
  // O perfil "gestor" já vê só as próprias atas: sem seletor, e um ?gestor= na URL é ignorado.
  const { role } = useAuth();
  const showGestorFilter = canFilterByGestor(role);

  // Filtragem determinística de Atas
  const filteredArps = useMemo(() => {
    return scopedArps.filter(arp => {
      // 1. Filtro de Vigência
      if (!matchesStatusFilter(getArpPrazo(arp).faixa, filterState.statusVigencia)) return false;

      // 2. Alocação interna, empenho e unidade: resumidos dos itens da ata (ver useCarteiraItens).
      const execucao = resumoPorAta.get(`${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`);
      if (!passaFiltroNivel(execucao?.nivelAlocacao ?? null, filterState.filtroAlocacao)) return false;

      // 3. Empenho
      if (!passaFiltroNivel(execucao?.nivelEmpenho ?? null, filterState.filtroEmpenho)) return false;
      if (filterState.unidade === SEM_UNIDADE) {
        // "Sem unidade": atas com parte da SENASP ainda não alocada.
        if (!((execucao?.valorSemUnidade ?? 0) > 0)) return false;
      } else if (filterState.unidade !== TODAS_UNIDADES && !execucao?.unidades.has(filterState.unidade)) return false;
      // Qtd. da ata assinada (migration 116): ata em que informar não muda nada (adesão, só a SENASP) fica de fora.
      if (filtroAtaAssinada !== 'TODOS' && execucao?.ataAssinada?.situacao !== filtroAtaAssinada) return false;

      // 4. Papel da SENASP (gerenciada pela CGLIC ou de outro órgão)
      if (!passaFiltroPapel(arp, filterState.papel)) return false;

      // 4b. GTI do ComprasSUSP (fatia do valor registrado dos participantes, migration 141)
      if (!passaFiltroGti(fatiasDaArp(arp), filterState.gti, filterState.gtiModo)) return false;

      // 5. Filtro de Gestor
      if (showGestorFilter && !matchesGestorFilter(gestorByAta[chaveGestaoDaArp(arp)], filterState.gestor)) return false;

      // 5. Busca Textual
      if (filterState.busca.trim().length > 0) {
        const query = filterState.busca.trim().toLowerCase();
        const queryDigits = query.replace(/\D/g, '');
        const numAta = (arp.numeroAtaRegistroPreco || '').toLowerCase();
        const objeto = (arp.objeto || '').toLowerCase();
        const ataKey = `${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`;
        const items = itemsByAta[ataKey] || [];

        const matchesQuery =
          numAta.includes(query) ||
          objeto.includes(query) ||
          items.some(item =>
            (item.nomeRazaoSocialFornecedor || '').toLowerCase().includes(query) ||
            (queryDigits.length >= 3 && (item.niFornecedor || '').replace(/\D/g, '').includes(queryDigits)) ||
            (item.descricaoItem || '').toLowerCase().includes(query)
          );

        if (!matchesQuery) return false;
      }

      return true;
    }).sort((a, b) => {
      // Com o GTI escolhido, as atas em que ele tem a maior fatia vêm primeiro.
      const gti = filterState.gti;
      if (gti !== 'TODOS') {
        const diferenca = pctDoGti(fatiasDaArp(b), gti) - pctDoGti(fatiasDaArp(a), gti);
        if (diferenca !== 0) return diferenca;
      }
      return comparePrazo(getArpPrazo(a).dias, getArpPrazo(b).dias);
    });
  }, [scopedArps, filterState, filtroAtaAssinada, resumoPorAta, itemsByAta, showGestorFilter, gestorByAta, fatiasDaArp]);

  // Com GTI ou unidade filtrados: quanto o GTI registrou / quanto foi alocado à unidade nas atas exibidas (faixas acima da lista).
  const totaisDasAtas = useMemo(
    () =>
      somarValorDasAtas(
        filteredArps,
        (arp) => resumoPorAta.get(`${arp.numeroAtaRegistroPreco}-${arp.codigoUnidadeGerenciadora}`),
        fatiasDaArp,
        filterState.gti,
        filterState.unidade !== TODAS_UNIDADES ? filterState.unidade : null
      ),
    [filteredArps, resumoPorAta, fatiasDaArp, filterState.gti, filterState.unidade]
  );

  // A atribuição de gestor é só na Central de Distribuição; aqui o coordenador tem o atalho até lá.
  const canAssign = canAssignManager(role);

  // Agrupamento de cards
  const groupedCards = useMemo(() => {
    return groupArpsAndItems(filteredArps, itemsByAta);
  }, [filteredArps, itemsByAta]);

  if (syncError && arps.length === 0) {
    return (
      <PageContainer style={{ padding: '2rem 0' }}>
        <ErrorState
          title="Erro ao carregar Atas de Registro de Preços"
          message={syncError}
          onRetry={() => reload()}
        />
      </PageContainer>
    );
  }

  // Os cards só aparecem com a carteira carregada e o escopo do gestor resolvido: antes disso
  // mostrariam totais zerados ou, para o perfil "gestor", as atas de todos.
  const isBusy = (isLoading && arps.length === 0) || scopeLoading;

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <ArpPortfolioHeader
        syncInfo={syncInfo}
        isSyncing={isSyncing}
        syncProgress={syncProgress}
        // A sincronização das atas consulta as APIs do governo: só o coordenador dispara.
        onTriggerSync={role === 'admin' ? triggerSync : undefined}
      />

      {isBusy ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }} aria-busy="true" aria-label="Carregando atas...">
          <AvisoCarregando label="Carregando atas" />
          <SkeletonLoader variant="card" height="96px" count={1} />
          <SkeletonLoader variant="rectangular" height="46px" count={1} />
          <SkeletonLoader variant="rectangular" height="300px" count={1} />
        </div>
      ) : (
      <>
      {/* Só o coordenador age sobre a falha (Tentar de novo); os demais veem a data da última atualização completa no topo. */}
      {role === 'admin' && situacaoSincronizacao.incompleta && !isSyncing && (
        <SincronizacaoFalhaNotice
          assunto="das atas"
          mensagem={situacaoSincronizacao.mensagemFalha}
          fontesComFalha={situacaoSincronizacao.fontesComFalha}
          falhaEm={situacaoSincronizacao.falhaEm}
          ultimoSucessoEm={situacaoSincronizacao.ultimoSucessoEm}
          onRetry={() => void triggerSync()}
          isRetrying={isSyncing}
        />
      )}

      <FontesComFalhaAviso falhas={leituras.falhas} onTentar={() => void leituras.tentarDeNovo()} tentando={leituras.tentando} onde="da carteira" testIdPrefix="atas-fontes" />

      <ArpPortfolioSummary
        totalAtas={summaryMetrics.total}
        vigentes={summaryMetrics.vigentes}
        criticos={summaryMetrics.criticos}
        atencao={summaryMetrics.atencao}
        historico={summaryMetrics.historico}
        activeStatus={filterState.statusVigencia}
        onSelectStatus={handleSelectStatus}
      />

      <ArpPortfolioFilters
        filters={filterState}
        gestores={gestoresDisponiveis}
        unidades={unidades}
        alocacaoCounts={nivelCounts.alocacao}
        empenhoCounts={nivelCounts.empenho}
        ataAssinadaCounts={saldosComErro ? undefined : nivelCounts.ataAssinada}
        papelCounts={papelCounts}
        gtiCounts={gtiCounts}
        showGestorFilter={showGestorFilter}
        onChangeFilter={handleFilterChange}
        onResetFilters={handleResetFilters}
        totalFiltered={filteredArps.length}
        totalAtas={scopedArps.length}
      />

      {filterState.gti !== 'TODOS' && filteredArps.length > 0 && <FaixaDoGti gti={filterState.gti} totais={totaisDasAtas} />}
      {filterState.unidade !== TODAS_UNIDADES && filteredArps.length > 0 && (
        <FaixaDaUnidade
          nome={filterState.unidade === SEM_UNIDADE ? NOME_SEM_UNIDADE : (unidades.find((u) => u.chave === filterState.unidade)?.nome ?? filterState.unidade)}
          semUnidade={filterState.unidade === SEM_UNIDADE}
          totais={totaisDasAtas}
        />
      )}

      {scopedArps.length === 0 && atasNaoCarregaram ? (
        <ListaNaoCarregou titulo="As atas não carregaram." testId="atas-nao-carregou" />
      ) : (
      <ArpPortfolioList
        canAssign={canAssign}
        onFilter={handleFilterChange}
        cards={groupedCards}
        totalAtas={scopedArps.length}
        isLoading={isLoading}
        saldoStatsByAta={saldoStatsByAta}
        execucaoPorAta={resumoPorAta}
        linhasDosItens={linhasDosItens}
        mostrarEmpenhoDosItens={!semContratos(role)}
        fatiasGti={fatiasGti}
        nomesCurtos={nomesCurtos}
        unidades={unidades}
        filters={filterState}
        gestorByAta={gestorByAta}
        busca={filterState.busca}
        onSelectArp={onSelectArp}
        onSelectItem={(arp, item) => {
          if (onSelectItem) {
            onSelectItem(arp, item);
          } else {
            onSelectArp(arp);
          }
        }}
        onResetFilters={handleResetFilters}
        soAtasAtribuidas={!showGestorFilter}
      />
      )}
      </>
      )}
    </PageContainer>
  );
};
