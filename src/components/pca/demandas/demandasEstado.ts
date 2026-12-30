/**
 * Coleta de demandas (docs/pca/plano-do-modulo.md, seção 8.1). As demandas, os pedidos (migration 363) e os DFDs (367) são
 * gravados e as regras deles estão no banco. Aqui ficam os tipos, a montagem do pacote do DFD e o que ainda é protótipo:
 * as contratações, em funções puras que recebem o estado e devolvem o novo, só na memória da tela.
 */
export const SUFIXO_DEMANDA = '-CGLIC-DGFNSP';
export const ANO_DO_PCA = 2028;

export type SituacaoBase = 'Rascunho' | 'Enviada' | 'Devolvida' | 'Aceita';
export type SituacaoDemanda = 'Rascunho' | 'Com o Requisitante' | 'Devolvida para ajuste' | 'Aceita' | 'Lançada no DFD';
export type Prioridade = 'Baixa' | 'Média' | 'Alta';
export type TipoPedido = 'Área' | 'Finalidade' | 'Item na tabela' | 'Código no catálogo' | 'Classificar item';
export type SituacaoPedido = 'Pendente' | 'Aprovado' | 'Recusado' | 'Cancelado';

/** Quem recebe o item. Sem `beneficiarioId`, ainda não está no cadastro de Emendas (migration 371). */
export interface BeneficiarioDoItem {
  beneficiarioId: string | null;
  nome: string;
  sigla: string | null;
  municipio: string | null;
  uf: string | null;
  quantidade: number;
}

export interface ItemDemanda {
  id: string;
  tipo: 'Material' | 'Serviço';
  pdm: string;
  area: string;
  finalidade: string;
  /** Vazio enquanto o item não tem código do catálogo. */
  codigo: string;
  descricao: string;
  quantidade: number;
  /** Estimativa por unidade, com os complementos; 0 = a informar. */
  valorUnitario: number;
  /** A parte dos complementos dentro do valor unitário (migration 370). */
  valorComplementos?: number;
  /** aaaa-mm */
  mes: string;
  prioridade: Prioridade;
  /** Obrigatório na prioridade alta. */
  motivoPrioridade?: string;
  adaptacoes: string[];
  aviso?: string;
  pedido?: string;
  pedidoSituacao?: SituacaoPedido;
  /** O que o pedido diz do catálogo ('Material · PDM 862'), para reabrir o item com os outros códigos dele. */
  pedidoCatalogo?: string;
  /** Opcional, e pode cobrir só parte da quantidade: o resto fica a definir. */
  beneficiarios?: BeneficiarioDoItem[];
  /** Id do DFD em que o item está; com ele, o item não muda nem sai da demanda. */
  dfd?: string;
  /** Nº no PGC, só depois do lançamento. */
  dfdNumero?: string;
}

export interface Demanda {
  num: string;
  dir: string;
  coord: string;
  porta: 'politica' | 'item';
  politica: { nome: string; beneficiarios: string; objetivos: string; resultados: string };
  justificativa: string;
  situacao: SituacaoBase;
  ajuste?: string;
  itens: ItemDemanda[];
  historico: string[];
}

export interface Pedido {
  num: string;
  tipo: TipoPedido;
  item: string;
  catalogo: string;
  dir: string;
  coord: string;
  /** Nº da demanda de origem, ou vazio quando o pedido nasceu na busca do item. */
  demanda: string;
  pedido: string;
  uso: string;
  campos: [string, string][];
  situacao: SituacaoPedido;
  resposta: string;
}

/** DFD do protótipo das contratações. O gravado é `DfdDaColeta`, em demandasColetaService. */
export interface Dfd {
  id: string;
  dir: string;
  itens: string[];
  numeros: Record<string, string>;
  numero: string;
  registrado: boolean;
  /** Quantidade lida na carga do CSV, por código; ausente até a próxima carga. */
  carga?: Record<string, number>;
}

/** Item que chegou pela carga do CSV sem demanda de origem. */
export interface ItemDoPgc { id: string; dir: string; dfd: string; item: ItemDemanda }

export interface Contratacao {
  id: string;
  itens: string[];
  titulo: string;
  prazo: string;
  numero: string;
  registrada: boolean;
  confirmada?: boolean;
}

export interface EstadoDemandas {
  demandas: Demanda[];
  dfds: Dfd[];
  doPgc: ItemDoPgc[];
  contratacoes: Contratacao[];
  seq: number;
}

const unicos = <T,>(lista: T[]): T[] => [...new Set(lista)];
const troca = <T,>(lista: T[], acha: (x: T) => boolean, muda: (x: T) => T): T[] => lista.map((x) => (acha(x) ? muda(x) : x));
export const semAcento = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export const numeroCompleto = (num: string) => num + SUFIXO_DEMANDA;
export const siglaDaUnidade = (sigla: string) => (sigla === 'GAB' ? 'Gabinete' : sigla);
export const valorDoItem = (i: ItemDemanda) => i.quantidade * i.valorUnitario;
/** Soma da demanda e quantos itens ainda estão sem valor: com eles, a soma é parcial. */
export const somaDosItens = (itens: ItemDemanda[]) => ({ total: itens.reduce((t, i) => t + valorDoItem(i), 0), semValor: itens.filter((i) => !i.valorUnitario).length });
export const mesBR = (m: string) => (m ? m.split('-').reverse().join('/') : '—');
// Demandas -----------------------------------------------------------------------------------------------------------

export function contratacaoDoItem(e: EstadoDemandas, id: string): Contratacao | undefined {
  return e.contratacoes.find((c) => c.itens.includes(id));
}

export const ROTULO_DA_SITUACAO: Record<SituacaoBase, SituacaoDemanda> = { Rascunho: 'Rascunho', Enviada: 'Com o Requisitante', Devolvida: 'Devolvida para ajuste', Aceita: 'Aceita' };

/** A aceita vira "Lançada no DFD" quando todos os itens dela estão em DFD com nº do PGC. */
export const situacaoDaDemanda = (d: Pick<Demanda, 'situacao' | 'itens'>): SituacaoDemanda =>
  d.situacao === 'Aceita' && d.itens.length > 0 && d.itens.every((i) => i.dfdNumero) ? 'Lançada no DFD' : ROTULO_DA_SITUACAO[d.situacao];
export const SITUACOES_DA_DEMANDA: SituacaoDemanda[] = [...Object.values(ROTULO_DA_SITUACAO), 'Lançada no DFD'];

export const quemPediu = (p: Pedido) => `${siglaDaUnidade(p.dir)} · ${p.coord}`;

export type NovoPedido = Pick<Pedido, 'tipo' | 'item' | 'catalogo' | 'pedido' | 'uso' | 'campos'>;

// Pedidos à CGLIC ----------------------------------------------------------------------------------------------------

export const pedeCodigo = (t: TipoPedido) => t === 'Código no catálogo' || t === 'Classificar item';

/** PDM escrito no pedido ("Material · PDM 862"), para começar pelos outros códigos do mesmo item. */
export const pdmDoPedido = (catalogo: string) => { const m = /PDM (\d+)/.exec(catalogo); return m ? Number(m[1]) : null; };

/** A finalidade fora da tabela é gravada como "Outra: ..."; aqui, só o que a unidade escreveu. */
export const finalidadeEscrita = (finalidade: string) => finalidade.replace(/^Outra:\s*/, '');

// DFDs do Requisitante ------------------------------------------------------------------------------------------------

export interface ItemComOrigem { item: ItemDemanda; demanda: Pick<Demanda, 'num' | 'coord' | 'justificativa'> }

export function acharItem(e: EstadoDemandas, id: string): ItemComOrigem | undefined {
  for (const demanda of e.demandas) {
    const item = demanda.itens.find((i) => i.id === id);
    if (item) return { item, demanda };
  }
  return undefined;
}

/** Itens aceitos que ainda não estão em DFD. Sem código, ou com pedido que a CGLIC não aprovou, o item espera (o banco confere). */
export function itensSemDfd(demandas: Pick<Demanda, 'num' | 'coord' | 'justificativa' | 'situacao' | 'itens'>[]): { prontos: ItemComOrigem[]; esperando: ItemComOrigem[] } {
  const livres = demandas.filter((d) => d.situacao === 'Aceita').flatMap((demanda) => demanda.itens.filter((i) => !i.dfd).map((item) => ({ item, demanda })));
  const espera = ({ item: i }: ItemComOrigem) => !i.codigo || i.pedidoSituacao === 'Pendente' || i.pedidoSituacao === 'Recusado';
  return { prontos: livres.filter((x) => !espera(x)), esperando: livres.filter(espera) };
}

export interface LinhaDoPacote { codigo: string; tipo: ItemDemanda['tipo']; descricao: string; quantidade: number; total: number; media: number; menor: number; maior: number; origens: string[]; numero: string; porFinalidade: [string, number][] }

/** Material e serviço têm numeração própria: o nº do item é guardado por tipo e código. */
export const chaveDoNumero = (l: Pick<ItemDemanda, 'tipo' | 'codigo'>) => `${l.tipo}|${l.codigo}`;

/** Pacote para o PGC: itens iguais somados por código, com numeração própria para material e para serviço (decisão 18). */
export function pacoteDoDfd(itens: ItemComOrigem[], numeros: Record<string, string>): LinhaDoPacote[] {
  const mapa = new Map<string, LinhaDoPacote>();
  for (const { item, demanda } of itens) {
    const chave = chaveDoNumero(item);
    const l = mapa.get(chave) ?? {
      codigo: item.codigo, tipo: item.tipo, descricao: item.descricao, quantidade: 0, total: 0, media: 0,
      menor: Infinity, maior: 0, origens: [], numero: '', porFinalidade: []
    };
    l.quantidade += item.quantidade;
    l.total += valorDoItem(item);
    l.menor = Math.min(l.menor, item.valorUnitario);
    l.maior = Math.max(l.maior, item.valorUnitario);
    if (!l.origens.includes(demanda.num)) l.origens.push(demanda.num);
    const fin = l.porFinalidade.find((f) => f[0] === item.finalidade);
    if (fin) fin[1] += item.quantidade;
    else l.porFinalidade.push([item.finalidade, item.quantidade]);
    mapa.set(chave, l);
  }
  const linhas = [...mapa.values()];
  return (['Material', 'Serviço'] as const).flatMap((tipo) =>
    linhas.filter((l) => l.tipo === tipo).map((l, i) => ({ ...l, media: l.quantidade ? l.total / l.quantidade : 0, numero: numeros[chaveDoNumero(l)] ?? String(i + 1) }))
  );
}

/** As justificativas das demandas de origem, para o Requisitante resumir. */
export const justificativaPadrao = (itens: ItemComOrigem[]) =>
  [...new Map(itens.map(({ demanda: d }) => [d.num, `Demanda ${d.num}: ${d.justificativa || '(sem justificativa)'}`])).values()].join('\n');

export type SituacaoDfd = 'A lançar' | 'Reaberto' | 'Lançado no PGC';
export const situacaoDoDfd = (d: { registrado: boolean; reaberto: boolean }): SituacaoDfd => (d.registrado ? 'Lançado no PGC' : d.reaberto ? 'Reaberto' : 'A lançar');

// Consolidação -------------------------------------------------------------------------------------------------------

export interface ItemAConsolidar { id: string; dir: string; dfd: string; item: ItemDemanda; doPgc: boolean; aviso: string }

/** Tudo que está em DFD lançado: o que veio das demandas e o que chegou direto pela carga do CSV. */
export function itensLancados(e: EstadoDemandas): ItemAConsolidar[] {
  const dasDemandas = e.dfds.filter((d) => d.registrado).flatMap((d) => {
    const pacote = pacoteDoDfd(d.itens.flatMap((id) => acharItem(e, id) ?? []), d.numeros);
    return d.itens.flatMap((id) => {
      const achado = acharItem(e, id);
      if (!achado) return [];
      const linha = pacote.find((l) => l.codigo === achado.item.codigo);
      const lida = d.carga?.[achado.item.codigo];
      const aviso = !d.carga || lida === linha?.quantidade ? '' : lida === undefined ? 'Não encontrado no PGC' : `No PGC: ${lida} UN (quantidade diferente)`;
      return [{ id, dir: d.dir, dfd: d.numero, item: achado.item, doPgc: false, aviso: [aviso, achado.item.aviso].filter(Boolean).join(' · ') }];
    });
  });
  const direto = e.doPgc.map((x) => ({ id: x.id, dir: x.dir, dfd: x.dfd, item: x.item, doPgc: true, aviso: ['Sem demanda de origem', x.item.aviso].filter(Boolean).join(' · ') }));
  return [...dasDemandas, ...direto];
}

export const itensAConsolidar = (e: EstadoDemandas) => itensLancados(e).filter((i) => !contratacaoDoItem(e, i.id));

export interface SugestaoDeContratacao { pdm: string; itens: string[]; total: number; motivo: string }

/** Uma sugestão por item do catálogo que aparece em várias finalidades ou com o mesmo código em várias Diretorias. */
export function sugestoesDeContratacao(e: EstadoDemandas): SugestaoDeContratacao[] {
  const livres = itensAConsolidar(e);
  return unicos(livres.map((i) => i.item.pdm)).flatMap((pdm) => {
    const its = livres.filter((i) => i.item.pdm === pdm);
    const fins = unicos(its.map((i) => i.item.finalidade));
    const repetidos = unicos(its.map((i) => i.item.codigo)).flatMap((cod) => {
      const doCodigo = its.filter((i) => i.item.codigo === cod);
      const dirs = unicos(doCodigo.map((i) => siglaDaUnidade(i.dir)));
      return dirs.length > 1 ? [`o código ${cod} foi pedido por ${dirs.join(' e ')} (${doCodigo.reduce((t, i) => t + i.item.quantidade, 0)} UN)`] : [];
    });
    if (fins.length < 2 && !repetidos.length) return [];
    const partes = [...(fins.length > 1 ? [`aparece em ${fins.length} finalidades (${fins.join(', ')})`] : []), ...repetidos];
    return [{ pdm, itens: its.map((i) => i.id), total: its.reduce((t, i) => t + valorDoItem(i.item), 0), motivo: partes.join('; ') }];
  });
}

export function criarContratacao(e: EstadoDemandas, itens: string[]): { estado: EstadoDemandas; id: string } {
  const pdms = unicos(itensAConsolidar(e).filter((i) => itens.includes(i.id)).map((i) => i.item.pdm));
  if (!pdms.length) return { estado: e, id: '' };
  const id = `con${e.seq}`;
  const nova: Contratacao = { id, itens, titulo: `${pdms[0]}${pdms.length > 1 ? ' e outros' : ''} – PCA ${ANO_DO_PCA}`, prazo: '', numero: '', registrada: false };
  return { estado: { ...e, seq: e.seq + 1, contratacoes: [...e.contratacoes, nova] }, id };
}

const mudaContratacao = (e: EstadoDemandas, id: string, muda: (c: Contratacao) => Contratacao): EstadoDemandas => ({ ...e, contratacoes: troca(e.contratacoes, (c) => c.id === id, muda) });

export const alterarContratacao = (e: EstadoDemandas, id: string, dados: Partial<Pick<Contratacao, 'titulo' | 'prazo' | 'numero'>>) =>
  mudaContratacao(e, id, (c) => (c.registrada ? c : { ...c, ...dados }));

export const desfazerContratacao = (e: EstadoDemandas, id: string): EstadoDemandas => ({ ...e, contratacoes: e.contratacoes.filter((c) => c.id !== id || c.registrada) });

export function registrarContratacao(e: EstadoDemandas, id: string): { estado: EstadoDemandas; erro?: string } {
  const numero = e.contratacoes.find((c) => c.id === id)?.numero.trim() ?? '';
  if (!/^\d+\/\d{4}$/.test(numero)) return { estado: e, erro: 'Informe o nº que o PGC deu à contratação, no formato 23/2028.' };
  if (e.contratacoes.some((c) => c.id !== id && c.numero.trim() === numero)) return { estado: e, erro: `A contratação ${numero} já está registrada.` };
  return { estado: mudaContratacao(e, id, (c) => ({ ...c, numero, registrada: true })) };
}

export const situacaoDaContratacao = (c: Contratacao) => (c.confirmada ? 'Confirmada pela carga' : c.registrada ? 'Registrada no PGC' : 'A registrar');
