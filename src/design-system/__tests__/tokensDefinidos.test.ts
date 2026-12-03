import { describe, it, expect } from 'vitest';

// O projeto não tem os tipos do Node (o build da Vercel checa os testes): importa pelo nome em variável.
type Entrada = { name: string; isDirectory(): boolean };
const modFs = 'node:fs';
const { readFileSync, readdirSync } = (await import(/* @vite-ignore */ modFs)) as {
  readFileSync(caminho: string, codificacao: 'utf8'): string;
  readdirSync(caminho: string, opcoes: { withFileTypes: true }): Entrada[];
};
const join = (a: string, b: string) => `${a}/${b}`;

/**
 * Trava do padrão de cores: todo `var(--nome)` usado no sistema precisa estar definido.
 * Um nome que não existe faz o navegador ignorar a regra inteira (a borda some, o texto
 * fica preto) ou cair numa cor de reserva solta, fora do padrão gov.br.
 * Use os tokens do `:root` de `src/index.css` (--primary, --border, --text-muted, --color-*…);
 * se faltar algum, crie-o lá, nunca só na tela.
 */

/** Parâmetros de layout que a própria regra recebe com valor padrão (ex.: `var(--min, 220px)`). */
const PARAMETROS_COM_PADRAO = new Set(['--stack-gap', '--cluster-gap', '--grid-gap', '--min']);

/** Lê os arquivos pelo disco: no vitest o `?raw` de um .css volta vazio. */
function lerFontes(pasta: string, saida: Record<string, string> = {}): Record<string, string> {
  for (const nome of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, nome.name);
    if (nome.isDirectory()) {
      if (nome.name !== '__tests__') lerFontes(caminho, saida);
    } else if (/\.(tsx?|css)$/.test(nome.name)) {
      saida[caminho] = readFileSync(caminho, 'utf8');
    }
  }
  return saida;
}
const fontes = lerFontes('src');

function definidos(): Set<string> {
  const nomes = new Set<string>();
  for (const [arquivo, texto] of Object.entries(fontes)) {
    if (arquivo.endsWith('.css')) for (const m of texto.matchAll(/(--[a-z0-9-]+)\s*:/g)) nomes.add(m[1]);
    // Propriedade definida pela tela: style={{ '--x': … }} ou setProperty('--x', …)
    for (const m of texto.matchAll(/['"](--[a-z0-9-]+)['"]\s*[:\]]/g)) nomes.add(m[1]);
    for (const m of texto.matchAll(/setProperty\(\s*['"](--[a-z0-9-]+)/g)) nomes.add(m[1]);
  }
  return nomes;
}

describe('tokens de cor e medida', () => {
  it('todo var(--nome) usado existe no :root ou é definido pela própria tela', () => {
    const nomes = definidos();
    const faltando: string[] = [];
    for (const [arquivo, texto] of Object.entries(fontes)) {
      for (const m of texto.matchAll(/var\((--[a-z0-9-]+)/g)) {
        const nome = m[1];
        if (!nomes.has(nome) && !PARAMETROS_COM_PADRAO.has(nome)) faltando.push(`${arquivo}: ${nome}`);
      }
    }
    expect([...new Set(faltando)]).toEqual([]);
  });
});
