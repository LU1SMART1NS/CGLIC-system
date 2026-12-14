import { describe, expect, it, vi } from 'vitest';
import {
  CNPJS_DO_PCA,
  anosDoPcaLidos,
  deduplicar,
  itemParaGravar,
  lerPublicado,
  mensagemDoPublicado,
  testarPcaPublicado,
  type ItemDaFontePca
} from '../pcaPublicadoSyncService';

vi.mock('../supabaseClient', () => ({ supabase: null }));

const semEspera = async () => {};

/** Item da fonte, no formato medido em 14/12/2026 (PCA 2026, UASG 200331). */
const daFonte = (n: number, extra: Partial<ItemDaFontePca> = {}): ItemDaFontePca => ({
  numeroItemPncp: n,
  numeroArtefato: 5,
  anoArtefato: 2026,
  tituloProjetoCompra: 'Equipamentos - Combate a Incêndios',
  codigoCategoriaArtefato: 1,
  ordemDfd: 28,
  descricaoObjetoDfd: 'Registro de preços para aquisição de Equipamentos para Combate a Incêndios Florestais.',
  nivelPrioridadeDfd: 1,
  codigoAreaDfd: '9218',
  dataPrevistaFormalizacaoDemanda: '2026-11-13T00:00:00',
  tipoItem: 'M',
  codigoItemCatalogo: '304622',
  codigoPdmMaterial: 1285,
  nomePdmMaterial: 'MANGUEIRA COMBATE INCÊNDIO',
  codigoClasseMaterial: 4210,
  nomeClasseMaterial: 'EQUIPAMENTOS PARA COMBATE A INCÊNDIO',
  descricaoItemCatalogo: 'MANGUEIRA COMBATE INCÊNDIO, MATERIAL: POLIÉSTER',
  siglaUnidadeFornecimento: 'UN',
  quantidadeItem: 50,
  valorUnitarioItem: 2800,
  valorTotalItem: 140000,
  dataInicioProcessoCompra: '2025-03-21T00:00:00',
  dataFimProcessoCompra: '2026-12-31T00:00:00',
  statusContratacaoExecucao: 1,
  dataHoraPublicacaoPncp: '2026-01-27T17:10:42.090616',
  dataHoraAtualizacaoItem: '2025-09-23T09:19:03.266',
  ...extra
});

const pagina = (resultado: ItemDaFontePca[], paginasRestantes: number) =>
  new Response(JSON.stringify({ resultado, totalRegistros: resultado.length, totalPaginas: 1, paginasRestantes }), { status: 200 });

describe('pcaPublicadoSyncService', () => {
  it('converte o item da fonte: contratação, datas sem hora, horas com o fuso de Brasília', () => {
    const i = itemParaGravar(daFonte(290))!;
    expect(i).toMatchObject({
      numero_item_pncp: 290,
      numero_contratacao: '5/2026',
      data_formalizacao: '2026-11-13',
      data_fim: '2026-12-31',
      tipo_item: 'M',
      codigo_item: '304622',
      codigo_classe: 4210,
      unidade: 'UN',
      prioridade_dfd: 1,
      publicado_em: '2026-01-27T17:10:42.090616-03:00'
    });
    expect(itemParaGravar(daFonte(1, { numeroArtefato: null }))).toBeNull();
    expect(itemParaGravar(daFonte(1, { codigoClasseMaterial: null, codigoClasseServico: 25, nomeClasseMaterial: null, nomeClasseServico: 'Serviço' }))).toMatchObject({ codigo_classe: 25, nome_classe: 'Serviço' });
  });

  it('a fonte repete itens: fica a versão de atualização mais recente', () => {
    const velho = itemParaGravar(daFonte(7, { quantidadeItem: 1, dataHoraAtualizacaoItem: '2026-10-08T15:56:37' }))!;
    const novo = itemParaGravar(daFonte(7, { quantidadeItem: 2, dataHoraAtualizacaoItem: '2026-11-09T17:15:20' }))!;
    const outro = itemParaGravar(daFonte(3))!;
    const r = deduplicar([novo, outro, velho]);
    expect(r.map((i) => i.numero_item_pncp)).toEqual([3, 7]);
    expect(r[1].quantidade).toBe(2);
  });

  it('lê todas as páginas de um órgão, ano e UASG', async () => {
    const pedidos: string[] = [];
    const fetcher = (async (url: string) => {
      pedidos.push(String(url));
      return String(url).includes('pagina=1&') ? pagina([daFonte(1), daFonte(2)], 1) : pagina([daFonte(2), daFonte(3)], 0);
    }) as typeof fetch;
    const r = await lerPublicado('00394494000560', 2027, '200331', { fetcher, esperar: semEspera });
    expect(r.linhas).toBe(4);
    expect(r.itens.map((i) => i.numero_item_pncp)).toEqual([1, 2, 3]);
    expect(pedidos[0]).toContain('/api-arp/modulo-pgc/1_consultarPgcDetalhe?pagina=1&tamanhoPagina=500&orgao=00394494000560&anoPcaProjetoCompra=2027&codigoUasg=200331');
    expect(pedidos).toHaveLength(2);
  });

  it('leitura que falha no meio não grava nada daquele órgão, ano e UASG', async () => {
    const fetcher = (async (url: string) => (String(url).includes('pagina=1&') ? pagina([daFonte(1)], 1) : new Response('erro', { status: 500 }))) as typeof fetch;
    await expect(lerPublicado('00394494000560', 2027, '200331', { fetcher, esperar: semEspera })).rejects.toThrow();
  });

  it('lê o ano corrente de Brasília e o seguinte', () => {
    expect(anosDoPcaLidos(Date.parse('2026-12-14T12:00:00Z'))).toEqual([2026, 2027]);
    // 31/12 às 22h em Brasília já é 1º/1 em UTC: continua 2026.
    expect(anosDoPcaLidos(Date.parse('2027-01-01T01:00:00Z'))).toEqual([2026, 2027]);
  });

  it('teste (dry) lê os dois CNPJs, os dois anos e as UASGs, sem gravar', async () => {
    const pedidos: string[] = [];
    const fetcher = (async (url: string) => {
      pedidos.push(String(url));
      return pagina(String(url).includes('00394494000560') && String(url).includes('200331') ? [daFonte(1)] : [], 0);
    }) as typeof fetch;
    const r = await testarPcaPublicado({ fetcher, esperar: semEspera, agora: () => Date.parse('2026-12-14T12:00:00Z') });
    const leituras = r.leituras as Array<{ orgao: string; itens: number }>;
    expect(leituras).toHaveLength(CNPJS_DO_PCA.length * 2 * 2);
    expect(leituras.filter((l) => l.itens > 0)).toHaveLength(2);
    expect(r.falhas).toEqual([]);
  });

  it('a mensagem resume só as leituras com itens e as falhas', () => {
    const m = mensagemDoPublicado({
      feitas: [
        { orgao: '00394494000560', ano: 2027, uasg: '200331', linhas: 1363, itens: 680, incluidos: 2, alterados: 1, ausentes: 0 },
        { orgao: '00394494000136', ano: 2027, uasg: '200330', linhas: 0, itens: 0, incluidos: 0, alterados: 0, ausentes: 0 }
      ],
      pendentes: 0,
      falhas: ['Ministério 2026 200331: tempo esgotado']
    });
    expect(m).toBe('2 leitura(s); PCA 2027 200331 (SENASP): 680 itens (2 incluídos, 1 alterados, 0 sumiram); falhas: Ministério 2026 200331: tempo esgotado');
  });
});
