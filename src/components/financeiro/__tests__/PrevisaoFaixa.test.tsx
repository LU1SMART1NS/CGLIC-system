import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { LinhaPrevisao } from '../../../services/previsaoMensalService';

vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn(() => ({ role: 'admin', user: null })) }));
vi.mock('../../../hooks/useDetailOrigin', () => ({ useNavigateWithOrigin: () => vi.fn() }));
vi.mock('../../../hooks/usePrevisaoMensal', async (orig) => ({ ...(await orig<typeof import('../../../hooks/usePrevisaoMensal')>()), usePrevisaoMensal: vi.fn() }));
vi.mock('../../../hooks/useFinanceiroCarteira', async (orig) => ({ ...(await orig<typeof import('../../../hooks/useFinanceiroCarteira')>()), useFaturasCarteira: vi.fn() }));
vi.mock('../../../hooks/useExpectativasPagamento', () => ({ useExpectativasPagamento: vi.fn(), useEntregasParaPagamento: vi.fn(() => ({ entregas: [], isLoading: false })) }));
vi.mock('../useContratosDoFinanceiro', async (orig) => ({ ...(await orig<typeof import('../useContratosDoFinanceiro')>()), useContratosDoFinanceiro: vi.fn() }));

import { usePrevisaoMensal } from '../../../hooks/usePrevisaoMensal';
import { ROTULOS_FINANCEIRO, useFaturasCarteira } from '../../../hooks/useFinanceiroCarteira';
import { useExpectativasPagamento } from '../../../hooks/useExpectativasPagamento';
import { useContratosDoFinanceiro } from '../useContratosDoFinanceiro';
import { PrevisaoMes } from '../PrevisaoMes';
import { PrevisaoContratos } from '../PrevisaoContratos';

const render = (el: React.ReactElement) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{el}</MemoryRouter>
    </QueryClientProvider>
  );
const ok = { data: [], isError: false, error: null, refetch: vi.fn() };
const falhou = () => ({ data: undefined, isError: true, error: new Error('canceling statement due to statement timeout'), refetch: vi.fn() });

const linha = (over: Partial<LinhaPrevisao>): LinhaPrevisao => ({
  chave: 'L1',
  origem: 'FATURA',
  contractKey: 'K1',
  ug: '200331',
  empenho: '2026NE000412',
  empenhoKey: null,
  subitem: null,
  valor: 1000,
  valorOriginal: 1000,
  emenda: false,
  emendaAutomatica: false,
  retirada: false,
  ajustada: false,
  detalhe: 'NF 231 · liquidada',
  semSaldo: false,
  semValor: false,
  ...over
});

describe('Previsão: uma leitura falha, a faixa avisa e o resto fica', () => {
  beforeEach(() => {
    vi.mocked(useContratosDoFinanceiro).mockReturnValue({
      contrato: () => ({ numero: '00094/2022', fornecedorNome: 'MIRANDA TURISMO' }),
      lista: [{ contractKey: 'K1', numero: '00094/2022', expirado: false }],
      escopo: null,
      showGestorFilter: true,
      isLoading: false,
      leituras: [],
      contratosNaoCarregaram: false
    } as never);
  });

  it('Previsão do mês: os ciclos não carregaram → a faixa diz, e as linhas das faturas ficam', () => {
    vi.mocked(usePrevisaoMensal).mockReturnValue({
      linhas: [linha({}), linha({ chave: 'L2', valor: 500 })],
      ajustes: [],
      envio: null,
      prazoEmenda: null,
      sugeridosSemMarca: 0,
      isLoading: false,
      ajustar: vi.fn(),
      registrarEnvio: vi.fn(),
      leituras: [
        { rotulo: ROTULOS_FINANCEIRO.faturas, query: ok },
        { rotulo: ROTULOS_FINANCEIRO.ciclos, query: falhou() }
      ]
    } as never);
    const html = render(<PrevisaoMes />);
    expect(html).toContain('data-testid="previsao-fontes-com-falha"');
    expect(html).toContain('Parte da previsão não carregou');
    expect(html).toContain('<strong>Ciclos de pagamento</strong>');
    expect(html).toMatch(/Faturas<span[^>]*>2</);
  });

  it('Previsão do mês: tudo carregou, sem faixa', () => {
    vi.mocked(usePrevisaoMensal).mockReturnValue({
      linhas: [linha({})],
      ajustes: [],
      envio: null,
      prazoEmenda: null,
      sugeridosSemMarca: 0,
      isLoading: false,
      ajustar: vi.fn(),
      registrarEnvio: vi.fn(),
      leituras: [{ rotulo: ROTULOS_FINANCEIRO.faturas, query: ok }]
    } as never);
    expect(render(<PrevisaoMes />)).not.toContain('previsao-fontes-com-falha');
  });

  it('Registrar envio só para o coordenador; o gestor copia só as linhas dele', async () => {
    const { useAuth } = await import('../../../context/AuthContext');
    vi.mocked(usePrevisaoMensal).mockReturnValue({
      linhas: [linha({})],
      ajustes: [],
      envio: null,
      prazoEmenda: null,
      sugeridosSemMarca: 0,
      isLoading: false,
      ajustar: vi.fn(),
      registrarEnvio: vi.fn(),
      leituras: [{ rotulo: ROTULOS_FINANCEIRO.faturas, query: ok }]
    } as never);
    const admin = render(<PrevisaoMes />);
    expect(admin).toContain('previsao-registrar');
    expect(admin).toContain('Copiar para o SEI');
    vi.mocked(useAuth).mockReturnValue({ role: 'gestor', user: null } as never);
    const gestor = render(<PrevisaoMes />);
    expect(gestor).not.toContain('previsao-registrar');
    expect(gestor).toContain('Copiar minhas linhas');
    expect(gestor).toContain('o coordenador registra o envio');
    // Ajustar as próprias linhas continua com o gestor.
    expect(gestor).toContain('previsao-incluir');
    vi.mocked(useAuth).mockReturnValue({ role: 'admin', user: null } as never);
  });

  const previsao = (over: Record<string, unknown>) =>
    vi.mocked(usePrevisaoMensal).mockReturnValue({
      linhas: [linha({})],
      ajustes: [],
      envio: null,
      prazoEmenda: null,
      sugeridosSemMarca: 0,
      isLoading: false,
      ajustar: vi.fn(),
      registrarEnvio: vi.fn(),
      leituras: [{ rotulo: ROTULOS_FINANCEIRO.faturas, query: ok }],
      ...over
    } as never);

  it('Trilho sem grupos vazios; Registrar envio é o único botão principal', () => {
    previsao({});
    const html = render(<PrevisaoMes />);
    expect(html).toContain('previsao-origem-MANTIDAS');
    expect(html).toContain('previsao-origem-FATURA');
    expect(html).not.toContain('previsao-origem-CICLO');
    expect(html).not.toContain('previsao-origem-RETIRADAS');
    expect(html.match(/ds-btn--primary/g)?.length ?? 0).toBe(1);
    expect(html).toMatch(/ds-btn--primary[^>]*data-testid="previsao-registrar"|data-testid="previsao-registrar"[^>]*ds-btn--primary/);
  });

  it('Sem coluna Subitem nem CNPJ na célula; o subitem aparece sob o empenho quando houver', () => {
    vi.mocked(useContratosDoFinanceiro).mockReturnValue({
      contrato: () => ({ numero: '00094/2022', fornecedorNome: 'MIRANDA TURISMO', fornecedorCnpj: '59.275.792/0001-50' }),
      lista: [{ contractKey: 'K1', numero: '00094/2022', expirado: false }],
      escopo: null,
      showGestorFilter: true,
      isLoading: false,
      leituras: [],
      contratosNaoCarregaram: false
    } as never);
    previsao({ linhas: [linha({}), linha({ chave: 'L2', subitem: '39' })] });
    const html = render(<PrevisaoMes />);
    expect(html).not.toContain('>Subitem<');
    expect(html).not.toContain('59.275.792/0001-50');
    expect(html).toContain('subitem 39');
  });

  it('Mostra 20 linhas por página', () => {
    previsao({ linhas: Array.from({ length: 25 }, (_, i) => linha({ chave: `L${i}` })) });
    const html = render(<PrevisaoMes />);
    expect(html.match(/data-testid="previsao-linha-/g)?.length).toBe(20);
  });

  it('Avisos só para quem age: prazo das emendas ao coordenador, contratos mensais a quem marca', async () => {
    const { useAuth } = await import('../../../context/AuthContext');
    previsao({ linhas: [linha({ emenda: true })], sugeridosSemMarca: 2 });
    const admin = render(<PrevisaoMes />);
    expect(admin).toContain('previsao-emendas');
    expect(admin).toContain('previsao-sugeridos-sem-marca');
    expect(admin).toContain('previsao-prazo-ajuda');
    vi.mocked(useAuth).mockReturnValue({ role: 'gestor', user: null } as never);
    const gestor = render(<PrevisaoMes />);
    expect(gestor).not.toContain('previsao-emendas');
    expect(gestor).toContain('previsao-sugeridos-sem-marca');
    vi.mocked(useAuth).mockReturnValue({ role: 'consulta', user: null } as never);
    const consulta = render(<PrevisaoMes />);
    expect(consulta).not.toContain('previsao-emendas');
    expect(consulta).not.toContain('previsao-sugeridos-sem-marca');
    vi.mocked(useAuth).mockReturnValue({ role: 'admin', user: null } as never);
  });

  it('Como cada contrato é pago: as marcas não carregaram → a faixa diz, e os contratos ficam', () => {
    vi.mocked(useFaturasCarteira).mockReturnValue({ ...ok, isLoading: false, tesouro: ok } as never);
    vi.mocked(useExpectativasPagamento).mockReturnValue({
      marcas: new Map(),
      entregas: [],
      isLoading: false,
      error: new Error('canceling statement due to statement timeout'),
      consulta: falhou(),
      definir: vi.fn()
    } as never);
    const html = render(<PrevisaoContratos />);
    expect(html).toContain('data-testid="previsao-contratos-fontes-com-falha"');
    expect(html).toContain('<strong>Como cada contrato costuma ser pago</strong>');
    // Os contratos carregaram: a lista conta o contrato vigente (sem marca, sem pagamento recente).
    expect(html).toMatch(/Todos<span[^>]*>1</);
  });
});
