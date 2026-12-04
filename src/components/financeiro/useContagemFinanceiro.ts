import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePagamentosCarteira } from '../../hooks/useFinanceiroCarteira';
import { naoCarregou } from '../fonte/useLeiturasComFalha';
import { resumirPrecisaDeAcao } from '../../services/financeiroCarteiraService';
import { useContratosDoFinanceiro } from './useContratosDoFinanceiro';
import { ETAPA_DO_MENU, useEtapaDoMenu } from '../layout/useTelaCarregada';

/**
 * Número no ícone do Financeiro: o segmento "Precisa de ação" de Pagamentos (ciclos com a CGLIC e faturas com erro no
 * SIAFI), urgente quando há erro no SIAFI ou prazo da CGLIC vencido. Coordenador vê todos; gestor, os próprios
 * contratos. As faturas, os ciclos e as ligações só são lidos depois que a tela aberta enche (useTelaCarregada): são as
 * consultas mais pesadas do menu e disputavam a fila do banco com o Início. Sem a conferência do Tesouro: o "Precisa
 * de ação" não depende dela, e ela era lida em toda tela só para o menu (04/12/2026).
 */
export function useContagemFinanceiro(): { total: number; urgente: boolean } | null {
  const { role } = useAuth();
  const telaCarregada = useEtapaDoMenu(ETAPA_DO_MENU.financeiro);
  const ativo = role === 'admin' || role === 'gestor';
  const { rows, isLoading, leituras } = usePagamentosCarteira({ enabled: ativo && telaCarregada, semTesouro: true });
  // Os contratos (recorte do gestor) também esperam a tela encher: eram a carteira inteira lida ao abrir qualquer tela.
  const { escopo, isLoading: carregandoEscopo, contratosNaoCarregaram } = useContratosDoFinanceiro({ enabled: ativo && telaCarregada });
  // Uma leitura que falhou sem leitura anterior deixaria o número abaixo do real: o menu fica sem número. Os contratos
  // só importam para o recorte do gestor.
  const algumaNaoCarregou = (leituras ?? []).some((l) => naoCarregou(l.query)) || (role === 'gestor' && Boolean(contratosNaoCarregaram));
  return useMemo(() => {
    if (!ativo || !telaCarregada || isLoading || (role === 'gestor' && carregandoEscopo) || algumaNaoCarregou) return null;
    return resumirPrecisaDeAcao(escopo ? rows.filter((r) => escopo.has(r.contractKey)) : rows);
  }, [ativo, telaCarregada, role, rows, isLoading, escopo, carregandoEscopo, algumaNaoCarregou]);
}
