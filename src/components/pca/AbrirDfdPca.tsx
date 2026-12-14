import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AppInput } from '../../design-system';
import { ActionButton } from '../../design-system/components/ActionButton';
import { usePcaDfdsDaUasg } from '../../hooks/usePca';
import { useNavigateWithOrigin } from '../../hooks/useDetailOrigin';
import { numeroComAno } from '../../utils/pcaCsv';
import { rotaDoDfd } from './pcaTriagem';

/**
 * Abrir um DFD pelo número (substitui a antiga Consulta DFD, 14/12/2026): procura o DFD em todos os PCAs carregados da
 * UASG (o DFD 102/2026 está no PCA 2027) e abre o DFD 360 no PCA mais novo que o tem. O DFD 360 mostra em que
 * contratação entrou cada item. `inicial` (o ?dfd= dos links antigos da Consulta DFD) abre sozinho quando os DFDs chegam.
 */
export const AbrirDfdPca: React.FC<{ uasg: string; inicial?: string | null }> = ({ uasg, inicial }) => {
  const navigate = useNavigateWithOrigin();
  const navigateCru = useNavigate();
  const { pathname, search } = useLocation();
  const dfdsQ = usePcaDfdsDaUasg(uasg);
  const [digitado, setDigitado] = useState(inicial ?? '');
  const [erro, setErro] = useState<string | undefined>();
  const abriuInicial = useRef(false);

  const abrir = (texto: string, doLink = false) => {
    const n = numeroComAno(texto);
    if (!n) {
      setErro('Informe número e ano, como 121/2026.');
      return;
    }
    const anos = (dfdsQ.data ?? []).filter((d) => d.numeroDfd === n).map((d) => d.anoPca);
    if (!anos.length) {
      setErro(`O DFD ${n} não está em nenhum PCA carregado da UASG ${uasg}.`);
      return;
    }
    setErro(undefined);
    const rota = rotaDoDfd(uasg, n, Math.max(...anos));
    if (!doLink) {
      navigate(rota);
      return;
    }
    // Link antigo: troca o endereço (o Voltar do DFD 360 leva à lista, sem abrir o DFD de novo).
    const p = new URLSearchParams(search);
    p.delete('dfd');
    const lista = `${pathname}${p.toString() ? `?${p}` : ''}`;
    navigateCru(lista, { replace: true });
    navigateCru(rota, { state: { origin: { path: lista } } });
  };

  useEffect(() => {
    if (!inicial || abriuInicial.current || !dfdsQ.data) return;
    abriuInicial.current = true;
    abrir(inicial, true);
  }, [inicial, dfdsQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); abrir(digitado); }}
      style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}
      data-testid="pca-abrir-dfd"
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <AppInput label="Abrir DFD (número/ano)" placeholder="121/2026" value={digitado} error={erro} inputMode="numeric"
          onChange={(e) => { setDigitado(e.target.value); setErro(undefined); }} data-testid="pca-abrir-dfd-numero" />
      </div>
      <ActionButton action="abrir" type="submit" disabled={dfdsQ.isLoading} data-testid="pca-abrir-dfd-botao" />
    </form>
  );
};

/** /pca/consulta (antiga Consulta DFD) leva aos DFDs, com o DFD e a UASG do link, que abre sozinho. */
export const RedirecionarConsultaDfd: React.FC = () => {
  const { search } = useLocation();
  const antigos = new URLSearchParams(search);
  const novos = new URLSearchParams();
  for (const k of ['uasg', 'dfd']) if (antigos.get(k)) novos.set(k, antigos.get(k) as string);
  const q = novos.toString();
  return <Navigate to={`/pca/dfds${q ? `?${q}` : ''}`} replace />;
};
