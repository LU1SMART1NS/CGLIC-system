import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '../../../../design-system/components/Toast';
import { DemandasPage } from '../DemandasPage';

const html = (aba = '') => renderToStaticMarkup(
  <MemoryRouter initialEntries={[`/pca/demandas${aba && `?aba=${aba}`}`]}><ToastProvider><DemandasPage /></ToastProvider></MemoryRouter>
);

describe('Planejamento › Demandas', () => {
  it('abre na Coordenação e avisa que é protótipo, sem gravação', () => {
    const t = html();
    expect(t).toContain('nada do que for mudado aqui é gravado');
    expect(t).toContain('202700106-CGLIC-DGFNSP');
    expect(html('nao-existe')).toContain('data-testid="demandas-tabela"');
  });

  it.each([
    ['ponto-focal', 'data-testid="demandas-recebidas"', '202700112-CGLIC-DGFNSP'],
    ['consolidacao', 'data-testid="demandas-acompanhamento"', 'Sem ponto focal'],
    ['finalidades', 'data-testid="demandas-grupo-aph"', 'A revisar'],
    ['pontos-focais', 'data-testid="demandas-pontos-focais"', 'Vincular ponto focal']
  ])('a aba %s mostra a tela do papel', (aba, tabela, conteudo) => {
    const t = html(aba);
    expect(t).toContain(tabela);
    expect(t).toContain(conteudo);
  });
});
