import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buscarIdsDoContrato,
  contratoDaLinha,
  contratoNoFormatoDaApi,
  dataIso,
  faturaDaBusca,
  interpretarPaginaDoContrato,
  lerBusca,
  lerFaturasDoContrato,
  lerPaginaDoContrato,
  LeituraPublicaError,
  limparPaginasGuardadas,
  numeroParaBusca,
  textoDoHtml,
  valorEmReais
} from '../contratosGovTransparenciaService';

const ARQUIVOS = import.meta.glob('./fixtures/contratosGovTransparencia/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const ler = (nome: string) => ARQUIVOS[`./fixtures/contratosGovTransparencia/${nome}`];
const PAGINA_475876 = ler('contrato-475876.html');
const PAGINA_180428 = ler('contrato-180428.html');
const FATURAS_00002 = JSON.parse(ler('faturas-00002-2025.json'));
const FATURAS_PAGO = JSON.parse(ler('faturas-pago-erro.json'));
const CONTRATOS_00305 = JSON.parse(ler('contratos-00305-2026.json'));

describe('auxiliares de leitura', () => {
  it('converte valores em reais nos formatos da página', () => {
    expect(valorEmReais('R$ 1.706.600,00')).toBe(1706600);
    expect(valorEmReais('1.197.000,00')).toBe(1197000);
    expect(valorEmReais('(R$ 12,50)')).toBe(-12.5);
    expect(valorEmReais('122500.00')).toBe(122500);
    expect(valorEmReais('387100.0000')).toBe(387100);
    expect(valorEmReais('4900')).toBe(4900);
    expect(valorEmReais('')).toBe(0);
    expect(valorEmReais('abc')).toBeNull();
  });

  it('converte datas e limpa o HTML', () => {
    expect(dataIso('12/02/2025')).toBe('2025-02-12');
    expect(dataIso('2026-01-05')).toBe('2026-01-05');
    expect(dataIso('')).toBeNull();
    expect(textoDoHtml('<span title="x">  A &amp; B&nbsp;C </span>')).toBe('A & B C');
  });

  it('monta o número do contrato para a busca', () => {
    expect(numeroParaBusca('00002/2025')).toBe('00002/2025');
    expect(numeroParaBusca('2/2025')).toBe('00002/2025');
    expect(numeroParaBusca('000022025')).toBe('00002/2025');
    expect(numeroParaBusca('2', 2025)).toBe('00002/2025');
    expect(numeroParaBusca('')).toBeNull();
    expect(numeroParaBusca('2025NE000441')).toBe('2025NE000441');
  });
});

describe('interpretarPaginaDoContrato', () => {
  it('lê os dados e todas as seções da página real', () => {
    const p = interpretarPaginaDoContrato(475876, PAGINA_475876);
    expect(p.numero).toBe('00002/2025');
    expect(p.unidadeOrigem).toEqual({ codigo: '200331', nome: 'SENASP' });
    expect(p.fornecedor.documento).toBe('26.836.227/0001-65');
    expect(p.vigenciaInicio).toBe('2025-02-12');
    expect(p.vigenciaFim).toBe('2027-02-08');
    expect(p.valorGlobal).toBe(1706600);
    expect(p.historico).toHaveLength(3);
    expect(p.historico[1]).toMatchObject({ tipo: 'Termo Aditivo', numero: '00001/2026', vigenciaFim: '2026-08-12', valorGlobal: 1706600 });
    expect(p.empenhos).toHaveLength(9);
    expect(p.empenhos[0]).toMatchObject({ ug: '200330', numero: '2024NE000268', naturezaDespesa: '449052', empenhado: 24500, rpInscrito: 49000 });
    expect(p.empenhos[8]).toMatchObject({ ug: '200331', numero: '2026NE000743', empenhado: 98000 });
    expect(p.faturas).toHaveLength(4);
    expect(p.faturas[0]).toEqual({ numero: '1974', emissao: '2025-11-17', processo: '08106.000451/2021-11', ateste: '2026-01-05', valor: 122500 });
    expect(p.itens[1]).toEqual({ tipo: 'Material', descricao: 'CAPACETE MILITAR', quantidade: 342, valorUnitario: 3500, valorTotal: 1197000 });
    expect(p.garantias).toEqual([]);
    expect(p.responsaveis).toHaveLength(5);
    expect(p.responsaveis[4].tipo).toBe('Gestor');
    expect(p.prepostos).toHaveLength(1);
  });

  it('lê uma página com muitas faturas e empenhos', () => {
    const p = interpretarPaginaDoContrato(180428, PAGINA_180428);
    expect(p.empenhos.length).toBeGreaterThan(30);
    expect(p.faturas.length).toBeGreaterThan(100);
    expect(p.empenhos.every((e) => /^\d{4}NE\d{6}$/.test(e.numero))).toBe(true);
  });

  it('falha (não devolve vazio) quando falta uma seção', () => {
    const semEmpenhos = PAGINA_475876.replace('<strong>Empenhos</strong>', '<strong>Notas</strong>');
    expect(() => interpretarPaginaDoContrato(1, semEmpenhos)).toThrow(LeituraPublicaError);
  });

  it('ignora a linha de empenho vazia (sem UG, sem número, tudo zerado), mas não a linha com valor', () => {
    const vazia = '<tr><td> </td><td> </td><td> - </td><td> - </td>' + '<td> 0,00 </td>'.repeat(8) + '</tr>';
    const comVazia = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${vazia}`);
    expect(interpretarPaginaDoContrato(1, comVazia).empenhos).toHaveLength(9);
    const comValor = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${vazia.replace('<td> 0,00 </td>', '<td> 10,00 </td>')}`);
    expect(() => interpretarPaginaDoContrato(1, comValor)).toThrow(/fora do formato/);
  });

  it('completa com zeros o número de nota que a página mostra curto', () => {
    const curta = '<tr><td> 200331 </td><td> 2024NE0248 </td><td> - </td><td> 339039 - SERVICOS </td>' + '<td> 10,00 </td>'.repeat(8) + '</tr>';
    const pagina = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${curta}`);
    const lidos = interpretarPaginaDoContrato(1, pagina).empenhos;
    expect(lidos[0]).toMatchObject({ ug: '200331', numero: '2024NE000248', empenhado: 10 });
    const longa = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${curta.replace('2024NE0248', '2024NE0000248')}`);
    expect(() => interpretarPaginaDoContrato(1, longa)).toThrow(/fora do formato/);
  });

  it('lê o número da nota quando a página traz uma anotação depois dele', () => {
    const linha = '<tr><td> 200330 </td><td> 2025NE000278 HPE </td><td> - </td><td> 339039 - SERVICOS </td>' + '<td> 0,00 </td>'.repeat(8) + '</tr>';
    const pagina = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${linha}`);
    expect(interpretarPaginaDoContrato(1, pagina).empenhos[0]).toMatchObject({ ug: '200330', numero: '2025NE000278' });
    const colado = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${linha.replace('2025NE000278 HPE', '2025NE000278HPE')}`);
    expect(() => interpretarPaginaDoContrato(1, colado)).toThrow(/fora do formato/);
  });

  it('junta numa nota só as linhas repetidas da mesma nota, somando os valores', () => {
    const linha = (n: string, v: string) => `<tr><td> 200331 </td><td> ${n} </td><td> - </td><td> 339039 - SERVICOS </td>` + `<td> ${v} </td>`.repeat(8) + '</tr>';
    const pagina = PAGINA_475876.replace(/(<strong>Empenhos<\/strong>[\s\S]*?<tbody>)/, `$1${linha('2024NE000248', '24.597,62')}${linha('2024NE0248', '0,00')}${linha('2024ne000248', '1,00')}`);
    const lidos = interpretarPaginaDoContrato(1, pagina).empenhos.filter((e) => e.numero === '2024NE000248');
    expect(lidos).toHaveLength(1);
    expect(lidos[0]).toMatchObject({ empenhado: 24598.62, pago: 24598.62 });
  });

  it('falha quando o cabeçalho de uma seção muda', () => {
    const mudou = PAGINA_475876.replace('<th>RP Pg</th>', '<th>RP Pago</th>');
    expect(() => interpretarPaginaDoContrato(1, mudou)).toThrow(/mudou de formato/);
  });

  it('falha quando um valor de empenho fica ilegível', () => {
    const ilegivel = PAGINA_475876.replace(/<td>\s*24\.500,00\s*<\/td>/, '<td> n/d </td>');
    expect(() => interpretarPaginaDoContrato(1, ilegivel)).toThrow(/ilegível/);
  });

  it('falha numa página qualquer (erro, manutenção)', () => {
    expect(() => interpretarPaginaDoContrato(1, '<html><body>Manutenção</body></html>')).toThrow(LeituraPublicaError);
  });
});

describe('contratoNoFormatoDaApi', () => {
  it('traduz a página para os campos que o mapeamento de contratos lê', () => {
    const c = contratoNoFormatoDaApi(interpretarPaginaDoContrato(475876, PAGINA_475876));
    expect(c).toMatchObject({
      id: 475876,
      numero: '00002/2025',
      unidade_gestora: '200331',
      data_assinatura: '2025-02-12',
      vigencia_inicio: '2025-02-12',
      vigencia_fim: '2027-02-08',
      valor_global: '1706600,00',
      valor_inicial: '1706600,00',
      fornecedor: { cnpj_cpf_idgener: '26.836.227/0001-65' },
      unidade_compra: '200331',
      licitacao_numero: '00002/2023'
    });
  });

  it('lê a linha da busca de contratos como a página', () => {
    const [linha] = CONTRATOS_00305.data;
    const id = String(linha[linha.length - 1]).match(/contratos\/(\d+)/)![1];
    const p = contratoDaLinha({ id, celulas: linha });
    expect(p.id).toBe('1096242');
    expect(p.numero).toBe('00305/2026');
    expect(p.unidadeOrigem.codigo).toMatch(/^\d{6}$/);
  });
});

describe('faturaDaBusca', () => {
  it('traduz a linha da busca de faturas', () => {
    const linha = FATURAS_00002.data[0];
    const id = String(linha[23]).match(/faturas\/(\d+)/)![1];
    const f = faturaDaBusca({ id, celulas: linha }, 475876);
    expect(f).toMatchObject({ id: Number(id), contrato_id: '475876', numero_contrato: '00002/2025', situacao: 'Siafi Apropriado', fonte_publica: true });
    expect(typeof f.valor).toBe('number');
    expect(f.glosa).toBeGreaterThanOrEqual(0);
    expect(f.contratante).toMatch(/^200331 - /);
  });

  it('lê as faturas pagas', () => {
    const fs = FATURAS_PAGO.data.map((l: string[]) => faturaDaBusca({ id: l[23].match(/faturas\/(\d+)/)![1], celulas: l }));
    expect(fs.every((f: any) => f.situacao === 'Pago')).toBe(true);
    expect(fs[0].dados_referencia.length).toBeGreaterThan(0);
  });
});

describe('rede', () => {
  const fetchOriginal = globalThis.fetch;
  let chamadas: Array<{ url: string; init?: RequestInit }>;

  beforeEach(() => {
    limparPaginasGuardadas();
    chamadas = [];
  });
  afterEach(() => {
    globalThis.fetch = fetchOriginal;
  });

  const resposta = (corpo: string, status = 200, extra: Record<string, string> = {}) =>
    new Response(corpo, { status, headers: { 'set-cookie': 'contratosgovbr_session=abc; path=/; httponly', ...extra } });
  const PAGINA_DA_BUSCA = '<html><head><meta name="csrf-token" content="TOKEN123"></head></html>';

  function instalar(responder: (url: string, init?: RequestInit) => Response | Promise<Response>) {
    globalThis.fetch = vi.fn(async (url: any, init?: RequestInit) => {
      chamadas.push({ url: String(url), init });
      return responder(String(url), init);
    }) as typeof fetch;
  }

  it('reaproveita a página do contrato na mesma execução', async () => {
    instalar(() => resposta(PAGINA_475876));
    const a = await lerPaginaDoContrato(475876);
    const b = await lerPaginaDoContrato('475876');
    expect(a).toBe(b);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].url).toBe('/api-contratos-gov/transparencia/contratos/475876');
  });

  it('não guarda página que falhou', async () => {
    let n = 0;
    instalar(() => (n++ === 0 ? resposta('erro', 503) : resposta(PAGINA_475876)));
    await expect(lerPaginaDoContrato(475876)).rejects.toThrow(/503/);
    await expect(lerPaginaDoContrato(475876)).resolves.toMatchObject({ numero: '00002/2025' });
  });

  it('busca com token e cookie, pagina até o total e tira as repetidas', async () => {
    const linhas = FATURAS_00002.data as string[][];
    instalar((_url, init) => {
      if (!init?.method) return resposta(PAGINA_DA_BUSCA);
      const corpo = new URLSearchParams(String(init.body));
      const inicio = Number(corpo.get('start'));
      // 3 linhas por página, total informado 6 (com repetidas)
      return resposta(JSON.stringify({ recordsFiltered: linhas.length, data: linhas.slice(inicio, inicio + 3) }));
    });
    const r = await lerBusca('faturas', { unidade: '200331' }, { colunas: 24, tamanho: 3 });
    const posts = chamadas.filter((c) => c.init?.method === 'POST');
    expect(posts.length).toBe(Math.ceil(linhas.length / 3));
    const h = posts[0].init!.headers as Record<string, string>;
    expect(h['x-csrf-token']).toBe('TOKEN123');
    expect(h.cookie).toBe('contratosgovbr_session=abc');
    expect(posts[0].url).toContain('/api-contratos-gov/transparencia/faturas/search?unidade=200331');
    expect(new Set(r.map((l) => l.id)).size).toBe(r.length);
    expect(r.length).toBe(FATURAS_00002.data.length > 4 ? 4 : FATURAS_00002.data.length);
  });

  it('falha se a busca parar antes do total', async () => {
    instalar((_url, init) => {
      if (!init?.method) return resposta(PAGINA_DA_BUSCA);
      const inicio = Number(new URLSearchParams(String(init.body)).get('start'));
      return resposta(JSON.stringify({ recordsFiltered: 10, data: inicio === 0 ? FATURAS_00002.data.slice(0, 2) : [] }));
    });
    await expect(lerBusca('faturas', {}, { colunas: 24, tamanho: 2 })).rejects.toThrow(/parou em 2 de 10/);
  });

  it('renova a sessão quando o token vence (419)', async () => {
    let posts = 0;
    instalar((_url, init) => {
      if (!init?.method) return resposta(PAGINA_DA_BUSCA);
      posts++;
      return posts === 1 ? resposta('', 419) : resposta(JSON.stringify({ recordsFiltered: 0, data: [] }));
    });
    await expect(lerBusca('faturas', {}, { colunas: 24, tamanho: 10 })).resolves.toEqual([]);
    expect(chamadas.filter((c) => !c.init?.method)).toHaveLength(2);
  });

  it('lê as faturas do contrato e confere com a página', async () => {
    instalar((url, init) => {
      if (url.includes('/contratos/475876')) return resposta(PAGINA_475876);
      if (!init?.method) return resposta(PAGINA_DA_BUSCA);
      return resposta(JSON.stringify(FATURAS_00002));
    });
    const fs = await lerFaturasDoContrato(475876);
    expect(fs).toHaveLength(4);
    const post = chamadas.find((c) => c.init?.method === 'POST')!;
    const q = new URL(post.url, 'http://x').searchParams;
    expect(q.get('unidade')).toBe('200331');
    expect(q.get('numerocontrato')).toBe('00002/2025');
    expect(JSON.parse(q.get('situacao')!)).toContain('PGO');
  });

  it('recusa faturas a menos que a página do contrato', async () => {
    instalar((url, init) => {
      if (url.includes('/contratos/475876')) return resposta(PAGINA_475876);
      if (!init?.method) return resposta(PAGINA_DA_BUSCA);
      return resposta(JSON.stringify({ recordsFiltered: 1, data: FATURAS_00002.data.slice(0, 1) }));
    });
    await expect(lerFaturasDoContrato(475876)).rejects.toThrow(/leitura incompleta/);
  });

  it('acha o id do contrato pelo número', async () => {
    instalar((_url, init) => (!init?.method ? resposta(PAGINA_DA_BUSCA) : resposta(JSON.stringify(CONTRATOS_00305))));
    await expect(buscarIdsDoContrato('200331', '00305/2026')).resolves.toEqual(['1096242']);
    await expect(buscarIdsDoContrato('200331', '00306/2026')).resolves.toEqual([]);
  });
});
