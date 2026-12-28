import React from 'react';
import { AppCard, Modal, SectionHeader, StatusBadge, ActionButton, type StatusBadgeVariant } from '../../../design-system';
import { fraco } from '../pcaTriagem';
import { numeroCompleto, quemPediu, type EstadoDemandas, type Pedido } from './demandasEstado';
import { gradeDeCampos, pilha, texto } from './demandasEstilos';

/** O estado da coleta e como mudá-lo; as cinco visões recebem o mesmo. */
export interface VisaoProps {
  estado: EstadoDemandas;
  mudar: (novo: EstadoDemandas) => void;
}

const COR: Record<string, StatusBadgeVariant> = {
  Rascunho: 'neutral', 'Com o ponto focal': 'info', 'Devolvida para ajuste': 'warning', Aceita: 'success', 'Lançada no DFD': 'purple', 'Em contratação': 'success',
  'A lançar': 'neutral', Reaberto: 'warning', 'Lançado no PGC': 'purple', 'Confirmado pela carga': 'success', 'Diferente na carga': 'warning',
  'A registrar': 'neutral', 'Registrada no PGC': 'info', 'Confirmada pela carga': 'success',
  Pendente: 'info', Aprovado: 'success', Recusado: 'danger', Cancelado: 'neutral',
  Indicado: 'success', Alternativa: 'info', Atenção: 'warning', 'Código em avaliação': 'neutral'
};
export const SituacaoBadge: React.FC<{ situacao: string }> = ({ situacao }) => <StatusBadge label={situacao} variant={COR[situacao] ?? 'neutral'} size="sm" />;

export const Detalhe: React.FC<{ children: React.ReactNode }> = ({ children }) => <div style={{ ...fraco, marginTop: '0.15rem', fontWeight: 400 }}>{children}</div>;

export const Bloco: React.FC<{ titulo: string; subtitulo?: string; acoes?: React.ReactNode; children: React.ReactNode; testId?: string }> = ({ titulo, subtitulo, acoes, children, testId }) => (
  <AppCard data-testid={testId}>
    <SectionHeader title={titulo} subtitle={subtitulo} actions={acoes} />
    {children && <div style={{ ...pilha, gap: '0.75rem' }}>{children}</div>}
  </AppCard>
);

/** Pares rótulo e valor, em colunas. */
export const Dados: React.FC<{ pares: [string, React.ReactNode][] }> = ({ pares }) => (
  <dl style={{ ...gradeDeCampos, margin: 0 }}>
    {pares.map(([rotulo, valor]) => (
      <div key={rotulo}>
        <dt style={{ ...fraco, fontWeight: 700 }}>{rotulo}</dt>
        <dd style={{ margin: '0.15rem 0 0', fontSize: '0.85rem', overflowWrap: 'anywhere' }}>{valor}</dd>
      </div>
    ))}
  </dl>
);

export const Historico: React.FC<{ eventos: string[] }> = ({ eventos }) => (
  <ol style={{ ...texto, paddingLeft: '1.2rem' }}>{eventos.map((h, i) => <li key={`${i}-${h}`}>{h}</li>)}</ol>
);

/** Conteúdo do pedido à CGLIC, igual para quem pediu e para quem decide; a decisão entra em `children` e no rodapé. */
export const PedidoModal: React.FC<{ pedido: Pedido; onClose: () => void; rodape?: React.ReactNode; children?: React.ReactNode }> = ({ pedido: p, onClose, rodape, children }) => (
  <Modal isOpen onClose={onClose} size="lg" title={`Pedido ${p.num}`} subtitle={`${p.tipo} · ${p.item}`} testId="demandas-pedido-janela" footer={rodape ?? <ActionButton action="fechar" onClick={onClose} />}>
    <div style={pilha}>
      <div><SituacaoBadge situacao={p.situacao} /></div>
      <Dados pares={[
        ['Quem pediu', quemPediu(p)],
        ['Demanda de origem', p.demanda ? numeroCompleto(p.demanda) : 'Sem demanda: feito na busca do item'],
        ['Item no catálogo', p.catalogo],
        ['O que pede', p.pedido],
        ['Para que usaria', p.uso],
        ...p.campos
      ]} />
      {p.situacao === 'Pendente' && !children && <p style={texto}>A CGLIC ainda não respondeu.</p>}
      {p.situacao === 'Cancelado' && <p style={texto}>A Coordenação removeu o item da demanda antes da resposta.</p>}
      {p.resposta && <p style={texto}><strong>Resposta da CGLIC:</strong> {p.resposta}</p>}
      {children}
    </div>
  </Modal>
);
