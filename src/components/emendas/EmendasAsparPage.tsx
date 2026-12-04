import React, { useMemo, useState } from 'react';
import { Contact } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { AppButton } from '../../design-system/components/AppButton';
import { CarteiraFilterBar } from '../carteira/CarteiraFilterBar';
import { CarteiraSegmentTabs } from '../carteira/CarteiraSegmentTabs';
import { CarteiraIdLink } from '../carteira/CarteiraRowLink';
import { carteiraDetalhe, carteiraIdentificacao } from '../carteira/carteiraStyles';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { useAsparDosOrgaos } from '../../hooks/useEmendas';
import { NOME_ORGAO_ASPAR, ORGAOS_ASPAR } from '../../utils/emendasSemPedido';
import { type AsparDoOrgao, type OrgaoAspar } from '../../services/emendasService';
import { AsparModal } from './AsparModal';
import { ContatoDoResponsavel } from './ContatoDoResponsavel';

const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];

type Segmento = 'todas' | 'com' | 'sem';

interface LinhaUf {
  uf: string;
  porOrgao: Partial<Record<OrgaoAspar, AsparDoOrgao>>;
}

/**
 * ASPAR dos órgãos (migration 205): a assessoria parlamentar de cada órgão estadual (PM, BM, PC, PCI, SSP), uma linha
 * por UF. A emenda sem pedido mostra os contatos do estado dela. O que falta fica com um traço cinza: o clique na linha
 * (ou na UF, pelo teclado) abre o cadastro do primeiro órgão que falta no estado (03/12/2026, antes um link por célula).
 */
export const EmendasAsparPage: React.FC = () => {
  const { data = [], isLoading, isFetching, isError, error, refetch, dataUpdatedAt } = useAsparDosOrgaos();
  const [busca, setBusca] = useState('');
  const [segmento, setSegmento] = useState<Segmento>('todas');
  const [editando, setEditando] = useState<{ uf: string; orgao: OrgaoAspar } | null>(null);
  const porChave = useMemo(() => new Map(data.map((a) => [`${a.uf}:${a.orgao}`, a])), [data]);
  const linhas: LinhaUf[] = useMemo(
    () => UFS.map((uf) => ({ uf, porOrgao: Object.fromEntries(ORGAOS_ASPAR.map((o) => [o, porChave.get(`${uf}:${o}`)]).filter(([, a]) => a)) })),
    [porChave]
  );
  const comContato = (l: LinhaUf) => Object.keys(l.porOrgao).length > 0;
  const contagem = { todas: linhas.length, com: linhas.filter(comContato).length, sem: linhas.filter((l) => !comContato(l)).length };
  const doSegmento = segmento === 'todas' ? linhas : linhas.filter((l) => comContato(l) === (segmento === 'com'));
  const termo = busca.trim().toUpperCase();
  const filtradas = termo ? doSegmento.filter((l) => l.uf.includes(termo) || Object.values(l.porOrgao).some((a) => a?.nome.toUpperCase().includes(termo))) : doSegmento;
  const cadastrados = data.length;
  // A linha abre o primeiro órgão sem contato do estado; com todos cadastrados, o primeiro (para alterar).
  const abrirUf = (l: LinhaUf) => setEditando({ uf: l.uf, orgao: ORGAOS_ASPAR.find((o) => !l.porOrgao[o]) ?? ORGAOS_ASPAR[0] });

  const colunas: Column<LinhaUf>[] = [
    { key: 'uf', header: 'UF', align: 'center', priority: 'primary', nowrap: true, render: (l) => (
        <CarteiraIdLink onClick={() => abrirUf(l)} label={`Cadastrar a ASPAR de ${l.uf}`} testId={`emendas-aspar-uf-${l.uf}`}>
          <span style={carteiraIdentificacao}>{l.uf}</span>
        </CarteiraIdLink>
      )
    },
    ...ORGAOS_ASPAR.map(
      (o): Column<LinhaUf> => ({
        key: o,
        header: o,
        minWidth: '150px',
        align: 'center',
        render: (l) => {
          const a = l.porOrgao[o];
          if (!a) {
            return (
              <span style={carteiraDetalhe} title={`${NOME_ORGAO_ASPAR[o]} · ${l.uf}: a cadastrar`} data-testid={`emendas-aspar-${l.uf}-${o}`}>
                —
              </span>
            );
          }
          return (
            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <AppButton size="xs" variant="link" onClick={() => setEditando({ uf: l.uf, orgao: o })} title={`${NOME_ORGAO_ASPAR[o]} · ${l.uf}`} style={{ textAlign: 'center', whiteSpace: 'normal' }} data-testid={`emendas-aspar-${l.uf}-${o}`}>
                {a.nome}
              </AppButton>
              <ContatoDoResponsavel nome={a.nome} telefone={a.telefone} email={a.email} />
            </span>
          );
        }
      })
    )
  ];

  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        title="ASPAR dos órgãos"
        subtitle="Assessoria parlamentar das polícias, dos bombeiros e da segurança pública de cada estado."
        hint="A emenda vista no SIOP e ainda sem pedido mostra estes contatos, do estado do beneficiário ou do parlamentar, para a CAEP combinar o pedido. Só a CAEP e o coordenador veem e alteram."
        icon={<Contact size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<HeaderRefreshAction onRefresh={() => refetch()} isRefreshing={isFetching} lastUpdated={dataUpdatedAt || null} dataTestId="emendas-aspar-atualizar" tooltipTitle="Recarregar os contatos" />}
      />
      <CarteiraSegmentTabs<Segmento>
        testIdPrefix="emendas-aspar-situacao"
        ariaLabel="Contatos por estado"
        active={segmento}
        onSelect={setSegmento}
        segments={[
          { id: 'com', label: 'Com contato', count: contagem.com, dot: 'var(--color-success)' },
          { id: 'sem', label: 'Faltam', count: contagem.sem, dot: 'var(--color-warning-solid)', title: 'Estados sem nenhum contato cadastrado' },
          { id: 'todas', label: 'Todas', count: contagem.todas }
        ]}
      />
      <CarteiraFilterBar
        busca={busca}
        searchPlaceholder="Buscar pela UF ou pelo nome..."
        onChangeBusca={setBusca}
        hasActiveFilters={Boolean(termo)}
        onResetFilters={() => setBusca('')}
        counter={`${cadastrados} de ${UFS.length * ORGAOS_ASPAR.length} contatos cadastrados`}
        testIdPrefix="emendas-aspar"
      />
      <AdminListShell
        testId="emendas-aspar-lista"
        isLoading={isLoading}
        isError={isError}
        errorTitle="Não foi possível carregar os contatos"
        errorMessage={(error as Error | null)?.message || 'Falha ao consultar as ASPAR.'}
        onRetry={() => refetch()}
        isEmpty={!isLoading && filtradas.length === 0}
        emptyTitle="Nenhum estado encontrado."
        emptyDescription="Ajuste a busca ou escolha outra situação."
      >
        <DataTable<LinhaUf> testId="emendas-aspar-tabela" className="data-table-container--flush" data={filtradas} keyExtractor={(l) => l.uf} columns={colunas} rowOpen={(l) => () => abrirUf(l)} />
      </AdminListShell>
      {editando && <AsparModal uf={editando.uf} orgao={editando.orgao} atual={porChave.get(`${editando.uf}:${editando.orgao}`) ?? null} onClose={() => setEditando(null)} />}
    </PageContainer>
  );
};
