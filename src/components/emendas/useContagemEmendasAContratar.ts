import { useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useEmendasAContratar } from '../../hooks/useEmendas';
import { enviosParaContratar } from '../../utils/emendasCcga';
import { naoCarregou } from '../fonte/useLeiturasComFalha';
import { ETAPA_DO_MENU, useEtapaDoMenu } from '../layout/useTelaCarregada';

/**
 * Número do Início pelos pedidos de emenda a contratar (migration 248, D2): o gestor conta os das atas dele; o
 * coordenador, os das atas sem gestor. Mesma conta da gaveta "Emendas a contratar"; espera a tela aberta encher.
 */
export function useContagemEmendasAContratar(): number | null {
  const { role } = useAuth();
  const telaCarregada = useEtapaDoMenu(ETAPA_DO_MENU.emendas);
  const consulta = useEmendasAContratar({ enabled: telaCarregada });
  // Depende dos dados, não do objeto da consulta (novo a cada render): a conta só é refeita quando a lista muda.
  const dados = consulta.data;
  const falhou = naoCarregou(consulta);
  return useMemo(() => {
    if ((role !== 'admin' && role !== 'gestor') || !dados || falhou) return null;
    return enviosParaContratar(dados, { coordenador: role === 'admin' }).aContratar.length;
  }, [role, dados, falhou]);
}
