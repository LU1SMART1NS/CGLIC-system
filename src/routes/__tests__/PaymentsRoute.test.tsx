import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { PaymentsRoute } from '../PaymentsRoute';
import * as financeiroModule from '../../hooks/useFinanceiroCarteira';
import { montarPagamentosCarteira, type FaturaCarteira } from '../../services/financeiroCarteiraService';
import type { PaymentFollowUpCycle } from '../../types/paymentFollowUp';

vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: vi.fn(() => ({ data: undefined, isLoading: false, refetch: vi.fn() })),
  useQueryClient: vi.fn(() => ({ invalidateQueries: vi.fn() }))
}));
vi.mock('../../hooks/useFinanceiroCarteira', async (orig) => ({
  ...(await orig<typeof import('../../hooks/useFinanceiroCarteira')>()),
  usePagamentosCarteira: vi.fn(),
  useSincronizacaoPagamentos: vi.fn()
}));
vi.mock('../../hooks/useContractsPortfolio', () => ({
  useContractsPortfolio: vi.fn(() => ({
    rows: [{ contractKey: '200331-00094-2022', contract: { numero: '00094', ano: 2022, fornecedorNome: 'MIRANDA TURISMO' }, gestorNome: 'Marina Costa' }],
    isLoading: false,
    isLoadingScope: false
  }))
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'admin' })) }));

const fatura = (over: Partial<FaturaCarteira>): FaturaCarteira => ({
  idFatura: 1,
  contractKey: '200331-00094-2022',
  numero: '202600000000231',
  tipo: 'Nota Fiscal',
  emissao: '2026-09-10',
  vencimento: '2026-10-10',
  valorLiquido: 112002.91,
  dataLiquidacao: null,
  situacao: 'Pendente',
  cancelada: false,
  np: null,
  referencia: '09/2026',
  ordensBancarias: null,
  obEmissao: null,
  paga: false,
  npContratos: 0,
  empenhos: '2026NE000412',
  empenhosSemVinculo: 0,
  empenhosSemVinculoNumeros: null,
  ...over
});

const ciclo = {
  cycleKey: 'C1',
  contractKey: '200331-00094-2022',
  competencia: '2026-10',
  status: 'RECEBIDO',
  input: { contractKey: '200331-00094-2022', documentoAtestoSei: '4512345', valorAtesto: 5000, dataRecebimento: '2026-10-07', responsavelNome: 'Ana Souza' },
  etapaAtual: { etapa: 'CONFERENCIA', dono: 'CGLIC', dataAlvo: '2026-10-09', diasUteisRestantes: 2, atrasado: false },
  alerts: []
} as unknown as PaymentFollowUpCycle;

const render = (url = '/pagamentos') =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <PaymentsRoute />
    </MemoryRouter>
  );

describe('Financeiro → Pagamentos', () => {
  beforeEach(() => {
    vi.mocked(financeiroModule.useSincronizacaoPagamentos).mockReturnValue({
      podeForcar: true,
      sincronizando: false,
      ultimoSucessoEm: null,
      atualizar: vi.fn()
    } as never);
    vi.mocked(financeiroModule.usePagamentosCarteira).mockReturnValue({
      rows: montarPagamentosCarteira(
        [ciclo],
        [
          fatura({}),
          fatura({ idFatura: 2, numero: 'NF-LIQ', dataLiquidacao: '2026-10-01', np: '2026NP000811', situacao: 'Siafi Apropriado' }),
          fatura({ idFatura: 3, numero: 'NF-PAGA', dataLiquidacao: '2026-09-01', paga: true, ordensBancarias: '2026OB018840', obEmissao: '2026-09-03' }),
          fatura({ idFatura: 4, numero: 'NF-SEM-NP', emissao: '2024-01-10', dataLiquidacao: '2024-01-31', np: null, situacao: 'Siafi Apropriado', valorLiquido: 9000000 }),
          fatura({
            idFatura: 5, numero: 'NF-OUTRA-DESPESA', dataLiquidacao: '2026-07-17', np: '2026NP000204', situacao: 'Siafi Apropriado',
            valorLiquido: 283968.84, pagamentoAConferir: true, obsAConferir: '2026OB033585 (BANCO DO BRASIL SA)', situacaoTesouro: 'NAO_PAGO'
          }),
          fatura({
            idFatura: 6, numero: 'NF-EMPENHO-PAGO', dataLiquidacao: '2025-03-10', np: '2025NP000104', situacao: 'Siafi Apropriado',
            valorLiquido: 1000, pagamentoAConferir: true, obsAConferir: '2025OB000643 (CREDOR SEM CADASTRO)', situacaoTesouro: 'PAGO'
          }),
          fatura({
            idFatura: 7, numero: 'NF-EMPENHO-PARCIAL', dataLiquidacao: '2025-03-10', np: '2025NP000105', situacao: 'Siafi Apropriado',
            valorLiquido: 1000, pagamentoAConferir: true, obsAConferir: '2025OB000644 (BANCO DO BRASIL SA)', situacaoTesouro: 'PARCIAL'
          })
        ]
      ),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      leituras: []
    } as never);
  });

  it('abre em "Precisa de ação" com o ciclo da CGLIC; segmentos agrupam as etapas', () => {
    const html = render();
    expect(html).toContain('data-testid="pagamentos-situacao-ACAO"');
    expect(html).toMatch(/Precisa de ação<span[^>]*>1</);
    // Em tramitação: a fatura não liquidada e a liquidada aguardando OB. A conferir: sem NP e OB de outra despesa.
    expect(html).toMatch(/Em tramitação<span[^>]*>2</);
    expect(html).toMatch(/A conferir<span[^>]*>4</);
    expect(html).toContain('Pelo Tesouro: 1 com o empenho pago, 1 pago em parte, 1 sem pagamento.');
    expect(html).toMatch(/Pagas<span[^>]*>1</);
    expect(html).toContain('data-testid="pagamentos-filter-etapa"');
    expect(html).toContain('Atesto 4512345');
    expect(html).toContain('Conferir até 09/10/2026');
    expect(html).not.toContain('NF-PAGA');
    expect(html).toContain('carteira-row-link');
  });

  it('faturas liquidadas mostram a NP; pagas mostram a OB', () => {
    const liquidadas = render('/pagamentos?situacao=TRAMITACAO&etapa=AGUARDANDO_OB');
    expect(liquidadas).toContain('2026NP000811');
    const pagas = render('/pagamentos?situacao=PAGA');
    expect(pagas).toContain('2026OB018840');
    expect(pagas).toContain('OB em 03/09/2026');
  });

  it('liquidada sem NP aparece "sem como confirmar" e fica fora do valor aguardando OB', () => {
    const html = render('/pagamentos?situacao=CONFERIR&etapa=SEM_CONFIRMACAO');
    expect(html).toContain('NF-SEM-NP');
    expect(html).toContain('Sem como confirmar');
    expect(html).toContain('a fonte não informa a NP');
    expect(html).toContain('confira o pagamento no SIAFI');
    expect(html).not.toContain('NF-LIQ');
    // Só a NF-LIQ (R$ 112 mil) conta como aguardando OB; os R$ 9 mi da NF-SEM-NP ficam fora.
    expect(html).toMatch(/R\$\s?112[^<]*aguardando OB/);
    expect(html).not.toMatch(/9,1\s?mi[^<]*aguardando OB/);
    const aguardando = render('/pagamentos?situacao=TRAMITACAO&etapa=AGUARDANDO_OB');
    expect(aguardando).not.toContain('NF-SEM-NP');
  });

  it('OB da NP de outra despesa: "sem como confirmar" em A conferir, com a OB e o favorecido; fora de Pagas', () => {
    const html = render('/pagamentos?situacao=CONFERIR');
    expect(html).toContain('NF-OUTRA-DESPESA');
    expect(html).toContain('a OB da 2026NP000204 é de outra despesa: 2026OB033585 (BANCO DO BRASIL SA)');
    expect(html).toContain('NF-SEM-NP');
    expect(render('/pagamentos?situacao=PAGA')).not.toContain('NF-OUTRA-DESPESA');
    expect(render('/pagamentos?situacao=TRAMITACAO')).not.toContain('NF-OUTRA-DESPESA');
  });

  it('a conferir: aviso do Tesouro sobre o empenho na linha; sem o Tesouro, "confira no SIAFI"', () => {
    const html = render('/pagamentos?situacao=CONFERIR');
    expect(html).toMatch(/NF-EMPENHO-PAGO[\s\S]*?empenho pago no Tesouro/);
    expect(html).toMatch(/NF-EMPENHO-PARCIAL[\s\S]*?empenho pago em parte no Tesouro/);
    expect(html).toMatch(/NF-OUTRA-DESPESA[\s\S]*?empenho sem pagamento no Tesouro/);
    expect(html).toMatch(/NF-SEM-NP[\s\S]*?confira o pagamento no SIAFI/);
    // a busca acha pelo aviso
    const busca = render('/pagamentos?situacao=CONFERIR&busca=empenho%20pago%20no%20Tesouro');
    expect(busca).toContain('NF-EMPENHO-PAGO');
    expect(busca).not.toContain('NF-OUTRA-DESPESA');
  });

  it('não mostra os quadros antigos de CGOFI nem o fluxo de tramitação', () => {
    const html = render('/pagamentos?situacao=TODOS');
    expect(html).not.toContain('Gargalo CGOFI');
    expect(html).not.toContain('Fluxo Operacional');
    expect(html).not.toContain('Ver contrato');
  });

  describe('uma leitura falha: a faixa avisa e o resto fica', () => {
    const falhou = (mensagem = 'canceling statement due to statement timeout') => ({ data: undefined, isError: true, error: new Error(mensagem), refetch: vi.fn() });
    const ok = { data: [], isError: false, error: null, refetch: vi.fn() };

    it('conferência do Tesouro não carregou: a faixa diz o quê, o segmento não inventa zeros e as contagens ficam', () => {
      const atual = vi.mocked(financeiroModule.usePagamentosCarteira)();
      vi.mocked(financeiroModule.usePagamentosCarteira).mockReturnValue({
        ...atual,
        leituras: [
          { rotulo: financeiroModule.ROTULOS_FINANCEIRO.faturas, query: ok },
          { rotulo: financeiroModule.ROTULOS_FINANCEIRO.tesouro, query: falhou() },
          { rotulo: financeiroModule.ROTULOS_FINANCEIRO.ciclos, query: ok }
        ]
      } as never);
      const html = render();
      expect(html).toContain('data-testid="pagamentos-fontes-com-falha"');
      expect(html).toContain('Parte dos Pagamentos não carregou');
      expect(html).toContain('<strong>Conferência das faturas pelo Tesouro</strong>');
      expect(html).toContain('a consulta demorou mais que o tempo limite do banco');
      expect(html).toContain('A conferência pelo Tesouro não carregou.');
      expect(html).not.toContain('Pelo Tesouro: ');
      // Os números das outras fontes não mudam.
      expect(html).toMatch(/Precisa de ação<span[^>]*>1</);
      expect(html).toMatch(/Em tramitação<span[^>]*>2</);
      expect(html).toMatch(/A conferir<span[^>]*>4</);
    });

    it('faturas e ciclos não carregaram: "os pagamentos não carregaram" no lugar de "nenhum pagamento"', () => {
      vi.mocked(financeiroModule.usePagamentosCarteira).mockReturnValue({
        rows: [],
        isLoading: false,
        isFetching: false,
        error: new Error('Failed to fetch'),
        refetch: vi.fn(),
        leituras: [
          { rotulo: financeiroModule.ROTULOS_FINANCEIRO.faturas, query: falhou('Failed to fetch') },
          { rotulo: financeiroModule.ROTULOS_FINANCEIRO.ciclos, query: falhou('Failed to fetch') }
        ]
      } as never);
      const html = render();
      expect(html).toContain('data-testid="pagamentos-fontes-com-falha"');
      expect(html).toContain('<strong>Faturas</strong>');
      expect(html).toContain('<strong>Ciclos de pagamento</strong>');
      expect(html).toContain('data-testid="pagamentos-nao-carregou"');
      expect(html).not.toContain('Nenhum pagamento encontrado');
      expect(html).not.toContain('Erro ao carregar os pagamentos');
    });

    it('tudo carregou: sem faixa', () => {
      expect(render()).not.toContain('pagamentos-fontes-com-falha');
    });
  });
});
