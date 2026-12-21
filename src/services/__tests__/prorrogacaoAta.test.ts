import { describe, it, expect } from 'vitest';
import { buildAtaActionQueue } from '../ataActionQueueService';
import { buildCentralPrazosItems } from '../centralPrazosService';
import { calculateAttentionSummary } from '../dashboardService';
import {
  atasDoPregaoComPergunta,
  mapaDaProrrogacao,
  mapearProrrogacao,
  nivelDaPergunta,
  textoDaResposta,
  type EstadoProrrogacaoAta,
  type ProrrogacaoDaAta
} from '../prorrogacaoAtaService';
import type { ArpRecord } from '../../types';

const HOJE = new Date(2026, 11, 21);

const arp = (numero: string, fim: string, uasg = '200331') =>
  ({
    numeroAtaRegistroPreco: numero,
    codigoUnidadeGerenciadora: uasg,
    dataAssinatura: '2026-03-01',
    dataVigenciaInicial: '2026-03-01',
    dataVigenciaFinal: fim
  }) as ArpRecord;

const linha = (numero: string, fim: string, estado: EstadoProrrogacaoAta, compra = '90010/2025', uasg = '200331'): ProrrogacaoDaAta =>
  mapearProrrogacao({
    ata_key: numero,
    numero_ata: numero,
    codigo_uasg: uasg,
    numero_compra: compra.split('/')[0],
    ano_compra: compra.split('/')[1],
    inicio: '2026-03-01',
    fim,
    consulta_fornecedor_em: fim === '2027-03-01' ? '2026-11-01' : '2027-01-01',
    estado
  });

describe('Pergunta "Vai prorrogar?" (migration 357)', () => {
  it('nível: urgente a 30 dias, atenção depois de D−120, informativa antes', () => {
    expect(nivelDaPergunta('2027-01-10', HOJE)).toBe('URGENTE');
    expect(nivelDaPergunta('2027-03-01', HOJE)).toBe('ATENCAO');
    expect(nivelDaPergunta('2027-06-01', HOJE)).toBe('INFO');
  });

  it('central de prazos: com a pergunta, o lembrete de 180d sai e o de 90d só fica quando a ata não vai ser prorrogada', () => {
    const atas = [arp('00006/2026', '2027-03-01'), arp('00092/2024', '2027-03-01'), arp('00074/2025', '2027-03-01')];
    const mapa = mapaDaProrrogacao([
      linha('00006/2026', '2027-03-01', 'PERGUNTAR'),
      linha('00092/2024', '2027-03-01', 'NAO_PRORROGAVEL'),
      linha('00074/2025', '2027-03-01', 'NAO')
    ]);
    const semPergunta = buildCentralPrazosItems({ arps: atas, currentDate: HOJE });
    expect(semPergunta.filter((i) => i.id.includes('PRORROGACAO_ARP'))).toHaveLength(3);

    const comPergunta = buildCentralPrazosItems({ arps: atas, currentDate: HOJE, prorrogacaoDasAtas: mapa });
    expect(comPergunta.filter((i) => i.id.includes('PRORROGACAO_ARP'))).toHaveLength(0);
    const avisosDeFim = comPergunta.filter((i) => i.entidadeOrigem === 'ARP').map((i) => i.identificadorFormatado);
    expect(avisosDeFim).toEqual(expect.arrayContaining(['ARP 00092/2024', 'ARP 00074/2025']));
    expect(avisosDeFim).not.toContain('ARP 00006/2026');
  });

  it('Ata 360: a pergunta entra na fila no lugar do lembrete; sem a leitura, a fila fica como antes', () => {
    const a = arp('00006/2026', '2027-03-01');
    const mapa = mapaDaProrrogacao([linha('00006/2026', '2027-03-01', 'PERGUNTAR')], true);
    const fila = buildAtaActionQueue({ arp: a, prorrogacaoDasAtas: mapa, currentDate: HOJE });
    expect(fila.items.map((i) => i.kind)).toEqual(['PRORROGACAO']);
    expect(fila.items[0].severity).toBe('ATENCAO');

    const antes = buildAtaActionQueue({ arp: a, currentDate: HOJE });
    expect(antes.items.some((i) => i.kind === 'PRORROGACAO')).toBe(false);
    expect(antes.items.some((i) => i.kind === 'LEMBRETE')).toBe(true);
  });

  it('Ata 360 aberta pela 200330 acha a linha da 200331', () => {
    const mapa = mapaDaProrrogacao([linha('00006/2026', '2027-03-01', 'PERGUNTAR')], true);
    const fila = buildAtaActionQueue({ arp: arp('00006/2026', '2027-03-01', '200330'), prorrogacaoDasAtas: mapa, currentDate: HOJE });
    expect(fila.items.map((i) => i.kind)).toEqual(['PRORROGACAO']);
  });

  it('Início: um aviso por pregão, na ata que vence primeiro', () => {
    const atas = [arp('00007/2026', '2027-03-01'), arp('00006/2026', '2027-03-01'), arp('00008/2026', '2027-03-01'), arp('00002/2026', '2027-06-01')];
    const mapa = mapaDaProrrogacao([
      linha('00006/2026', '2027-03-01', 'PERGUNTAR'),
      linha('00007/2026', '2027-03-01', 'PERGUNTAR'),
      linha('00008/2026', '2027-03-01', 'SIM'),
      linha('00002/2026', '2027-06-01', 'PERGUNTAR', '90001/2026')
    ]);
    const { items } = calculateAttentionSummary({ arps: atas, prorrogacaoDasAtas: mapa, currentDate: HOJE });
    const perguntas = items.filter((i) => i.category === 'PRORROGACAO');
    expect(perguntas.map((p) => p.title)).toEqual(['Vai prorrogar as 2 atas do pregão 90010/2025?', 'Vai prorrogar a ata 00002/2026?']);
    expect(perguntas[0].numeroAta).toBe('00006/2026');
    expect(items.some((i) => i.category === 'LEMBRETE' && i.numeroAta === '00006/2026')).toBe(false);
  });

  it('janela: as atas do pregão com a pergunta aberta, da que vence primeiro', () => {
    const lista = [
      linha('00007/2026', '2027-03-05', 'PERGUNTAR'),
      linha('00006/2026', '2027-03-01', 'AGUARDANDO'),
      linha('00008/2026', '2027-03-01', 'SIM'),
      linha('00002/2026', '2027-03-01', 'PERGUNTAR', '90001/2026')
    ];
    expect(atasDoPregaoComPergunta(lista, lista[0]).map((p) => p.numeroAta)).toEqual(['00006/2026', '00007/2026']);
  });

  it('texto da resposta dada', () => {
    const nao = { ...linha('00074/2025', '2027-03-01', 'NAO'), motivo: 'Saldo da ata esgotado', justificativa: 'Consumo de 100%', respondidoPorNome: 'Ana' };
    expect(textoDaResposta(nao)).toBe('Não vai prorrogar (Ana): Saldo da ata esgotado. Consumo de 100%');
    expect(textoDaResposta(linha('00006/2026', '2027-03-01', 'PERGUNTAR'))).toBeNull();
  });
});
