import fs from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * Mede as leituras ao banco de cada tela: quantas, quais se repetem, quanto tempo de banco somam e quais falham.
 * Só lê: gravações diretas em tabelas são bloqueadas. Sessão salva por `npm run e2e:login -- <perfil>`.
 *
 * Uso: E2E_BASE_URL=https://comprassusp.app MED_AUTH=e2e/.auth/coordenador.json node e2e/medir-leituras.mjs saida.json [tela,tela]
 */
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173';
const AUTH = process.env.MED_AUTH ?? 'e2e/.auth/coordenador.json';
const SAIDA = process.argv[2] ?? 'medida-leituras.json';
const SO = process.argv[3]?.split(',');
const ATA = encodeURIComponent(process.env.E2E_ATA_KEY ?? '00059/2025-200331');
const ITEM = process.env.E2E_ITEM ?? '00001';

const TELAS = [
  ['Início', '/instrumentos'],
  ['Carteira de Atas', '/atas'],
  ['Carteira de Itens', '/itens'],
  ['Ata 360', `/atas/detalhe/${ATA}`],
  ['Item 360', `/atas/detalhe/${ATA}/itens/${ITEM}`],
  ['Alocação', '/alocacao'],
  ['Empenhos', '/empenhos'],
  ['Previsão de pagamentos', '/pagamentos/previsao'],
  ['Fiscalização · Início', '/fiscalizacao/inicio'],
  ['Fiscalização · Contratos', '/fiscalizacao/contratos'],
  ['Fiscalização · Itens', '/fiscalizacao/itens']
].filter(([n]) => !SO || SO.includes(n));

async function assentar(page) {
  try {
    await page.waitForSelector('main', { timeout: 30_000 });
    await page.waitForFunction(() => {
      const main = document.querySelector('main');
      const carregando = !main || /Carregando|Contando/.test(main.innerText) || main.querySelector('.animate-pulse, [class*="skeleton"], [data-testid$="-loading"]');
      const len = main?.innerText.length ?? -1;
      const a = window.__med;
      window.__med = { len, estavel: !carregando && a?.len === len ? (a.estavel ?? 0) + 1 : 0 };
      return window.__med.estavel >= 3;
    }, undefined, { timeout: 90_000, polling: 500 });
    return true;
  } catch {
    return false;
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const resultado = [];
for (const [nome, rota] of TELAS) {
  // Contexto novo por tela: cache vazio, como quem abre a tela direto.
  const ctx = await browser.newContext({ storageState: AUTH, viewport: { width: 1440, height: 900 }, baseURL: BASE });
  const page = await ctx.newPage();
  await page.route(/\/rest\/v1\/(?!rpc\/)/, (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.fulfill({ status: 403, body: '{}' })));
  const pedidos = [];
  page.on('requestfinished', async (req) => {
    if (!/supabase\.co\/rest\/v1\//.test(req.url())) return;
    const resp = await req.response().catch(() => null);
    const u = new URL(req.url());
    pedidos.push({ alvo: u.pathname.replace('/rest/v1/', ''), ms: Math.round(req.timing().responseEnd), status: resp?.status() ?? 0 });
  });
  const t0 = Date.now();
  await page.goto(rota, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const assentou = await assentar(page);
  const ms = Date.now() - t0;
  await page.waitForTimeout(1500);
  const porAlvo = {};
  for (const p of pedidos) {
    const a = (porAlvo[p.alvo] ??= { vezes: 0, msSoma: 0, msMax: 0, erros: 0 });
    a.vezes++; a.msSoma += p.ms; a.msMax = Math.max(a.msMax, p.ms); if (p.status >= 400) a.erros++;
  }
  const r = {
    tela: nome, rota, assentou, msAteAssentar: ms, pedidos: pedidos.length,
    msDeBancoSomado: pedidos.reduce((s, p) => s + p.ms, 0),
    erros: pedidos.filter((p) => p.status >= 400).length,
    porAlvo: Object.fromEntries(Object.entries(porAlvo).sort((a, b) => b[1].msSoma - a[1].msSoma))
  };
  resultado.push(r);
  console.log(`${nome}: ${ms} ms${assentou ? '' : ' (não assentou)'}, ${r.pedidos} pedidos, ${Math.round(r.msDeBancoSomado / 1000)} s somados, ${r.erros} erros`);
  await ctx.storageState({ path: AUTH });
  await ctx.close();
  await new Promise((res) => setTimeout(res, 2000));
}
await browser.close();
fs.writeFileSync(SAIDA, JSON.stringify(resultado, null, 1));
