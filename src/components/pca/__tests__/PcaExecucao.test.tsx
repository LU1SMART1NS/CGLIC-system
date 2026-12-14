import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ItemDoDfd } from '../../../services/pcaService';
import { consolidar, porMes, type ContratacaoDoPca } from '../../../utils/pcaConsolidacao';
import { planilhaDaExecucaoPca } from '../../../services/pcaExecucaoExcel';
import { montarExecucao } from '../../../utils/pcaExecucao';

const consulta = <T,>(data: T) => ({ data, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() });
vi.mock('../../../hooks/usePcaConsolidacao', () => ({ usePcaConsolidacao: vi.fn() }));
vi.mock('../../../hooks/usePca', () => ({
  podeImportarPca: (r: string) => r === 'admin' || r === 'gestor_pca',
  usePcaExecucaoGravada: vi.fn(() => ({ ajustes: consulta([]), vinculos: consulta([]) })),
  usePcaItensDoPca: vi.fn(() => consulta([])),
  usePcaCargas: vi.fn(() => consulta([{ id: 'c', anoPca: 2026, uasg: '200331', importadoEm: '2026-12-11T15:00:00Z' }])),
  useAjustarExecucaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useVincularContratacaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useDesvincularContratacaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useBuscarInstrumentosParaVincular: vi.fn(() => consulta([]))
}));
vi.mock('../../../hooks/useDetailOrigin', () => ({ useNavigateWithOrigin: () => vi.fn() }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'gestor_pca' })) }));
vi.mock('../../../utils/fiscalizacao', () => ({ hojeEmBrasilia: () => '2026-12-14' }));
import { usePcaConsolidacao } from '../../../hooks/usePcaConsolidacao';
import { usePcaExecucaoGravada } from '../../../hooks/usePca';
import { PcaExecucaoPage } from '../PcaExecucaoPage';

const item = (contratacao: string, valorTotal: number): ItemDoDfd => ({
  uasg: '200331', numeroDfd: '1/2026', classificacao: 'MATERIAL', numeroItem: 1, anoPca: 2026, area: 'DIRETORIA DE ENSINO', siglaArea: 'DEP',
  prioridade: 'Alto', dataConclusaoDfd: '2026-03-15', numeroContratacao: contratacao, tituloContratacao: null, statusContratacao: null,
  situacaoExecucao: null, codigoClasse: '7510', nomeClasse: 'Escritório', codigoPdm: '100', nomePdm: 'Caneta', codigoItem: '25631',
  descricao: 'Caneta azul', unidade: 'UN', valorUnitario: 10, quantidade: 10, valorTotal, nivel: 'ITEM', carregadoEm: '2026-12-01T12:00:00Z'
});
const contr = (numero: string, extra: Partial<ContratacaoDoPca> = {}): ContratacaoDoPca => ({
  uasg: '200331', numero, anoPca: 2026, titulo: `Título ${numero}`, status: 'Aprovada', situacaoExecucao: null,
  categoria: 'BENS', inicio: '2026-07-01', conclusao: '2026-12-31', prazoDias: 183, ...extra
});

function estado() {
  const itens = [item('1/2026', 1000), item('2/2026', 500), item('3/2026', 300)];
  const linhas = consolidar([
    contr('1/2026', { situacaoExecucao: 'Preparação', conclusao: '2026-10-31' }),
    contr('2/2026'),
    contr('3/2026', { situacaoExecucao: 'Encerrada' })
  ], itens, [], 65492.11);
  return {
    ano: 2026, anos: [2026], linhas, meses: porMes(2026, linhas, itens), grupos: [], limite: { ano: 2026, valor: 65492.11, decreto: '', desatualizado: false },
    carregando: false, erro: null, falhaAtas: false, atualizando: false, atualizadoEm: null, recarregar: vi.fn()
  };
}
const render = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

describe('Planejamento › Execução', () => {
  it('abre nas vencidas, com o resumo, a fase do PGC, o motivo e o relatório', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    const html = render(<PcaExecucaoPage />);
    expect(html).toContain('data-testid="pca-execucao-VENCIDA" class="segment-pill"');
    expect(html).toContain('3 contratações');
    expect(html).toContain('1 concluída, 0 em dia, 1 em risco');
    expect(html).toContain('importado em');
    expect(html).toContain('Preparação');
    expect(html).toContain('A conclusão prevista em 31/10/2026 já passou');
    expect(html).toContain('Relatório de riscos');
  });

  it('o ajuste da gestora muda a situação e mostra o motivo; falha ao ler o gravado avisa', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    vi.mocked(usePcaExecucaoGravada).mockReturnValue({
      ajustes: consulta([{ uasg: '200331', numero: '1/2026', situacao: 'NAO_REALIZADA', motivo: 'Sem orçamento', definidoPorNome: 'G', definidoEm: '' }]),
      vinculos: consulta([])
    } as never);
    const html = render(<PcaExecucaoPage />);
    // Sem vencida, abre nas em risco.
    expect(html).toContain('data-testid="pca-execucao-EM_RISCO" class="segment-pill"');

    vi.mocked(usePcaExecucaoGravada).mockReturnValue({ ajustes: { ...consulta([]), isError: true }, vinculos: consulta([]) } as never);
    expect(render(<PcaExecucaoPage />)).toContain('pca-execucao-falha');
  });

  it('Excel: uma linha por contratação com situação, motivo e o PCA seguinte', () => {
    const e = estado();
    const exec = montarExecucao(e.linhas, [], [], [], [], '2026-12-14');
    const p = planilhaDaExecucaoPca(2026, '200331', '2026-12-14', exec, false);
    expect(p.titulo).toBe('Execução do PCA 2026 – UASG 200331 em 14/12/2026');
    expect(p.linhas).toHaveLength(3);
    const titulos = p.colunas.map((c) => c.titulo);
    expect(p.linhas[0][titulos.indexOf('Situação')]).toBe('Vencida');
    expect(p.linhas[0][titulos.indexOf('No PCA seguinte')]).toBe('PCA 2027 não carregado');
    expect(p.linhas[2][titulos.indexOf('Situação')]).toBe('Concluída');
  });
});
