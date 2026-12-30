import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../../design-system/components/Toast';
import { useAuth } from '../../../../context/AuthContext';
import { mapearColeta, type Coleta } from '../../../../services/demandasColetaService';
import { podeEditar, textoDoPeriodo } from '../coleta';
import { DemandasPage } from '../DemandasPage';
import { pdmDoPedido } from '../demandasEstado';

vi.mock('../../../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const C1 = { id: 'c1', sigla: 'CO1', nome: 'Coordenação um' };
const demanda = (num: string, situacao: string, ajuste: string | null = null) => ({
  id: `id-${num}`, num, dirId: 'd1', dir: 'DIR1', coordId: 'c1', coord: 'Coordenação um', porta: 'item', politica: { nome: '', beneficiarios: '', objetivos: '', resultados: '' },
  justificativa: '', situacao, ajuste, versao: 1,
  itens: [{ id: `i-${num}`, tipo: 'Material', pdm: 'Pistola', area: 'PM', finalidade: 'x', codigo: '', descricao: 'Pistola', quantidade: 2, valorUnitario: 10, mes: '2028-06', prioridade: 'Média', motivoPrioridade: null, adaptacoes: [], aviso: null, pedido: '202700001-PED', pedidoSituacao: 'PENDENTE' }]
});
// Como o banco devolve: situações em maiúsculas e nulos
const BRUTA = {
  periodo: { abre: '2027-01-10', fecha: '2027-02-20' }, hoje: '2027-02-01', aberta: true, cglic: false, coordenacao: null, pontoFocalDe: null,
  diretorias: [{ id: 'd1', sigla: 'DIR1', nome: 'Diretoria um', pontoFocal: 'Pessoa Titular', coordenacoes: [C1, { id: 'c2', sigla: 'CO2', nome: 'Coordenação dois' }] }],
  demandas: [demanda('202700001', 'RASCUNHO'), demanda('202700002', 'ENVIADA'), demanda('202700003', 'DEVOLVIDA', 'Rever')],
  pedidos: [{ id: 'p1', num: '202700001-PED', tipo: 'Código no catálogo', item: 'Pistola', catalogo: '', dir: 'DIR1', coordId: 'c1', coord: 'Coordenação um', demanda: '202700001', pedido: 'Criar', uso: '', campos: [], situacao: 'PENDENTE', resposta: '' }]
} as unknown as Coleta;
const base = demanda('202700004', 'ACEITA');
const ACEITA = { ...base, itens: [...base.itens, { ...base.itens[0], id: 'i-codigo', codigo: '111222', pedido: null, pedidoSituacao: null }] } as unknown as Coleta['demandas'][number];
const COORD: Partial<Coleta> = { coordenacao: { ...C1, ativa: true, diretoriaId: 'd1' } };

function html(role: string, dados: Partial<Coleta> | null = {}, aba = '') {
  vi.mocked(useAuth).mockReturnValue({ role } as never);
  const cliente = new QueryClient();
  if (dados) cliente.setQueryData(['demandas-coleta', 2028], mapearColeta({ ...BRUTA, ...dados }));
  return renderToStaticMarkup(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[`/pca/demandas${aba && `?aba=${aba}`}`]}><ToastProvider><DemandasPage /></ToastProvider></MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Demandas para a Coordenação', () => {
  it('mostra as demandas dela, o prazo e o cadastro, sem abas nem protótipo', () => {
    const t = html('demandante', COORD);
    expect(t).toContain('Coleta aberta até 20/02/2027');
    expect(t).toContain('202700001-CGLIC-DGFNSP');
    expect(t).toContain('Devolvida para ajuste');
    expect(t).toContain('demandas-nova');
    expect(t).not.toContain('demandas-abas');
    expect(t).not.toContain('Protótipo');
  });

  it('fora do prazo só consulta, menos a devolvida', () => {
    const t = html('demandante', { ...COORD, aberta: false, hoje: '2027-03-01' });
    expect(t).toContain('A coleta terminou em 20/02/2027');
    expect(t).not.toContain('demandas-nova');
    expect(t).not.toContain('Editar a demanda 202700001');
    expect(t).toContain('Editar a demanda 202700003');
    expect([podeEditar({ situacao: 'Rascunho' }, true), podeEditar({ situacao: 'Enviada' }, true), podeEditar({ situacao: 'Aceita' }, true)]).toEqual([true, false, false]);
  });

  it('sem unidade, orienta a pedir à CGLIC', () => {
    expect(html('demandante')).toContain('Seu acesso ainda não tem unidade');
  });
});

describe('Demandas para o Requisitante', () => {
  it('com qualquer perfil, vê as enviadas da Diretoria dele e quem ainda não enviou', () => {
    const t = html('gestor', { pontoFocalDe: 'd1' });
    expect(t).toContain('demandas-recebidas');
    expect(t).toContain('202700002-CGLIC-DGFNSP');
    expect(t).not.toContain('202700001-CGLIC-DGFNSP');
    expect(t).toContain('Ainda não enviaram: Coordenação dois');
    expect(t).toContain('tab-dfds');
    expect(t).not.toContain('tab-contratacoes');
    expect(t).not.toContain('Minhas demandas');
  });

  it('monta os DFDs com os itens aceitos que têm código', () => {
    const t = html('demandante', { pontoFocalDe: 'd1', demandas: [ACEITA] }, 'dfds');
    expect(t).not.toContain('demandas-aviso-prototipo');
    expect(t).toContain('demandas-criar-dfd');
    expect(t).toContain('111222');
    expect(t).toContain('1 item aceito espera');
  });

  it('na unidade requisitante, a mesma pessoa tem as duas abas', () => {
    const t = html('demandante', { coordenacao: { id: 'd1', sigla: 'DIR1', nome: 'Diretoria um', ativa: true, diretoriaId: 'd1' }, pontoFocalDe: 'd1' });
    expect(t).toContain('Minhas demandas');
    expect(t).toContain('Demandas recebidas');
    expect(t).not.toContain('envia para');
  });

  it('quem não participa da coleta não vê demanda nenhuma', () => {
    const t = html('leitor');
    expect(t).toContain('Esta tela é da coleta de demandas');
    expect(t).not.toContain('202700002');
  });
});

describe('Demandas para a CGLIC', () => {
  it('abre no Acompanhamento, com o período e os números por Diretoria', () => {
    const t = html('gestor_pca', { cglic: true }, 'nao-existe');
    expect(t).toContain('demandas-acompanhamento');
    expect(t).toContain('Mudar o período');
    expect(t).toContain('1 de 2');
    expect(t).not.toContain('demandas-aviso-prototipo');
  });

  it('responde aos pedidos numa aba própria', () => {
    expect(html('admin', { cglic: true }, 'pedidos')).toContain('202700001-PED');
  });

  it('a aba Contratações avisa que é protótipo e funciona sem o banco', () => {
    const t = html('admin', null, 'contratacoes');
    expect(t).toContain('demandas-aviso-prototipo');
    expect(t).toContain('demandas-cglic');
  });

  it('consulta os DFDs das unidades, sem montar', () => {
    const dfds = [{ id: 'f1', unidadeId: 'd1', dir: 'DIR1', registrado: true, reaberto: false, numero: '147/2027', justificativa: 'x', numeros: {}, versao: 2 }];
    const t = html('gestor_pca', { cglic: true, demandas: [ACEITA], dfds }, 'dfds');
    expect(t).toContain('147/2027');
    expect(t).toContain('Lançado no PGC');
    expect(t).not.toContain('demandas-criar-dfd');
    expect(t).not.toContain('demandas-aviso-prototipo');
  });
});

it('a aba Finalidades é gravada: avisa que o Demandante só vê as confirmadas', () => {
  vi.mocked(useAuth).mockReturnValue({ role: 'gestor_pca' } as never);
  const cliente = new QueryClient();
  cliente.setQueryData(['demandas-finalidades'], { instituicoes: [], itens: [], finalidades: [{ id: 'f1', nome: 'Resgate', uso: '', ok: false, itens: [] }] });
  const t = renderToStaticMarkup(
    <QueryClientProvider client={cliente}><MemoryRouter initialEntries={['/pca/demandas?aba=finalidades']}><ToastProvider><DemandasPage /></ToastProvider></MemoryRouter></QueryClientProvider>
  );
  expect(t).not.toContain('demandas-aviso-prototipo');
  expect(t).toContain('demandas-grupo-f1');
  expect(t).toContain('Nenhuma foi confirmada ainda');
});

it('o período em uma frase', () => {
  const periodo = { abre: '2027-01-10', fecha: '2027-02-20' };
  expect(textoDoPeriodo({ periodo: null, aberta: false, hoje: '2027-01-01' })).toContain('ainda não foi definido');
  expect(textoDoPeriodo({ periodo, aberta: false, hoje: '2027-01-01' })).toBe('A coleta abre em 10/01/2027 e vai até 20/02/2027.');
});

it('o ajuste do pedido começa pelos códigos do item pedido, quando há PDM', () => {
  expect([pdmDoPedido('Material · PDM 862'), pdmDoPedido('Serviço 2704'), pdmDoPedido('Não encontrado na tabela nem no catálogo')]).toEqual([862, null, null]);
});
