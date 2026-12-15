import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { PageContainer } from '../../design-system/components/PageContainer';
import { PageHeader } from '../../design-system/components/PageHeader';
import { HeaderRefreshAction } from '../../design-system/components/HeaderRefreshAction';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { ActionButton } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { useAuth } from '../../context/AuthContext';
import { podeImportarPca, usePcaCargas } from '../../hooks/usePca';
import type { CargaRegistrada } from '../../services/pcaService';
import { formatDataHoraBR } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import { ImportarCsvPcaModal } from './ImportarCsvPcaModal';

const fraco: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--text-muted)' };

/**
 * Ajustes › Cargas (migration 333): as cargas do CSV do PCA exportado do PGC, da mais nova para a mais antiga. Cada carga
 * substitui o PCA da UASG naquele ano e registra o que entrou, mudou e saiu.
 */
export const PcaCargasPage: React.FC = () => {
  const { role } = useAuth();
  const q = usePcaCargas();
  const [importando, setImportando] = useState(false);
  const colunas: Column<CargaRegistrada>[] = [
    { key: 'quando', header: 'Quando', priority: 'primary', sortValue: (c) => c.importadoEm, sortFirstDir: 'desc', render: (c) => <>{formatDataHoraBR(c.importadoEm)}{c.importadoPorNome && <div style={fraco}>{c.importadoPorNome}</div>}</> },
    { key: 'pca', header: 'PCA', sortValue: (c) => `${c.anoPca}${c.uasg}`, render: (c) => <>PCA {c.anoPca}<div style={fraco}>UASG {c.uasg}</div></> },
    { key: 'arquivo', header: 'Arquivo', hideBelow: 'md', minWidth: '180px', render: (c) => c.arquivo ?? '—' },
    { key: 'conteudo', header: 'Conteúdo', align: 'right', sortValue: (c) => c.itens, render: (c) => <>{c.itens} itens<div style={fraco}>{c.dfds} DFDs · {c.contratacoes} contratações</div></> },
    { key: 'mudancas', header: 'Mudanças', align: 'right', sortValue: (c) => c.incluidos + c.alterados + c.excluidos, sortFirstDir: 'desc', render: (c) => (c.incluidos + c.alterados + c.excluidos === 0
      ? <span style={fraco}>nenhuma</span>
      : <>{c.incluidos} incluídos<div style={fraco}>{c.alterados} alterados · {c.excluidos} excluídos</div></>) }
  ];
  return (
    <PageContainer style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        title="Cargas do PCA"
        subtitle="O CSV do PCA exportado do PGC alimenta as telas do Planejamento."
        hint="No PGC, abra o PCA da UASG e use Exportar PCA (CSV). Cada carga substitui o PCA daquela UASG e ano: o que saiu do arquivo sai daqui também. O sistema nunca grava no PGC."
        icon={<Upload size={26} color="var(--primary)" aria-hidden="true" />}
        actions={<>
          <HeaderRefreshAction onRefresh={() => q.refetch()} isRefreshing={q.isFetching} lastUpdated={q.dataUpdatedAt || null} dataTestId="pca-cargas-atualizar" tooltipTitle="Recarregar as cargas" />
          {podeImportarPca(role) && <ActionButton action="importar" label="Importar CSV do PGC" onClick={() => setImportando(true)} data-testid="pca-cargas-importar" />}
        </>}
      />
      <AdminListShell
        testId="pca-cargas-lista"
        isLoading={q.isLoading}
        isError={q.isError}
        errorTitle="Não foi possível carregar as cargas"
        errorMessage={mensagemDaLeitura(q.error)}
        onRetry={() => void q.refetch()}
        isEmpty={!q.isLoading && (q.data ?? []).length === 0}
        emptyTitle="Nenhuma carga ainda."
        emptyDescription={podeImportarPca(role) ? 'Importe o CSV do PCA exportado do PGC para consultar os DFDs.' : 'A gestora de PCA importa o CSV do PGC.'}
      >
        <DataTable<CargaRegistrada> testId="pca-cargas-tabela" className="data-table-container--flush" data={q.data ?? []} keyExtractor={(c) => c.id} columns={colunas} />
      </AdminListShell>
      {importando && <ImportarCsvPcaModal onFechar={() => setImportando(false)} />}
    </PageContainer>
  );
};
