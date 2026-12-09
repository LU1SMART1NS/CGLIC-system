import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useEntregasFiscalizacao } from '../../hooks/useFiscalizacao';
import { naoCarregou } from '../fonte/useLeiturasComFalha';
import { ETAPA_DO_MENU, useEtapaDoMenu } from '../layout/useTelaCarregada';

/**
 * Número do Início do fiscal (13/11/2026): itens com as informações da CAEP recebidas e a Ordem de Fornecimento a
 * emitir. É o envio à SFC, como o envio à CCGA conta no Início do gestor da ata. Só o gestor de fiscalização, nos
 * contratos dele (o coordenador vê o cartão no Painel da Fiscalização).
 */
export function useContagemOrdemAEmitir(): number | null {
  const { role, user } = useAuth();
  const telaCarregada = useEtapaDoMenu(ETAPA_DO_MENU.financeiro);
  // Só o fiscal lê (a lista é grande); espera a tela aberta encher, como as outras contagens do menu.
  const consulta = useEntregasFiscalizacao(null, { enabled: telaCarregada && role === 'gestor_fiscalizacao' });
  // Depende dos dados, não do objeto da consulta (novo a cada render): a conta só é refeita quando a lista muda.
  const es = consulta.data;
  const falhou = naoCarregou(consulta);
  const userId = user?.id ?? null;
  return useMemo(() => {
    if (role !== 'gestor_fiscalizacao' || !userId || !es || falhou) return null;
    return es.filter((e) => e.responsavel === 'SFC' && e.etapa === 'INFO_ENVIADA' && e.fiscalUserId === userId).length;
  }, [role, userId, es, falhou]);
}
