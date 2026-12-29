import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../design-system/components/Toast';
import { useAuth } from '../../../context/AuthContext';
import type { VinculoDaColeta } from '../../../services/demandasVinculosService';
import { DemandasPage } from '../demandas/DemandasPage';
import { PontosFocaisPage } from '../PontosFocaisPage';

vi.mock('../../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const UNIDADES = [
  { id: 'd1', sigla: 'DIR1', nomeCompleto: 'Diretoria um', ativo: true, tipo: 'diretoria', requisitante: true },
  { id: 'd2', sigla: 'DIR2', nomeCompleto: 'Diretoria dois', ativo: true, tipo: 'diretoria', requisitante: true },
  { id: 'g1', sigla: 'CG1', nomeCompleto: 'Coordenação-Geral um', ativo: true, tipo: 'coordenacao_geral', superiorId: 'd1' },
  { id: 'c1', sigla: 'CO1', nomeCompleto: 'Coordenação um', ativo: true, tipo: 'coordenacao', superiorId: 'g1' },
  { id: 'c2', sigla: 'CO2', nomeCompleto: 'Coordenação dois', ativo: true, tipo: 'coordenacao', superiorId: 'd1' }
];
const VINCULOS: VinculoDaColeta[] = [
  { userId: 'u1', nome: 'Pessoa da Diretoria', email: 'titular@exemplo.gov.br', unidadeId: 'd1', ativo: true },
  { userId: 'u2', nome: 'Pessoa da Coordenação', email: 'coord@exemplo.gov.br', unidadeId: 'c1', ativo: true }
];

function html(role: string, dados: { vinculos?: VinculoDaColeta[]; unidades?: unknown[] } = {}) {
  vi.mocked(useAuth).mockReturnValue({ role } as never);
  const cliente = new QueryClient();
  cliente.setQueryData(['internal-departments'], dados.unidades ?? UNIDADES);
  cliente.setQueryData(['demandas-vinculos'], dados.vinculos ?? VINCULOS);
  return renderToStaticMarkup(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={['/pca/pontos-focais']}><ToastProvider><PontosFocaisPage /></ToastProvider></MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Ajustes › Pontos focais (gravados no banco)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('o administrador vê as pessoas da unidade requisitante e das unidades abaixo, e pode ligar', () => {
    const t = html('admin');
    expect(t).toContain('Pessoa da Diretoria');
    expect(t).toContain('Pessoa da Coordenação');
    expect(t).toContain('1 de 3 unidades com Demandante');
    expect(t).toContain('Pessoas de DIR2');
    expect(t).toContain('Sem Requisitante');
    expect(t).not.toContain('Substituto');
  });

  it('o gestor de PCA só consulta', () => {
    const t = html('gestor_pca');
    expect(t).toContain('Pessoa da Diretoria');
    expect(t).not.toContain('Pessoas de DIR');
  });

  it('avisa quando o acesso foi desativado e quando nenhuma unidade é requisitante', () => {
    expect(html('admin', { vinculos: [{ ...VINCULOS[0], ativo: false }] })).toContain('Acesso desativado');
    expect(html('admin', { unidades: UNIDADES.map((u) => ({ ...u, requisitante: false })) })).toContain('Nenhuma unidade requisitante');
  });

  it('Demandas não tem mais a aba, e o endereço antigo leva a Ajustes', () => {
    vi.mocked(useAuth).mockReturnValue({ role: 'admin' } as never);
    const t = (url: string) => renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[url]}><ToastProvider><Routes><Route path="/pca/demandas" element={<DemandasPage />} /></Routes></ToastProvider></MemoryRouter>
      </QueryClientProvider>
    );
    expect(t('/pca/demandas')).not.toContain('Pontos focais');
    expect(t('/pca/demandas?aba=pontos-focais')).not.toContain('demandas-abas');
  });
});
