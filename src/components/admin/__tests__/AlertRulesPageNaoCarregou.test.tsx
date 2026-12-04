import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../../../services/alertSettingsService', async (original) => ({
  ...(await original<typeof import('../../../services/alertSettingsService')>()),
  regrasGravadasCarregadas: () => false
}));

import { AlertRulesPage } from '../AlertRulesPage';

describe('AlertRulesPage — regras gravadas não carregaram', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <AlertRulesPage />
    </QueryClientProvider>
  );

  it('avisa que os valores são o padrão e oferece "Tentar de novo"', () => {
    expect(html).toContain('data-testid="alert-rules-nao-carregou"');
    expect(html).toContain('os valores abaixo são o padrão');
    expect(html).toContain('Tentar de novo');
  });

  it('Salvar fica travado', () => {
    const tag = html.match(/<button[^>]*data-testid="alert-rules-save"[^>]*>/)?.[0] ?? '';
    expect(tag).toContain('disabled');
  });
});
