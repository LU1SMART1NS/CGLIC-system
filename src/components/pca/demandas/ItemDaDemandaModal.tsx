import React, { useState } from 'react';
import { ActionButton, AppButton, AppDateInput, AppInput, AppSelect, AppTextarea, DataTable, Modal, NoticeBar, StatusBadge, type StatusBadgeVariant } from '../../../design-system';
import { useAcaoDaColeta } from '../../../hooks/useDemandasColeta';
import { incluirItem, pedirArea } from '../../../services/demandasColetaService';
import { formatCurrency } from '../../../utils/format';
import { plural } from '../pcaTriagem';
import type { ItemDoCatalogo } from './catalogoDemandas';
import { INSTITUICOES_INICIAIS } from './finalidadesIniciais';
import { ANO_DO_PCA, buscarNoCatalogo, semAcento, type NovoPedido, type Prioridade } from './demandasEstado';
import { gradeDeCampos, linhaDeBotoes, pilha, texto } from './demandasEstilos';
import { Bloco, Dados, Detalhe } from './demandasUi';

const TIPO: Record<ItemDoCatalogo['tipo'], [string, StatusBadgeVariant]> = {
  orient: ['Orientado pela CGLIC', 'success'],
  semOrient: ['No catálogo, sem orientação', 'neutral'],
  semCodigo: ['Sem código em uso', 'warning']
};
const ORDEM = { indicada: 0, alternativa: 1, ok: 2, na: 3, atencao: 4, nao: 5 } as const;
type Classe = keyof typeof ORDEM;
const CLASSE: Record<Classe, [string, StatusBadgeVariant]> = {
  indicada: ['Indicada', 'success'], alternativa: ['Alternativa', 'info'], ok: ['Outra finalidade', 'neutral'], na: ['Sem avaliação', 'neutral'], atencao: ['Atenção', 'warning'], nao: ['Não recomendada', 'danger']
};
const OUTRA = 'outra';

interface Codigo { codigo: string; caracteristicas: string; descricao: string; mercado: string; alerta: string; classe: Classe }

/** Todos os códigos em uso do item, com o selo da finalidade escolhida; os da tabela da CGLIC primeiro. */
function codigosDoItem(item: ItemDoCatalogo, finalidade: string): Codigo[] {
  const f = item.finalidades[finalidade];
  return item.codigos.map(([codigo, caracteristicas]) => {
    const a = item.avaliados[codigo];
    const classe: Classe = f?.indicado === codigo ? 'indicada' : f?.alternativas.includes(codigo) ? 'alternativa' : a?.classe ?? 'na';
    const marcas = a && a.marcas !== null ? `${plural(a.marcas, 'marca atende', 'marcas atendem')} · ` : '';
    return { codigo, caracteristicas, descricao: a?.desc ?? 'Ainda não avaliado pela CGLIC', mercado: a ? marcas + a.mercado : '', alerta: a?.alerta ?? '', classe };
  }).sort((x, y) => ORDEM[x.classe] - ORDEM[y.classe] || x.codigo.localeCompare(y.codigo));
}

/** Cadastro do item: palavra comum → área → finalidade → código indicado → quantidade e valor. O que falta vira pedido à CGLIC. */
export const ItemDaDemandaModal: React.FC<{ demandaId: string; onClose: () => void }> = ({ demandaId, onClose }) => {
  const incluir = useAcaoDaColeta(incluirItem);
  const pedir = useAcaoDaColeta(pedirArea);
  const [busca, setBusca] = useState('');
  const [item, setItem] = useState<ItemDoCatalogo | 'livre' | null>(null);
  const [descricaoLivre, setDescricaoLivre] = useState('');
  const [area, setArea] = useState('');
  const [finalidade, setFinalidade] = useState('');
  const [outra, setOutra] = useState('');
  const [escolhido, setEscolhido] = useState('');
  const [porque, setPorque] = useState('');
  const [verCodigos, setVerCodigos] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [adaptacoes, setAdaptacoes] = useState<string[]>([]);
  const [quantidade, setQuantidade] = useState('1');
  const [valor, setValor] = useState('');
  const [complemento, setComplemento] = useState('');
  const [mes, setMes] = useState(`${ANO_DO_PCA}-06`);
  const [prioridade, setPrioridade] = useState<Prioridade>('Média');
  const [porqueAlta, setPorqueAlta] = useState('');
  const [pedindoArea, setPedindoArea] = useState<{ area: string; uso: string } | null>(null);
  const [pedidoFeito, setPedidoFeito] = useState('');
  const [erro, setErro] = useState('');

  const livre = item === 'livre';
  const cat = item && item !== 'livre' ? item : null;
  const orientado = cat?.tipo === 'orient';
  const instituicoes = INSTITUICOES_INICIAIS;
  const areas = orientado ? instituicoes.filter((i) => cat.areas.some((a) => a.id === i.id)) : instituicoes;
  const semArea = orientado ? instituicoes.filter((i) => !cat.areas.some((a) => a.id === i.id)) : [];
  const finalidades = orientado ? (cat.areas.find((a) => a.id === area)?.finalidades ?? []) : [];
  const f = cat?.finalidades[finalidade];
  const codigos = cat ? codigosDoItem(cat, finalidade) : [];
  const codigo = escolhido || f?.indicado || '';
  const atual = codigos.find((c) => c.codigo === codigo);
  const foraDaTabela = Boolean(orientado && f && atual && atual.classe !== 'indicada' && atual.classe !== 'alternativa');
  const q = semAcento(filtro);
  const filtrados = codigos.filter((c) => !q || semAcento(`${c.codigo} ${c.descricao} ${c.caracteristicas}`).includes(q));
  const resultados = buscarNoCatalogo(busca);
  const unitario = (Number(valor) || 0) + (Number(complemento) || 0);
  const nomeDaArea = instituicoes.find((i) => i.id === area)?.nome ?? '';

  const escolher = (novo: ItemDoCatalogo | 'livre') => {
    const primeira = novo !== 'livre' && novo.tipo === 'orient' ? novo.areas[0] : undefined;
    setItem(novo);
    setArea(primeira?.id ?? '');
    setFinalidade(primeira?.finalidades[0] ?? OUTRA);
    setEscolhido(''); setPorque(''); setAdaptacoes([]); setErro(''); setPedindoArea(null); setPedidoFeito(''); setFiltro('');
    setVerCodigos(novo !== 'livre' && novo.tipo === 'semOrient');
    if (novo === 'livre' && !descricaoLivre) setDescricaoLivre(busca);
  };
  const trocarFinalidade = (id: string) => { setFinalidade(id); setEscolhido(''); setAdaptacoes([]); setErro(''); };

  const enviarPedidoDeArea = () => {
    if (!cat || !pedindoArea?.uso.trim()) { setErro('Conte para que a área usaria o item.'); return; }
    const nome = semArea.find((a) => a.id === pedindoArea.area)?.nome ?? semArea[0].nome;
    setErro('');
    pedir.mutate({ demanda: demandaId, pedido: { tipo: 'Área', item: cat.nome, catalogo: cat.det, pedido: `Incluir a área ${nome}`, uso: pedindoArea.uso.trim(), campos: [['Área pedida', nome]] } }, {
      onSuccess: (num) => { setPedidoFeito(num); setPedindoArea(null); },
      onError: (e) => setErro(e.message)
    });
  };

  const salvar = () => {
    const qtd = Number(quantidade);
    const falha = !item ? 'Escolha o item.'
      : livre && !descricaoLivre.trim() ? 'Descreva o item.'
        : !area ? 'Escolha a área.'
          : finalidade === OUTRA && !outra.trim() ? 'Descreva para que vai usar.'
            : (orientado || cat?.tipo === 'semOrient') && !codigo ? 'Escolha o código na lista.'
              : foraDaTabela && !porque.trim() ? 'Explique por que escolheu um código fora da indicação.'
                : !Number.isInteger(qtd) || qtd < 1 ? 'Informe a quantidade (número inteiro).'
                  : Number(valor) < 0 || Number(complemento) < 0 ? 'O valor não pode ser negativo.'
                    : !mes ? 'Informe até quando precisa.'
                      : prioridade === 'Alta' && !porqueAlta.trim() ? 'Explique por que a prioridade é alta.' : '';
    if (falha) { setErro(falha); return; }
    const nome = livre ? descricaoLivre.trim() : cat?.nome ?? '';
    const campos: NovoPedido['campos'] = [['Área', nomeDaArea], ...(codigo ? [['Código escolhido', codigo] as [string, string]] : []), ['Quantidade', String(qtd)]];
    const base = { item: nome, catalogo: livre ? 'Não encontrado na tabela nem no catálogo' : cat?.det ?? '', uso: outra.trim(), campos };
    const pedido = livre ? { ...base, tipo: 'Classificar item' as const, pedido: 'Achar o código do item descrito ou dizer se está fora do escopo' }
      : cat?.tipo === 'semCodigo' ? { ...base, tipo: 'Código no catálogo' as const, pedido: 'Pedir ao catálogo a criação do item' }
        : cat?.tipo === 'semOrient' ? { ...base, tipo: 'Item na tabela' as const, pedido: 'Orientar o item: hoje não tem finalidade na tabela' }
          : finalidade === OUTRA ? { ...base, tipo: 'Finalidade' as const, pedido: `Nova finalidade: ${outra.trim()}` } : undefined;
    setErro('');
    incluir.mutate({ demanda: demandaId, item: {
      tipo: 'Material', pdm: nome, area: nomeDaArea, finalidade: f?.nome ?? `Outra: ${outra.trim()}`, codigo, descricao: atual?.classe === 'na' ? atual.caracteristicas : atual?.descricao ?? nome,
      quantidade: qtd, valorUnitario: unitario, mes, prioridade, motivoPrioridade: porqueAlta.trim(), adaptacoes,
      aviso: foraDaTabela ? `Código fora da indicação: ${porque.trim()}` : atual?.alerta || undefined
    }, pedido }, { onSuccess: onClose, onError: (e) => setErro(e.message) });
  };

  return (
    <Modal isOpen onClose={onClose} size="xl" title="Novo item" subtitle="Diga o que precisa e para quê: o sistema mostra o código que a CGLIC indica." testId="demandas-item-janela"
      footer={<><ActionButton action="cancelar" onClick={onClose} /><ActionButton action="salvar" label="Salvar item" disabled={incluir.isPending} onClick={salvar} data-testid="demandas-salvar-item" /></>}>
      <div style={pilha}>
        <NoticeBar tone="warning" testId="demandas-lista-provisoria">A lista tem poucos itens por enquanto, e as indicações de código são provisórias até a CGLIC confirmar a tabela. Não achou? Descreva o item, e a CGLIC procura o código.</NoticeBar>
        <Bloco titulo="1. O que você precisa?">
          <AppInput label="Escreva com as suas palavras" value={busca} onChange={(e) => { setBusca(e.target.value); setItem(null); }} placeholder="Ex.: caminhonete, colete, drone, rádio, notebook, pistola" data-testid="demandas-busca-item" />
          {!item && resultados.map((r) => (
            <div key={r.id} style={{ ...linhaDeBotoes, justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', paddingTop: '0.6rem' }}>
              <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                <strong>{r.nome}</strong> <StatusBadge size="sm" label={TIPO[r.tipo][0]} variant={TIPO[r.tipo][1]} />
                <Detalhe>{r.det}{r.tipo === 'semCodigo' ? '' : ` · ${r.uso} códigos em uso`}</Detalhe>
                {r.nota && <Detalhe>{r.nota}</Detalhe>}
              </div>
              <AppButton size="sm" variant="outline" onClick={() => escolher(r)} aria-label={`Escolher ${r.nome}, ${r.det}`} data-testid={`demandas-escolher-${r.id}`}>Escolher</AppButton>
            </div>
          ))}
          {!item && semAcento(busca).length >= 2 && (
            <p style={texto}>
              {resultados.length ? 'Não é nenhum destes? ' : `Não encontramos "${busca}". Tente outra palavra ou descreva o item: a CGLIC procura o código ou informa se está fora do escopo. `}
              <AppButton variant="link" size="sm" onClick={() => escolher('livre')} data-testid="demandas-descrever">Descrever o item</AppButton>
            </p>
          )}
          {cat && <p style={texto}>Item escolhido: <strong>{cat.nome}</strong> · {cat.det}. <AppButton variant="link" size="sm" onClick={() => setItem(null)}>Trocar</AppButton></p>}
          {livre && <AppInput label="Descreva o item" value={descricaoLivre} onChange={(e) => setDescricaoLivre(e.target.value)} placeholder="O que é, do que é feito, tamanho" />}
        </Bloco>

        {item && (
          <>
            <Bloco titulo="2. Para qual área e para que vai usar?">
              {!orientado && (
                <NoticeBar tone="info">
                  {livre ? 'O item entra sem código e o sistema gera um pedido para a CGLIC encontrar o código certo. A demanda segue; o item só vai para o DFD quando tiver código.'
                    : cat?.tipo === 'semCodigo' ? 'Nenhum código deste item está em uso no catálogo. O sistema gera um pedido para a CGLIC solicitar o código; o item só vai para o DFD quando ele existir.'
                      : 'A CGLIC ainda não orientou este item. Descreva o uso e escolha o código: o sistema gera um pedido para incluir o item na tabela.'}
                </NoticeBar>
              )}
              <div style={gradeDeCampos}>
                <AppSelect label="Área" value={area} onChange={(e) => { setArea(e.target.value); if (orientado) trocarFinalidade(cat.areas.find((a) => a.id === e.target.value)?.finalidades[0] ?? OUTRA); }} data-testid="demandas-area">
                  {!orientado && <option value="">Escolha a área</option>}
                  {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </AppSelect>
                {orientado && (
                  <AppSelect label="Finalidade" value={finalidade} onChange={(e) => trocarFinalidade(e.target.value)} hint={f?.perfil} data-testid="demandas-finalidade">
                    {finalidades.map((id) => <option key={id} value={id}>{cat.finalidades[id].nome}</option>)}
                    <option value={OUTRA}>Outra finalidade</option>
                  </AppSelect>
                )}
                {finalidade === OUTRA && <AppInput label="Para que vai usar?" value={outra} onChange={(e) => setOutra(e.target.value)} hint={orientado ? 'A CGLIC avalia e pode incluir a finalidade na tabela.' : undefined} data-testid="demandas-outra" />}
              </div>
              {semArea.length > 0 && !pedindoArea && !pedidoFeito && (
                <p style={texto}>Sua área não está na lista? <AppButton variant="link" size="sm" onClick={() => setPedindoArea({ area: semArea[0].id, uso: '' })}>Peça a inclusão à CGLIC</AppButton></p>
              )}
              {pedindoArea && (
                <div style={gradeDeCampos}>
                  <AppSelect label="Área a incluir" value={pedindoArea.area} onChange={(e) => setPedindoArea({ ...pedindoArea, area: e.target.value })}>
                    {semArea.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                  </AppSelect>
                  <AppInput label="Para que a área usaria este item?" value={pedindoArea.uso} onChange={(e) => setPedindoArea({ ...pedindoArea, uso: e.target.value })} />
                  <div style={linhaDeBotoes}>
                    <AppButton size="sm" variant="outline" disabled={pedir.isPending} onClick={enviarPedidoDeArea}>Enviar pedido</AppButton>
                    <ActionButton action="cancelar" size="sm" onClick={() => { setPedindoArea(null); setErro(''); }} />
                  </div>
                </div>
              )}
              {pedidoFeito && <NoticeBar tone="success">Pedido {pedidoFeito} enviado à CGLIC. Acompanhe em Meus pedidos à CGLIC.</NoticeBar>}
            </Bloco>

            {cat && cat.tipo !== 'semCodigo' && (
              <Bloco titulo="3. Código do catálogo" acoes={<AppButton size="sm" variant="outline" onClick={() => setVerCodigos(!verCodigos)} aria-expanded={verCodigos} data-testid="demandas-ver-codigos">{verCodigos ? 'Ocultar os códigos' : `Ver os ${codigos.length} códigos em uso`}</AppButton>}>
                {atual ? (
                  <>
                    <div><StatusBadge size="sm" label={CLASSE[atual.classe][0]} variant={CLASSE[atual.classe][1]} /></div>
                    <Dados pares={[['CATMAT', atual.codigo], ['Descrição', atual.descricao], ...(atual.mercado ? [['Mercado', atual.mercado] as [string, string]] : []), ['Características', atual.caracteristicas]]} />
                    {atual.alerta && <NoticeBar tone="warning">{atual.alerta}</NoticeBar>}
                    {foraDaTabela && <AppTextarea label="Por que este código, e não o indicado?" rows={2} value={porque} onChange={(e) => setPorque(e.target.value)} />}
                  </>
                ) : <p style={texto}>Sem indicação da CGLIC para este uso: escolha o código na lista.</p>}
                {verCodigos && (
                  <>
                    <AppInput label="Filtrar por código ou característica" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Ex.: 4x4, III-A, térmica, VHF" />
                    <DataTable<Codigo> testId="demandas-codigos" data={filtrados} keyExtractor={(c) => c.codigo} emptyMessage="Nenhum código com esse filtro." columns={[
                      { key: 'codigo', header: 'CATMAT', priority: 'primary', render: (c) => <strong>{c.codigo}</strong> },
                      { key: 'classe', header: 'Avaliação', render: (c) => <StatusBadge size="sm" label={CLASSE[c.classe][0]} variant={CLASSE[c.classe][1]} /> },
                      { key: 'descricao', header: 'Descrição', render: (c) => <>{c.descricao}<Detalhe>{c.alerta || c.mercado}</Detalhe><Detalhe>{c.caracteristicas}</Detalhe></> }
                    ]} rowActions={(c) => (c.codigo === codigo ? <span style={texto}>Em uso</span> : <AppButton size="sm" variant="outline" aria-label={`Usar o código ${c.codigo}`} onClick={() => setEscolhido(c.codigo)}>Usar</AppButton>)} />
                    <p style={texto}>{cat.susp === 1 ? '1 código suspenso no catálogo não aparece.' : `${cat.susp} códigos suspensos no catálogo não aparecem.`}</p>
                  </>
                )}
              </Bloco>
            )}

            <Bloco titulo={cat && cat.tipo !== 'semCodigo' ? '4. Quantidade, valor e prazo' : '3. Quantidade, valor e prazo'} subtitulo={`Total do item: ${unitario && Number(quantidade) ? formatCurrency(unitario * Number(quantidade)) : 'a informar'}`}>
              {f && f.adaptacoes.length > 0 && (
                <fieldset style={{ border: 0, margin: 0, padding: 0, ...linhaDeBotoes, gap: '0.5rem 1rem' }}>
                  <legend className="ds-field__label" style={{ marginBottom: '0.3rem' }}>O que mais o item precisa? O detalhe técnico fica para o Termo de Referência.</legend>
                  {f.adaptacoes.map((a) => (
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
            </Bloco>
          </>
        )}
        {erro && <NoticeBar tone="danger" testId="demandas-item-erro">{erro}</NoticeBar>}
      </div>
    </Modal>
  );
};
