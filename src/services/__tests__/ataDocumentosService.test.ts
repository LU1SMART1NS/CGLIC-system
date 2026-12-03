import { describe, expect, it, vi } from 'vitest';
import type { ArpRecord } from '../../types';
import { efeitosPendentes, paraDocumento, pedeClassificacao, temPendencia, type DocumentoDaAta, type DocumentoPendente } from '../ataDocumentosService';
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
