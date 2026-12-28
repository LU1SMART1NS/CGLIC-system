import { ESTRUTURA_SENASP } from './estruturaSenasp';
import { GRUPOS_INICIAIS, INSTITUICOES_INICIAIS } from './finalidadesIniciais';
import type { Demanda, EstadoDemandas, ItemDemanda, Pedido } from './demandasEstado';

/** Dados fictícios do protótipo: números, quantidades, valores e justificativas inventados. Nada vem do PCA real. */
const PM = 'Polícias Militares';
const CBM = 'Corpos de Bombeiros Militares';
const PC = 'Polícias Civis';
const SSP = 'Secretarias de Segurança';

const PICKUP = 'Veículo Pick-up';
const RADIO = 'Rádio transceptor';
const COLETE = 'Colete à prova de tiro';
const D_483232 = 'Pick-up diesel 4x4, cabine dupla, a partir de 180 cv';
const D_249209 = 'Rádio portátil VHF de 1 a 5 W, 16 canais';
const D_629676 = 'Colete balístico nível III-A, tamanho 91 a 99 cm';

const item = (id: string, pdm: string, codigo: string, descricao: string, area: string, finalidade: string, quantidade: number, valorUnitario: number, mes: string, extra: Partial<ItemDemanda> = {}): ItemDemanda => ({
  id, tipo: 'Material', pdm, codigo, descricao, area, finalidade, quantidade, valorUnitario, mes, prioridade: 'Média', adaptacoes: [], ...extra
});

const demanda = (num: string, dir: string, coord: string, situacao: Demanda['situacao'], itens: ItemDemanda[], extra: Partial<Demanda> = {}): Demanda => ({
  num, dir, coord, situacao, itens, porta: 'item', politica: { nome: '', beneficiarios: '', objetivos: '', resultados: '' },
  justificativa: 'Justificativa de exemplo.',
  historico: ['Criada pela Coordenação', ...(situacao === 'Rascunho' ? [] : ['Enviada ao ponto focal']), ...(situacao === 'Aceita' ? ['Aceita pelo ponto focal'] : []), ...(situacao === 'Devolvida' ? ['Devolvida para ajuste pelo ponto focal'] : [])],
  ...extra
});

const politica = { nome: 'Política de exemplo', beneficiarios: 'Beneficiários de exemplo', objetivos: 'Objetivos de exemplo.', resultados: 'Resultados de exemplo.' };
const LOG = 'Coordenação de Logística';
const MOB = 'Coordenação de Gestão de Mobilizados';

const DEMANDAS: Demanda[] = [
  demanda('202700101', 'DFNSP', MOB, 'Aceita', [
    item('e1', RADIO, '249209', D_249209, PM, 'Comunicação operacional', 10, 4500, '2028-05'),
    item('e2', PICKUP, '483232', D_483232, PM, 'Patrulhamento ostensivo', 5, 250000, '2028-07', { prioridade: 'Alta' }),
    item('e3', COLETE, '629676', D_629676, PM, 'Policiamento ostensivo', 20, 3200, '2028-05')
  ]),
  demanda('202700103', 'DFNSP', LOG, 'Aceita', [
    item('c1', PICKUP, '361419', 'Pick-up diesel 4x4, cabine dupla, com ar-condicionado', PM, 'Operações rurais', 2, 245000, '2028-04', { adaptacoes: ['Guincho'] }),
    item('c2', PICKUP, '361419', 'Pick-up diesel 4x4, cabine dupla, com ar-condicionado', PM, 'Transporte de cães (K9)', 1, 245000, '2028-04', { adaptacoes: ['Caixa de transporte climatizada'] })
  ], { porta: 'politica', politica }),
  demanda('202700104', 'DFNSP', LOG, 'Aceita', [
    item('e4', PICKUP, '601832', 'Pick-up diesel 4x4, cabine dupla, verde', CBM, 'Combate a incêndio florestal', 2, 255000, '2028-06', { adaptacoes: ['Rack', 'Kit de primeira intervenção'], pedido: '202700007-PED' })
  ]),
  demanda('202700105', 'DFNSP', LOG, 'Devolvida', [
    item('d1', PICKUP, '611520', 'Pick-up diesel 4x4 automática, cabine dupla, preta', PC, 'Viatura velada', 2, 300000, '2028-05', { adaptacoes: ['Película', 'Rádio oculto'] })
  ], { ajuste: 'O código 611520 fixa a potência em 190 cv e limita os modelos. Avaliar o 483232 (8 marcas), com a cor definida no Termo de Referência.' }),
  demanda('202700106', 'DFNSP', LOG, 'Rascunho', [
    item('r1', 'Pistola', '', 'Pistola', PM, 'Reposição de armamento', 50, 0, '2028-06', { pedido: '202700005-PED' }),
    item('r2', 'Suporte veicular para notebook', '', 'Suporte veicular para notebook, fixado no painel', PM, 'Uso do notebook dentro da viatura', 3, 0, '2028-06', { pedido: '202700008-PED' })
  ], { porta: 'politica', justificativa: '' }),
  demanda('202700110', 'DFNSP', LOG, 'Aceita', [
    item('i1', PICKUP, '483232', D_483232, PM, 'Patrulhamento ostensivo', 3, 260000, '2028-06', { prioridade: 'Alta' }),
    item('i2', RADIO, '249209', D_249209, PM, 'Comunicação operacional', 10, 4500, '2028-03'),
    item('i7', 'Instalação de rádio (serviço)', '2704', 'Instalação e manutenção de equipamentos de rádio e antena', PM, 'Rádio da viatura', 3, 1500, '2028-06', { tipo: 'Serviço', prioridade: 'Alta' })
  ], { porta: 'politica', politica }),
  demanda('202700111', 'DFNSP', MOB, 'Aceita', [
    item('i3', PICKUP, '483232', D_483232, PM, 'Patrulhamento ostensivo', 2, 240000, '2028-08'),
    item('i4', COLETE, '629676', D_629676, PM, 'Policiamento ostensivo', 20, 3200, '2028-04', { prioridade: 'Alta' })
  ]),
  demanda('202700112', 'DFNSP', 'Coordenação de Aviação', 'Enviada', [
    item('i5', 'Drone (veículo teleguiado)', '643439', 'Drone multirrotor de 39 cm, 1,2 kg, com câmera térmica', PM, 'Operações noturnas', 1, 95000, '2028-10', { prioridade: 'Baixa', aviso: 'O código cita marca e modelo' }),
    item('i6', PICKUP, '611520', 'Pick-up diesel 4x4 automática, cabine dupla, preta', PM, 'Outra: escolta de autoridades', 1, 300000, '2028-05', { aviso: 'Outra finalidade, código fora da tabela', pedido: '202700002-PED' })
  ]),
  demanda('202700115', 'DGFNSP', LOG, 'Aceita', [
    item('g1', PICKUP, '629610', 'Pick-up flex automática, cabine dupla, 4 portas', SSP, 'Equipes e apoio administrativo', 2, 145000, '2028-08')
  ]),
  demanda('202700118', 'DGI', 'Coordenação de Análise de Dados', 'Rascunho', [
    item('b1', 'Notebook', '451899', 'Notebook, tela até 14 pol, RAM até 4 GB, até 4 núcleos', SSP, 'Outra: análise de dados', 12, 0, '2028-06', { pedido: '202700003-PED' })
  ]),
  demanda('202700121', 'DIOPI', 'Coordenação Regional do Arco Sul - Curitiba/PR', 'Rascunho', [
    item('b2', RADIO, '245992', 'Rádio móvel veicular ou base, 40 W, 150 a 170 MHz', PM, 'Outra: rádio das bases regionais', 6, 0, '2028-06', { pedido: '202700004-PED' })
  ]),
  demanda('202700124', 'DIOPI', 'Coordenação de Operações Integradas', 'Rascunho', [
    item('b3', 'Ração para cães de faro', '', 'Ração para cães adultos de faro, saco de 15 kg', PC, 'Alimentação dos cães do canil', 600, 0, '2028-06', { pedido: '202700006-PED' })
  ])
];

const pedido = (num: string, tipo: Pedido['tipo'], item_: string, catalogo: string, dir: string, coord: string, demanda_: string, texto: string, uso: string, campos: Pedido['campos'], extra: Partial<Pedido> = {}): Pedido => ({
  num: `${num}-PED`, tipo, item: item_, catalogo, dir, coord, demanda: demanda_, pedido: texto, uso, campos, situacao: 'Pendente', resposta: '', ...extra
});
const FORA = 'Não encontrado na tabela nem no catálogo';
const PDM_PICKUP = 'PDM 14419 · Classe 2320 Veículos sobre rodas';

const PEDIDOS: Pedido[] = [
  pedido('202700001', 'Área', COLETE, 'PDM 1431 · Classe 8470 Roupas de proteção contra projéteis', 'DSUSP', 'Coordenação de Articulação Interfederativa', '', `Incluir a área ${CBM}`,
    'Atendimento em ocorrências com risco de agressão, em apoio às polícias.', [['Área pedida', CBM]]),
  pedido('202700002', 'Finalidade', PICKUP, PDM_PICKUP, 'DFNSP', 'Coordenação de Aviação', '202700112', 'Nova finalidade: escolta de autoridades',
    'Escolta em visitas oficiais, com veículo descaracterizado.', [['Área', PM], ['Código escolhido', '611520 · Pick-up diesel 4x4 automática, cabine dupla, preta'], ['Quantidade', '1 UN']]),
  pedido('202700003', 'Item na tabela', 'Notebook', 'PDM 8435 · Classe 7010 Computadores · 100 códigos em uso', 'DGI', 'Coordenação de Análise de Dados', '202700118', 'Orientar o item: hoje não tem finalidade na tabela',
    'Processamento de bases estatísticas.', [['Área', SSP], ['Código escolhido', '451899'], ['Quantidade', '12 UN']]),
  pedido('202700004', 'Item na tabela', 'Rádio transceptor (PDM 15345)', 'PDM 15345 · Classe 5895 Equipamentos diversos para comunicações', 'DIOPI', 'Coordenação Regional do Arco Sul - Curitiba/PR', '202700121', 'Orientar o item e dizer qual dos dois PDMs de rádio usar',
    'Rádio veicular para as bases regionais.', [['Área', PM], ['Código escolhido', '245992'], ['Observação do sistema', 'Existe outro PDM com o mesmo nome (1172), já orientado pela CGLIC'], ['Quantidade', '6 UN']]),
  pedido('202700005', 'Código no catálogo', 'Pistola', 'PDM 10799 · Classe 1005 Armas de fogo · nenhum código em uso', 'DFNSP', LOG, '202700106', 'Pedir ao catálogo a criação do item',
    'Reposição de armamento.', [['Área', PM], ['Quantidade', '50 UN']]),
  pedido('202700006', 'Classificar item', 'Ração para cães de faro', FORA, 'DIOPI', 'Coordenação de Operações Integradas', '202700124', 'Achar o código do item descrito ou dizer se está fora do escopo',
    'Alimentação dos cães do canil.', [['Descrição do item', 'Ração para cães adultos de faro, saco de 15 kg'], ['Área', PC], ['Quantidade', '600 KG']]),
  pedido('202700007', 'Finalidade', PICKUP, PDM_PICKUP, 'DFNSP', LOG, '202700104', 'Nova finalidade: combate a incêndio florestal',
    'Apoio às equipes de combate a incêndio em área rural.', [['Área', CBM], ['Código escolhido', '601832'], ['Quantidade', '2 UN']], { situacao: 'Aprovado', resposta: 'Finalidade incluída na tabela, com o código 601832 indicado.' }),
  pedido('202700008', 'Classificar item', 'Suporte veicular para notebook', FORA, 'DFNSP', LOG, '202700106', 'Achar o código do item descrito ou dizer se está fora do escopo',
    'Uso do notebook dentro da viatura.', [['Descrição do item', 'Suporte veicular para notebook, fixado no painel'], ['Área', PM], ['Quantidade', '3 UN']], { situacao: 'Recusado', resposta: 'Resposta de exemplo: peça o suporte como acessório da adaptação da viatura.' })
];

export function estadoDeExemplo(): EstadoDemandas {
  return {
    demandas: DEMANDAS,
    pedidos: PEDIDOS,
    dfds: [
      { id: 'dfd-a', dir: 'DFNSP', itens: ['e1', 'e2', 'e3'], numeros: {}, numero: '140/2027', registrado: true, carga: { 249209: 8, 483232: 5 } },
      { id: 'dfd-b', dir: 'DFNSP', itens: ['c1', 'c2'], numeros: {}, numero: '145/2027', registrado: true, carga: { 361419: 3 } },
      { id: 'dfd-c', dir: 'DFNSP', itens: ['e4'], numeros: {}, numero: '146/2027', registrado: true, carga: { 601832: 2 } },
      { id: 'dfd-d', dir: 'DGFNSP', itens: ['g1'], numeros: {}, numero: '152/2027', registrado: true, carga: { 629610: 2 } }
    ],
    doPgc: [
      { id: 'p1', dir: 'DSUSP', dfd: '160/2027', item: item('p1', PICKUP, '483232', D_483232, PM, 'Patrulhamento ostensivo', 10, 250000, '2028-06') },
      { id: 'p2', dir: 'DSUSP', dfd: '160/2027', item: item('p2', COLETE, '629676', D_629676, PM, 'Policiamento ostensivo', 30, 3200, '2028-06') },
      { id: 'p3', dir: 'DIOPI', dfd: '171/2027', item: item('p3', PICKUP, '602246', 'Pick-up diesel 4x4 automática, cabine dupla, carga de 1 t e tanque grande', PM, 'Patrulhamento de longa distância', 6, 290000, '2028-06') },
      { id: 'p4', dir: 'DIOPI', dfd: '171/2027', item: item('p4', RADIO, '636606', 'Rádio satelital com PTT e alcance global', PM, 'Área sem cobertura', 4, 9000, '2028-06', { aviso: 'Exige plano de serviço satelital' }) }
    ],
    contratacoes: [{ id: 'con-a', itens: ['c1', 'c2'], titulo: 'Pick-ups para operações rurais e canil – PCA 2028', prazo: '2028-03-31', numero: '19/2028', registrada: true, confirmada: true }],
    // Fictícios: os de verdade ficam na aba Pontos focais, gravados no banco (migration 362).
    pontosFocais: {
      ...Object.fromEntries(ESTRUTURA_SENASP.filter((u) => u.sigla !== 'DGI').map((u) => [u.sigla, { titular: 'Titular de exemplo', email: 'titular@exemplo.gov.br', substituto: 'Substituto de exemplo', emailSubstituto: 'substituto@exemplo.gov.br' }])),
      DFNSP: { titular: 'Titular de exemplo', email: 'titular@exemplo.gov.br', substituto: '', emailSubstituto: '' },
      DGFNSP: { titular: 'Titular de exemplo', email: 'titular@exemplo.gov.br', substituto: 'Substituto de exemplo', emailSubstituto: 'substituto@exemplo.gov.br' }
    },
    grupos: GRUPOS_INICIAIS,
    instituicoes: INSTITUICOES_INICIAIS,
    pcaPublicado: false,
    seq: 1
  };
}
