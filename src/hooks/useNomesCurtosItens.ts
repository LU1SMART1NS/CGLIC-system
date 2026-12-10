import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchNomesCurtosPorFonte, juntarNomesCurtos } from '../services/nomeCurtoItemService';

const VAZIO = new Map<string, string>();

/** Rótulo do nome curto na faixa "não carregou" (sem ele, os itens mostram só a descrição). */
export const ROTULO_NOMES_CURTOS = 'nome curto dos itens';

/**
 * Nome curto por item (chave "{numeroAta}-{uasg}-{00001}"), com a consulta para a faixa "não carregou".
 * `nomes` junta as duas fontes (CAEP primeiro, senão o PDF da ata); `nomesCaep` é só o que a CAEP cadastrou em Emendas › Itens.
 */
export function useNomesCurtosItensLeitura() {
  const consulta = useQuery({ queryKey: ['itens-nomes-curtos'], queryFn: fetchNomesCurtosPorFonte, staleTime: 10 * 60 * 1000 });
  const nomes = useMemo(() => (consulta.data ? juntarNomesCurtos(consulta.data) : VAZIO), [consulta.data]);
  return { nomes, nomesCaep: consulta.data?.caep ?? VAZIO, consulta };
}
