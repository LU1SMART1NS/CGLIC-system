import React, { useState } from 'react';
import { ActionButton, Modal, NoticeBar, useToast } from '../../design-system';
import { CampoComPesquisa } from '../../design-system/components/CampoComPesquisa';
import { useAcaoDaColeta, useBeneficiariosPedidos } from '../../hooks/useDemandasColeta';
import { ligarBeneficiario, type BeneficiarioPedido } from '../../services/demandasColetaService';
import { localDoBeneficiario, nomeESigla, rotuloBeneficiario, type BeneficiarioEmenda } from '../../services/emendasService';
import { casaBusca, textoDeBuscaDoBeneficiario } from '../../utils/emendasBeneficiarios';
import { carteiraDetalhe } from '../carteira/carteiraStyles';

const opcao = (b: BeneficiarioEmenda) => ({ id: b.id, titulo: nomeESigla(b), detalhe: localDoBeneficiario(b) });

/** Beneficiários que as unidades escreveram na coleta de demandas e não estão no cadastro (migration 371): a equipe de Emendas os liga. */
export const BeneficiariosPedidosNaColeta: React.FC<{ podeGerir: boolean; lista: BeneficiarioEmenda[] }> = ({ podeGerir, lista }) => {
  const { data = [] } = useBeneficiariosPedidos(podeGerir);
  const [aberto, setAberto] = useState(false);
  if (!podeGerir || (!data.length && !aberto)) return null;
  return (
    <>
      <NoticeBar tone="info" testId="emendas-beneficiarios-pedidos">
        {data.length === 1 ? 'A coleta de demandas do PCA pede 1 beneficiário que não está no cadastro.' : `A coleta de demandas do PCA pede ${data.length} beneficiários que não estão no cadastro.`}{' '}
        <ActionButton action="conferir" size="sm" onClick={() => setAberto(true)} data-testid="emendas-beneficiarios-pedidos-ver" />
      </NoticeBar>
      {aberto && (
        <Modal isOpen onClose={() => setAberto(false)} size="lg" title="Beneficiários pedidos na coleta" subtitle="Vincule cada um ao cadastro. Se ele ainda não existe, feche, use Novo beneficiário e volte aqui." testId="emendas-beneficiarios-pedidos-janela"
          footer={<ActionButton action="fechar" onClick={() => setAberto(false)} />}>
          {data.length ? data.map((p) => <Pedido key={p.linhas.join()} pedido={p} lista={lista} />) : <p style={{ margin: 0 }}>Todos foram vinculados ao cadastro.</p>}
        </Modal>
      )}
    </>
  );
};

const Pedido: React.FC<{ pedido: BeneficiarioPedido; lista: BeneficiarioEmenda[] }> = ({ pedido: p, lista }) => {
  const toast = useToast();
  const ligar = useAcaoDaColeta(ligarBeneficiario);
  const [id, setId] = useState('');
  const escolhido = lista.find((b) => b.id === id);
  return (
    <div style={{ display: 'grid', gap: '0.5rem', padding: '0.75rem 0', borderBottom: '1px solid #e2e8f0' }}>
      <div>
        <strong>{p.nome}</strong> · {[p.municipio, p.uf].filter(Boolean).join(' - ')}
        <div style={carteiraDetalhe}>{p.unidades.join(', ')} · {p.itens.join(', ')}</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 260px' }}>
          <CampoComPesquisa label="No cadastro é" escolhida={escolhido ? opcao(escolhido) : null} placeholderDaPesquisa="Buscar órgão, sigla ou cidade" onEscolher={setId} testId="emendas-beneficiario-pedido"
            pesquisar={(t) => lista.filter((b) => b.ativo && casaBusca(textoDeBuscaDoBeneficiario(b), t)).sort((a, b) => Number(b.entregaUf === p.uf) - Number(a.entregaUf === p.uf) || rotuloBeneficiario(a).localeCompare(rotuloBeneficiario(b), 'pt-BR')).map(opcao)} />
        </div>
        <ActionButton action="vincular" disabled={!escolhido || ligar.isPending} data-testid="emendas-beneficiario-pedido-ligar"
          onClick={() => ligar.mutate({ linhas: p.linhas, beneficiario: id }, { onSuccess: () => toast.success(`${p.nome} vinculado ao cadastro.`), onError: (e) => toast.error(e.message) })} />
      </div>
    </div>
  );
};
