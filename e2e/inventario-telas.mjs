import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

/**
 * Inventário das telas para a auditoria de simplificação (docs/estudos/auditoria-telas-plano.md).
 *
 * Para cada perfil com sessão salva (e2e/.auth/<perfil>.json, criada por `npm run e2e:login -- <perfil>`),
 * abre cada rota e cada aba ([role=tab]) e grava foto + medidas em .claude/relatorios/auditoria-telas/.
 *
 * Só lê: gravações diretas em tabelas (POST/PATCH/PUT/DELETE em /rest/v1/<tabela>) são bloqueadas e anotadas.
 * Funções do banco (/rpc/) passam, porque as leituras também usam POST; os nomes ficam no relatório.
 *
 * Uso: node e2e/inventario-telas.mjs [perfil,perfil] [desktop|celular|ambos]
 */
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173';
const OUT = process.env.INV_OUT ?? path.join('.claude', 'relatorios', 'auditoria-telas');
const AUTH = process.env.INV_AUTH ?? path.join('e2e', '.auth');
const TODOS = ['coordenador', 'gestor', 'gestor-saldos', 'emendas', 'consulta'];
const perfis = (process.argv[2] ?? TODOS.join(',')).split(',').filter((p) => TODOS.includes(p));
const modo = process.argv[3] ?? 'padrao';
// Padrão: computador para todos; celular só para coordenador e gestor (o resto já é coberto pelo e2e de celular).
const VIEWPORTS = {
  desktop: { width: 1440, height: 900, isMobile: false, hasTouch: false },
  celular: { width: 375, height: 812, isMobile: true, hasTouch: true }
};
const viewportsDo = (perfil) =>
  modo === 'desktop' ? ['desktop'] : modo === 'celular' ? ['celular'] : modo === 'ambos' ? ['desktop', 'celular']
    : ['coordenador', 'gestor'].includes(perfil) ? ['desktop', 'celular'] : ['desktop'];

const ATA = encodeURIComponent(process.env.E2E_ATA_KEY ?? '00059/2025-200331');
const CONTRATO = encodeURIComponent(process.env.E2E_CONTRACT_KEY ?? '200331-00141-2025');
const ITEM = process.env.E2E_ITEM ?? '00001';

/** Rotas fixas. As de detalhe com chave descoberta clicando na 1ª linha da lista (ver DESCOBRIR). */
const ROTAS = [
  ['Início', '/instrumentos'], ['Distribuição', '/atas/distribuicao'], ['Prazos', '/prazos'],
  ['Carteira de Atas', '/atas'], ['Carteira de Contratos', '/contratos'], ['Carteira de Itens', '/itens'],
  ['Ata 360', `/atas/detalhe/${ATA}`], ['Item 360', `/atas/detalhe/${ATA}/itens/${ITEM}`], ['Contrato 360', `/contratos/${CONTRATO}`],
  ['Montar ata', '/atas/montar'], ['Órgãos participantes', '/atas/orgaos-participantes'], ['Saldos por unidade', '/atas/saldos-unidade'],
  ['Alocação', '/alocacao'], ['Itens às unidades', '/vinculacao/itens-unidades'],
  ['Vínculos · Contratos à ata', '/vinculacao/contratos'], ['Vínculos · Empenhos ao contrato', '/vinculacao/empenhos-contrato'],
  ['Vínculos · Empenhos aos itens', '/vinculacao/empenhos-itens'], ['Vínculos · Notas fora do contrato', '/vinculacao/notas-fora-do-contrato'],
  ['Empenhos', '/empenhos'], ['Pagamentos', '/pagamentos'], ['Previsão de pagamentos', '/pagamentos/previsao'],
  ['Emendas · Início', '/emendas/inicio'], ['Emendas · Pedidos', '/emendas/pedidos'], ['Emendas · Emendas', '/emendas/emendas'],
  ['Emendas · Parlamentares', '/emendas/parlamentares'], ['Emendas · Por autor', '/emendas/por-autor'], ['Emendas · Autores', '/emendas/autores'],
  ['Emendas · Aspar', '/emendas/aspar'], ['Emendas · Beneficiários', '/emendas/beneficiarios'],
  ['Emendas · Grupos de beneficiários', '/emendas/grupos-beneficiarios'], ['Emendas · Itens', '/emendas/itens'], ['Emendas · Kits', '/emendas/kits'],
  ['Fiscalização · Início', '/fiscalizacao/inicio'], ['Fiscalização · Contratos', '/fiscalizacao/contratos'],
  ['Fiscalização · Distribuição', '/fiscalizacao/distribuicao'], ['Fiscalização · Entregas', '/fiscalizacao/entregas'],
  ['Fiscalização · Itens', '/fiscalizacao/itens'], ['Fiscalização · Programas', '/fiscalizacao/programas'],
  ['Fiscalização · Beneficiários', '/fiscalizacao/beneficiarios'],
  ['Modelos de Ata', '/configuracoes/modelos?tipo=atas'], ['Modelos de Contrato', '/configuracoes/modelos?tipo=contratos'],
  ['Programas', '/configuracoes/programas'],
  ['Adm · Usuários', '/admin/usuarios'], ['Adm · Perfis', '/admin/perfis'], ['Adm · Unidades internas', '/admin/departamentos'],
  ['Adm · Grupos de UASGs', '/admin/grupos-uasgs'], ['Adm · Regras de alertas', '/admin/regras-alertas'], ['Adm · Feriados', '/admin/feriados']
];
const DESCOBRIR = [
  ['Emendas · Pedido', '/emendas/pedidos', /\/emendas\/(pedidos\/id\/|parlamentares\/[^/]+\/pedidos\/)/],
  ['Emendas · Emenda', '/emendas/emendas', /\/emendas\/emendas\/\d+\/[^/]+/],
  ['Emendas · Parlamentar', '/emendas/parlamentares', /\/emendas\/parlamentares\/[^/]+$/],
  ['Fiscalização · Programa', '/fiscalizacao/programas', /\/fiscalizacao\/programas\/[^/]+/],
  ['Fiscalização · Beneficiário', '/fiscalizacao/beneficiarios', /\/fiscalizacao\/beneficiarios\/[^/]+/]
];

/** Espera a tela assentar (mesma regra de e2e/layoutProbe.ts). Devolve false se não assentou em 45 s. */
async function assentar(page) {
  try {
    await page.waitForSelector('main', { timeout: 30_000 });
    await page.waitForFunction(() => {
      const main = document.querySelector('main');
      const carregando = !main || /Carregando|Contando/.test(main.innerText) || main.querySelector('.animate-pulse, [class*="skeleton"], [data-testid$="-loading"]');
      const len = main?.innerText.length ?? -1;
      const a = window.__inv;
      window.__inv = { len, estavel: !carregando && a?.len === len ? (a.estavel ?? 0) + 1 : 0 };
      return window.__inv.estavel >= 3;
    }, undefined, { timeout: 60_000, polling: 500 });
    await page.waitForTimeout(400);
    return true;
  } catch {
    return false;
  }
}

/** Medidas de densidade da tela atual, no <main>; "dobra" = o que cabe sem rolar. */
function medir() {
  const main = document.querySelector('main') ?? document.body;
  const vh = window.innerHeight;
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
  const naDobra = (e) => e.getBoundingClientRect().top < vh;
  const todos = Array.from(main.querySelectorAll('*')).filter(vis);
  const conta = (sel, soDobra) => Array.from(main.querySelectorAll(sel)).filter(vis).filter((e) => !soDobra || naDobra(e)).length;
  // Caixas tipo cartão: borda ou fundo próprio, cantos arredondados, altura de cartão, com texto e sem ser controle.
  const ehCaixa = (e) => {
    if (/^(INPUT|SELECT|TEXTAREA|LABEL|TD|TH|TR|TABLE|svg|path)$/i.test(e.tagName)) return false;
    if (e.querySelectorAll('*').length < 3) return false; // botão ou etiqueta simples, não cartão
    const s = getComputedStyle(e); const r = e.getBoundingClientRect();
    const borda = parseFloat(s.borderTopWidth) > 0 || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== getComputedStyle(e.parentElement ?? e).backgroundColor);
    return borda && parseFloat(s.borderRadius) >= 4 && r.height >= 48 && r.height <= 320 && r.width >= 120 && (e.innerText || '').trim().length > 3;
  };
  const caixas = todos.filter(ehCaixa).filter((e) => !todos.some((p) => p !== e && p.contains(e) && ehCaixa(p) && p.getBoundingClientRect().height <= 320));
  const folhas = todos.filter((e) => e.children.length === 0 && (e.innerText || '').trim().length >= 4);
  const textos = folhas.map((e) => e.innerText.trim().replace(/\s+/g, ' '));
  const freq = new Map(); textos.forEach((t) => freq.set(t, (freq.get(t) ?? 0) + 1));
  const repetidos = [...freq.entries()].filter(([t, n]) => n >= 2 && !/^\d{1,3}$/.test(t)).sort((a, b) => b[1] - a[1]);
  const tabelas = Array.from(main.querySelectorAll('table')).filter(vis);
  const colunas = tabelas.map((t) => Array.from(t.querySelectorAll('thead th')).filter(vis).length);
  const numeros = (main.innerText.match(/R\$\s?[\d.,]+|\b\d{1,3}(\.\d{3})+(,\d+)?\b|\b\d+,\d+\b|\b\d+%/g) ?? []).length;
  const dobraTexto = folhas.filter(naDobra).reduce((s, e) => s + e.innerText.trim().length, 0);
  const falha = /não carregou|não foi possível|erro ao carregar|tempo esgotado/i.test(main.innerText);
  const semAcesso = /sem permissão|acesso negado|não tem acesso/i.test(main.innerText);
  return {
    url: location.pathname + location.search,
    titulo: (main.querySelector('h1')?.innerText ?? document.title).trim().slice(0, 80),
    alturaPagina: document.documentElement.scrollHeight,
    telasDeRolagem: +(document.documentElement.scrollHeight / vh).toFixed(1),
    caracteres: main.innerText.length,
    caracteresNaDobra: dobraTexto,
    caixas: caixas.length,
    caixasNaDobra: caixas.filter(naDobra).length,
    botoes: conta('button'),
    botoesNaDobra: conta('button', true),
    botoesPrimarios: conta('.ds-btn--primary'),
    links: conta('a'),
    campos: conta('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select'),
    camposNaDobra: conta('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select', true),
    tabelas: tabelas.length,
    colunasMax: Math.max(0, ...colunas),
    linhasTabela: conta('tbody tr'),
    abas: conta('[role=tab]'),
    numeros,
    textosRepetidos: repetidos.slice(0, 12).map(([t, n]) => `${n}× ${t.slice(0, 50)}`),
    mostraFalha: falha,
    semAcesso
  };
}

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

async function rodarPerfil(browser, perfil, vpNome, rotas) {
  const estado = path.join(AUTH, `${perfil}.json`);
  const vp = VIEWPORTS[vpNome];
  const ctx = await browser.newContext({
    storageState: estado, viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch,
    deviceScaleFactor: 1, baseURL: BASE
  });
  const page = await ctx.newPage();
  let rede = [];
  const bloqueadas = [];
  const erros = [];
  page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text().slice(0, 200)); });
  await page.route(/\/rest\/v1\//, (route) => {
    const req = route.request();
    if (req.method() !== 'GET' && req.method() !== 'HEAD' && !/\/rest\/v1\/rpc\//.test(req.url())) {
      bloqueadas.push(`${req.method()} ${new URL(req.url()).pathname}`);
      return route.fulfill({ status: 403, body: '{"message":"bloqueado pelo inventário"}', contentType: 'application/json' });
    }
    return route.continue();
  });
  page.on('requestfinished', async (req) => {
    if (!/supabase\.co|\/api\//.test(req.url())) return;
    const resp = await req.response().catch(() => null);
    const t = req.timing();
    const cr = resp?.headers()['content-range'];
    const faixa = cr?.split('/')[0].split('-').map(Number);
    let linhas = faixa?.length === 2 ? faixa[1] - faixa[0] + 1 : null;
    const fim = faixa?.length === 2 ? faixa[1] : null;
    if (linhas == null && resp && /json/.test(resp.headers()['content-type'] ?? '')) {
      try { const b = await resp.json(); if (Array.isArray(b)) linhas = b.length; } catch { /* corpo já lido */ }
    }
    const u = new URL(req.url());
    rede.push({ alvo: u.pathname.replace('/rest/v1/', ''), metodo: req.method(), ms: Math.round(t.responseEnd), status: resp?.status() ?? 0, linhas, fim });
  });
  page.on('requestfailed', (req) => {
    if (/supabase\.co|\/api\//.test(req.url())) rede.push({ alvo: new URL(req.url()).pathname, metodo: req.method(), ms: -1, status: 0, linhas: null, falhou: req.failure()?.errorText });
  });

  const resultados = [];
  const dirFotos = path.join(OUT, 'fotos', perfil, vpNome);
  fs.mkdirSync(dirFotos, { recursive: true });

  const registrar = async (nome, rota, inicio, aba) => {
    const assentou = await assentar(page);
    const m = await page.evaluate(medir);
    const arq = path.join(dirFotos, `${slug(nome)}${aba ? '--' + slug(aba) : ''}.png`);
    await page.screenshot({ path: arq, fullPage: true, timeout: 30_000 }).catch(() => page.screenshot({ path: arq }));
    const pedidos = rede.filter((r) => r.alvo !== '/auth/v1/token');
    resultados.push({
      perfil, viewport: vpNome, tela: nome, aba: aba ?? null, rotaPedida: rota, ...m,
      redirecionou: !m.url.startsWith(rota.split('?')[0]),
      msAteAssentar: Date.now() - inicio, assentou,
      pedidos: pedidos.length,
      pedidoMaisLentoMs: Math.max(0, ...pedidos.map((r) => r.ms)),
      // Lida com 1.000 linhas e nunca além disso: provável corte do PostgREST (leitura paginada busca a página seguinte).
      leiturasCom1000: [...new Set(pedidos.filter((r) => r.linhas === 1000).map((r) => r.alvo))]
        .filter((alvo) => !pedidos.some((r) => r.alvo === alvo && (r.fim ?? 0) >= 1000)),
      pedidosComErro: pedidos.filter((r) => r.status >= 400 || r.falhou).map((r) => `${r.status || r.falhou} ${r.alvo}`),
      rpcs: [...new Set(pedidos.filter((r) => r.alvo.startsWith('rpc/')).map((r) => r.alvo))],
      gravacoesBloqueadas: bloqueadas.splice(0),
      errosConsole: erros.splice(0).slice(0, 5),
      foto: path.relative(OUT, arq)
    });
    const r = resultados.at(-1);
    console.log(`${perfil}/${vpNome} · ${nome}${aba ? ' · ' + aba : ''}: ${r.msAteAssentar} ms, ${r.pedidos} pedidos, ${r.caixasNaDobra} caixas/${r.botoesNaDobra} botões na dobra${r.leiturasCom1000.length ? ', 1000 linhas: ' + r.leiturasCom1000.join(' ') : ''}`);
  };

  for (const [nome, rota] of rotas) {
    await page.waitForTimeout(1500); // folga ao banco entre uma tela e outra
    rede = [];
    const inicio = Date.now();
    try {
      await page.goto(rota, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await registrar(nome, rota, inicio);
      // Abas da tela (não as abas de área, que são outras rotas).
      const abas = await page.$$eval('main [role=tab]', (els) => els
        .filter((e) => !e.closest('.area-tabs-list, .area-subtabs') && e.getAttribute('aria-selected') !== 'true')
        .map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+\d[\d.]*$/, '').slice(0, 40))
        .filter(Boolean));
      for (const aba of [...new Set(abas)].slice(0, 10)) {
        rede = [];
        const t0 = Date.now();
        const alvo = page.locator('main [role=tab]').filter({ hasText: aba }).first();
        if (!(await alvo.isVisible().catch(() => false))) continue;
        await alvo.click({ timeout: 10_000 }).catch(() => {});
        await registrar(nome, rota, t0, aba);
      }
    } catch (e) {
      resultados.push({ perfil, viewport: vpNome, tela: nome, rotaPedida: rota, erro: String(e).slice(0, 200) });
      console.log(`${perfil}/${vpNome} · ${nome}: ERRO ${String(e).slice(0, 120)}`);
    }
  }
  // A sessão do Supabase gira o token de renovação: guardar o estado novo para a próxima rodada não deslogar.
  await ctx.storageState({ path: estado });
  await ctx.close();
  return resultados;
}

/** Descobre as chaves das telas de detalhe clicando na 1ª linha da lista, como coordenador. */
async function descobrirDetalhes(browser, so) {
  const estado = path.join(AUTH, 'coordenador.json');
  if (!fs.existsSync(estado)) return [];
  const ctx = await browser.newContext({ storageState: estado, viewport: { width: 1440, height: 900 }, baseURL: BASE });
  const page = await ctx.newPage();
  await page.route(/\/rest\/v1\/(?!rpc\/)/, (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.fulfill({ status: 403, body: '{}' })));
  const achadas = [];
  for (const [nome, lista, padrao] of DESCOBRIR.filter(([n]) => !so || so.includes(n))) {
    try {
      await page.goto(lista, { waitUntil: 'domcontentloaded' });
      await assentar(page);
      const href = await page.$$eval('main a[href]', (as, src) => as.map((a) => a.getAttribute('href')).find((h) => new RegExp(src).test(h)), padrao.source);
      if (href) { achadas.push([nome, href]); continue; }
      const linha = page.locator('main tbody tr, main [role=row]').nth(1);
      await linha.click({ timeout: 5_000 });
      await page.waitForURL(padrao, { timeout: 10_000 });
      achadas.push([nome, new URL(page.url()).pathname]);
    } catch {
      console.log(`Não achei a chave de "${nome}" em ${lista}; tela fica fora do inventário.`);
    }
  }
  await ctx.storageState({ path: estado });
  await ctx.close();
  return achadas;
}

try { await fetch(BASE); } catch { console.error(`Nada respondeu em ${BASE}. Suba o sistema antes.`); process.exit(1); }
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const so = process.env.INV_SO?.split(',');
const detalhes = await descobrirDetalhes(browser, so);
const rotas = [...ROTAS, ...detalhes].filter(([nome]) => !so || so.includes(nome));
fs.mkdirSync(OUT, { recursive: true });
const arqJson = path.join(OUT, 'inventario.json');
const todos = fs.existsSync(arqJson) ? JSON.parse(fs.readFileSync(arqJson, 'utf8')).filter((r) => !perfis.includes(r.perfil)) : [];
for (const perfil of perfis) {
  if (!fs.existsSync(path.join(AUTH, `${perfil}.json`))) { console.log(`Sem sessão de ${perfil}; pulando.`); continue; }
  for (const vp of viewportsDo(perfil)) {
    todos.push(...(await rodarPerfil(browser, perfil, vp, rotas)));
    fs.writeFileSync(arqJson, JSON.stringify({ geradoEm: new Date().toISOString(), rotas, telas: todos }.telas, null, 1));
  }
}
await browser.close();
console.log(`\nInventário: ${todos.length} medições em ${arqJson}`);
