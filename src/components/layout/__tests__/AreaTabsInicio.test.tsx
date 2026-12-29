import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { AppRole } from '../../../types/rbac';
import { AreaTabs } from '../AreaTabs';

const estado: { role: AppRole } = { role: 'admin' };
vi.mock('../../../hooks/useAtasAMontar', () => ({ useAtasAMontar: () => ({ data: [{}, {}] }) }));
vi.mock('../../../hooks/useSouPontoFocal', () => ({ useSouPontoFocal: vi.fn(() => false) }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ role: estado.role, user: { id: 'u1' } }) }));

const abas = (role: AppRole, rota: string) => {
  estado.role = role;
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={[rota]}>
      <AreaTabs />
    </MemoryRouter>
  );
  const textos = (classe: string) =>
    Array.from(html.matchAll(new RegExp(`class="${classe}"[^>]*>([^<]+)<`, 'g'))).map((m) => m[1]);
  return { grupos: textos('area-tab'), paginas: textos('area-subtab'), html };
};

describe('abas do Início (grupos como em Ajustes)', () => {
  it('coordenador: os grupos na ordem do menu lateral, e embaixo Painel · Distribuição', () => {
    expect(abas('admin', '/instrumentos')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel', 'Distribuição'] });
    expect(abas('admin', '/atas/distribuicao')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel', 'Distribuição'] });
  });

  it('em Emendas, que tem uma página só, a segunda linha mostra o Painel (padrão do Início)', () => {
    expect(abas('admin', '/emendas/inicio')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel'] });
  });

  it('coordenador: em Fiscalização, Painel · Distribuição; a consulta só o Painel', () => {
    expect(abas('admin', '/fiscalizacao/distribuicao')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel', 'Distribuição'] });
    expect(abas('leitor', '/fiscalizacao/inicio')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel'] });
  });

  it('o gestor de fiscalização tem só o Painel dele, sem abas, como o gestor de emendas', () => {
    expect(abas('gestor_fiscalizacao', '/fiscalizacao/inicio').html).toBe('');
  });

  it('o gestor de PCA tem só o Painel dele, sem abas; o coordenador vê o grupo Planejamento com o Painel', () => {
    expect(abas('gestor_pca', '/pca/inicio').html).toBe('');
    expect(abas('admin', '/pca/inicio')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel'] });
  });

  it('a consulta vê os grupos e o Painel de cada um; o gestor não vê abas', () => {
    expect(abas('leitor', '/instrumentos')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Fiscalização', 'Emendas'], paginas: ['Painel'] });
    expect(abas('gestor', '/instrumentos').html).toBe('');
  });
});

describe('abas de Ajustes (Acesso e depois as áreas, na ordem do menu lateral)', () => {
  it('coordenador vê os seis grupos; a consulta e os gestores, só os seus', () => {
    expect(abas('admin', '/configuracoes/etapas-licitacao')).toMatchObject({
      grupos: ['Acesso', 'Planejamento', 'Licitação', 'Atas e Contratos', 'Fiscalização', 'Emendas'],
      paginas: ['Etapas da licitação', 'Modelos de cronograma']
    });
    expect(abas('leitor', '/admin/departamentos')).toMatchObject({ grupos: ['Planejamento', 'Atas e Contratos', 'Emendas'], paginas: ['Grupos das UASGs', 'Unidades Internas'] });
  });
});

describe('abas da Carteira em duas linhas (Atas: Registradas · A montar)', () => {
  it('coordenador e gestor: Atas · Contratos · Itens, e embaixo da aba Atas Registradas · A montar', () => {
    for (const role of ['admin', 'gestor'] as AppRole[]) {
      expect(abas(role, '/atas')).toMatchObject({ grupos: ['Atas', 'Contratos', 'Itens'], paginas: ['Registradas', 'A montar'] });
      expect(abas(role, '/atas/montar')).toMatchObject({ grupos: ['Atas', 'Contratos', 'Itens'], paginas: ['Registradas', 'A montar'] });
    }
    expect(abas('admin', '/atas').html).toContain('A montar<span class="area-tab-count">2</span>');
  });

  it('em Contratos e Itens, que têm uma página só, a segunda linha some', () => {
    expect(abas('admin', '/contratos')).toMatchObject({ grupos: ['Atas', 'Contratos', 'Itens'], paginas: [] });
    expect(abas('admin', '/itens')).toMatchObject({ grupos: ['Atas', 'Contratos', 'Itens'], paginas: [] });
  });

  it('quem não monta ata vê só a primeira linha', () => {
    expect(abas('leitor', '/atas')).toMatchObject({ grupos: ['Atas', 'Contratos', 'Itens'], paginas: [] });
    expect(abas('gestor_saldos', '/atas')).toMatchObject({ grupos: ['Atas', 'Itens'], paginas: [] });
  });

  it('os filtros em comum seguem para Contratos, mas não para A montar', () => {
    const { html } = abas('admin', '/atas?situacao=critico&busca=pneu');
    expect(html).toContain('href="/contratos?situacao=critico&amp;busca=pneu"');
    expect(html).toContain('href="/atas/montar"');
  });
});
