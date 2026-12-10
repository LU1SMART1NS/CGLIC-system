import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { decodificarCsv, lerCsvPca } from '../../../utils/pcaCsv';
import type { DfdDoPca, ItemDoDfd } from '../../../services/pcaService';
import { agruparPorContratacao } from '../../../utils/pcaConsulta';

vi.mock('../../../hooks/usePca', () => ({ usePcaDfdsDaUasg: vi.fn(), usePcaItensDoDfd: vi.fn() }));
import { usePcaDfdsDaUasg, usePcaItensDoDfd } from '../../../hooks/usePca';
import { PcaConsultaDfdPage } from '../PcaConsultaDfdPage';

/**
 * Consulta DFD (migration 331) com as linhas reais do CSV do PCA 2027 (amostra em utils/__tests__/fixtures): o DFD
 * 159/2026 foi distribuído em três contratações e o 121/2026 tem o item 1 de material e o item 1 de serviço.
 */
const modFs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ modFs)) as { readFileSync(caminho: URL): Uint8Array };
const carga = lerCsvPca(decodificarCsv(new Uint8Array(readFileSync(new URL('../../../utils/__tests__/fixtures/pca2027-amostra.csv', import.meta.url)))));
const contratacao = new Map(carga.contratacoes.map((c) => [c.numero, c]));
const itensDoDfd = (dfd: string): ItemDoDfd[] => carga.itens.filter((i) => i.numeroDfd === dfd).map((i) => {
  const c = i.numeroContratacao ? contratacao.get(i.numeroContratacao) : undefined;
  return {
    ...i, anoPca: carga.anoPca, tituloContratacao: c?.titulo ?? null, statusContratacao: c?.status ?? null,
    situacaoExecucao: c?.situacaoExecucao ?? null, carregadoEm: '2026-12-10T12:00:00Z'
  };
});
const leitura = (data: unknown) => ({ data, isLoading: false, isError: false, isFetching: false, error: null, dataUpdatedAt: 0, refetch: vi.fn() });
const render = (url: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><PcaConsultaDfdPage /></MemoryRouter>);

const DFDS: DfdDoPca[] = [
  { uasg: '200331', numeroDfd: '159/2026', dfdNumero: 159, dfdAno: 2026, anoPca: 2027, area: 'Área A', prioridade: 'Alta', itens: 10, itensGenericos: 9, itensSemContratacao: 0, contratacoes: 3, valorTotal: 1000 },
  { uasg: '200331', numeroDfd: '121/2026', dfdNumero: 121, dfdAno: 2026, anoPca: 2027, area: 'Área B', prioridade: null, itens: 2, itensGenericos: 1, itensSemContratacao: 0, contratacoes: 2, valorTotal: 500 }
];

describe('PcaConsultaDfdPage', () => {
  it('DFD distribuído: lista as três contratações e avisa', () => {
    vi.mocked(usePcaDfdsDaUasg).mockReturnValue(leitura(DFDS) as never);
    vi.mocked(usePcaItensDoDfd).mockReturnValue(leitura(itensDoDfd('159/2026')) as never);
    const html = render('/pca/consulta?uasg=200331&dfd=159/2026');
    expect(vi.mocked(usePcaItensDoDfd)).toHaveBeenLastCalledWith('200331', '159/2026');
    for (const n of ['2-2027', '3-2027', '4-2027']) expect(html).toContain(`data-testid="pca-consulta-contratacao-${n}"`);
    expect(html).toContain('distribuídos em 3 contratações');
    expect(html).toContain('<b>10</b> itens em <b>3</b> contratações');
  });

  it('material e serviço com o mesmo número de item aparecem os dois', () => {
    vi.mocked(usePcaItensDoDfd).mockReturnValue(leitura(itensDoDfd('121/2026')) as never);
    const html = render('/pca/consulta?dfd=0121/2026');
    expect(vi.mocked(usePcaItensDoDfd)).toHaveBeenLastCalledWith('200331', '121/2026');
    expect(html).toContain('Material');
    expect(html).toContain('Serviço');
    expect(agruparPorContratacao(itensDoDfd('121/2026')).map((g) => g.numero)).toEqual(['23/2027', '64/2027']);
  });

  it('DFD fora do PCA carregado: diz onde atualizar', () => {
    vi.mocked(usePcaItensDoDfd).mockReturnValue(leitura([]) as never);
    expect(render('/pca/consulta?dfd=999/2026')).toContain('O DFD 999/2026 não está no PCA carregado da UASG 200331.');
  });

  it('sem DFD: lista os DFDs da UASG, filtrando pela área', () => {
    vi.mocked(usePcaItensDoDfd).mockReturnValue(leitura(undefined) as never);
    const html = render('/pca/consulta?area=%C3%81rea%20B');
    expect(vi.mocked(usePcaItensDoDfd)).toHaveBeenLastCalledWith('200331', null);
    expect(html).toContain('121/2026');
    expect(html).not.toContain('159/2026');
  });

  it('agrupa os itens sem contratação por último', () => {
    const [a, b] = itensDoDfd('121/2026');
    const grupos = agruparPorContratacao([{ ...a, numeroContratacao: null }, b]);
    expect(grupos.map((g) => g.numero)).toEqual([b.numeroContratacao, '—']);
  });
});
