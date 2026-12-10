import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { DfdDoPca, ItemDoDfd } from '../../../services/pcaService';
import { detectarAchadosPca, situacaoDoDfd, type DevolucaoPca } from '../../../utils/pcaDetector';
import type { DfdNaTriagem } from '../../../hooks/usePcaTriagem';

vi.mock('../../../hooks/usePcaTriagem', () => ({ usePcaTriagem: vi.fn() }));
vi.mock('../../../hooks/usePca', () => ({
  podeImportarPca: (r: string) => r === 'admin' || r === 'gestor_pca',
  useDesfazerDevolucaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  useRegistrarDevolucaoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  usePcaAlteracoesDoDfd: vi.fn(() => ({ data: [], isError: false, refetch: vi.fn() }))
}));
vi.mock('../../avisos/ResolverAviso', () => ({
  useResolverAviso: () => ({ abrir: vi.fn(), dialog: null, porChave: new Map(), reexibir: { mutate: vi.fn(), isPending: false } })
}));
vi.mock('../../../hooks/useDetailOrigin', () => ({
  useNavigateWithOrigin: () => vi.fn(),
  useBackTarget: (f: { path: string; label: string }) => ({ label: f.label, back: vi.fn() })
}));
vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'gestor_pca' })) }));
vi.mock('../../../utils/fiscalizacao', () => ({ hojeEmBrasilia: () => '2026-12-10' }));
import { usePcaTriagem } from '../../../hooks/usePcaTriagem';
import { useAuth } from '../../../context/AuthContext';
import { PcaDfdsPage } from '../PcaDfdsPage';
import { PcaDfd360Page } from '../PcaDfd360Page';

const item = (dfd: string, n: number, nivel: ItemDoDfd['nivel'], extra: Partial<ItemDoDfd> = {}): ItemDoDfd => ({
  uasg: '200331', numeroDfd: dfd, classificacao: 'MATERIAL', numeroItem: n, anoPca: 2027, area: 'DIRETORIA DE ENSINO', siglaArea: 'DEP',
  prioridade: 'Alta', dataConclusaoDfd: '2027-03-15', numeroContratacao: null, tituloContratacao: null, statusContratacao: null,
  situacaoExecucao: null, codigoClasse: '7510', nomeClasse: 'Artigos de escritório', codigoPdm: nivel === 'CLASSE' ? null : '100',
  nomePdm: nivel === 'CLASSE' ? null : 'Caneta', codigoItem: nivel === 'ITEM' ? '25631' : null, descricao: nivel === 'ITEM' ? 'Caneta azul' : null,
  unidade: 'UN', valorUnitario: 1, quantidade: 10, valorTotal: 10, nivel, carregadoEm: '2026-12-01T12:00:00Z', ...extra
});
const dfdDe = (numero: string, itens: ItemDoDfd[]): DfdDoPca => ({
  uasg: '200331', numeroDfd: numero, dfdNumero: Number(numero.split('/')[0]), dfdAno: Number(numero.split('/')[1]), anoPca: 2027,
  area: 'DIRETORIA DE ENSINO', siglaArea: 'DEP', prioridade: 'Alta', itens: itens.length,
  itensGenericos: itens.filter((i) => i.nivel !== 'ITEM').length, itensSemContratacao: itens.length, contratacoes: 0, valorTotal: 10 * itens.length
});

function triagem(devolucoes: DevolucaoPca[] = []): DfdNaTriagem[] {
  const porDfd: Record<string, ItemDoDfd[]> = {
    '1/2026': [item('1/2026', 1, 'PDM'), item('1/2026', 2, 'CLASSE')],
    '2/2026': [item('2/2026', 1, 'ITEM')],
    '3/2026': [item('3/2026', 1, 'ITEM', { codigoItem: '999', descricao: 'Grampeador', codigoPdm: '200' })]
  };
  const todos = Object.values(porDfd).flat();
  const achados = detectarAchadosPca(todos, []);
  return Object.entries(porDfd).map(([n, itens]) => {
    const doDfd = achados.filter((a) => a.numeroDfd === n);
    const dev = devolucoes.filter((d) => d.numeroDfd === n);
    return { dfd: dfdDe(n, itens), itens, achados: doDfd, devolucoes: dev, ...situacaoDoDfd(doDfd, dev, new Set(), '2026-12-10') };
  });
}
const estado = (t: DfdNaTriagem[]) => ({
  ano: 2027, anos: [2027], triagem: t, aceitos: new Set<string>(), porChave: new Map(), carregando: false, erro: null,
  falhaAtas: false, atualizando: false, atualizadoEm: null, recarregar: vi.fn()
});
const DEVOLUCAO: DevolucaoPca = {
  id: 'd1', uasg: '200331', numeroDfd: '1/2026', devolvidoEm: '2026-12-01', prazoReenvio: '2026-12-05', despacho: 'Devolvo o DFD 1/2026 para ajustes.',
  achados: [], registradoPorNome: 'Teste', registradoEm: '2026-12-01T15:00:00Z', reenviadoEm: null
};
const render = (url: string) => renderToStaticMarkup(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/pca/dfds" element={<PcaDfdsPage />} />
      <Route path="/pca/dfds/:ano/:numero" element={<PcaDfd360Page />} />
    </Routes>
  </MemoryRouter>
);

describe('PCA › DFDs (triagem)', () => {
  it('abre em "Devolver" com o DFD de itens genéricos; trilho conta as situações', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const html = render('/pca/dfds');
    expect(html).toContain('Triagem dos DFDs do PCA 2027');
    expect(html).toContain('1/2026');
    expect(html).not.toContain('>2/2026<'); // apto: fica na aba Aptos
    expect(html).toMatch(/Devolver[\s\S]*?1[\s\S]*?Devolvidos/);
  });

  it('devolvido com prazo vencido aparece em "Devolvidos" com o prazo', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem([DEVOLUCAO])) as never);
    const html = render('/pca/dfds?situacao=DEVOLVIDO');
    expect(html).toContain('1/2026');
    expect(html).toContain('prazo venceu 05/12/2026');
  });
});

describe('PCA › DFD 360', () => {
  it('gestor de PCA: achados com "Aceitar com motivo", "Gerar despacho" e a situação', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const html = render('/pca/dfds/2026/1?uasg=200331');
    expect(html).toContain('DFD 1/2026');
    expect(html).toContain('Gerar despacho');
    expect(html).toContain('Aceitar com motivo');
    expect(html).toContain('pca-dfd-achado-Q3'); // só genéricos
    expect(html).toContain('pca-dfd-achado-Q1');
    expect(html).toContain('pca-dfd-achado-Q2');
  });

  it('consulta: lê os achados sem aceitar', () => {
    vi.mocked(useAuth).mockReturnValue({ role: 'leitor' } as never);
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const html = render('/pca/dfds/2026/1?uasg=200331');
    expect(html).toContain('pca-dfd-achado-Q1');
    expect(html).not.toContain('Aceitar com motivo');
    vi.mocked(useAuth).mockReturnValue({ role: 'gestor_pca' } as never);
  });

  it('devolvido: aviso de aguardando reenvio com o prazo vencido', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem([DEVOLUCAO])) as never);
    const html = render('/pca/dfds/2026/1?uasg=200331');
    expect(html).toContain('Devolvido no PGC em 01/12/2026');
    expect(html).toContain('prazo de reenvio vencido em 05/12/2026');
  });

  it('DFD fora do PCA carregado: não encontrado', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const html = render('/pca/dfds/2026/77?uasg=200331');
    expect(html).toContain('DFD 77/2026 não encontrado');
  });
});
