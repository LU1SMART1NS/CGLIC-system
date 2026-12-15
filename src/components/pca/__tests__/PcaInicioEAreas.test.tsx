import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { AreaDoPca, CargaRegistrada, DfdDoPca } from '../../../services/pcaService';

vi.mock('../../../hooks/usePca', () => ({
  usePcaDfdsDaUasg: vi.fn(), usePcaUltimaCarga: vi.fn(), usePcaAreas: vi.fn(), useDefinirAreaPca: vi.fn(() => ({ mutateAsync: vi.fn() })),
  podeImportarPca: (r: string) => r === 'admin' || r === 'gestor_pca'
}));
vi.mock('../../../hooks/useDetailOrigin', () => ({ useNavigateWithOrigin: () => vi.fn() }));
vi.mock('../../../hooks/useDepartments', () => ({ useDepartments: vi.fn() }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'gestor_pca' })) }));
vi.mock('../../../utils/fiscalizacao', () => ({ hojeEmBrasilia: () => '2026-12-10' }));
import { usePcaAreas, usePcaUltimaCarga, usePcaDfdsDaUasg } from '../../../hooks/usePca';
import { useDepartments } from '../../../hooks/useDepartments';
import { useAuth } from '../../../context/AuthContext';
import { PcaInicioPage } from '../PcaInicioPage';
import { PcaAreasPage } from '../PcaAreasPage';

const leitura = (data: unknown) => ({ data, isLoading: false, isError: false, isFetching: false, error: null, dataUpdatedAt: 0, refetch: vi.fn() });
const dfd = (numero: string, ano: number, itens: number, genericos: number, semContratacao = 0, sigla: string | null = null): DfdDoPca => ({
  uasg: '200331', numeroDfd: numero, dfdNumero: Number(numero.split('/')[0]), dfdAno: Number(numero.split('/')[1]), anoPca: ano,
  area: 'DIRETORIA DA FORÇA NACIONAL DE SEGURANÇA PÚBLICA', siglaArea: sigla, prioridade: 'Alta', itens, itensGenericos: genericos,
  itensSemContratacao: semContratacao, contratacoes: 1, valorTotal: 100
});
const CARGA: CargaRegistrada = { id: 'c1', anoPca: 2027, uasg: '200331', arquivo: 'pca.csv', itens: 9, dfds: 3, contratacoes: 2, incluidos: 9, alterados: 0, excluidos: 0, importadoPorNome: 'Teste', importadoEm: '2026-10-01T12:00:00Z' };
const AREAS: AreaDoPca[] = [
  { areaPgc: 'DIRETORIA DA FORÇA NACIONAL DE SEGURANÇA PÚBLICA', sigla: null, definidoPorNome: null, definidoEm: null, dfds: 3, itens: 9, ultimoAnoPca: 2027 },
  { areaPgc: 'DIRETORIA DE ENSINO', sigla: 'DEP', definidoPorNome: 'Teste', definidoEm: '2026-12-10T12:00:00Z', dfds: 1, itens: 1, ultimoAnoPca: 2027 }
];
const render = (ui: React.ReactElement, url = '/') => renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

describe('Planejamento › Início', () => {
  it('cartões de ciclo, carga velha, itens genéricos e áreas; trilho abre em "Só genéricos" e usa só o PCA mais recente', () => {
    vi.mocked(usePcaDfdsDaUasg).mockReturnValue(leitura([dfd('1/2026', 2027, 4, 4), dfd('2/2026', 2027, 4, 1, 2), dfd('3/2026', 2027, 1, 0), dfd('9/2025', 2026, 5, 5)]) as never);
    vi.mocked(usePcaUltimaCarga).mockReturnValue(leitura(CARGA) as never);
    vi.mocked(usePcaAreas).mockReturnValue(leitura(AREAS) as never);
    const html = render(<PcaInicioPage />, '/pca/inicio');
    expect(html).toContain('Execução do PCA 2026');
    expect(html).toContain('Contratações não realizadas');
    expect(html).toContain('há 70 dias');
    expect(html).toContain('Exporte de novo do PGC');
    expect(html).toContain('56%'); // 5 de 9 itens do PCA 2027 (o PCA 2026 não entra)
    expect(html).toContain('Início · PCA 2027');
    expect(html).toContain('1/2026');
    expect(html).not.toContain('9/2025');
    expect(html).not.toContain('>2/2026<'); // trilho "Só genéricos": o 2/2026 tem itens detalhados
  });

  it('sem carga: diz para importar', () => {
    vi.mocked(usePcaDfdsDaUasg).mockReturnValue(leitura([]) as never);
    vi.mocked(usePcaUltimaCarga).mockReturnValue(leitura(null) as never);
    vi.mocked(usePcaAreas).mockReturnValue(leitura([]) as never);
    const html = render(<PcaInicioPage />, '/pca/inicio');
    expect(html).toContain('Nenhum PCA carregado da UASG 200331.');
    expect(html).toContain('Importe o CSV do PCA exportado do PGC');
  });

  it('leitura da carga que falha diz "Não carregou", não "Nenhuma"; a consulta não recebe "importe"', () => {
    vi.mocked(useAuth).mockReturnValue({ role: 'leitor' } as never);
    vi.mocked(usePcaDfdsDaUasg).mockReturnValue(leitura([]) as never);
    vi.mocked(usePcaUltimaCarga).mockReturnValue({ ...leitura(undefined), isError: true } as never);
    vi.mocked(usePcaAreas).mockReturnValue({ ...leitura(undefined), isError: true } as never);
    const html = render(<PcaInicioPage />, '/pca/inicio');
    expect(html).toContain('Não carregou');
    expect(html).not.toContain('Importe o CSV');
    vi.mocked(useAuth).mockReturnValue({ role: 'gestor_pca' } as never);
  });
});

describe('Ajustes › Áreas', () => {
  const UNIDADES = [{ id: 'dfnsp', sigla: 'DFNSP', nomeCompleto: 'Diretoria da Força Nacional de Segurança Pública', ativo: true }];

  it('gestor de PCA: abre em "Sem unidade", com o seletor e a sugestão pelo nome', () => {
    vi.mocked(usePcaAreas).mockReturnValue(leitura(AREAS) as never);
    vi.mocked(useDepartments).mockReturnValue(leitura(UNIDADES) as never);
    const html = render(<PcaAreasPage />);
    expect(html).toContain('Unidade interna de DIRETORIA DA FORÇA NACIONAL DE SEGURANÇA PÚBLICA');
    expect(html).toContain('Usar DFNSP');
    expect(html).not.toContain('DIRETORIA DE ENSINO'); // já ligada: fica na aba Ligadas
  });

  it('consulta: só lê, sem seletor nem sugestão', () => {
    vi.mocked(useAuth).mockReturnValue({ role: 'leitor' } as never);
    vi.mocked(usePcaAreas).mockReturnValue(leitura(AREAS) as never);
    vi.mocked(useDepartments).mockReturnValue(leitura(UNIDADES) as never);
    const html = render(<PcaAreasPage />);
    expect(html).toContain('Sem unidade');
    expect(html).not.toContain('Usar DFNSP');
    expect(html).not.toContain('<select');
  });
});
