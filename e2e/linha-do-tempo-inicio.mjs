import fs from 'node:fs';
import { chromium } from '@playwright/test';
// Linha do tempo do Início: quando cada leitura sai e volta, e quando a tela mostra cada parte.
const BASE = process.env.E2E_BASE_URL ?? 'https://comprassusp.app';
const AUTH = process.env.MED_AUTH;
const SAIDA = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ storageState: AUTH, viewport: { width: 1440, height: 900 }, baseURL: BASE });
const page = await ctx.newPage();
await page.route(/\/rest\/v1\/(?!rpc\/)/, (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.fulfill({ status: 403, body: '{}' })));
const t0 = Date.now();
const ped = new Map();
page.on('request', (q) => { if (/supabase\.co\/rest\/v1\//.test(q.url())) ped.set(q, { alvo: new URL(q.url()).pathname.replace('/rest/v1/', ''), ini: Date.now() - t0 }); });
page.on('requestfinished', async (q) => { const p = ped.get(q); if (p) { p.fim = Date.now() - t0; p.status = (await q.response().catch(() => null))?.status() ?? 0; } });
page.on('requestfailed', (q) => { const p = ped.get(q); if (p) { p.fim = Date.now() - t0; p.status = -1; } });
const marcos = {};
await page.goto('/instrumentos', { waitUntil: 'domcontentloaded' });
const fim = Date.now() + 90_000;
while (Date.now() < fim) {
  const e = await page.evaluate(() => {
    const m = document.querySelector('main'); const t = m?.innerText ?? '';
    return {
      cabecalho: /Início/.test(t),
      cartoes: !!m && !/carregando…/.test(t) && !m.querySelector('.animate-pulse,[class*="skeleton"]'),
      tabela: !!m?.querySelector('table tbody tr'),
      contando: /Contando/.test(t),
      len: t.length
    };
  }).catch(() => null);
  if (e) {
    for (const k of ['cabecalho', 'cartoes', 'tabela']) if (e[k] && marcos[k] == null) marcos[k] = Date.now() - t0;
    if (marcos.tabela && !e.contando && marcos.semContando == null) marcos.semContando = Date.now() - t0;
    if (marcos.semContando && [...ped.values()].every((p) => p.fim != null) && Date.now() - t0 - Math.max(...[...ped.values()].map((p) => p.fim)) > 3000) break;
  }
  await page.waitForTimeout(250);
}
marcos.ultimaLeitura = Math.max(...[...ped.values()].map((p) => p.fim ?? 0));
const lista = [...ped.values()].sort((a, b) => a.ini - b.ini);
fs.writeFileSync(SAIDA, JSON.stringify({ marcos, pedidos: lista }, null, 1));
console.log(JSON.stringify(marcos), lista.length, 'pedidos');
await ctx.storageState({ path: AUTH });
await browser.close();
