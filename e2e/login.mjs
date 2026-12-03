import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

/**
 * Abre o Chrome para você entrar no sistema e salva a sessão em e2e/.auth/state.json.
 * Com um perfil (`npm run e2e:login -- gestor`), salva em e2e/.auth/<perfil>.json, para
 * a auditoria das telas fotografar cada perfil.
 * A senha é digitada por você no navegador; este script nunca a lê nem a guarda, só o
 * estado do navegador (que é ignorado pelo git).
 */
const PERFIS = ['coordenador', 'gestor', 'gestor-saldos', 'emendas', 'consulta'];
const perfil = process.argv[2];
if (perfil && !PERFIS.includes(perfil)) {
  console.error(`Perfil desconhecido: ${perfil}. Use um destes: ${PERFIS.join(', ')}.`);
  process.exit(1);
}
const STATE = path.join('e2e', '.auth', perfil ? `${perfil}.json` : 'state.json');
const base = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

// O login precisa do sistema rodando (o `npm run e2e` sobe sozinho; este script não).
try {
  await fetch(base);
} catch {
  console.error(`Nada respondeu em ${base}. Rode antes "npm run dev" (em outro terminal) e tente de novo.`);
  process.exit(1);
}

const browser = await chromium.launch({ channel: 'chrome', headless: false });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(`${base}/login`);
console.log(`Entre no sistema${perfil ? ` com o usuário do perfil "${perfil}"` : ''} na janela aberta. Aguardando até 5 minutos...`);
await page.waitForURL((url) => !/\/(login|definir-senha|redefinir-senha)/.test(url.pathname), { timeout: 300_000 });
await page.waitForTimeout(2000);
fs.mkdirSync(path.dirname(STATE), { recursive: true });
await context.storageState({ path: STATE });
await browser.close();
console.log(`Sessão salva em ${STATE}`);
