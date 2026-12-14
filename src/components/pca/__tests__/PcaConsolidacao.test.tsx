import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ItemDoDfd } from '../../../services/pcaService';
import { agruparItens, consolidar, porMes, type ContratacaoDoPca } from '../../../utils/pcaConsolidacao';

vi.mock('../../../hooks/usePcaConsolidacao', () => ({ usePcaConsolidacao: vi.fn() }));
vi.mock('../../../hooks/usePca', () => ({
  podeImportarPca: (r: string) => r === 'admin' || r === 'gestor_pca',
  useGravarPlanejamentoPca: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false }))
}));
vi.mock('../../../hooks/useDetailOrigin', () => ({ useNavigateWithOrigin: () => vi.fn() }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'gestor_pca' })) }));
import { usePcaConsolidacao } from '../../../hooks/usePcaConsolidacao';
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

describe('Planejamento › Itens', () => {
  it('agrupa o mesmo código das duas contratações e abre em "Em mais de uma contratação"', () => {
    vi.mocked(usePcaConsolidacao).mockReturnValue(estado() as never);
    const html = render(<PcaItensPage />);
    expect(html).toContain('data-testid="pca-itens-AGREGAR"');
    expect(html).toContain('1/2027, 2/2027');
    expect(html).toContain('pode agregar');
  });
});
