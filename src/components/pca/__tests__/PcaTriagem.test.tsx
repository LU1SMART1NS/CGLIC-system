import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { DfdDoPca, ItemDoDfd } from '../../../services/pcaService';
import { detectarAchadosPca, situacaoDoDfd, type DevolucaoPca } from '../../../utils/pcaDetector';
import type { DfdNaTriagem } from '../../../hooks/usePcaTriagem';
import { instrumentosPorDfd, instrumentosPorItem, type ContratoDoItemPca } from '../../../utils/pcaInstrumentos';
import type { AtaDoItemPca } from '../../../utils/pcaDetector';

vi.mock('../../../hooks/usePcaTriagem', () => ({ usePcaTriagem: vi.fn() }));
vi.mock('../../../hooks/usePca', () => ({
  podeImportarPca: (r: string) => r === 'admin' || r === 'gestor_pca',
  usePcaDfdsDaUasg: vi.fn(() => ({ data: [], isLoading: false })),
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

const ATA: AtaDoItemPca = {
  uasg: '200331', numeroDfd: '2/2026', classificacao: 'MATERIAL', numeroItem: 1, comparadoPor: 'CODIGO',
  numeroAta: '00042/2026', uasgAta: '200330', numeroItemAta: '00003', saldoDisponivel: 50, vigenciaFim: '2027-08-31'
};
const CONTRATO: ContratoDoItemPca = {
  uasg: '200331', numeroDfd: '3/2026', classificacao: 'MATERIAL', numeroItem: 1, contractKey: '200331-00051-2021',
  uasgContrato: '200331', numeroContrato: '00051/2021', fornecedor: 'BK', numeroItemContrato: 1, vigenciaFim: '2027-07-26'
};

function triagem(devolucoes: DevolucaoPca[] = [], atas: AtaDoItemPca[] = [], contratos: ContratoDoItemPca[] = []): DfdNaTriagem[] {
  const porDfd: Record<string, ItemDoDfd[]> = {
    '1/2026': [item('1/2026', 1, 'PDM'), item('1/2026', 2, 'CLASSE')],
    '2/2026': [item('2/2026', 1, 'ITEM')],
    '3/2026': [item('3/2026', 1, 'ITEM', { codigoItem: '999', descricao: 'Grampeador', codigoPdm: '200' })],
    '4/2026': [item('4/2026', 1, 'ITEM', { area: 'DIRETORIA DE OPERAÇÕES', siglaArea: 'DIOP', codigoItem: '777', codigoPdm: '300' })]
  };
  const todos = Object.values(porDfd).flat();
  const achados = detectarAchadosPca(todos, atas);
  const instrumentos = instrumentosPorDfd(atas, contratos);
  return Object.entries(porDfd).map(([n, itens]) => {
    const doDfd = achados.filter((a) => a.numeroDfd === n);
    const dev = devolucoes.filter((d) => d.numeroDfd === n);
    const dfd = { ...dfdDe(n, itens), area: itens[0].area, siglaArea: itens[0].siglaArea };
    return { dfd, itens, achados: doDfd, devolucoes: dev, instrumentos: instrumentos.get(n) ?? [], ...situacaoDoDfd(doDfd, dev, new Set(), '2026-12-10') };
  });
}
const estado = (t: DfdNaTriagem[], atas: AtaDoItemPca[] = [], contratos: ContratoDoItemPca[] = []) => ({
  ano: 2027, anos: [2027], triagem: t, instrumentosPorItem: instrumentosPorItem(atas, contratos), aceitos: new Set<string>(), porChave: new Map(),
  carregando: false, erro: null, falhaAtas: false, falhaContratos: false, atualizando: false, atualizadoEm: null, recarregar: vi.fn()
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

describe('Planejamento › DFDs (triagem)', () => {
  it('abre em "Devolver" com o DFD de itens genéricos; trilho conta as situações', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const html = render('/pca/dfds');
    expect(html).toContain('Triagem dos DFDs do PCA 2027');
    expect(html).toContain('data-testid="pca-abrir-dfd"'); // a busca pelo número (antiga Consulta DFD)
    expect(html).toContain('1/2026');
    expect(html).not.toContain('>2/2026<'); // apto: fica na aba Aptos
    expect(html).toMatch(/Devolver[\s\S]*?1[\s\S]*?Devolvidos/);
  });

  it('filtro por área requisitante: só os DFDs da área, e o trilho conta só eles', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const todas = render('/pca/dfds?situacao=TODOS');
    expect(todas).toContain('Área requisitante');
    expect(todas).toContain('DIOP — DIRETORIA DE OPERAÇÕES');
    expect(todas).toContain('4/2026');
    expect(todas).toContain('1/2026');
    const diop = render(`/pca/dfds?situacao=TODOS&area=${encodeURIComponent('DIRETORIA DE OPERAÇÕES')}`);
    expect(diop).toContain('4/2026');
    expect(diop).not.toContain('>1/2026<');
    expect(diop).not.toContain('>2/2026<');
  });

  it('Atas e contratos: link para o item da ata e para o Contrato 360, de qualquer UASG; o contrato não muda a situação', () => {
    const t = triagem([], [ATA], [CONTRATO]);
    vi.mocked(usePcaTriagem).mockReturnValue(estado(t, [ATA], [CONTRATO]) as never);
    const html = render('/pca/dfds?situacao=TODOS');
    expect(html).toContain('Atas e contratos');
    expect(html).toContain('href="/atas/detalhe/00042%2F2026-200330/itens/00003"');
    expect(html).toContain('Ata 00042/2026');
    expect(html).toContain('UASG 200330');
    expect(html).toContain('href="/contratos/200331-00051-2021"');
    expect(html).toContain('Contrato 00051/2021');
    expect(t.find((d) => d.dfd.numeroDfd === '2/2026')?.situacao).toBe('ATENCAO'); // ata com o mesmo código
    expect(t.find((d) => d.dfd.numeroDfd === '3/2026')?.situacao).toBe('APTO'); // contrato só informa
  });

  it('devolvido com prazo vencido aparece em "Devolvidos" com o prazo', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem([DEVOLUCAO])) as never);
    const html = render('/pca/dfds?situacao=DEVOLVIDO');
    expect(html).toContain('1/2026');
    expect(html).toContain('prazo venceu 05/12/2026');
  });
});

describe('Planejamento › DFD 360', () => {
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

  it('ata com o mesmo código: achado Q8 com a vigência no ano do PCA', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem([], [ATA], [CONTRATO]), [ATA], [CONTRATO]) as never);
    const html = render('/pca/dfds/2026/2?uasg=200331');
    expect(html).toContain('pca-dfd-achado-Q8');
    expect(html).toContain('vigente no ano do PCA e com saldo');
  });

  it('DFD fora do PCA carregado: não encontrado', () => {
    vi.mocked(usePcaTriagem).mockReturnValue(estado(triagem()) as never);
    const html = render('/pca/dfds/2026/77?uasg=200331');
    expect(html).toContain('DFD 77/2026 não encontrado');
  });
});

describe('Referência de preço (entrega 6c)', () => {
  it('mostra a mediana e os órgãos; em vermelho só no extremo da Q10', async () => {
    const { ReferenciaDePreco } = await import('../pcaTriagemUi');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/\u00a0/g, ' ');
    const ref = { anoPca: 2027, classificacao: 'MATERIAL' as const, codigoItem: '1', mediana: 100, minimo: 50, maximo: 300, orgaos: 4 };
    const normal = html(<ReferenciaDePreco valorUnitario={150} referencia={ref} />);
    expect(normal).toContain('ref. R$ 100,00 em 4 órgãos (1,5×)');
    expect(normal).not.toContain('color-danger');
    expect(html(<ReferenciaDePreco valorUnitario={600} referencia={ref} />)).toContain('color-danger');
    expect(html(<ReferenciaDePreco valorUnitario={10} referencia={ref} />)).toContain('(1/10)');
    expect(html(<ReferenciaDePreco valorUnitario={10} referencia={null} />)).toBe('');
  });
});
