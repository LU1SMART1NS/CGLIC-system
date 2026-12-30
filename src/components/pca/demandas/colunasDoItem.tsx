import { AppButton, type Column } from '../../../design-system';
import { formatCurrency } from '../../../utils/format';
import { mesBR, valorDoItem, type ItemDemanda } from './demandasEstado';
import { Detalhe } from './demandasUi';

export const valorOuVazio = (v: number) => (v ? formatCurrency(v) : 'a informar');

/** Colunas do item da demanda, iguais para o Demandante e o Requisitante. */
export function colunasDoItem(onVerPedido?: (num: string) => void): Column<ItemDemanda>[] {
  return [
    { key: 'item', header: 'Item', priority: 'primary', render: (i) => <><strong>{i.pdm}</strong><Detalhe>{i.descricao}</Detalhe>{i.adaptacoes.length > 0 && <Detalhe>Com: {i.adaptacoes.join(', ')}</Detalhe>}</> },
    { key: 'uso', header: 'Área e finalidade', render: (i) => <>{i.area}<Detalhe>{i.finalidade}</Detalhe></> },
    { key: 'codigo', header: 'Código', render: (i) => <>{i.codigo || 'Sem código'}{i.pedido && <Detalhe>{onVerPedido ? <AppButton variant="link" size="xs" onClick={() => onVerPedido(i.pedido as string)}>Pedido {i.pedido}</AppButton> : `Pedido ${i.pedido}`}{i.pedidoSituacao && ` · ${i.pedidoSituacao}`}</Detalhe>}{i.aviso && <Detalhe>{i.aviso}</Detalhe>}{i.dfd && <Detalhe>{i.dfdNumero ? `DFD ${i.dfdNumero}` : 'Em um DFD ainda não lançado'}</Detalhe>}</> },
    { key: 'qtd', header: 'Quantidade', align: 'right', render: (i) => i.quantidade },
    { key: 'valor', header: 'Valor', align: 'right', render: (i) => <><span style={{ whiteSpace: 'nowrap' }}>{valorOuVazio(valorDoItem(i))}</span><Detalhe>até {mesBR(i.mes)} · {i.prioridade}</Detalhe>{i.motivoPrioridade && <Detalhe>{i.motivoPrioridade}</Detalhe>}</> }
  ];
}
