import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ItemDoDfd } from '../../../services/pcaService';
import { qualidadePorArea } from '../../../utils/pcaQualidadeAreas';

vi.mock('../../../hooks/usePcaQualidadeAreas', () => ({ usePcaQualidadeAreas: vi.fn() }));
import { usePcaQualidadeAreas } from '../../../hooks/usePcaQualidadeAreas';
import { QualidadeDasAreas } from '../QualidadeDasAreas';

const item = (sigla: string, ano: number, nivel: ItemDoDfd['nivel']): ItemDoDfd => ({
  uasg: '200331', numeroDfd: `1/${ano}`, classificacao: 'MATERIAL', numeroItem: 1, anoPca: ano, area: `AREA ${sigla}`, siglaArea: sigla,
  prioridade: null, dataConclusaoDfd: null, numeroContratacao: null, tituloContratacao: null, statusContratacao: null, situacaoExecucao: null,
  codigoClasse: null, nomeClasse: null, codigoPdm: null, nomePdm: null, codigoItem: null, descricao: null, unidade: null,
  valorUnitario: null, quantidade: null, valorTotal: 10, nivel, carregadoEm: ''
});

describe('Ajustes › Áreas › Qualidade por ciclo', () => {
  it('uma coluna por PCA com o percentual de genéricos e a variação', () => {
    const r = qualidadePorArea([item('DSUSP', 2026, 'CLASSE'), item('DSUSP', 2027, 'PDM'), item('DFNSP', 2026, 'PDM'), item('DFNSP', 2027, 'ITEM')], [], []);
    vi.mocked(usePcaQualidadeAreas).mockReturnValue({ ...r, carregando: false, erro: null, falhaComplementos: true });
    const html = renderToStaticMarkup(<QualidadeDasAreas />);
    expect(html).toContain('PCA 2026');
    expect(html).toContain('PCA 2027');
    expect(html).toContain('100% genéricos');
    expect(html).toContain('0% genéricos');
    expect(html).toContain('▼ -100 p.p.');
    expect(html).toContain('pca-areas-qualidade-falha');
  });
});
