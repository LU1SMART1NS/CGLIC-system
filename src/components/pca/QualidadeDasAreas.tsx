import React, { useState } from 'react';
import { DataTable, type Column } from '../../design-system/components/DataTable';
import { AppSelect, NoticeBar } from '../../design-system';
import { AdminListShell } from '../admin/shared/AdminListShell';
import { usePcaQualidadeAreas } from '../../hooks/usePcaQualidadeAreas';
import { UASGS_CGLIC, UASG_DO_PCA } from '../../config/unidadesGestoras';
import { formatCurrency } from '../../utils/format';
import { mensagemDaLeitura } from '../../utils/mensagemDaLeitura';
import type { QualidadeDaArea } from '../../utils/pcaQualidadeAreas';
import { fraco, plural } from './pcaTriagem';

/** Percentual de genéricos a partir do qual a célula fica em destaque (metade dos itens). */
const MUITOS_GENERICOS = 50;

/**
 * Ajustes › Áreas › Qualidade por ciclo (entrega 6a): por área e por PCA carregado, o percentual de itens genéricos
 * (no PDM ou só na classe), DFDs, itens, valor, devoluções registradas e achados aceitos com motivo.
 */
export const QualidadeDasAreas: React.FC = () => {
  const [uasg, setUasg] = useState(UASG_DO_PCA);
  const q = usePcaQualidadeAreas(uasg);

  const colunas: Column<QualidadeDaArea>[] = [
    { key: 'area', header: 'Área', priority: 'primary', minWidth: '180px', sortValue: (a) => a.area, render: (a) => <><b>{a.area}</b>{a.area !== a.areaPgc && <div style={fraco}>{a.areaPgc}</div>}</> },
    ...q.anos.map((ano): Column<QualidadeDaArea> => ({
      key: `ano-${ano}`,
      header: `PCA ${ano}`,
      align: 'right',
      sortValue: (a) => a.porAno.get(ano)?.percentualGenericos ?? -1,
      sortFirstDir: 'desc',
      render: (a) => {
        const c = a.porAno.get(ano);
        if (!c) return <span style={fraco}>—</span>;
        const muitos = (c.percentualGenericos ?? 0) >= MUITOS_GENERICOS;
        return (
          <>
            <b style={muitos ? { color: 'var(--color-danger)' } : undefined}>{c.percentualGenericos}% genéricos</b>
            <div style={fraco}>{c.genericos} de {plural(c.itens, 'item', 'itens')} · {plural(c.dfds, 'DFD', 'DFDs')}</div>
            <div style={fraco}>{formatCurrency(c.valor)}{c.devolucoes ? ` · ${plural(c.devolucoes, 'devolução', 'devoluções')}` : ''}{c.aceitos ? ` · ${plural(c.aceitos, 'aceito', 'aceitos')} com motivo` : ''}</div>
          </>
        );
      }
    })),
    { key: 'variacao', header: 'Variação', align: 'right', sortValue: (a) => a.variacao ?? 0, render: (a) => (a.variacao == null
      ? <span style={fraco}>—</span>
      : <span title="Do penúltimo para o último PCA com itens">{a.variacao > 0 ? '▲' : a.variacao < 0 ? '▼' : '='} {a.variacao > 0 ? '+' : ''}{a.variacao} p.p.</span>) }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'end', flexWrap: 'wrap' }}>
        <div style={{ width: 160 }}>
          <AppSelect label="UASG" value={uasg} onChange={(e) => setUasg(e.target.value)} data-testid="pca-areas-qualidade-uasg">
            {UASGS_CGLIC.map((u) => <option key={u} value={u}>{u}</option>)}
          </AppSelect>
        </div>
        <p style={{ ...fraco, fontSize: '0.85rem', margin: 0, flex: 1, minWidth: 240 }}>
          Genérico é o item que entrou no PDM ou só na classe, sem o código do catálogo (regras Q1 a Q3). Devoluções e achados aceitos contam a partir da triagem no sistema. A variação compara os dois últimos PCAs da área.
        </p>
      </div>
      {q.falhaComplementos && <NoticeBar tone="warning" testId="pca-areas-qualidade-falha">Não foi possível ler as devoluções ou os achados aceitos: essas contagens podem estar faltando.</NoticeBar>}
      <AdminListShell
        testId="pca-areas-qualidade"
        isLoading={q.carregando}
        isError={Boolean(q.erro)}
        errorTitle="Não foi possível carregar a qualidade por área"
        errorMessage={mensagemDaLeitura(q.erro)}
        isEmpty={!q.carregando && q.areas.length === 0}
        emptyTitle={`Nenhum PCA carregado da UASG ${uasg}.`}
        emptyDescription="Importe o CSV do PCA exportado do PGC em Ajustes › Cargas."
      >
        <DataTable<QualidadeDaArea> testId="pca-areas-qualidade-tabela" className="data-table-container--flush" data={q.areas}
          keyExtractor={(a) => a.areaPgc} columns={colunas} />
      </AdminListShell>
    </div>
  );
};
