import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { ItemCaep } from '../../../services/emendasService';
import { resumirFatias, type FatiasDaAta } from '../../../config/gruposGti';

const item = (itemKey: string, numeroItem: string): ItemCaep => ({
  itemKey, numeroAta: '00031/2025', codigoUasg: '200331', numeroItem, descricao: 'Viatura', codigoPdm: 1,
  valorUnitario: 100, vigenciaFinal: '2027-06-25', ataEncerrada: false, alocado: 100
});
const ITENS = [item('a', '00001'), item('b', '00002')];
const estado = vi.hoisted(() => ({ gerir: false, carregandoGti: false, muitos: false }));
// 30 itens para a paginação de 25.
const MUITOS: ItemCaep[] = Array.from({ length: 30 }, (_, i) => item(`m${i}`, String(i + 1).padStart(5, '0')));
// Só o item 1 tem órgãos participantes: a fatia vem pela mesma chave da Carteira › Itens.
const FATIAS = new Map<string, FatiasDaAta>([
  ['00031/2025-200331-00001', resumirFatias([{ grupo: 'CNCG', quantidade: 70, orgaos: 3 }, { grupo: 'LIGABOM', quantidade: 30, orgaos: 1 }])]
]);

vi.mock('../../../hooks/useEmendas', () => ({
  hojeEmBrasilia: () => '2026-10-28',
  useItensCaep: () => ({ data: estado.muitos ? MUITOS : ITENS, isLoading: false, isFetching: false, isError: false, error: null, refetch: vi.fn(), dataUpdatedAt: 0 }),
  usePedidosEmendas: () => ({ data: [], refetch: vi.fn() }),
  usePodeGerirEmendas: () => estado.gerir
}));
vi.mock('../../../hooks/useEmendasQuadro', () => ({ usePrecosParaEmenda: () => ({ precos: undefined, ipca: null, semPrevisao: false }) }));
vi.mock('../../../hooks/useGruposGti', () => ({
  ROTULO_GTI_ITENS: 'participação dos GTIs nos itens',
  useFatiasItensGtiLeitura: () =>
    estado.carregandoGti
      ? { fatias: new Map(), consulta: { isLoading: true, isError: false, error: null, refetch: vi.fn(), isFetching: true } }
      : { fatias: FATIAS, consulta: { isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false } }
}));

import { EmendasPorItemPage } from '../EmendasPorItemPage';
import { confereLarguraDaTabela } from './larguraDasTabelas';

const render = () => renderToStaticMarkup(<MemoryRouter>{<EmendasPorItemPage />}</MemoryRouter>);

describe('Emendas › Itens: coluna Interesse principal', () => {
  it('mostra o GTI principal do item, como na Carteira › Itens', () => {
    const html = render();
    expect(html).toContain('Interesse principal');
    const celula = html.split('data-testid="emendas-itens-gti-a"')[1]?.slice(0, 600) ?? '';
    expect(celula).toContain('CNCG');
  });

  it('item sem órgãos participantes fica sem dados', () => {
    const html = render();
    expect(html).toMatch(/data-testid="emendas-itens-gti-b"[^>]*>Sem dados dos órgãos/);
  });
});

describe('Itens: tabela sem rolagem para o lado (D1, 30/10/2026)', () => {
  it('Item · Interesse principal · Ata · Saldo da CAEP, dentro da regra de largura', () => {
    const html = render();
    expect(confereLarguraDaTabela(html, 'emendas-itens-tabela').colunas).toBe(4);
    expect(html).toContain('data-testid="sort-menu-saldo"');
    expect(html).toContain('data-testid="emendas-itens-barra-a"');
  });
});

describe('Itens: carregando, perfil e paginação (auditoria das telas, 03/12/2026)', () => {
  it('enquanto o interesse por GTI carrega, a célula diz "carregando…", não "Sem dados dos órgãos"', () => {
    estado.carregandoGti = true;
    try {
      const html = render();
      expect(html).toMatch(/data-testid="emendas-itens-gti-b"[^>]*>carregando…/);
      expect(html).not.toContain('Sem dados dos órgãos');
    } finally {
      estado.carregandoGti = false;
    }
  });

  it('a Consulta não vê "GND a informar", "sem nome da ata assinada" nem o trilho "Falta dado"', () => {
    const html = render();
    expect(html).not.toContain('GND a informar');
    expect(html).not.toContain('sem nome da ata assinada');
    expect(html).not.toContain('emendas-itens-situacao-falta');
  });

  it('quem gere vê as etiquetas e o trilho "Falta dado"', () => {
    estado.gerir = true;
    try {
      const html = render();
      expect(html).toContain('GND a informar');
      expect(html).toContain('sem nome da ata assinada');
      expect(html).toContain('emendas-itens-situacao-falta');
    } finally {
      estado.gerir = false;
    }
  });

  it('pagina em 25', () => {
    estado.muitos = true;
    try {
      const html = render();
      expect(html).toContain('data-testid="emendas-itens-barra-m24"');
      expect(html).not.toContain('data-testid="emendas-itens-barra-m25"');
    } finally {
      estado.muitos = false;
    }
  });
});
