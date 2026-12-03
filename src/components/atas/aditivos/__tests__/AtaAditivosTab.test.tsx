import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AtaAditivosTab } from '../AtaAditivosTab';
import { soDigitos, variacaoDaQuantidade, variacaoDoPreco } from '../aditivoRotulos';
import { contarPendencias, type AjusteDoAditivo, type DocumentoDaAta } from '../../../../services/ataDocumentosService';

vi.mock('../../../../services/supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));

const base: DocumentoDaAta = {
  ataId: 'ata-5', sequencial: 2, titulo: '', publicadoEm: null, situacao: 'A_CLASSIFICAR', efeitos: [], efeitosTratados: [],
  origem: null, classificadoPorNome: null, classificadoEm: null, observacao: null
};
// Atas 00005/2025 e 00008/2025 da UASG 200342 (dados reais do PNCP de 03/12/2026).
const DOCS: DocumentoDaAta[] = [
  { ...base, sequencial: 3, titulo: 'Prorrogação de vigência e renovação de quantitativo', publicadoEm: '2026-09-25', situacao: 'CLASSIFICADO', efeitos: ['QUANTIDADE'], origem: 'GESTOR', classificadoPorNome: 'Maria' },
  { ...base, sequencial: 2, titulo: 'TERMO ADITIVO nº 0001/2026 À ATA DE REGISTRO DE PREÇOS Nº 05/2025/DTI/PF', publicadoEm: '2026-09-10' },
  { ...base, sequencial: 4, titulo: 'Apostilamento antigo', publicadoEm: '2024-06-01', situacao: 'ANTERIOR_A_CARGA' }
];
const ITENS = [{ numeroItem: '00001', descricao: 'MICROCOMPUTADOR', precoAtual: 4257, quantidadeAtual: 4117 }];

function desenhar(props: Partial<React.ComponentProps<typeof AtaAditivosTab>> = {}) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AtaAditivosTab documentos={DOCS} isLoading={false} ataId="ata-5" numeroAta="00005/2025" uasg="200342" numeroControlePncpAta="00394494000136-1-000918/2025-000001" itens={ITENS} ajustes={[]} podeEditar {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('AtaAditivosTab', () => {
  it('conta como pendência o documento a classificar e o efeito classificado ainda não lançado; anterior à carga não conta', () => {
    expect(contarPendencias(DOCS)).toBe(2);
    expect(contarPendencias([DOCS[2]])).toBe(0);
  });

  it('lista os documentos com link para o PDF no PNCP, a situação e as ações do gestor', () => {
    const html = desenhar();
    expect(html).toContain('https://pncp.gov.br/pncp-api/v1/orgaos/00394494000136/compras/2025/918/atas/1/arquivos/2');
    expect(html).toContain('TERMO ADITIVO nº 0001/2026');
    expect(html).toContain('A classificar');
    expect(html).toContain('Anterior à carga');
    expect(html).toContain('Quantitativo · a lançar');
    expect(html).toContain('2 documentos pedem ação');
    expect(html).toContain('data-testid="ata-aditivo-classificar-2"');
    expect(html).toContain('data-testid="ata-aditivo-tratar-3-QUANTIDADE"');
    expect(html).toContain('classificado por Maria');
  });

  it('o documento classificado como preço ganha o botão "Informar preços"', () => {
    const html = desenhar({ documentos: [{ ...base, situacao: 'CLASSIFICADO', efeitos: ['PRECO'], origem: 'GESTOR' }] });
    expect(html).toContain('data-testid="ata-aditivo-preco-2"');
    expect(html).toContain('Preço unitário · a lançar');
  });

  it('sem permissão de edição, a tabela é só leitura', () => {
    const html = desenhar({ podeEditar: false });
    expect(html).toContain('TERMO ADITIVO nº 0001/2026');
    expect(html).not.toContain('ata-aditivo-classificar-2');
    expect(html).not.toContain('ata-aditivo-tratar-3');
  });

  it('sem documentos, diz que não há aditivo', () => {
    expect(desenhar({ documentos: [] })).toContain('Nenhum aditivo no PNCP');
  });
});

const AJUSTE: AjusteDoAditivo = {
  ataId: 'ata-5', numeroAta: '00005/2025', codigoUasg: '200342', itemKey: '00005/2025-200342-00001', numeroItem: '00001', campo: 'PRECO', valorNumero: 7312.82,
  valorTexto: null, antesNumero: 4257, antesTexto: null, fonteNumero: 4257, fonteTexto: null, documentoSequencial: 2, informadoPorNome: 'Maria',
  informadoEm: '2026-12-03T16:00:00Z', fonteAlcancouEm: null, fonteDiferente: false
};

describe('AtaAditivosTab — quantitativo, descrição e ajustes em vigor (migration 328)', () => {
  it('documento classificado com quantitativo e descrição ganha os botões de informar e o "já lançado"', () => {
    const html = desenhar({ documentos: [{ ...base, situacao: 'CLASSIFICADO', efeitos: ['QUANTIDADE', 'DESCRICAO'], origem: 'GESTOR' }] });
    expect(html).toContain('data-testid="ata-aditivo-informar-2-QUANTIDADE"');
    expect(html).toContain('data-testid="ata-aditivo-informar-2-DESCRICAO"');
    expect(html).toContain('data-testid="ata-aditivo-tratar-2-QUANTIDADE"');
    expect(html).toContain('Informar quantidades');
    expect(html).toContain('Informar descrições');
  });

  it('lista os ajustes em vigor com o valor informado, o documento e a situação da fonte', () => {
    const html = desenhar({
      ajustes: [
        AJUSTE,
        { ...AJUSTE, numeroItem: '00004', campo: 'QUANTIDADE', valorNumero: 1200, fonteAlcancouEm: '2026-12-04T10:00:00Z' },
        { ...AJUSTE, numeroItem: '00005', campo: 'DESCRICAO', valorNumero: null, valorTexto: 'NOTEBOOK, TELA SUPERIOR A 15 POL', fonteTexto: 'NOTEBOOK 14 POL', fonteDiferente: true }
      ]
    });
    expect(html).toContain('data-testid="ata-aditivos-ajustes"');
    expect(html).toContain('R$');
    expect(html).toContain('7.312,82');
    expect(html).toContain('1.200');
    expect(html).toContain('NOTEBOOK, TELA SUPERIOR A 15 POL');
    expect(html).toContain('Aguardando a fonte');
    expect(html).toContain('A fonte alcançou o valor');
    expect(html).toContain('Fonte com outro valor');
    expect(html).toContain('data-testid="ata-ajuste-encerrar-4-QUANTIDADE"');
  });

  it('sem permissão de edição, os ajustes aparecem sem o botão de encerrar; sem ajustes, a lista nem existe', () => {
    expect(desenhar({ ajustes: [AJUSTE], podeEditar: false })).not.toContain('ata-ajuste-encerrar');
    expect(desenhar({ ajustes: [] })).not.toContain('ata-aditivos-ajustes');
  });
});

describe('variacaoDaQuantidade e soDigitos', () => {
  it('mostra o acréscimo ou a supressão sobre a quantidade atual (item 1 da ata 05: 4.117 → 6.000)', () => {
    expect(variacaoDaQuantidade(6000, 4117)).toBe('+1.883');
    expect(variacaoDaQuantidade(100, 4117)).toBe('-4.017');
    expect(variacaoDaQuantidade(4117, 4117)).toBe('0');
    expect(variacaoDaQuantidade(10, null)).toBeNull();
  });
  it('a quantidade é um inteiro: só os dígitos valem', () => {
    expect(soDigitos('1.200')).toBe('1200');
    expect(soDigitos('12,5')).toBe('125');
  });
});

describe('variacaoDoPreco', () => {
  it('mostra o reequilíbrio da ata 05 (item 1: R$ 4.257,00 → R$ 7.312,82) e da ata 08 (item 5: R$ 8.761,00 → R$ 13.054,00)', () => {
    expect(variacaoDoPreco(7312.82, 4257)).toBe('+71,8%');
    expect(variacaoDoPreco(13054, 8761)).toBe('+49,0%');
  });
  it('sem preço atual não calcula; redução leva o sinal negativo', () => {
    expect(variacaoDoPreco(10, 0)).toBeNull();
    expect(variacaoDoPreco(90, 100)).toBe('-10,0%');
  });
});
