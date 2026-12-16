import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Ata360Page } from '../Ata360Page';
import * as nomesCurtosModule from '../../../hooks/useNomesCurtosItens';
import * as useAtaModule from '../../../hooks/useAta';
import * as useAssignedManagementScopeModule from '../../../hooks/useAssignedManagementScope';
import * as authContextModule from '../../../context/AuthContext';
import * as reajusteModule from '../../../hooks/useReajusteAtas';
import type { ArpRecord, ArpItemRecord } from '../../../types';

let mockSearch = '';
vi.mock('react-router-dom', () => ({
  useParams: () => ({ ataKey: '00011%2F2026-200331' }),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/', search: '', state: null }),
  useSearchParams: () => [new URLSearchParams(mockSearch), vi.fn()]
}));

vi.mock('../../../hooks/useAtaTaskPlan', () => ({
  useAtaTaskPlan: () => ({ data: null, isLoading: false })
}));

vi.mock('../../../context/SelectionContext', () => ({
  useSelection: () => ({ setSelectedArp: vi.fn(), setSelectedItem: vi.fn() })
}));

const mockArp: ArpRecord = {
  numeroAtaRegistroPreco: '00011/2026',
  codigoUnidadeGerenciadora: '200331',
  nomeUnidadeGerenciadora: 'SENASP',
  codigoOrgao: 30108,
  nomeOrgao: 'Ministério da Justiça e Segurança Pública',
  numeroCompra: '10',
  anoCompra: '2026',
  codigoModalidadeCompra: '05',
  nomeModalidadeCompra: 'Pregão Eletrônico',
  dataAssinatura: '2026-01-10',
  dataVigenciaInicial: '2026-01-10',
  dataVigenciaFinal: '2027-01-10',
  valorTotal: 1500000,
  statusAta: 'Vigente',
  objeto: 'Aquisição de equipamentos de proteção balística',
  quantidadeItens: 1,
  dataHoraAtualizacao: '2026-09-01T00:00:00Z',
  dataHoraInclusao: '2026-01-10T00:00:00Z',
  dataHoraExclusao: null,
  ataExcluido: false,
  numeroControlePncpAta: 'PNCP-123',
  numeroControlePncpCompra: 'PNCP-COMPRA-123',
  idCompra: '20033110002026'
} as any;

const mockItens: ArpItemRecord[] = [
  {
    numeroAtaRegistroPreco: '00011/2026',
    codigoUnidadeGerenciadora: '200331',
    numeroCompra: '10',
    anoCompra: '2026',
    codigoModalidadeCompra: '05',
    dataAssinatura: '2026-01-10',
    dataVigenciaInicial: '2026-01-10',
    dataVigenciaFinal: '2027-01-10',
    numeroItem: '1',
    codigoItem: 1,
    descricaoItem: 'Colete Balístico Nível III-A',
    tipoItem: 'Material',
    quantidadeHomologadaItem: 100,
    classificacaoFornecedor: '001',
    niFornecedor: '11.222.333/0001-44',
    nomeRazaoSocialFornecedor: 'Equipamentos de Proteção Ltda',
    quantidadeHomologadaVencedor: 100,
    valorUnitario: 1500,
    valorTotal: 150000,
    maximoAdesao: 50,
    nomeUnidadeGerenciadora: 'SENASP',
    nomeModalidadeCompra: 'Pregão Eletrônico',
    idCompra: '20033110002026',
    numeroControlePncpCompra: 'PNCP-COMPRA-123',
    dataHoraInclusao: '2026-01-10T00:00:00Z',
    dataHoraAtualizacao: '2026-01-10T00:00:00Z'
  } as any
];

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <Ata360Page />
    </QueryClientProvider>
  );
}

describe('Ata360Page — Visão 360° da Ata de Registro de Preços', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch = '';
    vi.spyOn(useAtaModule, 'useAta').mockReturnValue({
      arp: mockArp,
      itens: mockItens,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    } as any);
    vi.spyOn(useAtaModule, 'useAtaItemSaldos').mockReturnValue({
      consulta: { data: [], isError: false, error: null, refetch: vi.fn() },
      saldos: [
        {
          numero_item: '1',
          descricao_item: 'Colete Balístico Nível III-A',
          quantidade_homologada: 100,
          quantidade_consumida: 40,
          saldo_disponivel: 60,
          percentual_consumido: 40
        }
      ],
      isLoading: false
    } as any);
    vi.spyOn(useAtaModule, 'useAtaLinkedContracts').mockReturnValue({
      leituras: [],
      linkedContracts: [],
      isLoading: false
    } as any);
  });

  it('1. renderiza cabeçalho com dados cadastrais, faixa de saúde e abas para perfil "admin" (escopo global)', () => {
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-user' } as any,
      session: null,
      loading: false,
      role: 'admin',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: undefined,
      ataKeys: undefined,
      isLoading: false
    });

    const html = renderPage();

    expect(html).toContain('Ata nº 00011/2026');
    expect(html).toContain('UASG 200331');
    // Dados cadastrais agora no cabeçalho, como no Contrato 360
    expect(html).toContain('data-testid="ata-header-metadata"');
    expect(html).toContain('Pregão Eletrônico');
    // Faixa de saúde e abas no padrão do Contrato 360
    expect(html).toContain('data-testid="ata-health-strip"');
    expect(html).toContain('Saldo contratável');
    // Quatro indicadores: vigência (com a régua), saldo, itens em risco e ações
    expect(html).toContain('data-testid="ata-health-vigencia"');
    expect(html).toContain('data-testid="ata-lifeline"');
    expect(html).toContain('Itens em risco');
    expect(html).toContain('data-testid="ata-health-acoes"');
    expect(html).not.toContain('Maior consumo de saldo');
    expect(html).toContain('Plano de gestão');
    expect(html).toContain('Itens (1)');
    expect(html).toContain('Contratos vinculados');
    // Aba padrão = Ações; itens ficam na aba própria
    expect(html).toContain('data-testid="ata-action-queue"');
    // Gestor é só informação no 360 (atribuição fica na Carteira)
    expect(html).toContain('data-testid="ata-manager-info"');
    expect(html).not.toContain('>Atribuir<');
    expect(html).not.toContain('Colete Balístico Nível III-A');
    expect(html).not.toContain('Acesso não autorizado');
  });

  it('1b. aba "Itens" mostra a tabela de saldo com a linha clicável para abrir o item', () => {
    mockSearch = 'aba=itens';
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-user' } as any,
      session: null,
      loading: false,
      role: 'admin',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: undefined,
      ataKeys: undefined,
      isLoading: false
    });

    const html = renderPage();

    expect(html).toContain('data-testid="ata-items-table"');
    expect(html).toContain('Colete Balístico Nível III-A');
    expect(html).toContain('carteira-row-link');
    expect(html).toContain('Ver o saldo do item');
  });

  it('1c. aba "Itens" e fila de Ações usam o nome do item lido da ata; o cartão conta contratos distintos', () => {
    mockSearch = 'aba=itens';
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-user' } as any,
      session: null,
      loading: false,
      role: 'admin',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: undefined,
      ataKeys: undefined,
      isLoading: false
    });
    // Ata 3/2025 da UASG 200334: sistema contra drones cadastrado no CATMAT de rádio receptor.
    vi.spyOn(nomesCurtosModule, 'useNomesCurtosItensLeitura').mockReturnValue({
      nomes: new Map([['00011/2026-200331-00001', 'Sistema Móvel - Sistema de Proteção Contra Drones']]),
      nomesCaep: new Map(),
      consulta: { data: undefined, isError: false, error: null, refetch: vi.fn() }
    } as any);
    vi.spyOn(useAtaModule, 'useAtaItemSaldos').mockReturnValue({
      consulta: { data: [], isError: false, error: null, refetch: vi.fn() },
      saldos: [{ numero_item: '1', descricao_item: 'RÁDIO RECEPTOR, TIPO PORTÁTIL', quantidade_homologada: 5, quantidade_consumida: 5, saldo_disponivel: 0, percentual_consumido: 100 }],
      isLoading: false
    } as any);
    vi.spyOn(useAtaModule, 'useAtaLinkedContracts').mockReturnValue({
      leituras: [],
      linkedContracts: [
        { itemKey: '00011/2026-200331-00001', contractKey: '200331-00327-2026' },
        { itemKey: '00011/2026-200331-00002', contractKey: '200331-00327-2026' }
      ],
      isLoading: false
    } as any);

    const html = renderPage();

    expect(html).toContain('data-testid="ata-item-nome-1"');
    expect(html).toContain('Sistema Móvel - Sistema de Proteção Contra Drones');
    expect(html).toContain('Colete Balístico Nível III-A'); // a descrição do catálogo continua, embaixo
    expect(html).toContain('Item 1 · Sistema Móvel');
    expect(html).toContain('Contratos vinculados (1)');
    expect(html).toContain('1 contrato vinculado');
  });

  it('2. bloqueia o acesso quando o gestor logado não é o gestor titular da Ata', () => {
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'gestor-joao' } as any,
      session: null,
      loading: false,
      role: 'gestor',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: [],
      ataKeys: ['00099/2026'], // Ata de outro gestor
      isLoading: false
    });

    const html = renderPage();

    expect(html).toContain('Acesso não autorizado');
    expect(html).not.toContain('Colete Balístico Nível III-A');
  });

  it('3. libera o acesso quando o gestor logado é o gestor titular da Ata', () => {
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'gestor-joao' } as any,
      session: null,
      loading: false,
      role: 'gestor',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: [],
      ataKeys: ['00011/2026'],
      isLoading: false
    });

    const html = renderPage();

    expect(html).not.toContain('Acesso não autorizado');
    expect(html).toContain('Ata nº 00011/2026');
  });

  it('4. exibe item com saldo crítico na fila de Ações da ata', () => {
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-user' } as any,
      session: null,
      loading: false,
      role: 'admin',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: undefined,
      ataKeys: undefined,
      isLoading: false
    });
    vi.spyOn(useAtaModule, 'useAtaItemSaldos').mockReturnValue({
      consulta: { data: [], isError: false, error: null, refetch: vi.fn() },
      saldos: [
        {
          numero_item: '1',
          descricao_item: 'Colete Balístico Nível III-A',
          quantidade_homologada: 100,
          quantidade_consumida: 92,
          saldo_disponivel: 8,
          percentual_consumido: 92
        }
      ],
      isLoading: false
    } as any);

    const html = renderPage();

    expect(html).not.toContain('Tudo em dia com esta ata');
    expect(html).toContain('92.0% consumido');
    expect(html).toContain('Ações (');
  });

  it('5. exibe estado "Ata não encontrada" quando a busca não retorna resultado', () => {
    vi.spyOn(useAtaModule, 'useAta').mockReturnValue({
      arp: null,
      itens: [],
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    } as any);
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: 'admin-user' } as any,
      session: null,
      loading: false,
      role: 'admin',
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: undefined,
      ataKeys: undefined,
      isLoading: false
    });

    const html = renderPage();

    expect(html).toContain('Ata não encontrada');
  });

  describe('uma leitura falha: a faixa avisa e o resto fica', () => {
    const falhou = () => ({ data: undefined, isError: true, error: new Error('canceling statement due to statement timeout'), refetch: vi.fn() });
    const comoAdmin = () =>
      vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
        user: { id: 'admin-user' } as any,
        session: null,
        loading: false,
        role: 'admin',
        roleStatus: 'ready',
        signOut: vi.fn()
      });
    const comoGestor = () =>
      vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
        user: { id: 'gestor-joao' } as any,
        session: null,
        loading: false,
        role: 'gestor',
        roleStatus: 'ready',
        signOut: vi.fn()
      });

    it('perfil gestor: as atribuições não carregaram → a faixa, e não "Acesso não autorizado"', () => {
      comoGestor();
      vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
        contractKeys: [],
        ataKeys: [],
        isLoading: false,
        leituras: [{ rotulo: 'gestores das atas', query: falhou() }]
      });
      const html = renderPage();
      expect(html).toContain('data-testid="instrument-state-escopo-nao-conferido"');
      expect(html).toContain('<strong>Gestores das atas</strong>');
      expect(html).toContain('não dá para conferir se esta ata está atribuída a você');
      expect(html).not.toContain('Acesso não autorizado');
      expect(html).not.toContain('Colete Balístico Nível III-A');
    });

    it('perfil gestor: atribuições carregadas e a ata é de outro → continua "Acesso não autorizado"', () => {
      comoGestor();
      vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
        contractKeys: [],
        ataKeys: ['00099/2026'],
        isLoading: false,
        leituras: [{ rotulo: 'gestores das atas', query: { data: {}, isError: false, error: null, refetch: vi.fn() } }]
      });
      expect(renderPage()).toContain('Acesso não autorizado');
    });

    it('o saldo dos itens não carregou (3d): a faixa diz, e a aba Itens mostra "—" em vez de 0% e saldo cheio', () => {
      mockSearch = 'aba=itens';
      comoAdmin();
      vi.spyOn(useAtaModule, 'useAtaItemSaldos').mockReturnValue({ saldos: [], isLoading: false, consulta: falhou() } as any);
      vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({ contractKeys: undefined, ataKeys: undefined, isLoading: false });
      const html = renderPage();
      expect(html).toContain('data-testid="ata360-fontes-com-falha"');
      expect(html).toContain('Parte da ata não carregou');
      expect(html).toContain('<strong>Saldo dos itens</strong>');
      expect(html).toContain('data-testid="ata-item-saldo-nao-carregou-1"');
      expect(html).not.toMatch(/>0%</);
      // Os itens da ata ficam.
      expect(html).toContain('Colete Balístico Nível III-A');
    });

    it('os contratos vinculados não carregaram: a faixa diz, e o resto da ata fica', () => {
      comoAdmin();
      vi.spyOn(useAtaModule, 'useAtaLinkedContracts').mockReturnValue({
        linkedContracts: [],
        isLoading: false,
        leituras: [{ rotulo: 'contratos vinculados à ata', query: falhou() }]
      } as any);
      vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({ contractKeys: undefined, ataKeys: undefined, isLoading: false });
      const html = renderPage();
      expect(html).toContain('<strong>Contratos vinculados à ata</strong>');
      expect(html).toContain('Ata nº 00011/2026');
    });

    it('tudo carregou: sem faixa', () => {
      comoAdmin();
      vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({ contractKeys: undefined, ataKeys: undefined, isLoading: false });
      expect(renderPage()).not.toContain('ata360-fontes-com-falha');
    });
  });
});

describe('Ata360Page — aba "Contratos vinculados" (vinculação manual)', () => {
  const asRole = (role: 'admin' | 'leitor' | 'gestor_emendas' | 'gestor_saldos') => {
    vi.spyOn(authContextModule, 'useAuth').mockReturnValue({
      user: { id: `${role}-user` } as any,
      session: null,
      loading: false,
      role,
      roleStatus: 'ready',
      signOut: vi.fn()
    });
    vi.spyOn(useAssignedManagementScopeModule, 'useAssignedManagementScope').mockReturnValue({
      contractKeys: undefined,
      ataKeys: undefined,
      isLoading: false
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch = 'aba=contratos';
    vi.spyOn(useAtaModule, 'useAta').mockReturnValue({
      arp: mockArp,
      itens: mockItens,
      isLoading: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    } as any);
    vi.spyOn(useAtaModule, 'useAtaItemSaldos').mockReturnValue({
      consulta: { data: [], isError: false, error: null, refetch: vi.fn() }, saldos: [], isLoading: false } as any);
  });

  it('estado vazio oferece "Vincular Contrato" para admin', () => {
    asRole('admin');
    vi.spyOn(useAtaModule, 'useAtaLinkedContracts').mockReturnValue({
      leituras: [], linkedContracts: [], isLoading: false } as any);

    const html = renderPage();
    expect(html).toContain('Nenhum contrato vinculado.');
    expect(html).toContain('Vincular Contrato');
  });

  it('gestor de emendas: abas Itens e Reajuste (só consulta), sem Ações, Plano e Contratos (decisão de 25/10/2026)', () => {
    asRole('gestor_emendas');
    const dados = { ataId: 'a1', parametros: { clausula: 'SEM_REAJUSTE' }, ciclos: [], itens: [], publicados: [], indices: [] };
    const reajuste = vi.spyOn(reajusteModule, 'useReajusteDaAta').mockReturnValue({ data: dados, isLoading: false, consulta: {} } as any);
    try {
      const html = renderPage();
      expect(reajuste).toHaveBeenCalledWith('00011/2026', '200331', { enabled: true });
      expect(html).toContain('Itens (1)');
      expect(html).toContain('>Reajuste<');
      expect(html).not.toContain('Plano de gestão');
      expect(html).not.toContain('Contratos vinculados');
      expect(html).not.toContain('data-testid="ata-action-queue"');
    } finally {
      reajuste.mockRestore();
    }
  });

  it('gestor de saldo: só a aba Itens, sem ler o reajuste', () => {
    asRole('gestor_saldos');
    const reajuste = vi.spyOn(reajusteModule, 'useReajusteDaAta');
    try {
      const html = renderPage();
      expect(reajuste).toHaveBeenCalledWith('00011/2026', '200331', { enabled: false });
      expect(html).toContain('Itens (1)');
      expect(html).not.toContain('>Reajuste<');
    } finally {
      reajuste.mockRestore();
    }
  });

  it('leitor não vê ações de vincular/desvincular', () => {
    asRole('leitor');
    vi.spyOn(useAtaModule, 'useAtaLinkedContracts').mockReturnValue({
      leituras: [],
      linkedContracts: [
        {
          linkId: 'l1',
          itemKey: '00011/2026-200331-00001',
          contractKey: '200331-00005-2026',
          quantidadeContratada: 10,
          numeroContratoFormatado: '00005/2026',
          uasg: '200331',
          orgaoNome: 'SENASP',
          fornecedorNome: 'Equipamentos de Proteção Ltda',
          fornecedorCnpjCpf: '',
          fornecedorCnpj: '',
          isOficial: true
        }
      ],
      isLoading: false
    } as any);

    const html = renderPage();
    expect(html).toContain('00005/2026');
    expect(html).toContain('Item 00001');
    expect(html).not.toContain('Vincular Contrato');
    expect(html).not.toContain('Desvincular');
  });

  it('admin vê "Desvincular" em cada vínculo e "Vincular Contrato" no cabeçalho da seção', () => {
    asRole('admin');
    vi.spyOn(useAtaModule, 'useAtaLinkedContracts').mockReturnValue({
      leituras: [],
      linkedContracts: [
        {
          linkId: 'l1',
          itemKey: '00011/2026-200331-00001',
          contractKey: '200331-00005-2026',
          quantidadeContratada: 10,
          numeroContratoFormatado: '00005/2026',
          uasg: '200331',
          orgaoNome: 'SENASP',
          fornecedorNome: 'Equipamentos de Proteção Ltda',
          fornecedorCnpjCpf: '',
          fornecedorCnpj: '',
          isOficial: true
        }
      ],
      isLoading: false
    } as any);

    const html = renderPage();
    expect(html).toContain('Desvincular');
    expect(html).toContain('Vincular Contrato');
    expect(html).toContain('Contratos vinculados (1)');
  });
});
