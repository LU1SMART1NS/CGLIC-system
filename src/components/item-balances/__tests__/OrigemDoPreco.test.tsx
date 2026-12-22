import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToastProvider } from '../../../design-system';
import { montarPrecoDoItem } from '../../../services/precoDoTermoService';
import { OrigemDoPreco, TermoSemPrecoAviso } from '../OrigemDoPreco';

const termo = {
  documento_titulo: 'Termo Aditivo', tipo: 'REEQUILIBRIO' as const, percentual: null, indice: null, efeito_inicio: '2026-09-09', sei_documento: '148005827',
  itens: [{ numero_item: '00001', preco_antes: 4257, preco: 7312.82 }]
};
const lido = { preco_antes: 4257, sei_apostilamento: '148005827', origem: 'PNCP' as const, informado_por_nome: 'Leitura do termo no PNCP', informado_em: '2026-12-22T12:00:00Z' };
const html = (n: React.ReactElement) => renderToStaticMarkup(<ToastProvider>{n}</ToastProvider>);

describe('preço do item pelo termo', () => {
  it('mostra o preço de antes, o tipo do termo, a data e o SEI', () => {
    const t = html(<OrigemDoPreco preco={montarPrecoDoItem('00001', lido, [termo])} />);
    expect(t).toContain('4.257,00');
    expect(t).toContain('reequilíbrio desde 09/09/2026');
    expect(t).toContain('148005827');
    expect(t).not.toContain('item-informar-preco');
  });

  it('reajuste por índice e preço informado pelo gestor', () => {
    const r = montarPrecoDoItem('8', { ...lido, sei_apostilamento: '148535382' }, [{ ...termo, tipo: 'REAJUSTE', percentual: 3.91, indice: 'ICTI', sei_documento: '148535382' }]);
    expect(html(<OrigemDoPreco preco={r} />)).toContain('reajuste de 3,91% (ICTI) desde 09/09/2026');
    const g = montarPrecoDoItem('1', { ...lido, origem: 'GESTOR', informado_por_nome: 'Gestor Teste' }, []);
    expect(html(<OrigemDoPreco preco={g} onInformar={vi.fn()} />)).toMatch(/informado por Gestor Teste[\s\S]*Corrigir preço/);
  });

  it('sem termo: nada para quem só lê; o gestor pode informar', () => {
    const p = montarPrecoDoItem('1', null, []);
    expect(html(<OrigemDoPreco preco={p} />)).not.toContain('item-origem-preco');
    expect(html(<OrigemDoPreco preco={p} onInformar={vi.fn()} />)).toContain('Informar preço novo');
  });

  it('termo sem valor lido avisa até o gestor informar', () => {
    const semValor = { ...termo, itens: [] };
    expect(html(<TermoSemPrecoAviso preco={montarPrecoDoItem('1', null, [semValor])} />)).toContain('não pôde ser lido');
    expect(montarPrecoDoItem('1', { ...lido, origem: 'GESTOR' }, [semValor]).semLeitura).toBeNull();
    expect(montarPrecoDoItem('9', null, [termo]).semLeitura).toBeNull();
  });
});
