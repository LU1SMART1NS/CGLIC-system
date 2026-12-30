import React, { useMemo, useState } from 'react';
import { ActionButton, AppButton, AppDateInput, AppInput, AppSelect, AppTextarea, DataTable, Modal, NoticeBar, StatusBadge } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { useBuscaNoCatalogo, useCodigosDoPdm, useFinalidades } from '../../../hooks/useFinalidades';
import type { ResultadoDoCatalogo } from '../../../services/catalogoComprasService';
import { editarItem, incluirItem, pedirArea, type DemandaDaColeta } from '../../../services/demandasColetaService';
import { plural } from '../pcaTriagem';
import { valorOuVazio } from './colunasDoItem';
import { ANO_DO_PCA, finalidadeEscrita, semAcento, somaDosItens, type ItemDemanda, type NovoPedido, type Prioridade } from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Bloco, Dados, Detalhe, SituacaoBadge } from './demandasUi';
import { buscarOrientados, chaveDoCatalogo, codigosParaEscolher, itensOrientados, type CodigoParaEscolher } from './finalidades';
import { BeneficiariosDoItem } from './BeneficiariosDoItem';
import { erroDosBeneficiarios, type LinhaDeBeneficiario } from './beneficiarios';
import { AREA_ATUAL, areasDe, avisoDeNenhum, codigosVisiveis, finalidadesDe, inicioDaEdicao, ITEM_NOVO, OUTRA, trocouOItem, type Escolha } from './itemDaDemanda';

const emReais = (v: number) => (v > 0 ? String(Math.round(v * 100) / 100) : '');
const doCatalogo = (r: ResultadoDoCatalogo): Escolha => ({ tipo: r.tipo, nome: r.nome, codigoPdm: r.tipo === 'Material' ? Number(r.codigo) : null, codigo: r.tipo === 'Serviço' ? r.codigo : '', orientacoes: [] });
const noCatalogo = (e: Escolha) => (e.tipo === 'Serviço' ? `Serviço ${e.codigo}` : e.codigoPdm ? `Material · PDM ${e.codigoPdm}` : 'Material');
interface Props {
  demanda: DemandaDaColeta;
  /** O item a editar; sem ele, a janela inclui um novo. */
  item?: ItemDemanda;
  onClose: () => void;
}

/** A mesma janela para incluir e editar. Na edição, espera a tabela da CGLIC para abrir com tudo preenchido. */
export const ItemDaDemandaModal: React.FC<Props> = (props) => {
  const tabela = useFinalidades();
  if (props.item && tabela.isLoading) {
    return <Modal isOpen onClose={props.onClose} size="xl" title="Editar item" subtitle={props.item.pdm} testId="demandas-item-janela" footer={<ActionButton action="cancelar" onClick={props.onClose} />}><p style={texto}>Carregando o item…</p></Modal>;
  }
  return <Janela {...props} />;
};

/** Palavra comum → área → finalidade → código indicado → quantidade e valor. O que falta vira pedido à CGLIC. */
const Janela: React.FC<Props> = ({ demanda, item: original, onClose }) => {
  const tabela = useFinalidades();
  const [inicio] = useState(() => (original ? inicioDaEdicao(original, tabela.data) : ITEM_NOVO));
  const incluir = useAcaoDaColeta(incluirItem);
  const editar = useAcaoDaColeta(editarItem);
  const pedir = useAcaoDaColeta(pedirArea);
  const [busca, setBusca] = useState('');
  const [item, setItem] = useState<Escolha | 'livre' | null>(inicio.escolha);
  const [descricaoLivre, setDescricaoLivre] = useState(inicio.escolha === 'livre' ? original?.pdm ?? '' : '');
  const [area, setArea] = useState(inicio.area);
  const [finalidade, setFinalidade] = useState(inicio.finalidade);
  const [outra, setOutra] = useState(inicio.outra);
  const [escolhido, setEscolhido] = useState(inicio.codigo);
  /** Nenhum código indicado serve: a pessoa explica, e a CGLIC acha outro. */
  const [nenhumServe, setNenhumServe] = useState(inicio.nenhumServe);
  const [porque, setPorque] = useState(inicio.porque);
  const [verCodigos, setVerCodigos] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [adaptacoes, setAdaptacoes] = useState<string[]>(original?.adaptacoes ?? []);
  const [quantidade, setQuantidade] = useState(String(original?.quantidade ?? 1));
  const [valor, setValor] = useState(() => emReais((original?.valorUnitario ?? 0) - (original?.valorComplementos ?? 0)));
  const [complemento, setComplemento] = useState(() => emReais(original?.valorComplementos ?? 0));
  const [mes, setMes] = useState(original?.mes ?? `${ANO_DO_PCA}-06`);
  const [prioridade, setPrioridade] = useState<Prioridade>(original?.prioridade ?? 'Média');
  const [porqueAlta, setPorqueAlta] = useState(original?.motivoPrioridade ?? '');
  const [quemRecebe, setQuemRecebe] = useState<LinhaDeBeneficiario[]>(() => (original?.beneficiarios ?? []).map((b) => ({ ...b, quantidade: String(b.quantidade) })));
  const [pedindoArea, setPedindoArea] = useState<{ area: string; uso: string } | null>(null);
  const [pedidoFeito, setPedidoFeito] = useState('');
  const [erro, setErro] = useState('');

  const instituicoes = tabela.data?.instituicoes ?? [];
  const orientados = useMemo(() => (tabela.data ? itensOrientados(tabela.data) : []), [tabela.data]);
  const catalogo = useBuscaNoCatalogo(item ? '' : busca);
  const livre = item === 'livre';
  const cat = item && item !== 'livre' ? item : null;
  const pdm = useCodigosDoPdm(cat?.codigoPdm ?? null);
  const orientacoes = cat?.orientacoes ?? [];
  const orientado = orientacoes.length > 0;
  const servico = cat?.tipo === 'Serviço';
  /** O item existe no catálogo, mas sem nenhum código em uso. */
  const semCodigo = Boolean(cat && !servico && pdm.data && !pdm.data.codigos.length);
  const comArea = areasDe(orientacoes);
  const areas = orientado ? instituicoes.filter((i) => comArea.has(i.id)) : instituicoes;
  const semArea = orientado ? instituicoes.filter((i) => !comArea.has(i.id)) : [];
  const finalidades = finalidadesDe(orientacoes, area);
  const f = finalidades.find((x) => x.id === finalidade);
  const codigos = cat && !servico ? codigosParaEscolher(pdm.data?.nome || cat.nome, orientacoes, finalidade, area, pdm.data) : [];
  const visiveis = codigosVisiveis(codigos, Boolean(f));
  const indicados = visiveis.filter((c) => c.classe === 'Indicado');
  const semServir = nenhumServe && Boolean(f) && !semCodigo && !servico;
  const codigo = livre || semServir ? '' : servico ? cat.codigo : escolhido || (indicados.length === 1 ? indicados[0].codigo : '');
  const atual = codigos.find((c) => c.codigo === codigo);
  // O código gravado continua valendo mesmo se o catálogo não responder ou se ele não estiver entre os indicados.
  const gravado = original && codigo && codigo === original.codigo && (cat?.tipo ?? 'Material') === original.tipo ? original : undefined;
  const complementos = [...new Set([...(gravado?.adaptacoes ?? []), ...orientacoes.filter((o) => o.finalidade.id === finalidade && (!codigo || o.item.codigo === codigo)).flatMap((o) => o.adaptacoes)])];
  const listaAberta = !semServir && (verCodigos || (visiveis.length > 0 && !codigo));
  const q = semAcento(filtro);
  const filtrados = visiveis.filter((c) => !q || semAcento(`${c.codigo} ${c.descricao} ${c.observacao}`).includes(q));
  const unitario = (Number(valor) || 0) + (Number(complemento) || 0);
  const nomeDaArea = area === AREA_ATUAL ? original?.area ?? '' : instituicoes.find((i) => i.id === area)?.nome ?? '';
  const nome = livre ? descricaoLivre.trim() : cat?.nome ?? '';
  const escrita = outra.trim();
  const finalidadeGravada = f?.nome ?? (original && escrita === finalidadeEscrita(original.finalidade) ? original.finalidade : `Outra: ${escrita}`);
  const depois = { tipo: cat?.tipo ?? 'Material' as const, pdm: nome, codigo, area: nomeDaArea, finalidade: finalidadeGravada, aviso: semServir ? avisoDeNenhum(porque) : gravado?.aviso };
  /** Na inclusão, sempre. Na edição, só quando muda o que identifica o item: aí o pedido pendente dele é cancelado. */
  const troca = !original || !item || trocouOItem(original, depois);
  const doItem = unitario * (Number(quantidade) || 0);
  const doAnterior = demanda.itens.filter((i) => i.id !== original?.id && i.beneficiarios?.length).at(-1)?.beneficiarios ?? [];
  const dosOutros = somaDosItens(demanda.itens.filter((i) => i.id !== original?.id)).total;

  // Primeiro o que a CGLIC orientou; depois o resto do catálogo.
  const achados = buscarOrientados(orientados, busca);
  const doGoverno = catalogo.resultados.filter((r) => !achados.some((a) => a.chave === chaveDoCatalogo(r.tipo, r.codigo)));
  const resultados: Escolha[] = [...achados, ...doGoverno.map((r) => orientados.find((o) => o.chave === chaveDoCatalogo(r.tipo, r.codigo)) ?? doCatalogo(r)).sort((a, b) => Number(!a.orientacoes.length) - Number(!b.orientacoes.length))];

  const escolher = (novo: Escolha | 'livre') => {
    const os = novo === 'livre' ? [] : novo.orientacoes;
    // A área já escolhida continua, se servir para o item novo.
    const primeira = !os.length || areasDe(os).has(area) ? area : instituicoes.find((i) => areasDe(os).has(i.id))?.id ?? '';
    setItem(novo);
    setArea(primeira);
    setFinalidade(finalidadesDe(os, primeira)[0]?.id ?? OUTRA);
    setEscolhido(''); setPorque(''); setNenhumServe(false); setAdaptacoes([]); setErro(''); setPedindoArea(null); setPedidoFeito(''); setVerCodigos(false);
    setFiltro('');
    if (novo === 'livre' && !descricaoLivre) setDescricaoLivre(busca);
  };
  const trocarFinalidade = (id: string) => { setFinalidade(id); setEscolhido(''); setNenhumServe(false); setAdaptacoes([]); setErro(''); };

  const enviarPedidoDeArea = () => {
    if (!cat || !pedindoArea?.uso.trim()) { setErro('Escreva a justificativa: por que a área usaria o item.'); return; }
    const nome = semArea.find((a) => a.id === pedindoArea.area)?.nome ?? semArea[0].nome;
    setErro('');
    pedir.mutate({ demanda: demanda.id, pedido: { tipo: 'Área', item: cat.nome, catalogo: noCatalogo(cat), pedido: `Incluir a área ${nome}`, uso: pedindoArea.uso.trim(), campos: [['Área pedida', nome]] } }, {
      onSuccess: (num) => { setPedidoFeito(num); setPedindoArea(null); },
      onError: (e) => setErro(e.message)
    });
  };

  const salvar = () => {
    const qtd = Number(quantidade);
    const doQueE = !item ? 'Escolha o item.'
      : livre && !nome ? 'Descreva o item.'
        : !area ? 'Escolha a área.'
          : finalidade === OUTRA && !escrita ? 'Escreva a finalidade.'
            : semServir && !porque.trim() ? 'Explique por que nenhum dos códigos indicados serve.'
              : cat && !codigo && !semCodigo && !semServir ? (visiveis.length ? 'Escolha o código na lista.' : f && codigos.length ? 'Explique em "Nenhum destes serve" o que precisa.' : 'O catálogo não respondeu com os códigos. Tente de novo ou volte e descreva o item.') : '';
    const falha = (troca && doQueE)
      || (!Number.isInteger(qtd) || qtd < 1 ? 'Informe a quantidade (número inteiro).'
        : Number(valor) < 0 || Number(complemento) < 0 ? 'O valor não pode ser negativo.'
          : !mes ? 'Informe até quando precisa.'
            : prioridade === 'Alta' && !porqueAlta.trim() ? 'Explique por que a prioridade é alta.' : erroDosBeneficiarios(quemRecebe, qtd));
    if (falha) { setErro(falha); return; }
    const campos: NovoPedido['campos'] = [['Área', nomeDaArea], ...(codigo ? [['Código escolhido', codigo] as [string, string]] : []), ['Quantidade', String(qtd)]];
    const base = { item: nome, catalogo: livre ? 'Não encontrado na tabela nem no catálogo' : cat ? noCatalogo(cat) : '', uso: f?.nome ?? escrita, campos };
    const pedido = !troca ? undefined : livre ? { ...base, tipo: 'Classificar item' as const, pedido: 'Achar o código do item descrito ou dizer se está fora do escopo' }
      : semCodigo ? { ...base, tipo: 'Código no catálogo' as const, pedido: 'Pedir ao catálogo a criação do item' }
        : !orientado ? { ...base, tipo: 'Item na tabela' as const, pedido: 'Orientar o item: hoje não tem finalidade na tabela' }
          : finalidade === OUTRA ? { ...base, tipo: 'Finalidade' as const, pedido: `Nova finalidade: ${escrita}` }
            : semServir ? { ...base, tipo: 'Classificar item' as const, pedido: 'Achar outro código: nenhum dos indicados serve', campos: [...campos, ['O que o item precisa ter', porque.trim()] as [string, string]] } : undefined;
    setErro('');
    const novo = {
      ...depois, descricao: atual?.descricao ?? gravado?.descricao ?? nome, quantidade: qtd, valorUnitario: unitario, valorComplementos: Number(complemento) || 0,
      mes, prioridade, motivoPrioridade: porqueAlta.trim(), adaptacoes: adaptacoes.filter((a) => complementos.includes(a)),
      beneficiarios: quemRecebe.map((b) => ({ ...b, quantidade: Number(b.quantidade) }))
    };
    const fim = { onSuccess: onClose, onError: (e: Error) => setErro(e.message) };
    if (original) editar.mutate({ antes: original, item: novo, pedido }, fim);
    else incluir.mutate({ demanda: demanda.id, item: novo, pedido }, fim);
  };

  return (
    <Modal isOpen onClose={onClose} size="xl" title={original ? 'Editar item' : 'Novo item'} subtitle={original ? original.pdm : 'Diga o que precisa e para quê: o sistema mostra o código que a CGLIC indica.'} testId="demandas-item-janela"
      footer={<><ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" label="Salvar item" disabled={incluir.isPending || editar.isPending} onClick={salvar} data-testid="demandas-salvar-item" /></>}>
      <div style={pilha}>
        {tabela.isError && <NoticeBar tone="danger">Não foi possível carregar a orientação da CGLIC: {tabela.error.message} <AppButton variant="link" size="sm" onClick={() => void tabela.refetch()}>Tentar de novo</AppButton></NoticeBar>}
        <Bloco titulo="1. O que você precisa?">
          <AppInput label="Escreva com as suas palavras" value={busca} onChange={(e) => { setBusca(e.target.value); setItem(null); }} placeholder="Ex.: caminhonete, colete, notebook, barraca, manutenção de veículos" data-testid="demandas-busca-item" />
          {!item && tabela.data && resultados.map((r) => (
            <div key={`${r.tipo}-${r.codigoPdm ?? r.codigo}-${r.nome}`} style={{ ...linhaDeBotoes, justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '0.6rem' }}>
              <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                <strong>{r.nome}</strong> {r.orientacoes.length > 0 && <StatusBadge size="sm" label="Orientado pela CGLIC" variant="success" />}
                <Detalhe>{noCatalogo(r)}{r.orientacoes.length > 0 && ` · ${[...new Set(r.orientacoes.map((o) => o.finalidade.nome))].join(', ')}`}</Detalhe>
              </div>
              <AppButton size="sm" variant="outline" onClick={() => escolher(r)} aria-label={`Escolher ${r.nome}, ${noCatalogo(r)}`} data-testid={`demandas-escolher-${r.codigoPdm ?? r.codigo}`}>Escolher</AppButton>
            </div>
          ))}
          {!item && (catalogo.buscando || tabela.isLoading) && <p style={texto}>Procurando no catálogo do Compras.gov…</p>}
          {!item && catalogo.erro && <NoticeBar tone="warning">{catalogo.erro.message} <AppButton variant="link" size="sm" onClick={() => void catalogo.tentarDeNovo()}>Tentar de novo</AppButton></NoticeBar>}
          {!item && !catalogo.buscando && semAcento(busca).length >= 3 && (
            <p style={texto}>
              {resultados.length ? 'Não é nenhum destes? ' : `Não encontramos "${busca}". Tente outra palavra ou descreva o item: a CGLIC procura o código ou informa se está fora do escopo. `}
              <AppButton variant="link" size="sm" onClick={() => escolher('livre')} data-testid="demandas-descrever">Descrever o item</AppButton>
            </p>
          )}
          {cat && <p style={texto}>Item escolhido: <strong>{cat.nome}</strong> · {noCatalogo(cat)}. <AppButton variant="link" size="sm" onClick={() => setItem(null)}>Trocar</AppButton></p>}
          {livre && <AppInput label="Descreva o item" value={descricaoLivre} onChange={(e) => setDescricaoLivre(e.target.value)} placeholder="O que é, do que é feito, tamanho" />}
        </Bloco>

        {item && (
          <>
            <Bloco titulo="2. Área e finalidade">
              {troca && (!orientado || semCodigo) && (
                <NoticeBar tone="info">
                  {livre ? 'O item entra sem código e o sistema gera um pedido para a CGLIC encontrar o código certo. A demanda segue; o item só vai para o DFD quando tiver código.'
                    : semCodigo ? 'Nenhum código deste item está em uso no catálogo. O sistema gera um pedido para a CGLIC solicitar o código; o item só vai para o DFD quando ele existir.'
                      : `A CGLIC ainda não orientou este item. Descreva o uso${servico ? '' : ' e escolha o código'}: o sistema gera um pedido para incluir o item na tabela.`}
                </NoticeBar>
              )}
              <div style={gradeDeCampos}>
                <AppSelect label="Área" value={area} onChange={(e) => { setArea(e.target.value); if (orientado) trocarFinalidade(finalidadesDe(orientacoes, e.target.value)[0]?.id ?? OUTRA); }} data-testid="demandas-area">
                  {!orientado && <option value="">Escolha a área</option>}
                  {area === AREA_ATUAL && <option value={AREA_ATUAL}>{original?.area}</option>}
                  {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </AppSelect>
                {orientado && (
                  <AppSelect label="Finalidade" value={finalidade} onChange={(e) => trocarFinalidade(e.target.value)} hint={f?.uso} data-testid="demandas-finalidade">
                    {finalidades.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                    <option value={OUTRA}>Outra finalidade</option>
                  </AppSelect>
                )}
                {finalidade === OUTRA && <AppInput label={orientado ? 'Qual finalidade?' : 'Finalidade'} value={outra} onChange={(e) => setOutra(e.target.value)} hint={orientado ? 'A CGLIC avalia e pode incluir a finalidade na tabela.' : 'Para que o item vai ser usado.'} data-testid="demandas-outra" />}
              </div>
              {semArea.length > 0 && !pedindoArea && !pedidoFeito && (
                <p style={texto}>Sua área não está na lista? <AppButton variant="link" size="sm" onClick={() => setPedindoArea({ area: semArea[0].id, uso: '' })}>Peça a inclusão à CGLIC</AppButton></p>
              )}
              {pedindoArea && (
                <div style={gradeDeCampos}>
                  <AppSelect label="Área a incluir" value={pedindoArea.area} onChange={(e) => setPedindoArea({ ...pedindoArea, area: e.target.value })}>
                    {semArea.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                  </AppSelect>
                  <AppInput label="Justificativa" hint="Por que a área usaria este item." value={pedindoArea.uso} onChange={(e) => setPedindoArea({ ...pedindoArea, uso: e.target.value })} />
                  <div style={linhaDeBotoes}>
                    <AppButton size="sm" variant="outline" disabled={pedir.isPending} onClick={enviarPedidoDeArea}>Enviar pedido</AppButton>
                    <ActionButton action="cancelar" size="sm" onClick={() => { setPedindoArea(null); setErro(''); }} />
                  </div>
                </div>
              )}
              {pedidoFeito && <NoticeBar tone="success">Pedido {pedidoFeito} enviado à CGLIC. Acompanhe em Meus pedidos à CGLIC.</NoticeBar>}
            </Bloco>

            {cat && !servico && !semCodigo && (
              <Bloco titulo="3. Código do catálogo" acoes={codigo && !semServir && visiveis.some((c) => c.codigo !== codigo) && <AppButton size="sm" variant="outline" onClick={() => setVerCodigos(!verCodigos)} aria-expanded={verCodigos} data-testid="demandas-ver-codigos">{verCodigos ? 'Ocultar os códigos' : f ? 'Ver os códigos indicados' : `Ver ${plural(visiveis.length, 'código', 'códigos')}`}</AppButton>}>
                {pdm.isLoading && <p style={texto}>Carregando os códigos do catálogo…</p>}
                {pdm.isError && <NoticeBar tone="warning">{pdm.error.message}{orientado && ' Por enquanto aparecem só os códigos da tabela da CGLIC.'} <AppButton variant="link" size="sm" onClick={() => void pdm.refetch()}>Tentar de novo</AppButton></NoticeBar>}
                {semServir ? (
                  <>
                    <AppTextarea label="O que o item precisa ter, que os códigos indicados não têm?" rows={2} maxLength={900} value={porque} onChange={(e) => setPorque(e.target.value)} hint="O item entra sem código, e a CGLIC recebe um pedido para achar o certo." data-testid="demandas-porque" />
                    <div><AppButton variant="link" size="sm" onClick={() => setNenhumServe(false)}>Voltar aos códigos indicados</AppButton></div>
                  </>
                ) : (
                  <>
                    {atual || gravado ? (
                      <>
                        {atual && <div><SituacaoBadge situacao={atual.classe} /></div>}
                        <Dados pares={[['CATMAT', codigo], ['Descrição', atual?.descricao ?? gravado?.descricao]]} />
                        {atual?.observacao && <NoticeBar tone="info">{atual.observacao}</NoticeBar>}
                        {gravado?.aviso && <p style={texto}>{gravado.aviso}</p>}
                        {!codigos.length && !pdm.isLoading && !pdm.isError && <p style={texto}>Para usar outro código, troque o item acima.</p>}
                      </>
                    ) : visiveis.length > 0 ? <p style={texto}>{indicados.length > 1 ? `A CGLIC indica ${indicados.length} códigos para este uso: escolha o que serve (cada um vira um item).` : f ? 'A CGLIC aceita estes códigos para este uso: escolha o que serve.' : 'Sem indicação da CGLIC para este uso: escolha o código na lista.'}</p>
                      : f && codigos.length > 0 && <p style={texto}>Nenhum código indicado para este uso está em vigor no catálogo.</p>}
                    {listaAberta && (
                      <>
                        {visiveis.length > 5 && <AppInput label="Filtrar por código ou característica" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Ex.: 4x4, III-A, térmica, VHF" />}
                        <DataTable<CodigoParaEscolher> testId="demandas-codigos" data={filtrados} keyExtractor={(c) => c.codigo} emptyMessage="Nenhum código com esse filtro." columns={[
                          { key: 'codigo', header: 'CATMAT', priority: 'primary', render: (c) => <strong>{c.codigo}</strong> },
                          { key: 'classe', header: 'Avaliação', render: (c) => <SituacaoBadge situacao={c.classe} /> },
                          { key: 'descricao', header: 'Descrição', render: (c) => <>{c.descricao}{c.observacao && <Detalhe>{c.observacao}</Detalhe>}</> }
                        ]} rowActions={(c) => (c.codigo === codigo ? <span style={texto}>Em uso</span> : <AppButton size="sm" variant="outline" aria-label={`Usar o código ${c.codigo}`} onClick={() => { setEscolhido(c.codigo); setVerCodigos(false); }}>Usar</AppButton>)} />
                        {!f && Boolean(pdm.data?.suspensos) && <p style={texto}>{pdm.data?.suspensos === 1 ? '1 código suspenso no catálogo não aparece.' : `${pdm.data?.suspensos} códigos suspensos no catálogo não aparecem.`}</p>}
                      </>
                    )}
                    {f && !pdm.isLoading && <p style={texto}>Nenhum destes serve? <AppButton variant="link" size="sm" onClick={() => { setNenhumServe(true); setVerCodigos(false); setErro(''); }} data-testid="demandas-nenhum-serve">Peça outro código à CGLIC</AppButton></p>}
                  </>
                )}
              </Bloco>
            )}

            <Bloco titulo={cat && !servico && !semCodigo ? '4. Quantidade, valor e prazo' : '3. Quantidade, valor e prazo'}>
              {complementos.length > 0 && (
                <fieldset style={{ border: 0, margin: 0, padding: 0, ...linhaDeBotoes, gap: '0.5rem 1rem' }}>
                  <legend className="ds-field__label" style={{ marginBottom: '0.3rem' }}>O que mais o item precisa? O detalhe técnico fica para o Termo de Referência.</legend>
                  {complementos.map((a) => (
                    <label key={a} style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem' }}>
                      <input type="checkbox" checked={adaptacoes.includes(a)} onChange={() => setAdaptacoes(adaptacoes.includes(a) ? adaptacoes.filter((x) => x !== a) : [...adaptacoes, a])} /> {a}
                    </label>
                  ))}
                </fieldset>
              )}
              <div style={gradeDeCampos}>
                <AppInput label="Quantidade" type="number" min={1} step={1} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} data-testid="demandas-quantidade" />
                <AppInput label="Valor unitário (R$)" type="number" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} hint="Pode ficar em branco no rascunho; é obrigatório para enviar." />
                <AppInput label="Complementos (R$ por unidade)" type="number" min={0} step="0.01" value={complemento} onChange={(e) => setComplemento(e.target.value)} />
                <AppDateInput label="Precisa até" mes value={mes} onValueChange={setMes} />
                <AppSelect label="Prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
                  {(['Baixa', 'Média', 'Alta'] as const).map((p) => <option key={p} value={p}>{p}</option>)}
                </AppSelect>
              </div>
              {prioridade === 'Alta' && <AppTextarea label="Por que a prioridade é alta?" rows={2} value={porqueAlta} onChange={(e) => setPorqueAlta(e.target.value)} />}
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }} data-testid="demandas-item-total">
                <Dados pares={[['Total deste item', <strong key="i">{valorOuVazio(doItem)}</strong>], ['Total da demanda com este item', <strong key="d" style={{ fontSize: '1.05rem' }}>{valorOuVazio(dosOutros + doItem)}</strong>]]} />
              </div>
            </Bloco>
            <BeneficiariosDoItem titulo={cat && !servico && !semCodigo ? '5. Quem vai receber?' : '4. Quem vai receber?'} linhas={quemRecebe} onMudar={(l) => { setQuemRecebe(l); setErro(''); }} quantidade={Number(quantidade) || 0} area={nomeDaArea} doAnterior={doAnterior} />
          </>
        )}
        {original && item && troca && original.pedidoSituacao === 'Pendente' && <NoticeBar tone="warning" testId="demandas-troca-cancela">Com esta troca, o pedido {original.pedido} à CGLIC é cancelado. Se o item novo precisar, o sistema faz outro.</NoticeBar>}
        {original && item && !troca && original.pedidoSituacao === 'Recusado' && <NoticeBar tone="warning">A CGLIC recusou o pedido {original.pedido} deste item. Para reenviar a demanda, troque o item, a área, a finalidade ou o código.</NoticeBar>}
        {erro && <NoticeBar tone="danger" testId="demandas-item-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
