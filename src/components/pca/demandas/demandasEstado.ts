import { CATALOGO_DEMANDAS } from './catalogoDemandas';
import type { GrupoDeFinalidade, Instituicao, ItemNaFinalidade } from './finalidadesIniciais';

/**
 * Coleta de demandas (docs/pca/plano-do-modulo.md, seção 8.1). As demandas e os pedidos já são gravados e as regras deles
 * estão no banco (migration 363). Aqui ficam os tipos e o que ainda é protótipo: DFDs, contratações e finalidades, em
 * funções puras que recebem o estado e devolvem o novo, só na memória da tela.
 */
export const SUFIXO_DEMANDA = '-CGLIC-DGFNSP';
export const ANO_DO_PCA = 2028;

export type SituacaoBase = 'Rascunho' | 'Enviada' | 'Devolvida' | 'Aceita';
export type SituacaoDemanda = 'Rascunho' | 'Com o ponto focal' | 'Devolvida para ajuste' | 'Aceita' | 'Lançada no DFD' | 'Em contratação';
export type Prioridade = 'Baixa' | 'Média' | 'Alta';
export type TipoPedido = 'Área' | 'Finalidade' | 'Item na tabela' | 'Código no catálogo' | 'Classificar item';
export type SituacaoPedido = 'Pendente' | 'Aprovado' | 'Recusado' | 'Cancelado';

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
  /** aaaa-mm */
  mes: string;
  prioridade: Prioridade;
  /** Obrigatório na prioridade alta. */
  motivoPrioridade?: string;
  adaptacoes: string[];
  aviso?: string;
  pedido?: string;
  pedidoSituacao?: SituacaoPedido;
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

export interface Dfd {
  id: string;
  dir: string;
  itens: string[];
  numeros: Record<string, string>;
  numero: string;
  registrado: boolean;
  reaberto?: boolean;
  justificativa?: string;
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

export interface PontoFocal { titular: string; email: string; substituto: string; emailSubstituto: string }

export interface EstadoDemandas {
  demandas: Demanda[];
  pedidos: Pedido[];
  dfds: Dfd[];
  doPgc: ItemDoPgc[];
  contratacoes: Contratacao[];
  pontosFocais: Record<string, PontoFocal>;
  grupos: GrupoDeFinalidade[];
  instituicoes: Instituicao[];
  pcaPublicado: boolean;
  seq: number;
}

const unicos = <T,>(lista: T[]): T[] => [...new Set(lista)];
const troca = <T,>(lista: T[], acha: (x: T) => boolean, muda: (x: T) => T): T[] => lista.map((x) => (acha(x) ? muda(x) : x));
export const semAcento = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
export const numeroCompleto = (num: string) => num + SUFIXO_DEMANDA;
export const siglaDaUnidade = (sigla: string) => (sigla === 'GAB' ? 'Gabinete' : sigla);
export const valorDoItem = (i: ItemDemanda) => i.quantidade * i.valorUnitario;
export const mesBR = (m: string) => (m ? m.split('-').reverse().join('/') : '—');
// Demandas -----------------------------------------------------------------------------------------------------------

export function dfdDoItem(e: EstadoDemandas, id: string): Dfd | undefined {
  return e.dfds.find((d) => d.itens.includes(id));
}

export const pedidoDoItem = (e: EstadoDemandas, i: ItemDemanda) => (i.pedido ? e.pedidos.find((p) => p.num === i.pedido) : undefined);

export function contratacaoDoItem(e: EstadoDemandas, id: string): Contratacao | undefined {
  return e.contratacoes.find((c) => c.itens.includes(id));
}

export const ROTULO_DA_SITUACAO: Record<SituacaoBase, SituacaoDemanda> = { Rascunho: 'Rascunho', Enviada: 'Com o ponto focal', Devolvida: 'Devolvida para ajuste', Aceita: 'Aceita' };

/** Depois de aceita, a situação vem do DFD registrado e da contratação registrada. */
export function situacaoDaDemanda(e: EstadoDemandas, d: Demanda): SituacaoDemanda {
  if (d.situacao !== 'Aceita') return ROTULO_DA_SITUACAO[d.situacao];
  if (d.itens.some((i) => contratacaoDoItem(e, i.id)?.registrada)) return 'Em contratação';
  if (d.itens.some((i) => dfdDoItem(e, i.id)?.registrado)) return 'Lançada no DFD';
  return 'Aceita';
}

export const quemPediu = (p: Pedido) => `${siglaDaUnidade(p.dir)} · ${p.coord}`;

export type NovoPedido = Pick<Pedido, 'tipo' | 'item' | 'catalogo' | 'pedido' | 'uso' | 'campos'>;

// Pedidos à CGLIC ----------------------------------------------------------------------------------------------------

export const pedeCodigo = (t: TipoPedido) => t === 'Código no catálogo' || t === 'Classificar item';

// DFDs do ponto focal ------------------------------------------------------------------------------------------------

export interface ItemComOrigem { item: ItemDemanda; demanda: Demanda }

export function acharItem(e: EstadoDemandas, id: string): ItemComOrigem | undefined {
  for (const demanda of e.demandas) {
    const item = demanda.itens.find((i) => i.id === id);
    if (item) return { item, demanda };
  }
  return undefined;
}

/** Itens aceitos da Diretoria que ainda não estão em DFD. Sem código ou com pedido pendente, o item espera a CGLIC. */
export function itensSemDfd(e: EstadoDemandas, dir: string): { prontos: ItemComOrigem[]; esperando: ItemComOrigem[] } {
  const livres = e.demandas
    .filter((d) => d.dir === dir && d.situacao === 'Aceita')
    .flatMap((demanda) => demanda.itens.filter((i) => !dfdDoItem(e, i.id)).map((item) => ({ item, demanda })));
  const espera = (x: ItemComOrigem) => !x.item.codigo || pedidoDoItem(e, x.item)?.situacao === 'Pendente';
  return { prontos: livres.filter((x) => !espera(x)), esperando: livres.filter(espera) };
}

export function criarDfd(e: EstadoDemandas, dir: string, itens: string[]): { estado: EstadoDemandas; id: string } {
  const id = `dfd${e.seq}`;
  if (!itens.length) return { estado: e, id: '' };
  return { estado: { ...e, seq: e.seq + 1, dfds: [...e.dfds, { id, dir, itens, numeros: {}, numero: '', registrado: false }] }, id };
}

const mudaDfd = (e: EstadoDemandas, id: string, muda: (d: Dfd) => Dfd): EstadoDemandas => ({ ...e, dfds: troca(e.dfds, (d) => d.id === id, muda) });

export const alterarDfd = (e: EstadoDemandas, id: string, dados: Partial<Pick<Dfd, 'numero' | 'numeros' | 'justificativa'>>) =>
  mudaDfd(e, id, (d) => (d.registrado ? d : { ...d, ...dados }));

export const incluirNoDfd = (e: EstadoDemandas, id: string, itens: string[]) =>
  mudaDfd(e, id, (d) => (d.registrado ? d : { ...d, itens: unicos([...d.itens, ...itens]) }));

export const desfazerDfd = (e: EstadoDemandas, id: string): EstadoDemandas => ({ ...e, dfds: e.dfds.filter((d) => d.id !== id || d.registrado) });

export function registrarDfd(e: EstadoDemandas, id: string): { estado: EstadoDemandas; erro?: string } {
  const d = e.dfds.find((x) => x.id === id);
  const numero = d?.numero.trim() ?? '';
  if (!/^\d+\/\d{4}$/.test(numero)) return { estado: e, erro: 'Informe o nº do DFD que o PGC gerou, no formato 147/2027.' };
  if (e.dfds.some((x) => x.id !== id && x.numero.trim() === numero)) return { estado: e, erro: `O DFD ${numero} já está registrado.` };
  return { estado: mudaDfd(e, id, (x) => ({ ...x, numero, registrado: true, reaberto: false })) };
}

/** Por que o DFD não pode ser reaberto; vazio = pode (decisão 19). */
export function impedimentoDaReabertura(e: EstadoDemandas, d: Dfd): string {
  if (e.pcaPublicado) return 'O PCA foi publicado: mudanças agora só como alteração do PCA.';
  if (d.itens.some((i) => contratacaoDoItem(e, i))) return 'A CGLIC já incluiu itens deste DFD numa contratação.';
  return '';
}

export const reabrirDfd = (e: EstadoDemandas, id: string) =>
  mudaDfd(e, id, (d) => (d.registrado && !impedimentoDaReabertura(e, d) ? { ...d, registrado: false, reaberto: true, carga: undefined } : d));

export interface LinhaDoPacote { codigo: string; tipo: ItemDemanda['tipo']; descricao: string; quantidade: number; total: number; media: number; menor: number; maior: number; origens: string[]; numero: string; porFinalidade: [string, number][] }

/** Pacote para o PGC: itens iguais somados por código, com numeração própria para material e para serviço (decisão 18). */
export function pacoteDoDfd(e: EstadoDemandas, d: Dfd): LinhaDoPacote[] {
  const mapa = new Map<string, LinhaDoPacote>();
  for (const id of d.itens) {
    const achado = acharItem(e, id);
    if (!achado) continue;
    const { item, demanda } = achado;
    const chave = `${item.tipo}|${item.codigo}`;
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
    linhas.filter((l) => l.tipo === tipo).map((l, i) => ({ ...l, media: l.quantidade ? l.total / l.quantidade : 0, numero: d.numeros[`${tipo}|${l.codigo}`] ?? String(i + 1) }))
  );
}

export const justificativaPadrao = (e: EstadoDemandas, d: Dfd) =>
  e.demandas.filter((x) => x.itens.some((i) => d.itens.includes(i.id))).map((x) => `Demanda ${x.num}: ${x.justificativa || '(sem justificativa)'}`).join('\n');

export type SituacaoDfd = 'A lançar' | 'Reaberto' | 'Lançado no PGC' | 'Confirmado pela carga' | 'Diferente na carga';

export function situacaoDoDfd(e: EstadoDemandas, d: Dfd): SituacaoDfd {
  if (!d.registrado) return d.reaberto ? 'Reaberto' : 'A lançar';
  if (!d.carga) return 'Lançado no PGC';
  return pacoteDoDfd(e, d).every((l) => d.carga?.[l.codigo] === l.quantidade) ? 'Confirmado pela carga' : 'Diferente na carga';
}

// Consolidação -------------------------------------------------------------------------------------------------------

export interface ItemAConsolidar { id: string; dir: string; dfd: string; item: ItemDemanda; doPgc: boolean; aviso: string }

/** Tudo que está em DFD lançado: o que veio das demandas e o que chegou direto pela carga do CSV. */
export function itensLancados(e: EstadoDemandas): ItemAConsolidar[] {
  const dasDemandas = e.dfds.filter((d) => d.registrado).flatMap((d) => {
    const pacote = pacoteDoDfd(e, d);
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

// Finalidades e instituições -----------------------------------------------------------------------------------------

export const EM_AVALIACAO = 'Código em avaliação';

/** Qualquer mudança nos itens devolve a finalidade para "a revisar". */
export const mudarGrupo = (e: EstadoDemandas, id: string, muda: (g: GrupoDeFinalidade) => Partial<GrupoDeFinalidade>): EstadoDemandas => ({
  ...e, grupos: troca(e.grupos, (g) => g.id === id, (g) => ({ ...g, ok: false, ...muda(g) }))
});

export const mudarItemDoGrupo = (e: EstadoDemandas, grupo: string, item: string, muda: (i: ItemNaFinalidade) => Partial<ItemNaFinalidade>) =>
  mudarGrupo(e, grupo, (g) => ({ itens: troca(g.itens, (i) => i.id === item, (i) => ({ ...i, ...muda(i) })) }));

export function erroDoNomeDoGrupo(e: EstadoDemandas, nome: string, id = ''): string {
  if (!nome.trim()) return 'Escreva o nome da finalidade.';
  return e.grupos.some((g) => g.id !== id && semAcento(g.nome) === semAcento(nome)) ? 'Já existe uma finalidade com esse nome.' : '';
}

/** Leva itens (chave "grupo|item") para outra finalidade: movendo, ou incluindo também (um código pode servir a duas). */
export function levarItens(e: EstadoDemandas, chaves: string[], destino: string, mover: boolean): EstadoDemandas {
  const pega = new Map<string, ItemNaFinalidade>();
  for (const g of e.grupos) for (const i of g.itens) if (chaves.includes(`${g.id}|${i.id}`) && !pega.has(i.id)) pega.set(i.id, i);
  return {
    ...e,
    grupos: e.grupos.map((g) => {
      if (g.id === destino) {
        const novos = [...pega.values()].filter((i) => !g.itens.some((x) => x.id === i.id));
        return novos.length ? { ...g, ok: false, itens: [...g.itens, ...novos] } : g;
      }
      const resto = mover ? g.itens.filter((i) => !chaves.includes(`${g.id}|${i.id}`)) : g.itens;
      return resto.length === g.itens.length ? g : { ...g, ok: false, itens: resto };
    })
  };
}

// Busca do item ------------------------------------------------------------------------------------------------------

const ORDEM_TIPO = { orient: 0, semOrient: 1, semCodigo: 2 } as const;

/** Busca por palavra comum: "caminhonete" acha Veículo Pick-up. */
export function buscarNoCatalogo(texto: string) {
  const q = semAcento(texto);
  if (q.length < 2) return [];
  return CATALOGO_DEMANDAS.filter((p) => [...p.chaves, semAcento(p.nome)].some((k) => k.includes(q) || (k.length > 2 && q.includes(k))))
    .sort((a, b) => ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo]);
}
