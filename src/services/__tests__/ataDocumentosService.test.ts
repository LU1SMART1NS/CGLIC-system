import { describe, expect, it, vi } from 'vitest';
import type { ArpRecord } from '../../types';
import { efeitosPendentes, paraAjuste, paraDocumento, pedeClassificacao, situacaoDoAjuste, temPendencia, type AjusteDoAditivo, type DocumentoDaAta, type DocumentoPendente } from '../ataDocumentosService';
import { avisosDosAditivosDasAtas, chaveAvisoAditivoAta } from '../ataDocumentosAvisos';
import { formatPncpAtaDocumentoUrl } from '../../utils/pncpUtils';

vi.mock('../supabaseClient', () => ({ supabase: null, isSupabaseConfigured: false }));

const doc = (p: Partial<DocumentoDaAta>): DocumentoDaAta => ({
  ataId: 'ata-5', sequencial: 2, titulo: 'TERMO ADITIVO nº 0001/2026', publicadoEm: '2026-09-10', situacao: 'A_CLASSIFICAR', efeitos: [], efeitosTratados: [],
  origem: null, classificadoPorNome: null, classificadoEm: null, observacao: null, ...p
});
const pendente = (p: Partial<DocumentoPendente>): DocumentoPendente => ({ ...doc({}), numeroAta: '00005/2025', codigoUasg: '200342', ...p });
const arp = (numero: string, uasg: string) => ({ numeroAtaRegistroPreco: numero, codigoUnidadeGerenciadora: uasg, objeto: 'Equipamentos de informática' }) as ArpRecord;

describe('pendências do documento', () => {
  it('a classificar pede ação; classificado pede ação só pelo efeito ainda não lançado', () => {
    expect(pedeClassificacao(doc({}))).toBe(true);
    expect(temPendencia(doc({}))).toBe(true);
    const preco = doc({ situacao: 'CLASSIFICADO', efeitos: ['PRECO', 'QUANTIDADE'], efeitosTratados: ['PRECO'], origem: 'GESTOR' });
    expect(efeitosPendentes(preco)).toEqual(['QUANTIDADE']);
    expect(temPendencia(preco)).toBe(true);
    expect(temPendencia({ ...preco, efeitosTratados: ['PRECO', 'QUANTIDADE'] })).toBe(false);
  });

  it('sem efeito no valor, anterior à carga e classificado automático não pedem ação', () => {
    expect(temPendencia(doc({ situacao: 'CLASSIFICADO', efeitos: [], origem: 'GESTOR' }))).toBe(false);
    expect(temPendencia(doc({ situacao: 'ANTERIOR_A_CARGA' }))).toBe(false);
    expect(temPendencia(doc({ situacao: 'CLASSIFICADO', efeitos: ['PRECO'], efeitosTratados: ['PRECO'], origem: 'AUTOMATICA' }))).toBe(false);
  });

  it('paraDocumento lê a linha do banco e descarta efeito desconhecido', () => {
    expect(paraDocumento({ ata_id: 'a', documento_sequencial: '3', titulo: 'T', publicado_em: '2026-09-25T00:00:00Z', situacao: 'CLASSIFICADO', efeitos: ['PRECO', 'XPTO'], efeitos_tratados: null, origem_classificacao: 'GESTOR' })).toMatchObject({
      sequencial: 3, publicadoEm: '2026-09-25', efeitos: ['PRECO'], efeitosTratados: [], origem: 'GESTOR'
    });
  });
});

describe('avisosDosAditivosDasAtas', () => {
  const arps = [arp('00005/2025', '200342'), arp('00008/2025', '200342')];

  it('ata de participante com aditivo novo gera o aviso "classificar", urgente, apontando para a aba Aditivos', () => {
    const avisos = avisosDosAditivosDasAtas([pendente({ sequencial: 2 }), pendente({ sequencial: 3 })], arps);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      category: 'ADITIVO_ATA',
      severity: 'URGENTE',
      title: 'Classificar o aditivo da ata',
      badgeLabel: '2 documentos',
      numeroAta: '00005/2025',
      targetUrl: '/atas/detalhe/00005%2F2025-200342?aba=aditivos',
      motivoDetalhe: { chave: 'a-classificar', label: 'Ata: aditivo a classificar' },
      avisoChave: chaveAvisoAditivoAta('00005/2025', '200342', 'a-classificar', 3)
    });
    expect(avisos[0].description).toMatch(/2 documentos novos no PNCP/);
  });

  it('preço classificado e sem preço informado é urgente e separado do aviso de classificar', () => {
    const avisos = avisosDosAditivosDasAtas(
      [
        pendente({ sequencial: 2, situacao: 'CLASSIFICADO', efeitos: ['PRECO'], origem: 'GESTOR' }),
        pendente({ sequencial: 3 })
      ],
      arps
    );
    expect(avisos.map((a) => a.motivoDetalhe?.chave).sort()).toEqual(['a-classificar', 'preco-a-informar']);
    expect(avisos.find((a) => a.motivoDetalhe?.chave === 'preco-a-informar')).toMatchObject({ severity: 'URGENTE', title: 'Informar o preço do aditivo', badgeLabel: 'informar preço' });
  });

  it('quantitativo e descrição ainda sem lançamento viram um aviso de atenção que cita os dois', () => {
    const [aviso] = avisosDosAditivosDasAtas(
      [pendente({ sequencial: 3, situacao: 'CLASSIFICADO', efeitos: ['QUANTIDADE', 'DESCRICAO'], origem: 'GESTOR' })],
      arps
    );
    expect(aviso).toMatchObject({ severity: 'ATENCAO', title: 'Lançar o efeito do aditivo', motivoDetalhe: { chave: 'quantidade-descricao-a-tratar' } });
    expect(aviso.description).toMatch(/quantitativo e descrição do item/);
  });

  it('o preço já lançado não gera aviso, mesmo com o quantitativo ainda pendente (um aviso só, o do quantitativo)', () => {
    const avisos = avisosDosAditivosDasAtas(
      [pendente({ sequencial: 2, situacao: 'CLASSIFICADO', efeitos: ['PRECO', 'QUANTIDADE'], efeitosTratados: ['PRECO'], origem: 'GESTOR' })],
      arps
    );
    expect(avisos.map((a) => a.motivoDetalhe?.chave)).toEqual(['quantidade-descricao-a-tratar']);
  });

  it('uma ata por aviso, e só as atas que estão no painel do perfil', () => {
    const avisos = avisosDosAditivosDasAtas([pendente({ numeroAta: '00008/2025', sequencial: 2 }), pendente({ numeroAta: '00099/2025', sequencial: 2 })], arps);
    expect(avisos.map((a) => a.numeroAta)).toEqual(['00008/2025']);
    expect(avisos[0].id).toBe('ATT-ADITIVO-ATA-00008/2025-200342-a-classificar');
  });

  it('documento novo muda a chave do "Resolvido": o aviso volta', () => {
    const antes = avisosDosAditivosDasAtas([pendente({ sequencial: 2 })], arps)[0].avisoChave;
    const depois = avisosDosAditivosDasAtas([pendente({ sequencial: 2 }), pendente({ sequencial: 6 })], arps)[0].avisoChave;
    expect(depois).not.toBe(antes);
  });

  it('sem documento pendente, nenhum aviso', () => {
    expect(avisosDosAditivosDasAtas([], arps)).toEqual([]);
  });
});

const ajuste = (p: Partial<AjusteDoAditivo>): AjusteDoAditivo => ({
  ataId: 'ata-5', numeroAta: '00005/2025', codigoUasg: '200342', itemKey: '00005/2025-200342-00001', numeroItem: '00001', campo: 'PRECO',
  valorNumero: 7312.82, valorTexto: null, antesNumero: 4257, antesTexto: null, fonteNumero: 4257, fonteTexto: null, documentoSequencial: 2,
  informadoPorNome: 'Maria', informadoEm: '2026-12-03T16:00:00Z', fonteAlcancouEm: null, fonteDiferente: false, ...p
});

describe('ajustes informados pelo aditivo (migration 328)', () => {
  it('paraAjuste lê a linha da view v_ata_aditivo_ajustes', () => {
    expect(paraAjuste({ ata_id: 'a', numero_ata: '00005/2025', codigo_uasg: '200342', item_key: '00005/2025-200342-00001', numero_item: '00001', campo: 'QUANTIDADE', valor_numero: '6000.0000', valor_texto: null, antes_numero: '4117.0000', fonte_numero: null, documento_pncp_sequencial: 2, informado_em: '2026-12-03T16:00:00Z', fonte_alcancou_em: null, fonte_diferente: false })).toMatchObject({
      campo: 'QUANTIDADE', valorNumero: 6000, antesNumero: 4117, fonteNumero: null, documentoSequencial: 2, fonteDiferente: false
    });
  });

  it('a situação do ajuste: aguardando a fonte, a fonte alcançou ou a fonte com outro valor', () => {
    expect(situacaoDoAjuste(ajuste({}))).toBe('AGUARDANDO');
    expect(situacaoDoAjuste(ajuste({ fonteAlcancouEm: '2026-12-04T10:00:00Z' }))).toBe('ALCANCOU');
    expect(situacaoDoAjuste(ajuste({ fonteDiferente: true }))).toBe('DIFERENTE');
  });
});

describe('avisos dos ajustes do aditivo', () => {
  const arps = [arp('00005/2025', '200342')];

  it('a fonte alcançou o valor: aviso informativo para encerrar o ajuste, citando os campos', () => {
    const avisos = avisosDosAditivosDasAtas([], arps, [
      ajuste({ numeroItem: '00001', fonteAlcancouEm: '2026-12-04T10:00:00Z' }),
      ajuste({ numeroItem: '00004', campo: 'QUANTIDADE', fonteAlcancouEm: '2026-12-05T10:00:00Z' })
    ]);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ category: 'ADITIVO_ATA', severity: 'INFO', title: 'A fonte já traz o valor do aditivo', badgeLabel: '2 itens', motivoDetalhe: { chave: 'fonte-alcancou' } });
    expect(avisos[0].description).toMatch(/já traz preço e quantitativo informados pelo aditivo \(2 itens\); encerre o ajuste manual/);
    expect(avisos[0].targetUrl).toBe('/atas/detalhe/00005%2F2025-200342?aba=aditivos');
  });

  it('a fonte trouxe outro valor: aviso de atenção para conferir, o informado segue valendo', () => {
    const [aviso] = avisosDosAditivosDasAtas([], arps, [ajuste({ campo: 'DESCRICAO', valorTexto: 'novo', fonteDiferente: true })]);
    expect(aviso).toMatchObject({ severity: 'ATENCAO', title: 'Conferir o ajuste do aditivo', motivoDetalhe: { chave: 'fonte-diferente-aditivo' } });
    expect(aviso.description).toMatch(/trouxe descrição diferente do informado/);
  });

  it('ajuste aguardando a fonte não gera aviso', () => {
    expect(avisosDosAditivosDasAtas([], arps, [ajuste({})])).toEqual([]);
  });

  it('documento a classificar e ajuste da mesma ata saem como avisos separados, cada um com a sua chave', () => {
    const avisos = avisosDosAditivosDasAtas([pendente({ sequencial: 6 })], arps, [ajuste({ fonteAlcancouEm: '2026-12-04T10:00:00Z' })]);
    expect(avisos.map((a) => a.motivoDetalhe?.chave).sort()).toEqual(['a-classificar', 'fonte-alcancou']);
    expect(new Set(avisos.map((a) => a.avisoChave)).size).toBe(2);
  });

  it('ajuste de ata fora do painel do perfil não aparece', () => {
    expect(avisosDosAditivosDasAtas([], arps, [ajuste({ numeroAta: '00099/2025', fonteAlcancouEm: '2026-12-04T10:00:00Z' })])).toEqual([]);
  });

  it('o aviso "a fonte alcançou" volta quando outro item alcança depois (a chave muda)', () => {
    const antes = avisosDosAditivosDasAtas([], arps, [ajuste({ fonteAlcancouEm: '2026-12-04T10:00:00Z' })])[0].avisoChave;
    const depois = avisosDosAditivosDasAtas([], arps, [ajuste({ fonteAlcancouEm: '2026-12-04T10:00:00Z' }), ajuste({ numeroItem: '00004', fonteAlcancouEm: '2026-12-09T10:00:00Z' })])[0].avisoChave;
    expect(depois).not.toBe(antes);
  });
});

describe('formatPncpAtaDocumentoUrl', () => {
  it('monta o endereço do documento da ata no PNCP', () => {
    expect(formatPncpAtaDocumentoUrl('00394494000136-1-000918/2025-000001', 2)).toBe('https://pncp.gov.br/pncp-api/v1/orgaos/00394494000136/compras/2025/918/atas/1/arquivos/2');
    expect(formatPncpAtaDocumentoUrl('00394494000136-1-000918/2025-000004', 6)).toBe('https://pncp.gov.br/pncp-api/v1/orgaos/00394494000136/compras/2025/918/atas/4/arquivos/6');
  });
  it('controle inválido ou sequencial inválido devolve vazio', () => {
    expect(formatPncpAtaDocumentoUrl('x', 2)).toBe('');
    expect(formatPncpAtaDocumentoUrl('00394494000136-1-000918/2025-000001', 0)).toBe('');
    expect(formatPncpAtaDocumentoUrl(null, 2)).toBe('');
  });
});
