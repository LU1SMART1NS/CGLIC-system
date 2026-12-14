import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ItemDoDfd } from '../../../services/pcaService';
import { agruparItens, consolidar, porMes, type ContratacaoDoPca } from '../../../utils/pcaConsolidacao';

vi.mock('../../../hooks/usePcaConsolidacao', () => ({ usePcaConsolidacao: vi.fn() }));
vi.mock('../../../hooks/usePca', () => ({
  podeImportarPca: (r: string) => r === 'admin' || r === 'gestor_pca',
  useGravarPlanejamentoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  usePcaPublicado: vi.fn(() => publicadoVazio()),
  usePedirLeituraPcaPublicado: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  usePcaPrecosDeReferencia: vi.fn(() => ({ data: [], isLoading: false, isError: false }))
}));
const consulta = <T,>(data: T) => ({ data, isLoading: false, isError: false, refetch: vi.fn() });
function publicadoVazio() {
  return { itens: consulta([]), alteracoes: consulta([]), leituras: consulta([]) };
}
vi.mock('../../../hooks/useDetailOrigin', () => ({ useNavigateWithOrigin: () => vi.fn() }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'gestor_pca' })) }));
import { usePcaConsolidacao } from '../../../hooks/usePcaConsolidacao';
import { usePcaPublicado } from '../../../hooks/usePca';
import { PublicadoDaContratacao } from '../PublicadoDaContratacao';
import { conferirComPublicado, type ItemPublicado } from '../../../utils/pcaPublicado';
import { useAuth } from '../../../context/AuthContext';
import { PcaContratacoesPage } from '../PcaContratacoesPage';
import { PcaItensPage } from '../PcaItensPage';

const item = (dfd: string, contratacao: string, extra: Partial<ItemDoDfd> = {}): ItemDoDfd => ({
  uasg: '200331', numeroDfd: dfd, classificacao: 'MATERIAL', numeroItem: 1, anoPca: 2027, area: 'DIRETORIA DE ENSINO', siglaArea: 'DEP',
  prioridade: 'Alto', dataConclusaoDfd: '2027-03-15', numeroContratacao: contratacao, tituloContratacao: null, statusContratacao: null,
  situacaoExecucao: null, codigoClasse: '7510', nomeClasse: 'Escritório', codigoPdm: '100', nomePdm: 'Caneta', codigoItem: '25631',
  descricao: 'Caneta azul', unidade: 'UN', valorUnitario: 10000, quantidade: 10, valorTotal: 100000, nivel: 'ITEM', carregadoEm: '2026-12-01T12:00:00Z', ...extra
});
const contr = (numero: string): ContratacaoDoPca => ({
  uasg: '200331', numero, anoPca: 2027, titulo: `Título ${numero}`, status: 'Aprovada', situacaoExecucao: null,
  categoria: 'BENS', inicio: '2027-07-01', conclusao: '2027-12-31', prazoDias: 183
});

function estado() {
  const itens = [item('1/2027', '1/2027'), item('2/2027', '2/2027', { prioridade: 'Baixo', siglaArea: 'DIOP' })];
  const linhas = consolidar([contr('1/2027'), contr('2/2027')], itens, [
    { uasg: '200331', numero: '2/2027', complexidade: 'ALTA', prazoEtpTr: '2027-07-01', observacao: null, definidoPorNome: 'G', definidoEm: '' }
  ], 65492.11);
  return {
    ano: 2027, anos: [2027], linhas, meses: porMes(2027, linhas, itens), grupos: agruparItens(itens), limite: { ano: 2027, valor: 65492.11, decreto: '', desatualizado: false },
    carregando: false, erro: null, falhaAtas: false, atualizando: false, atualizadoEm: null, recarregar: vi.fn()
  };
}

const render = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

describe('Planejamento › Contratações', () => {
  it('abre em "A definir", mostra a sugestão e o aviso, e só o gestor tem "Aplicar sugestões"', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    const html = render(<PcaContratacoesPage />);
    expect(html).toContain('data-testid="pca-contratacoes-A_DEFINIR" class="segment-pill"');
    expect(html).toContain('sugestão: Média');
    expect(html).toContain('Aplicar sugestões (1)');
    expect(html).toContain('Copiar calendário');

    vi.mocked(useAuth).mockReturnValue({ role: 'leitor' } as never);
    expect(render(<PcaContratacoesPage />)).not.toContain('Aplicar sugestões');
    vi.mocked(useAuth).mockReturnValue({ role: 'gestor_pca' } as never);
  });

  it('a contratação gravada com alta no 2º semestre fica "Com aviso"', () => {
    const e = estado();
    expect(e.linhas[1].situacao).toBe('COM_AVISO');
    expect(e.linhas[1].avisos).toContain('ALTA_NO_2_SEMESTRE');
  });
});

describe('Planejamento › Contratações: PCA publicado (entrega 4)', () => {
  const pub = (n: number, contratacao: string, valorTotal: number, extra: Partial<ItemPublicado> = {}): ItemPublicado => ({
    orgao: '00394494000560', uasg: '200331', anoPca: 2027, numeroItemPncp: n, numeroContratacao: contratacao, tituloContratacao: null,
    ordemDfd: 3, objetoDfd: 'Aquisição de canetas para a Diretoria de Ensino', prioridadeDfd: 2, tipoItem: 'M', codigoItem: '25631',
    descricaoItem: 'Caneta azul', quantidade: 10, valorTotal, publicadoEm: '2026-10-07T11:42:02-03:00',
    atualizadoItemEm: '2026-10-01T10:00:00-03:00', ausenteDesde: null, ...extra
  });
  const comPublicado = () => ({
    itens: consulta([pub(1, '1/2027', 100000), pub(2, '2/2027', 90000)]),
    alteracoes: consulta([{ id: 9, orgao: '00394494000560', numeroItemPncp: 2, numeroContratacao: '2/2027', tipo: 'ALTERADO', campos: { valor_total: [100000, 90000] }, atualizadoNaFonteEm: null, registradoEm: '2026-12-13T09:17:00Z' }]),
    leituras: consulta([{ orgao: '00394494000560', uasg: '200331', anoPca: 2027, lidoEm: '2026-12-14T09:17:00Z', itens: 2 }])
  });

  it('sem leitura do servidor: avisa e não mostra o filtro', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    vi.mocked(usePcaPublicado).mockReturnValue(publicadoVazio() as never);
    const html = render(<PcaContratacoesPage />);
    expect(html).toContain('O servidor ainda não leu o PCA publicado');
    expect(html).not.toContain('pca-contratacoes-filtro-publicado');
    expect(html).toContain('Ler o publicado agora');
  });

  it('com leitura: coluna Publicado, resumo e filtro com as contagens', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    vi.mocked(usePcaPublicado).mockReturnValue(comPublicado() as never);
    const html = render(<PcaContratacoesPage />);
    expect(html).toContain('PCA publicado lido pelo servidor em 14/12/2026 às 06:17: 1 igual, 1 diferente e 0 não publicadas');
    expect(html).toContain('Diferente (1)');
    expect(html).toContain('title="Igual"');
    vi.mocked(useAuth).mockReturnValue({ role: 'leitor' } as never);
    expect(render(<PcaContratacoesPage />)).not.toContain('Ler o publicado agora');
    vi.mocked(useAuth).mockReturnValue({ role: 'gestor_pca' } as never);
    vi.mocked(usePcaPublicado).mockReturnValue(publicadoVazio() as never);
  });

  it('a seção da janela mostra a conferência, o objeto do DFD e o histórico', () => {
    const e = estado();
    const p = comPublicado();
    const conferencia = conferirComPublicado(e.linhas, p.itens.data, p.leituras.data, Date.parse('2026-12-14T12:00:00Z'));
    const itens = new Map(p.itens.data.map((i) => [`${i.orgao}:${i.numeroItemPncp}`, i]));
    const html = render(
      <PublicadoDaContratacao conferencia={conferencia.porContratacao.get('2/2027') ?? null} historico={p.alteracoes.data as never} itens={itens} lidoEm={conferencia.lidoEm} />
    );
    expect(html).toContain('Diferente');
    expect(html).toContain('Publicado: 1 item, R$');
    expect(html).toContain('Aquisição de canetas para a Diretoria de Ensino');
    expect(html).toContain('Item 2 (Caneta azul)');
    expect(html).toContain('Valor total R$');
  });
});

describe('Planejamento › Itens', () => {
  it('agrupa o mesmo código das duas contratações e abre em "Em mais de uma contratação"', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    const html = render(<PcaItensPage />);
    expect(html).toContain('data-testid="pca-itens-AGREGAR"');
    expect(html).toContain('1/2027, 2/2027');
    expect(html).toContain('pode agregar');
  });
});
