import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ComVoce } from '../ComVoce';

const item = { chave: 'a', titulo: 'Atribuir gestor a 2 atas', detalhe: 'x', acao: 'Distribuir', onAcao: () => {} };

describe('ComVoce — contando × não carregou', () => {
  it('enquanto conta: "Contando…"', () => {
    expect(renderToStaticMarkup(<ComVoce itens={[]} testId="cv" carregando />)).toContain('Contando…');
  });

  it('leitura que falhou: "Não carregou" com Tentar novamente, nunca "Contando…" nem "Nada com você"', () => {
    const html = renderToStaticMarkup(<ComVoce itens={[]} testId="cv" naoCarregou onTentar={() => {}} />);
    expect(html).toContain('Não carregou.');
    expect(html).toContain('Tentar novamente');
    expect(html).not.toContain('Contando…');
    expect(html).not.toContain('Nada com você');
  });

  it('parte contada e parte que falhou: mostra o que tem e avisa do resto', () => {
    const html = renderToStaticMarkup(<ComVoce itens={[item]} testId="cv" naoCarregou />);
    expect(html).toContain('Atribuir gestor a 2 atas');
    expect(html).toContain('Parte da contagem não carregou.');
  });
});
