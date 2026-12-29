import React, { useState } from 'react';
import { ActionButton, AppDateInput, AppInput, AppSelect, AppTextarea, Modal, NoticeBar } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { alterarItem } from '../../../services/demandasColetaService';
import type { ItemDemanda, Prioridade } from './demandasEstado';
import { gradeDeCampos, pilha, texto } from './demandasEstilos';

/** Quantidade, valor, prazo e prioridade do item já cadastrado. Área, finalidade e código mudam removendo o item e incluindo de novo. */
export const AjustarItemModal: React.FC<{ item: ItemDemanda; onClose: () => void }> = ({ item, onClose }) => {
  const gravar = useAcaoDaColeta(alterarItem);
  const [quantidade, setQuantidade] = useState(String(item.quantidade));
  const [valor, setValor] = useState(item.valorUnitario ? String(item.valorUnitario) : '');
  const [mes, setMes] = useState(item.mes);
  const [prioridade, setPrioridade] = useState<Prioridade>(item.prioridade);
  const [motivo, setMotivo] = useState(item.motivoPrioridade ?? '');
  const [erro, setErro] = useState('');

  const salvar = () => {
    const qtd = Number(quantidade);
    const falha = !Number.isInteger(qtd) || qtd < 1 ? 'Informe a quantidade (número inteiro).'
      : Number(valor) < 0 ? 'O valor não pode ser negativo.'
        : !mes ? 'Informe até quando precisa.'
          : prioridade === 'Alta' && !motivo.trim() ? 'Explique por que a prioridade é alta.' : '';
    if (falha) { setErro(falha); return; }
    gravar.mutate({ id: item.id, dados: { quantidade: qtd, valorUnitario: Number(valor) || 0, mes, prioridade, motivoPrioridade: motivo } }, { onSuccess: onClose, onError: (e) => setErro(e.message) });
  };
  return (
    <Modal isOpen onClose={onClose} size="lg" title="Editar item" subtitle={item.pdm} testId="demandas-ajustar-item"
      footer={<><ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" disabled={gravar.isPending} onClick={salvar} data-testid="demandas-ajustar-salvar" /></>}>
      <div style={pilha}>
        <div style={gradeDeCampos}>
          <AppInput label="Quantidade" type="number" min={1} step={1} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
          <AppInput label="Valor unitário, com complementos (R$)" type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} hint="Obrigatório para enviar a demanda." />
          <AppDateInput label="Precisa até" mes value={mes} onValueChange={setMes} />
          <AppSelect label="Prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
            {(['Baixa', 'Média', 'Alta'] as const).map((p) => <option key={p} value={p}>{p}</option>)}
          </AppSelect>
        </div>
        {prioridade === 'Alta' && <AppTextarea label="Por que a prioridade é alta?" rows={2} maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
        <p style={texto}>Para mudar a área, a finalidade ou o código, remova o item e inclua de novo.</p>
        {erro && <NoticeBar tone="danger">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
