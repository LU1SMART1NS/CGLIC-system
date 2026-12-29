import type { Coleta, DemandaDaColeta } from '../../../services/demandasColetaService';
import { dataBR } from '../../../utils/pcaDetector';

/** O banco confere de novo ao gravar (decisões 27 e 40): aqui só decide o que a tela oferece. A devolvida não depende do prazo. */
export const podeEditar = (d: Pick<DemandaDaColeta, 'situacao'>, coletaAberta: boolean) => d.situacao === 'Devolvida' || (d.situacao === 'Rascunho' && coletaAberta);

/** O período da coleta, em uma frase. */
export function textoDoPeriodo({ periodo, aberta, hoje }: Pick<Coleta, 'periodo' | 'aberta' | 'hoje'>): string {
  if (!periodo?.abre || !periodo.fecha) return 'A coleta está fechada: o período ainda não foi definido.';
  if (aberta) return `Coleta aberta até ${dataBR(periodo.fecha)}.`;
  return hoje < periodo.abre ? `A coleta abre em ${dataBR(periodo.abre)} e vai até ${dataBR(periodo.fecha)}.` : `A coleta terminou em ${dataBR(periodo.fecha)}.`;
}
