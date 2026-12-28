import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { Epc } from '../../../utils/licitacao';

const pronta = <T,>(data: T) => ({ data, isLoading: false, isError: false, isFetching: false, dataUpdatedAt: 0, error: null, refetch: vi.fn() });
const estado: { epcs: Epc[]; erro: boolean } = { epcs: [], erro: false };
const ATIVIDADES = [
  { id: 'dfd', ordem: 10, fase: 'PREPARACAO', nome: 'Receber a demanda', documento: 'DFD', papel: 'LIDER', comQuem: null, opcional: false, automatica: false, final: false, uso: 'TODOS' },
  { id: 'conjur', ordem: 20, fase: 'EDITAL', nome: 'Parecer jurídico', documento: 'Parecer', papel: 'ADMIN', comQuem: 'CONJUR', opcional: false, automatica: false, final: false, uso: 'PREGAO' }
];
vi.mock('../../../hooks/useLicitacao', () => ({
  useCronogramaDeReferencia: () => pronta({ atividades: ATIVIDADES, etapas: [{ id: 'e1', nome: 'Demanda recebida', atividadeId: 'dfd' }], modelos: [{ id: 'simples', nome: 'Pregão simples', quando: 'Objeto comum', direta: false, dias: { dfd: 5, conjur: 20 }, atualizadoPorNome: null, atualizadoEm: null }] }),
  useEpcs: () => (estado.erro ? { ...pronta(undefined), isError: true, error: new Error('x') } : pronta(estado.epcs)),
  useSalvarModelo: () => ({ isPending: false }), useSalvarEtapa: () => ({ isPending: false }), useRetirarEtapa: () => ({ isPending: false }),
  useSalvarEpc: () => ({ isPending: false }), useExcluirEpc: () => ({ isPending: false })
}));
vi.mock('../../../hooks/useUsers', () => ({ useUsers: () => pronta([]) }));

const { EtapasLicitacaoPage } = await import('../EtapasLicitacaoPage');
const { ModelosCronogramaPage } = await import('../ModelosCronogramaPage');
const { EpcsPage } = await import('../EpcsPage');
const html = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

describe('telas da Licitação', () => {
  it('Etapas mostra a atividade obrigatória de cada etapa', () => {
    const h = html(<EtapasLicitacaoPage />);
    expect(h).toContain('1. Demanda recebida');
    expect(h).toContain('◆ Receber a demanda');
  });
  it('Modelos mostra o total, o que é etapa e o que é atividade livre', () => {
    const h = html(<ModelosCronogramaPage />);
    expect(h).toContain('25 dias úteis');
    expect(h).toContain('◆ Demanda recebida');
    expect(h).toContain('atividade livre');
    expect(h).toContain('com CONJUR');
  });
  it('EPCs: vazio orienta o cadastro, falha não vira lista vazia e a EPC sem portaria aparece com aviso', () => {
    expect(html(<EpcsPage />)).toContain('Nenhuma EPC cadastrada.');
    estado.erro = true;
    const falha = html(<EpcsPage />);
    expect(falha).toContain('Não foi possível carregar as EPCs');
    expect(falha).not.toContain('Nenhuma EPC cadastrada.');
    estado.erro = false;
    estado.epcs = [{ id: 'a', numero: 1, ano: 2026, portaria: null, historico: [], membros: [{ userId: '1', nome: 'Pessoa Um', papel: 'LIDER' }, { userId: '2', nome: 'Pessoa Dois', papel: 'TECNICO' }] }];
    const h = html(<EpcsPage />);
    expect(h).toContain('EPC 1/2026');
    expect(h).toContain('Aguardando portaria');
    expect(h).toContain('Pessoa Dois');
  });
});
