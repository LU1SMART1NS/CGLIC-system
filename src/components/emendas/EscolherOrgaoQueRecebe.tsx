import React, { useMemo } from 'react';
import { AppButton } from '../../design-system/components/AppButton';
import { CampoComPesquisa, type OpcaoDePesquisa } from '../../design-system/components/CampoComPesquisa';
import { localDoBeneficiario, nomeESigla, rotuloBeneficiario, type BeneficiarioEmenda } from '../../services/emendasService';
import { casaBusca, daUfDoParlamentar, textoDeBuscaDoBeneficiario } from '../../utils/emendasBeneficiarios';

const opcaoDoOrgao = (b: BeneficiarioEmenda, grupo?: string): OpcaoDePesquisa => ({ id: b.id, titulo: nomeESigla(b), detalhe: localDoBeneficiario(b), grupo });

/** Órgãos ativos que casam com o texto: os que já estão no pedido primeiro, depois os outros, por nome. */
export function pesquisarOrgaos(
  lista: BeneficiarioEmenda[],
  texto: string,
  { doPedido, uf, menos }: { doPedido: Set<string>; uf: string | null; menos?: string | null }
): OpcaoDePesquisa[] {
  const achados = lista
    .filter((b) => b.ativo && b.id !== menos && daUfDoParlamentar(b, uf) && casaBusca(textoDeBuscaDoBeneficiario(b), texto))
    .sort((a, b) => rotuloBeneficiario(a).localeCompare(rotuloBeneficiario(b), 'pt-BR'));
  const ja = achados.filter((b) => doPedido.has(b.id));
  const outros = achados.filter((b) => !doPedido.has(b.id));
  const nomeDosOutros = uf ? `${ja.length ? 'Outros órgãos' : 'Órgãos'} de ${uf}` : ja.length ? 'Outros órgãos' : undefined;
  return [...ja.map((b) => opcaoDoOrgao(b, 'Já neste pedido')), ...outros.map((b) => opcaoDoOrgao(b, nomeDosOutros))];
}

/** Escolha do órgão que recebe o item, com pesquisa por nome, sigla ou cidade e a UF do parlamentar como filtro. */
export const EscolherOrgaoQueRecebe: React.FC<{
  label: string;
  valor: string | null;
  lista: BeneficiarioEmenda[];
  /** Órgãos que já estão no pedido. */
  doPedido: Set<string>;
  ufDoAutor: string | null;
  todasUfs: boolean;
  onTodasUfs: (v: boolean) => void;
  onEscolher: (id: string) => void;
  /** Órgão que não pode ser escolhido (o atual, na troca). */
  menos?: string | null;
  disabled?: boolean;
  testId?: string;
}> = ({ label, valor, lista, doPedido, ufDoAutor, todasUfs, onTodasUfs, onEscolher, menos, disabled, testId }) => {
  const atual = useMemo(() => (valor ? lista.find((b) => b.id === valor) : undefined), [lista, valor]);
  const uf = todasUfs ? null : ufDoAutor;
  return (
    <CampoComPesquisa
      label={label}
      escolhida={atual ? opcaoDoOrgao(atual) : null}
      pesquisar={(texto) => pesquisarOrgaos(lista, texto, { doPedido, uf, menos })}
      onEscolher={onEscolher}
      placeholderDaPesquisa="Buscar órgão, sigla ou cidade"
      semResultado={uf ? `Nenhum órgão de ${uf} encontrado.` : 'Nenhum órgão encontrado.'}
      disabled={disabled}
      testId={testId}
      rodape={
        ufDoAutor && (
          <>
            <span>{uf ? `Só órgãos de ${uf}, a UF do parlamentar.` : 'Órgãos de todas as UFs.'}</span>
            <AppButton type="button" variant="link" size="xs" onClick={() => onTodasUfs(!todasUfs)}>
              {uf ? 'Mostrar todas as UFs' : `Só ${ufDoAutor}`}
            </AppButton>
          </>
        )
      }
    />
  );
};
