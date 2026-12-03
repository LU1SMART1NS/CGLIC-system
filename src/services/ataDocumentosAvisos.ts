/**
 * Avisos dos aditivos das atas no Início (categoria ADITIVO_ATA, aba Reajustes), a partir de ata_documentos_pncp
 * (migration 327). Pendência do gestor da ata e do coordenador; o recorte por gestor vem das atas que o painel já
 * recebe (escopo do perfil), como nos outros avisos de ata. Vale para gerenciadora, participante e adesão.
 *
 * Três motivos por ata, cada um com a sua chave de "Resolvido":
 *   - documento novo a classificar (publicado no PNCP a partir da data de corte);
 *   - documento que altera o preço, com o preço ainda não informado;
 *   - documento que altera quantitativo ou descrição, ainda não lançado;
 * e dois motivos dos ajustes já informados (migration 328): a fonte passou a trazer o valor informado (o gestor encerra o
 * ajuste) ou trouxe um valor diferente (o informado segue valendo; o gestor confere).
 */
import type { ArpRecord } from '../types';
import type { DashboardAttentionItem } from '../types/managementDashboard';
import { efeitosPendentes, pedeClassificacao, ROTULO_EFEITO, situacaoDoAjuste, type AjusteDoAditivo, type DocumentoPendente, type EfeitoDoAditivo } from './ataDocumentosService';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Chave do "Resolvido": o motivo e o último documento entram na chave, então um documento novo faz o aviso voltar. */
export function chaveAvisoAditivoAta(numeroAta: string, uasg: string, motivo: string, marco: string | number): string {
  return `ADITIVO::ATA-${numeroAta}-${uasg}::${motivo}-${marco}`;
}

const nomesDosEfeitos = (efeitos: EfeitoDoAditivo[]) => efeitos.map((e) => ROTULO_EFEITO[e].toLowerCase()).join(' e ');

const ROTULO_PLURAL: Record<EfeitoDoAditivo, string> = { PRECO: 'preço', QUANTIDADE: 'quantitativo', DESCRICAO: 'descrição' };
const camposDosAjustes = (ajustes: AjusteDoAditivo[]) => {
  const campos = (['PRECO', 'QUANTIDADE', 'DESCRICAO'] as EfeitoDoAditivo[]).filter((c) => ajustes.some((a) => a.campo === c));
  return campos.map((c) => ROTULO_PLURAL[c]).join(', ').replace(/, ([^,]*)$/, ' e $1');
};

export function avisosDosAditivosDasAtas(documentos: DocumentoPendente[], arps: ArpRecord[], ajustes: AjusteDoAditivo[] = []): DashboardAttentionItem[] {
  const noPainel = new Map(arps.map((a) => [`${a.numeroAtaRegistroPreco}-${a.codigoUnidadeGerenciadora}`, a]));
  const ajustesPorAta = new Map<string, AjusteDoAditivo[]>();
  for (const a of ajustes) ajustesPorAta.set(`${a.numeroAta}-${a.codigoUasg}`, [...(ajustesPorAta.get(`${a.numeroAta}-${a.codigoUasg}`) ?? []), a]);
  const porAta = new Map<string, DocumentoPendente[]>();
  for (const d of documentos) {
    const chave = `${d.numeroAta}-${d.codigoUasg}`;
    porAta.set(chave, [...(porAta.get(chave) ?? []), d]);
  }
  for (const chave of ajustesPorAta.keys()) if (!porAta.has(chave)) porAta.set(chave, []);

  const avisos: DashboardAttentionItem[] = [];
  for (const [chaveAta, docs] of porAta) {
    const arp = noPainel.get(chaveAta);
    if (!arp) continue;
    const [numeroAta, uasg] = [arp.numeroAtaRegistroPreco, arp.codigoUnidadeGerenciadora];
    const base = {
      category: 'ADITIVO_ATA' as const,
      arpKey: chaveAta,
      numeroAta,
      objetoItem: arp.objeto || 'Ata de Registro de Preços',
      targetUrl: `/atas/detalhe/${encodeURIComponent(chaveAta)}?aba=aditivos`
    };
    const ultimo = (lista: DocumentoPendente[]) => Math.max(...lista.map((d) => d.sequencial));
    const adicionarComMarco = (motivo: string, quantos: number, marco: string | number, aviso: Pick<DashboardAttentionItem, 'severity' | 'title' | 'description' | 'badgeLabel'> & { label: string }) => {
      if (quantos === 0) return;
      const { label, ...resto } = aviso;
      avisos.push({
        ...base,
        ...resto,
        motivoDetalhe: { chave: motivo, label },
        id: `ATT-ADITIVO-ATA-${chaveAta}-${motivo}`,
        avisoChave: chaveAvisoAditivoAta(numeroAta, uasg, motivo, marco)
      });
    };
    const adicionar = (motivo: string, lista: DocumentoPendente[], aviso: Pick<DashboardAttentionItem, 'severity' | 'title' | 'description' | 'badgeLabel'> & { label: string }) =>
      adicionarComMarco(motivo, lista.length, lista.length > 0 ? ultimo(lista) : 0, aviso);

    const aClassificar = docs.filter(pedeClassificacao);
    adicionar('a-classificar', aClassificar, {
      severity: 'URGENTE',
      title: 'Classificar o aditivo da ata',
      description: `Ata ${numeroAta}: ${plural(aClassificar.length, 'documento novo', 'documentos novos')} no PNCP, a classificar (preço, quantitativo, descrição ou sem efeito no valor)`,
      badgeLabel: plural(aClassificar.length, 'documento', 'documentos'),
      label: 'Ata: aditivo a classificar'
    });

    const comPreco = docs.filter((d) => efeitosPendentes(d).includes('PRECO'));
    adicionar('preco-a-informar', comPreco, {
      severity: 'URGENTE',
      title: 'Informar o preço do aditivo',
      description: `Ata ${numeroAta}: ${plural(comPreco.length, 'aditivo altera', 'aditivos alteram')} o preço e o sistema ainda mostra o preço anterior`,
      badgeLabel: 'informar preço',
      label: 'Ata: preço do aditivo a informar'
    });

    const comOutros = docs.filter((d) => efeitosPendentes(d).some((e) => e !== 'PRECO'));
    if (comOutros.length > 0) {
      const efeitos = [...new Set(comOutros.flatMap((d) => efeitosPendentes(d).filter((e) => e !== 'PRECO')))];
      adicionar('quantidade-descricao-a-tratar', comOutros, {
        severity: 'ATENCAO',
        title: 'Lançar o efeito do aditivo',
        description: `Ata ${numeroAta}: ${plural(comOutros.length, 'aditivo altera', 'aditivos alteram')} ${nomesDosEfeitos(efeitos)}, ainda sem lançamento`,
        badgeLabel: plural(comOutros.length, 'aditivo', 'aditivos'),
        label: 'Ata: efeito do aditivo a lançar'
      });
    }

    // Ajustes já informados: a fonte alcançou o valor (encerrar) ou trouxe um valor diferente (conferir).
    const doAta = ajustesPorAta.get(chaveAta) ?? [];
    const alcancou = doAta.filter((a) => situacaoDoAjuste(a) === 'ALCANCOU');
    adicionarComMarco('fonte-alcancou', alcancou.length, Math.max(0, ...alcancou.map((a) => Date.parse(a.fonteAlcancouEm as string) || 0)), {
      severity: 'INFO',
      title: 'A fonte já traz o valor do aditivo',
      description: `Ata ${numeroAta}: o Compras.gov.br já traz ${camposDosAjustes(alcancou)} informados pelo aditivo (${plural(alcancou.length, 'item', 'itens')}); encerre o ajuste manual`,
      badgeLabel: plural(alcancou.length, 'item', 'itens'),
      label: 'Ata: fonte alcançou o aditivo'
    });
    const diferente = doAta.filter((a) => situacaoDoAjuste(a) === 'DIFERENTE');
    adicionarComMarco('fonte-diferente-aditivo', diferente.length, Math.max(0, ...diferente.map((a) => Date.parse(a.informadoEm) || 0)) + diferente.length, {
      severity: 'ATENCAO',
      title: 'Conferir o ajuste do aditivo',
      description: `Ata ${numeroAta}: o Compras.gov.br trouxe ${camposDosAjustes(diferente)} diferente do informado pelo aditivo (${plural(diferente.length, 'item', 'itens')}); vale o informado até você conferir`,
      badgeLabel: 'conferir',
      label: 'Ata: fonte diferente do aditivo'
    });
  }
  return avisos;
}
