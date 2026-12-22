import React from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { AnchoredPanel } from './AnchoredPanel';

export interface OpcaoDePesquisa {
  id: string;
  titulo: string;
  detalhe?: string | null;
  /** À direita da linha, alinhado entre as opções (preço e saldo). */
  valor?: string;
  valorDetalhe?: string;
  /** Título do grupo; as opções do mesmo grupo vêm juntas. */
  grupo?: string;
}

interface Props {
  label?: string;
  /** Opção escolhida, mostrada no campo fechado (mesmo que a pesquisa não a traga). */
  escolhida: OpcaoDePesquisa | null;
  /** Opções para o texto digitado, já na ordem de mostrar; texto vazio traz todas. */
  pesquisar: (texto: string) => OpcaoDePesquisa[];
  onEscolher: (id: string) => void;
  placeholderDaPesquisa: string;
  semResultado?: string;
  /** Embaixo da lista (ex.: mostrar todas as UFs). */
  rodape?: React.ReactNode;
  disabled?: boolean;
  testId?: string;
}

/** Acima disso a lista pede para refinar, em vez de desenhar centenas de linhas. */
export const MAXIMO_DE_OPCOES = 200;
const LARGURA_MINIMA = 340;

/**
 * Campo de escolha com pesquisa, para listas longas no lugar do <select>. Abre um painel com o campo de busca e a lista;
 * setas andam, Enter escolhe a opção marcada (a primeira, ao digitar) e Esc fecha só o painel. No celular, abre embaixo.
 */
export const CampoComPesquisa: React.FC<Props> = ({
  label,
  escolhida,
  pesquisar,
  onEscolher,
  placeholderDaPesquisa,
  semResultado = 'Nada encontrado.',
  rodape,
  disabled,
  testId = 'campo-pesquisa'
}) => {
  const id = React.useId();
  const botaoRef = React.useRef<HTMLButtonElement>(null);
  const listaRef = React.useRef<HTMLDivElement>(null);
  const [ancora, setAncora] = React.useState<DOMRect | null>(null);
  const [texto, setTexto] = React.useState('');
  const [ativa, setAtiva] = React.useState(0);
  const aberto = ancora !== null;

  const achadas = aberto ? pesquisar(texto) : [];
  const opcoes = achadas.slice(0, MAXIMO_DE_OPCOES);
  const marcada = Math.min(ativa, opcoes.length - 1);

  const abrir = () => {
    setTexto('');
    setAtiva(0);
    setAncora(botaoRef.current?.getBoundingClientRect() ?? null);
  };
  const fechar = () => setAncora(null);
  const escolher = (o: OpcaoDePesquisa) => {
    onEscolher(o.id);
    fechar();
    botaoRef.current?.focus();
  };
  const andar = (para: number) => {
    const n = Math.max(0, Math.min(para, opcoes.length - 1));
    setAtiva(n);
    listaRef.current?.querySelectorAll('[role="option"]')[n]?.scrollIntoView({ block: 'nearest' });
  };

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      andar(marcada + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      andar(marcada - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (opcoes[marcada]) escolher(opcoes[marcada]);
    } else if (e.key === 'Escape') {
      // Só o painel fecha: a janela que contém o campo continua aberta.
      e.stopPropagation();
      fechar();
      botaoRef.current?.focus();
    } else if (e.key === 'Tab' && !rodape) {
      fechar();
      botaoRef.current?.focus();
    }
  };

  return (
    <div className="ds-field">
      {label && (
        <label id={`${id}-rotulo`} htmlFor={id} className="ds-field__label">
          {label}
        </label>
      )}
      <button
        ref={botaoRef}
        type="button"
        id={id}
        className="ds-field__control ds-pesquisa__botao"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-labelledby={label ? `${id}-rotulo ${id}-valor` : undefined}
        disabled={disabled}
        // O clique fora do painel já o fecha no mousedown; sem isto, o mesmo clique o abriria de novo.
        onMouseDown={(e) => {
          if (aberto) e.stopPropagation();
        }}
        onClick={() => (aberto ? fechar() : abrir())}
        data-testid={testId}
      >
        <span id={`${id}-valor`} className="ds-pesquisa__escolhida">
          {escolhida ? (
            <>
              <span>{escolhida.titulo}</span>
              {escolhida.detalhe && <small>{escolhida.detalhe}</small>}
            </>
          ) : (
            <span className="ds-pesquisa__vazio">Escolha…</span>
          )}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {ancora && (
        <AnchoredPanel anchorRect={ancora} onClose={fechar} ariaLabel={label ?? placeholderDaPesquisa} width={Math.max(ancora.width, LARGURA_MINIMA)} testId={`${testId}-painel`} style={{ padding: '0.5rem', gap: '0.4rem' }}>
          <div className="ds-pesquisa__busca" onKeyDown={teclas}>
            <Search size={16} aria-hidden="true" />
            <input
              autoFocus
              type="text"
              role="combobox"
              autoComplete="off"
              className="ds-field__control"
              placeholder={placeholderDaPesquisa}
              aria-label={placeholderDaPesquisa}
              aria-expanded
              aria-controls={`${id}-lista`}
              aria-autocomplete="list"
              aria-activedescendant={opcoes[marcada] ? `${id}-op-${marcada}` : undefined}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setAtiva(0);
                if (listaRef.current) listaRef.current.scrollTop = 0;
              }}
              data-testid={`${testId}-busca`}
            />
          </div>
          <div ref={listaRef} id={`${id}-lista`} role="listbox" aria-label={label ?? placeholderDaPesquisa} className="ds-pesquisa__lista">
            {opcoes.map((o, i) => (
              <React.Fragment key={o.id}>
                {o.grupo && o.grupo !== opcoes[i - 1]?.grupo && (
                  <div role="presentation" className="ds-pesquisa__grupo">
                    {o.grupo}
                  </div>
                )}
                <div
                  id={`${id}-op-${i}`}
                  role="option"
                  aria-selected={o.id === escolhida?.id}
                  className={`ds-pesquisa__opcao${i === marcada ? ' ds-pesquisa__opcao--marcada' : ''}`}
                  onClick={() => escolher(o)}
                  data-testid={`${testId}-opcao-${o.id}`}
                >
                  <span className="ds-pesquisa__texto">
                    <b>{o.titulo}</b>
                    {o.detalhe && <small>{o.detalhe}</small>}
                  </span>
                  {o.valor && (
                    <span className="ds-pesquisa__valor">
                      <b>{o.valor}</b>
                      {o.valorDetalhe && <small>{o.valorDetalhe}</small>}
                    </span>
                  )}
                </div>
              </React.Fragment>
            ))}
            {opcoes.length === 0 && <div className="ds-pesquisa__nada">{semResultado}</div>}
          </div>
          {achadas.length > opcoes.length && (
            <small className="ds-pesquisa__nada">
              Mostrando {opcoes.length} de {achadas.length}. Escreva mais para achar os outros.
            </small>
          )}
          {rodape && (
            <div
              className="ds-pesquisa__rodape"
              onKeyDown={(e) => {
                if (e.key === 'Escape') teclas(e);
              }}
            >
              {rodape}
            </div>
          )}
        </AnchoredPanel>
      )}
    </div>
  );
};
