import React, { useState } from 'react';
import { AppButton, AppInput, DataTable, NoticeBar } from '../../../design-system';
import { useBuscaNoCatalogo, useCodigosDoPdm } from '../../../hooks/useFinalidades';
import { pdmDoPedido, semAcento, type ItemDemanda } from './demandasEstado';
import { linhaDeBotoes, texto } from './demandasEstilos';
import { Detalhe } from './demandasUi';
import { codigosParaEscolher, type CodigoParaEscolher } from './finalidades';

export type ItemDoCatalogo = Pick<ItemDemanda, 'tipo' | 'pdm' | 'codigo' | 'descricao'> & { codigoPdm: number | null };

/** Busca o item no catálogo do Compras.gov e, no material, o código em uso. O serviço já é o próprio código. */
export const EscolherNoCatalogo: React.FC<{ inicial: string; catalogo: string; atual: string; onEscolher: (item: ItemDoCatalogo) => void }> = ({ inicial, catalogo, atual, onEscolher }) => {
  const doPedido = pdmDoPedido(catalogo);
  const [pdm, setPdm] = useState<{ codigo: number; nome: string } | null>(doPedido ? { codigo: doPedido, nome: inicial } : null);
  const [busca, setBusca] = useState(doPedido ? '' : inicial.slice(0, 80));
  const [filtro, setFiltro] = useState('');
  const achados = useBuscaNoCatalogo(pdm ? '' : busca);
  const codigos = useCodigosDoPdm(pdm?.codigo ?? null);

  if (pdm) {
    const nome = codigos.data?.nome || pdm.nome;
    const q = semAcento(filtro);
    const lista = codigosParaEscolher(nome, [], '', '', codigos.data).filter((c) => !q || semAcento(`${c.codigo} ${c.descricao}`).includes(q));
    return (
      <>
        <p style={texto}>Códigos em uso de <strong>{nome}</strong> · PDM {pdm.codigo}. <AppButton variant="link" size="sm" onClick={() => { setPdm(null); setFiltro(''); }} data-testid="demandas-ajuste-outro-item">Buscar outro item</AppButton></p>
        {codigos.isLoading && <p style={texto}>Carregando os códigos do catálogo…</p>}
        {codigos.isError && <NoticeBar tone="warning">{codigos.error.message} <AppButton variant="link" size="sm" onClick={() => void codigos.refetch()}>Tentar de novo</AppButton></NoticeBar>}
        {codigos.data && (
          <>
            <AppInput label="Filtrar por código ou característica" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
            <DataTable<CodigoParaEscolher> testId="demandas-ajuste-codigos" data={lista} keyExtractor={(c) => c.codigo} emptyMessage={codigos.data.codigos.length ? 'Nenhum código com esse filtro.' : 'Nenhum código em uso neste item.'} columns={[
              { key: 'codigo', header: 'CATMAT', priority: 'primary', render: (c) => <strong>{c.codigo}</strong> },
              { key: 'descricao', header: 'Descrição', render: (c) => c.descricao }
            ]} rowActions={(c) => (c.codigo === atual ? <span style={texto}>É o do pedido</span>
              : <AppButton size="sm" variant="outline" aria-label={`Usar o código ${c.codigo}`} onClick={() => onEscolher({ tipo: 'Material', pdm: nome, codigo: c.codigo, descricao: c.descricao, codigoPdm: pdm.codigo })}>Usar</AppButton>)} />
            {codigos.data.suspensos > 0 && <p style={texto}>Códigos suspensos no catálogo, que não aparecem: {codigos.data.suspensos}.</p>}
          </>
        )}
      </>
    );
  }
  return (
    <>
      <AppInput label="Buscar no catálogo do Compras.gov" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do item ou código do material" data-testid="demandas-ajuste-busca" />
      {achados.resultados.map((r) => (
        <div key={`${r.tipo}-${r.codigo}`} style={{ ...linhaDeBotoes, justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '0.6rem' }}>
          <div style={{ minWidth: 0, flex: '1 1 260px' }}><strong>{r.nome}</strong><Detalhe>{r.tipo === 'Serviço' ? `Serviço ${r.codigo}` : `Material · PDM ${r.codigo}`}</Detalhe></div>
          <AppButton size="sm" variant="outline" aria-label={`Escolher ${r.nome}`} disabled={r.tipo === 'Serviço' && r.codigo === atual}
            onClick={() => (r.tipo === 'Serviço' ? onEscolher({ tipo: 'Serviço', pdm: r.nome, codigo: r.codigo, descricao: r.nome, codigoPdm: null }) : setPdm({ codigo: Number(r.codigo), nome: r.nome }))}>{r.tipo === 'Serviço' ? 'Usar' : 'Ver os códigos'}</AppButton>
        </div>
      ))}
      {achados.buscando && <p style={texto}>Procurando no catálogo do Compras.gov…</p>}
      {achados.erro && <NoticeBar tone="warning">{achados.erro.message} <AppButton variant="link" size="sm" onClick={() => void achados.tentarDeNovo()}>Tentar de novo</AppButton></NoticeBar>}
      {!achados.buscando && !achados.erro && busca.trim().length >= 3 && !achados.resultados.length && <p style={texto}>Nada encontrado. Tente outra palavra.</p>}
    </>
  );
};
