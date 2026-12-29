import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { listarMeusVinculos, type MeuVinculo } from '../services/demandasVinculosService';
import { VINCULOS_QUERY_KEY } from './useDemandasVinculos';

/** O Requisitante pode ter qualquer perfil: quem não vê Demandas pelo perfil passa a ver pelo vínculo. */
export function useSouPontoFocal(): boolean {
  const { role } = useAuth();
  const { data } = useQuery<MeuVinculo[], Error>({
    queryKey: [...VINCULOS_QUERY_KEY, 'meus'],
    queryFn: listarMeusVinculos,
    staleTime: 5 * 60 * 1000,
    enabled: role !== null && !['admin', 'gestor_pca', 'demandante'].includes(role)
  });
  return Boolean(data?.some((v) => v.papel !== 'COORDENACAO'));
}
