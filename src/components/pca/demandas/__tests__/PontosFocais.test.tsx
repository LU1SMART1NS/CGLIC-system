import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../../design-system/components/Toast';
import { useAuth } from '../../../../context/AuthContext';
import type { MeuVinculo, VinculoDaColeta } from '../../../../services/demandasVinculosService';
import { DemandasPage } from '../DemandasPage';

vi.mock('../../../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const UNIDADES = [
  { id: 'd1', sigla: 'DIR1', nomeCompleto: 'Diretoria um', ativo: true, tipo: 'diretoria' },
  { id: 'd2', sigla: 'DIR2', nomeCompleto: 'Diretoria dois', ativo: true, tipo: 'diretoria' },
  { id: 'g1', sigla: 'CG1', nomeCompleto: 'Coordenação-Geral um', ativo: true, tipo: 'coordenacao_geral', superiorId: 'd1' },
  { id: 'c1', sigla: 'CO1', nomeCompleto: 'Coordenação um', ativo: true, tipo: 'coordenacao', superiorId: 'g1' },
  { id: 'c2', sigla: 'CO2', nomeCompleto: 'Coordenação dois', ativo: true, tipo: 'coordenacao', superiorId: 'd1' }
];
const VINCULOS: VinculoDaColeta[] = [
  { userId: 'u1', nome: 'Pessoa Titular', email: 'titular@exemplo.gov.br', unidadeId: 'd1', papel: 'TITULAR', ativo: true },
  { userId: 'u2', nome: 'Pessoa da Coordenação', email: 'coord@exemplo.gov.br', unidadeId: 'c1', papel: 'COORDENACAO', ativo: true }
];

function html(role: string, dados: { vinculos?: VinculoDaColeta[]; meus?: MeuVinculo[]; unidades?: unknown[] } = {}) {
  vi.mocked(useAuth).mockReturnValue({ role } as never);
  const cliente = new QueryClient();
  cliente.setQueryData(['internal-departments'], dados.unidades ?? UNIDADES);
  cliente.setQueryData(['demandas-vinculos'], dados.vinculos ?? VINCULOS);
  cliente.setQueryData(['demandas-vinculos', 'meus'], dados.meus ?? []);
  return renderToStaticMarkup(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={['/pca/demandas?aba=pontos-focais']}><ToastProvider><DemandasPage /></ToastProvider></MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Demandas › Pontos focais (gravados no banco)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('o administrador vê quem é o ponto focal, as Coordenações atendidas e pode escolher', () => {
    const t = html('admin');
    expect(t).toContain('Pessoa Titular');
    expect(t).toContain('Sem substituto');
    expect(t).toContain('1 de 2');
    expect(t).toContain('Escolher ponto focal: DIR2');
    expect(t).toContain('demandas-aviso-gravado');
    expect(t).not.toContain('demandas-aviso-prototipo');
  });

  it('o gestor de PCA só consulta', () => {
    const t = html('gestor_pca');
    expect(t).toContain('Pessoa Titular');
    expect(t).not.toContain('Escolher ponto focal');
    expect(t).not.toContain('Editar o ponto focal');
  });

  it('avisa quando o ponto focal teve o acesso desativado e quando não há Diretoria cadastrada', () => {
    expect(html('admin', { vinculos: [{ ...VINCULOS[0], ativo: false }] })).toContain('Acesso desativado');
    expect(html('admin', { unidades: [] })).toContain('Nenhuma Diretoria cadastrada');
  });
});

describe('Demandas para o Demandante', () => {
  it('mostra a Coordenação dele, sem as abas nem os exemplos do protótipo', () => {
    const t = html('demandante', { meus: [{ papel: 'COORDENACAO', sigla: 'CO1', nome: 'Coordenação um', superior: 'Coordenação-Geral um' }] });
    expect(t).toContain('CO1 · Coordenação um (Coordenação-Geral um)');
    expect(t).toContain('A coleta ainda não começou');
    expect(t).not.toContain('demandas-abas');
    expect(t).not.toContain('Titular de exemplo');
  });

  it('sem Coordenação, orienta a pedir à CGLIC', () => {
    expect(html('demandante')).toContain('Seu acesso ainda não tem Coordenação');
  });
});
