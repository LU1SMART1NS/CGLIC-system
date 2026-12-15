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
  usePcaUltimaCarga: vi.fn(() => consulta({ id: 'c', anoPca: 2026, uasg: '200331', importadoEm: '2026-12-11T15:00:00Z' })),
  useAjustarExecucaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useVincularContratacaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useDesvincularContratacaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useBuscarInstrumentosParaVincular: vi.fn(() => consulta([])),
  usePcaComprasDaUasg: vi.fn(() => ({ ...consulta([]), isSuccess: true })),
  usePedirLeituraPcaCompras: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useLigarCompraPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false }))
}));
vi.mock('../../../design-system/components/Modal', () => ({
  Modal: ({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) => <div><h2>{title}</h2>{children}{footer}</div>
}));
vi.mock('../../../hooks/useDetailOrigin', () => ({ useNavigateWithOrigin: () => vi.fn() }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'gestor_pca' })) }));
vi.mock('../../../utils/fiscalizacao', () => ({ hojeEmBrasilia: () => '2026-12-14' }));
import { usePcaConsolidacao } from '../../../hooks/usePcaConsolidacao';
import { usePcaComprasDaUasg, usePcaExecucaoGravada } from '../../../hooks/usePca';
import { LigarCompraPcaModal } from '../LigarCompraPcaModal';
import type { CompraDaUasg } from '../../../utils/pcaExecucao';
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
    expect(html).toContain('data-testid="pca-execucao-CONCLUIDA"');
    expect(html).toMatch(/Concluídas.*?>1</s);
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

  const compra = (id: string, extra: Partial<CompraDaUasg> = {}): CompraDaUasg => ({
    idCompra: id, uasg: '200331', ano: 2026, numeroCompra: '90012', anoCompra: 2026, modalidade: 'Pregão - Eletrônico', amparoLegal: null,
    processo: '08020.000001/2026-01', objeto: 'Canetas azuis', srp: true, valorEstimado: 1000, valorHomologado: null, existeResultado: true,
    situacao: 'Divulgada no PNCP', publicadaEm: '2026-05-10', excluida: false, ligacao: null, ...extra
  });

  it('compras (entrega 6b): a ligada com resultado conclui a contratação; a aba conta as sem ligação', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    vi.mocked(usePcaExecucaoGravada).mockReturnValue({ ajustes: consulta([]), vinculos: consulta([]) } as never);
    vi.mocked(usePcaComprasDaUasg).mockReturnValue({ ...consulta([
      compra('ligada', { ligacao: { numeroContratacao: '1/2026', foraDoPca: false, justificativa: null, definidoPorNome: 'G', definidoEm: '2026-12-14T12:00:00Z' } }),
      compra('solta1'), compra('solta2'), compra('apagada', { excluida: true })
    ]), isSuccess: true } as never);
    const html = render(<PcaExecucaoPage />);
    expect(html).toMatch(/Concluídas.*?>2</s);
    // Abas no padrão da tela (Contratações · Compras), com o número das compras sem ligação na aba.
    expect(html).toContain('data-testid="pca-execucao-visao"');
    expect(html).toMatch(/Compras.*?>2</s);
  });

  it('janela da compra: escolhe a contratação ou "Fora do PCA"; a consulta só lê', () => {
    const e = estado();
    const exec = montarExecucao(e.linhas, [], [], [], [], '2026-12-14');
    const k = compra('solta', { amparoLegal: 'Lei 14.133/2021, Art. 75, VIII' });
    const html = renderToStaticMarkup(<LigarCompraPcaModal compra={k} contratacoes={exec} anoPca={2026} podeGravar onClose={vi.fn()} />);
    expect(html).toContain('Pregão - Eletrônico nº 90012/2026');
    expect(html).toContain('Contratação do PCA 2026');
    expect(html).toContain('1/2026 · Título 1/2026');
    expect(html).toContain('Fora do PCA (com justificativa)');
    expect(html).toContain('Art. 75, VIII');
    const leitura = renderToStaticMarkup(<LigarCompraPcaModal compra={{ ...k, ligacao: { numeroContratacao: null, foraDoPca: true, justificativa: 'Emergência', definidoPorNome: 'G', definidoEm: '2026-12-14T12:00:00Z' } }}
      contratacoes={exec} anoPca={2026} podeGravar={false} onClose={vi.fn()} />);
    expect(leitura).not.toContain('pca-compra-contratacao');
    expect(leitura).toContain('Marcada como fora do PCA');
    expect(leitura).toContain('Emergência');
  });
});
