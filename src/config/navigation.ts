import {
  LayoutDashboard,
  Package,
  FileText,
  Settings,
  Sliders,
  Users,
  KeyRound,
  FileSpreadsheet,
  Receipt,
  Landmark,
  BellRing,
  CalendarOff,
  UsersRound,
  UserCheck,
  Files,
  ListChecks,
  Building2,
  Link2,
  FileSignature,
  Boxes,
  Network,
  ScrollText,
  ClipboardList,
  Building,
  Contact,
  ClipboardCheck,
  CalendarRange,
  Upload,
  CalendarClock,
  Layers,
  Activity,
  Gavel,
  ListTodo
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AppRole } from '../types/rbac';

export interface NavItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  route?: string;
  children?: NavItem[];
  /** Aba em que a área abre ao clicar no menu, quando não é a primeira da barra (id de um filho). */
  entradaId?: string;
  /** 'active' = funcionalidade real, navegável. 'planned' = item de roadmap, desabilitado ("Em breve"). */
  status: 'active' | 'planned';
  badge?: {
    text: string;
    variant?: 'success' | 'warning' | 'info' | 'neutral';
  };
  /** Rotas que devem manter este item destacado no sidebar mesmo sem match exato (ex.: telas de detalhe). */
  matchPrefixes?: string[];
  /** Subrotas específicas que NÃO devem ativar este item (para evitar conflito com itens irmãos). */
  excludePrefixes?: string[];
  /** Identificador de ação customizada (ex.: abrir modal global) */
  actionId?: string;
  /**
   * Roles (public.roles.id) autorizadas a ver este item. `undefined` = público
   * para qualquer usuário autenticado (comportamento anterior, preservado).
   * Um item com `children` só some do menu se NENHUM filho sobrar após o
   * filtro — ver `filterNavigationByRole`.
   */
  allowedRoles?: AppRole[];
  /** Aparece também para quem é ligado a uma unidade na coleta de demandas, seja qual for o perfil. */
  pontoFocal?: boolean;
  /**
   * Área com grupos: mostra a segunda linha (páginas do grupo) mesmo quando o grupo tem uma página só. No Início, todo
   * grupo tem "Painel" embaixo, para as telas terem o mesmo desenho (decisão de 11/11/2026).
   */
  segundaLinhaSempre?: boolean;
  /** Rótulo do grupo em que a aba aparece na barra de abas da área (ex.: Ajustes → Acesso · Planejamento · Licitação). */
  group?: string;
  /** Número ao lado da aba (ex.: Atas › A montar mostra quantas atas faltam montar). */
  contagem?: 'atas-a-montar';
  /** A aba tem filtros próprios: não leva os filtros em comum da Carteira ao ser aberta. */
  filtrosProprios?: boolean;
  /** Área que aparece no menu chave como subitem de outra (id da área-mãe), logo abaixo dela. */
  parentId?: string;
  /** 'bottom' = área fica no pé do menu chave (ex.: Ajustes). */
  placement?: 'bottom';
}

/**
 * Navegação do CGLIC em dois níveis: o menu chave (trilha de ícones no desktop,
 * barra inferior no celular) lista as áreas, e as páginas de cada área aparecem
 * como abas no topo da página (`AreaTabs`). As rotas são as mesmas de antes.
 * - Início, em grupos como Ajustes: Atas e Contratos (Painel /instrumentos · Distribuição /atas/distribuicao), Fiscalização
 *   (Painel /fiscalizacao/inicio · Distribuição /fiscalizacao/distribuicao; o gestor de fiscalização vê só o Painel dele) e
 *   Emendas (/emendas/inicio, coordenador e consulta). O gestor de emendas tem o Painel dele em /emendas/inicio.
 * - Carteira: Atas (Registradas /atas · A montar /atas/montar) · Contratos (/contratos) · Itens (/itens). Unidade interna e órgão partícipe
 *   são filtros dessas abas, não páginas.
 * - Alocação: Itens às unidades (quanto de cada item vai para cada unidade interna)
 * - Vínculos: Contratos à ata · Empenhos ao contrato (citadas em fatura · sem contrato) · Empenhos aos itens (na ordem do caminho: ata → contrato → empenho → item)
 * - Emendas: Parlamentares (/emendas/parlamentares) · Emendas (/emendas/emendas) · Pedidos (/emendas/pedidos) · Itens
 *   (/emendas/itens: Por item · Por kit). Cada linha abre a tela 360 (Pedido, Parlamentar, Emenda), como na Carteira.
 * - Planejamento (área 'pca', rotas /pca/*; logo depois do Início): DFDs (/pca/dfds: triagem e devolução; DFD 360) · Contratações (/pca/contratacoes: complexidade, calendário
 *   e por mês) · Itens (/pca/itens: itens agrupados entre as áreas) · Execução (/pca/execucao: situação, risco e relatório do art. 19). A busca pelo número do DFD fica em DFDs (a antiga Consulta DFD;
 *   /pca/consulta leva para lá). Cargas (/pca/cargas) e Áreas (/pca/areas) ficam em Ajustes, no grupo Planejamento. O
 *   Painel do PCA fica no Início (/pca/inicio).
 * - Financeiro (última área antes de Ajustes): Empenhos (/empenhos) · Pagamentos (/pagamentos; a previsão do mês fica em /pagamentos/previsao)
 * - Licitação (depois do Planejamento): EPCs (/licitacao/epcs). Só o coordenador, até a entrega 3.
 * - Ajustes (no pé do menu), em grupos: Acesso (Usuários e Servidores · Perfis e Permissões) e depois as áreas, na mesma
 *   ordem do menu lateral e do Início (pedido de 28/12/2026): Planejamento (Cargas · Áreas), Licitação (Etapas da licitação ·
 *   Modelos de cronograma), Atas e Contratos (Modelos de Gestão · Regras de Alertas · Feriados · Grupos das UASGs · Unidades
 *   Internas), Fiscalização (Programas) e Emendas (Beneficiários · Grupos dos beneficiários · ASPAR dos órgãos)
 */
export const navigationConfig: NavItem[] = [
  {
    id: 'visao-geral',
    label: 'Início',
    icon: LayoutDashboard,
    status: 'active',
    segundaLinhaSempre: true,
    // As abas seguem a ordem do menu lateral, mas o Início continua abrindo em Atas e Contratos.
    entradaId: 'gestao-instrumentos',
    children: [
      {
        // PCA (migration 333): o gestor de PCA tem só o Painel dele, como o gestor de fiscalização; o coordenador e a
        // consulta veem o grupo PCA no Início deles. Etapa do ciclo, última carga, itens genéricos e áreas sem unidade.
        id: 'pca-inicio',
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/pca/inicio',
        status: 'active',
        matchPrefixes: ['/pca/inicio'],
        allowedRoles: ['gestor_pca']
      },
      {
        id: 'pca-inicio-coordenador',
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/pca/inicio',
        status: 'active',
        matchPrefixes: ['/pca/inicio'],
        allowedRoles: ['admin', 'leitor'],
        group: 'Planejamento'
      },
      {
        id: 'gestao-instrumentos',
        // Grupos como em Ajustes (protótipo aprovado em 25/10/2026): "Atas e Contratos" (Painel · Distribuição) · "Emendas".
        // Quem só vê esta aba não vê barra de abas; a consulta vê só a linha dos grupos.
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/instrumentos',
        status: 'active',
        matchPrefixes: ['/instrumentos', '/prazos'],
        allowedRoles: ['admin', 'gestor', 'gestor_saldos', 'leitor'],
        group: 'Atas e Contratos'
      },
      {
        // Atas e contratos por gestor: visão de coordenação (contratos vinculados herdam o gestor da ata). Só o
        // coordenador: são filas dele e a Equipe mostra o nível de cada gestor (consulta saiu em 25/10/2026).
        id: 'central-distribuicao',
        label: 'Distribuição',
        icon: UsersRound,
        route: '/atas/distribuicao',
        status: 'active',
        matchPrefixes: ['/atas/distribuicao'],
        allowedRoles: ['admin'],
        group: 'Atas e Contratos'
      },
      {
        // Fiscalização de contratos (migration 259): o gestor de fiscalização tem só o Painel dele, como o gestor de
        // emendas; o coordenador e a consulta veem o grupo Fiscalização (Painel · Distribuição) no Início deles.
        id: 'fiscalizacao-inicio',
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/fiscalizacao/inicio',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/inicio'],
        allowedRoles: ['gestor_fiscalizacao']
      },
      {
        id: 'fiscalizacao-inicio-coordenador',
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/fiscalizacao/inicio',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/inicio'],
        allowedRoles: ['admin', 'leitor'],
        group: 'Fiscalização'
      },
      {
        // Só o coordenador decide quem fiscaliza cada contrato e escolhe o fiscal da SFC/CGLIC.
        id: 'fiscalizacao-distribuicao',
        label: 'Distribuição',
        icon: UsersRound,
        route: '/fiscalizacao/distribuicao',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/distribuicao'],
        allowedRoles: ['admin'],
        group: 'Fiscalização'
      },
      {
        // Início do gestor de emendas: avisos dos pedidos e saldo livre da CAEP (protótipo aprovado em 23/10/2026).
        id: 'emendas-inicio',
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/emendas/inicio',
        status: 'active',
        matchPrefixes: ['/emendas/inicio'],
        allowedRoles: ['gestor_emendas']
      },
      {
        // O coordenador vê o mesmo resumo das emendas numa aba do Início dele (decisão de 23/10/2026); a consulta
        // também, só leitura, porque já lê Pedidos e Itens (decisão de 25/10/2026).
        id: 'emendas-inicio-coordenador',
        label: 'Painel',
        icon: LayoutDashboard,
        route: '/emendas/inicio',
        status: 'active',
        matchPrefixes: ['/emendas/inicio'],
        allowedRoles: ['admin', 'leitor'],
        group: 'Emendas'
      }
    ]
  },
  {
    // Plano de Contratações Anual (migration 333; plano em docs/pca/plano-do-modulo.md): o gestor de PCA e o coordenador
    // importam o CSV do PGC; a consulta lê. Abre nos DFDs (triagem, entrega 2). No menu se chama Planejamento e vem logo
    // depois do Início (pedido de 14/12/2026); as rotas continuam /pca/*.
    id: 'pca',
    label: 'Planejamento',
    icon: CalendarRange,
    status: 'active',
    entradaId: 'pca-dfds',
    children: [
      {
        // Entrega 2 (migration 338): triagem dos DFDs e DFD 360 (/pca/dfds/<ano>/<número>).
        id: 'pca-dfds',
        label: 'DFDs',
        icon: ListChecks,
        route: '/pca/dfds',
        status: 'active',
        matchPrefixes: ['/pca/dfds'],
        allowedRoles: ['admin', 'gestor_pca', 'leitor']
      },
      {
        // Entrega 3 (migration 340): consolidação — complexidade, calendário de contratação e por mês.
        id: 'pca-contratacoes',
        label: 'Contratações',
        icon: CalendarClock,
        route: '/pca/contratacoes',
        status: 'active',
        matchPrefixes: ['/pca/contratacoes'],
        allowedRoles: ['admin', 'gestor_pca', 'leitor']
      },
      {
        // Entrega 3: itens agrupados entre as áreas (agregação e ata vigente).
        id: 'pca-itens',
        label: 'Itens',
        icon: Layers,
        route: '/pca/itens',
        status: 'active',
        matchPrefixes: ['/pca/itens'],
        allowedRoles: ['admin', 'gestor_pca', 'leitor']
      },
      {
        // Entrega 5 (migration 343): execução — situação de cada contratação, risco (art. 19) e relatório.
        id: 'pca-execucao',
        label: 'Execução',
        icon: Activity,
        route: '/pca/execucao',
        status: 'active',
        matchPrefixes: ['/pca/execucao'],
        allowedRoles: ['admin', 'gestor_pca', 'leitor']
      },
      {
        // Coleta de demandas do próximo PCA (migration 363). Quem é ligado a uma unidade, com qualquer perfil, vê as
        // dela; na unidade requisitante, também as recebidas (366) e os DFDs (367). Contratações ainda é protótipo, só para a CGLIC.
        id: 'pca-demandas',
        label: 'Demandas',
        icon: ClipboardList,
        route: '/pca/demandas',
        status: 'active',
        matchPrefixes: ['/pca/demandas'],
        allowedRoles: ['admin', 'gestor_pca', 'demandante'],
        pontoFocal: true
      }
    ]
  },
  {
    // Licitação (migration 360; protótipo aprovado em 28/12/2026). Por enquanto só o coordenador vê: o módulo abre para as
    // EPCs quando os processos e o Início › Licitação entrarem (entregas 2 e 3).
    id: 'licitacao',
    label: 'Licitação',
    icon: Gavel,
    status: 'active',
    children: [
      {
        // Equipes de Planejamento da Contratação, cadastradas pela portaria.
        id: 'licitacao-epcs',
        label: 'EPCs',
        icon: UsersRound,
        route: '/licitacao/epcs',
        status: 'active',
        matchPrefixes: ['/licitacao/epcs'],
        allowedRoles: ['admin']
      }
    ]
  },
  {
    id: 'carteira',
    label: 'Atas e Contratos',
    icon: Files,
    status: 'active',
    children: [
      {
        // Atas em duas linhas, como o Início (pedido de 29/10/2026): "Atas · Contratos · Itens" e, embaixo da aba
        // Atas, "Registradas · A montar". Quem não monta ata vê só a primeira linha.
        id: 'atas-consulta',
        label: 'Registradas',
        icon: Package,
        route: '/atas',
        status: 'active',
        matchPrefixes: ['/atas', '/atas/detalhe'],
        excludePrefixes: ['/atas/distribuicao', '/atas/montar'],
        allowedRoles: ['admin', 'gestor', 'gestor_saldos', 'gestor_emendas', 'leitor'],
        group: 'Atas'
      },
      {
        // Pregões homologados sem ata (migration 238): quem monta a ata é o gestor da ata ou o coordenador (D8).
        id: 'atas-a-montar',
        label: 'A montar',
        icon: FileSignature,
        route: '/atas/montar',
        status: 'active',
        matchPrefixes: ['/atas/montar'],
        allowedRoles: ['admin', 'gestor'],
        group: 'Atas',
        contagem: 'atas-a-montar',
        filtrosProprios: true
      },
      {
        id: 'contratos-acompanhamento',
        label: 'Contratos',
        icon: FileText,
        route: '/contratos',
        status: 'active',
        matchPrefixes: ['/contratos'],
        // Gestor de saldo cuida da alocação: sem contratos (o empenhado por unidade fica na Alocação e no Item).
        allowedRoles: ['admin', 'gestor', 'leitor', 'gestor_fiscalizacao'],
        group: 'Contratos'
      },
      {
        id: 'itens-carteira',
        label: 'Itens',
        icon: ListChecks,
        route: '/itens',
        status: 'active',
        matchPrefixes: ['/itens'],
        allowedRoles: ['admin', 'gestor', 'gestor_saldos', 'gestor_emendas', 'leitor'],
        group: 'Itens'
      }
    ]
  },
  {
    // Quanto de cada item da ata vai para cada unidade interna (trabalho do gestor de saldos).
    id: 'alocacao',
    label: 'Alocação',
    icon: Boxes,
    status: 'active',
    parentId: 'carteira',
    children: [
      {
        id: 'alocacao-itens',
        label: 'Itens às unidades',
        icon: Boxes,
        route: '/alocacao',
        status: 'active',
        matchPrefixes: ['/alocacao'],
        // Gestor de atas e contratos e consulta só olhariam a fila: o alocado já aparece na Carteira › Itens e no Item 360.
        allowedRoles: ['admin', 'gestor_saldos']
      }
    ]
  },
  {
    // Filas de vínculo: ligar uma coisa à outra. "Distribuição" (Início) fica só com atas e contratos para gestores.
    // A consulta fica de fora: são filas de trabalho, e o vínculo feito já aparece na Carteira e nas telas 360.
    id: 'vinculacao',
    label: 'Vínculos',
    icon: Link2,
    status: 'active',
    parentId: 'carteira',
    children: [
      {
        id: 'vinculacao-contratos',
        label: 'Contratos à ata',
        icon: FileText,
        route: '/vinculacao/contratos',
        status: 'active',
        matchPrefixes: ['/vinculacao/contratos'],
        allowedRoles: ['admin', 'gestor']
      },
      {
        id: 'vinculacao-empenhos-contrato',
        label: 'Empenhos ao contrato',
        icon: FileSignature,
        route: '/vinculacao/empenhos-contrato',
        status: 'active',
        matchPrefixes: ['/vinculacao/empenhos-contrato', '/vinculacao/notas-fora-do-contrato'],
        allowedRoles: ['admin', 'gestor']
      },
      {
        id: 'vinculacao-empenhos-itens',
        label: 'Empenhos aos itens',
        icon: FileSpreadsheet,
        route: '/vinculacao/empenhos-itens',
        status: 'active',
        matchPrefixes: ['/vinculacao/empenhos-itens'],
        allowedRoles: ['admin', 'gestor']
      }
    ]
  },
  {
    // Fiscalização de contratos pela SFC/CGLIC (migration 260): a área de trabalho, como Emendas; o Painel e a
    // Distribuição ficam no Início.
    id: 'fiscalizacao',
    label: 'Fiscalização',
    icon: ClipboardCheck,
    status: 'active',
    // Abas na ordem decidida em 11/11/2026: Programas (cadastro da migration 265) · Contratos · Beneficiários · Itens;
    // abre em Contratos, a fila de trabalho do fiscal.
    entradaId: 'fiscalizacao-contratos',
    children: [
      {
        id: 'fiscalizacao-programas',
        label: 'Programas',
        icon: Network,
        route: '/fiscalizacao/programas',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/programas'],
        allowedRoles: ['admin', 'gestor_fiscalizacao', 'leitor']
      },
      {
        id: 'fiscalizacao-contratos',
        label: 'Contratos',
        icon: FileText,
        route: '/fiscalizacao/contratos',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/contratos'],
        allowedRoles: ['admin', 'gestor_fiscalizacao', 'leitor']
      },
      {
        id: 'fiscalizacao-beneficiarios',
        label: 'Beneficiários',
        icon: Building2,
        route: '/fiscalizacao/beneficiarios',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/beneficiarios'],
        allowedRoles: ['admin', 'gestor_fiscalizacao', 'leitor']
      },
      {
        id: 'fiscalizacao-itens',
        label: 'Itens',
        icon: Boxes,
        route: '/fiscalizacao/itens',
        status: 'active',
        matchPrefixes: ['/fiscalizacao/itens', '/fiscalizacao/entregas'],
        allowedRoles: ['admin', 'gestor_fiscalizacao', 'leitor']
      }
    ]
  },
  {
    // Emendas parlamentares (migration 155): só o gestor de emendas (CAEP) e o coordenador alteram; a consulta lê.
    id: 'emendas',
    label: 'Emendas',
    icon: ScrollText,
    status: 'active',
    // Abas na ordem da cadeia (Parlamentares → Emendas → Pedidos → Itens); o trabalho do dia a dia segue abrindo em Pedidos.
    entradaId: 'emendas-pedidos',
    children: [
      {
        // Parlamentares (protótipo aprovado em 27/10/2026): a linha abre o Parlamentar 360, que também acende Emendas.
        id: 'emendas-parlamentares',
        label: 'Parlamentares',
        icon: Users,
        route: '/emendas/parlamentares',
        status: 'active',
        matchPrefixes: ['/emendas/parlamentares'],
        allowedRoles: ['admin', 'gestor_emendas', 'leitor']
      },
      {
        // Emendas (protótipo aprovado em 27/10/2026): a linha abre a Emenda 360, que também acende Emendas.
        id: 'emendas-emendas',
        label: 'Emendas',
        icon: FileText,
        route: '/emendas/emendas',
        status: 'active',
        matchPrefixes: ['/emendas/emendas'],
        allowedRoles: ['admin', 'gestor_emendas', 'leitor']
      },
      {
        id: 'emendas-pedidos',
        label: 'Pedidos',
        icon: ClipboardList,
        route: '/emendas/pedidos',
        status: 'active',
        matchPrefixes: ['/emendas/pedidos'],
        allowedRoles: ['admin', 'gestor_emendas', 'leitor']
      },
      {
        id: 'emendas-itens',
        label: 'Itens',
        icon: Boxes,
        route: '/emendas/itens',
        status: 'active',
        matchPrefixes: ['/emendas/itens'],
        allowedRoles: ['admin', 'gestor_emendas', 'leitor']
      }
    ]
  },
  {
    id: 'execucao-financeira',
    label: 'Financeiro',
    icon: Landmark,
    status: 'active',
    parentId: 'carteira',
    children: [
      {
        id: 'execucao-empenhos',
        label: 'Empenhos',
        icon: FileSpreadsheet,
        route: '/empenhos',
        status: 'active',
        matchPrefixes: ['/empenhos'],
        // Gestor de saldo fica fora do Financeiro: o empenhado que ele usa já aparece no Item e na Alocação.
        // O gestor de fiscalização consulta (sem gravar), como a consulta: acompanha o pagamento dos contratos que fiscaliza.
        allowedRoles: ['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']
      },
      {
        id: 'execucao-pagamentos',
        label: 'Pagamentos',
        icon: Receipt,
        status: 'active',
        route: '/pagamentos',
        matchPrefixes: ['/pagamentos'],
        allowedRoles: ['admin', 'gestor', 'leitor', 'gestor_fiscalizacao']
      }
    ]
  },
  {
    id: 'configuracoes',
    label: 'Ajustes',
    icon: Settings,
    status: 'active',
    placement: 'bottom',
    children: [
      {
        id: 'admin-usuarios',
        label: 'Usuários e Servidores',
        icon: Users,
        route: '/admin/usuarios',
        status: 'active',
        group: 'Acesso',
        matchPrefixes: ['/admin/usuarios'],
        allowedRoles: ['admin']
      },
      {
        id: 'admin-perfis',
        label: 'Perfis e Permissões',
        icon: KeyRound,
        route: '/admin/perfis',
        status: 'active',
        group: 'Acesso',
        matchPrefixes: ['/admin/perfis'],
        allowedRoles: ['admin']
      },
      {
        // Carga do CSV do PCA exportado do PGC: fonte de dados do Planejamento, fica em Ajustes (14/12/2026).
        id: 'pca-cargas',
        label: 'Cargas',
        icon: Upload,
        route: '/pca/cargas',
        status: 'active',
        group: 'Planejamento',
        matchPrefixes: ['/pca/cargas'],
        allowedRoles: ['admin', 'gestor_pca', 'leitor']
      },
      {
        // De-para da área do PGC para a unidade interna: cadastro do Planejamento, fica em Ajustes (14/12/2026).
        id: 'pca-areas',
        label: 'Áreas',
        icon: Building,
        route: '/pca/areas',
        status: 'active',
        group: 'Planejamento',
        matchPrefixes: ['/pca/areas'],
        allowedRoles: ['admin', 'gestor_pca', 'leitor']
      },
      {
        // Pessoas de cada unidade requisitante e das unidades abaixo, na coleta de demandas (migration 366).
        id: 'pca-pontos-focais',
        label: 'Pontos focais',
        icon: UserCheck,
        route: '/pca/pontos-focais',
        status: 'active',
        group: 'Planejamento',
        matchPrefixes: ['/pca/pontos-focais'],
        allowedRoles: ['admin', 'gestor_pca']
      },
      {
        // Etapas acompanhadas e a atividade obrigatória que conclui cada uma (migration 360).
        id: 'config-etapas-licitacao',
        label: 'Etapas da licitação',
        icon: ListTodo,
        route: '/configuracoes/etapas-licitacao',
        status: 'active',
        group: 'Licitação',
        matchPrefixes: ['/configuracoes/etapas-licitacao'],
        allowedRoles: ['admin']
      },
      {
        // Atividades e dias úteis de cada modelo de cronograma da licitação (migration 360).
        id: 'config-cronogramas',
        label: 'Modelos de cronograma',
        icon: CalendarClock,
        route: '/configuracoes/cronogramas',
        status: 'active',
        group: 'Licitação',
        matchPrefixes: ['/configuracoes/cronogramas'],
        allowedRoles: ['admin']
      },
      {
        id: 'config-modelos',
        label: 'Modelos de Gestão',
        icon: Sliders,
        route: '/configuracoes/modelos',
        status: 'active',
        group: 'Atas e Contratos',
        matchPrefixes: ['/configuracoes/modelos'],
        allowedRoles: ['admin', 'gestor']
      },
      {
        id: 'admin-regras-alertas',
        label: 'Regras de Alertas',
        icon: BellRing,
        route: '/admin/regras-alertas',
        status: 'active',
        group: 'Atas e Contratos',
        matchPrefixes: ['/admin/regras-alertas'],
        allowedRoles: ['admin']
      },
      {
        id: 'admin-feriados',
        label: 'Feriados',
        icon: CalendarOff,
        route: '/admin/feriados',
        status: 'active',
        group: 'Atas e Contratos',
        matchPrefixes: ['/admin/feriados'],
        allowedRoles: ['admin']
      },
      {
        // GTI do ComprasSUSP de cada órgão participante (migration 139). Confirma: só o coordenador (admin).
        id: 'admin-grupos-uasgs',
        label: 'Grupos das UASGs',
        icon: Network,
        route: '/admin/grupos-uasgs',
        status: 'active',
        group: 'Atas e Contratos',
        matchPrefixes: ['/admin/grupos-uasgs'],
        allowedRoles: ['admin', 'gestor', 'gestor_saldos', 'leitor']
      },
      {
        // Cadastro das unidades internas usadas na alocação de itens. Edição: admin, gestor_saldos e gestor_pca.
        id: 'admin-unidades-internas',
        label: 'Unidades Internas',
        icon: Building2,
        route: '/admin/departamentos',
        status: 'active',
        group: 'Atas e Contratos',
        matchPrefixes: ['/admin/departamentos'],
        allowedRoles: ['admin', 'gestor', 'gestor_saldos', 'gestor_pca', 'leitor']
      },
      {
        // Cadastro dos programas da Fiscalização (migration 265), no grupo Fiscalização.
        id: 'config-programas',
        label: 'Programas',
        icon: Network,
        route: '/configuracoes/programas',
        status: 'active',
        group: 'Fiscalização',
        matchPrefixes: ['/configuracoes/programas'],
        allowedRoles: ['admin', 'gestor_fiscalizacao']
      },
      {
        // Cadastro de apoio das emendas: fica em Ajustes, longe do trabalho do dia (Pedidos, Itens, Kits).
        id: 'emendas-beneficiarios',
        label: 'Beneficiários',
        icon: Building,
        route: '/emendas/beneficiarios',
        status: 'active',
        group: 'Emendas',
        matchPrefixes: ['/emendas/beneficiarios'],
        allowedRoles: ['admin', 'gestor_emendas', 'leitor']
      },
      {
        // Conselho de cada beneficiário (migration 218): base da coluna Captação principal das telas de Pedidos.
        id: 'emendas-grupos-beneficiarios',
        label: 'Grupos dos beneficiários',
        icon: Network,
        route: '/emendas/grupos-beneficiarios',
        status: 'active',
        group: 'Emendas',
        matchPrefixes: ['/emendas/grupos-beneficiarios'],
        allowedRoles: ['admin', 'gestor_emendas', 'leitor']
      },
      {
        // Assessoria parlamentar dos órgãos estaduais (migration 205): contatos para a emenda sem pedido.
        id: 'emendas-aspar',
        label: 'ASPAR dos órgãos',
        icon: Contact,
        route: '/emendas/aspar',
        status: 'active',
        group: 'Emendas',
        matchPrefixes: ['/emendas/aspar'],
        allowedRoles: ['admin', 'gestor_emendas']
      }
    ]
  }
];

/** Primeira tela do perfil ao entrar no sistema: o gestor de emendas tem o próprio Início. */
export function rotaInicialDoPerfil(role: AppRole | null): string {
  if (role === 'gestor_emendas') return '/emendas/inicio';
  if (role === 'gestor_fiscalizacao') return '/fiscalizacao/inicio';
  if (role === 'gestor_pca') return '/pca/inicio';
  if (role === 'demandante') return '/pca/demandas';
  return '/instrumentos';
}

/**
 * Área cujas abas aparecem no topo da página: só nas páginas de lista (rota igual
 * à de uma aba). Telas de detalhe (Ata 360, Contrato 360, Item) têm as próprias abas
 * e não recebem as da área. Recebe a árvore já filtrada pelo perfil.
 */
export function findAreaForTabs(items: NavItem[], pathname: string): NavItem | null {
  return items.find((area) => area.children?.some((child) => child.route === pathname)) ?? null;
}

/**
 * Filtra a árvore de navegação pela role real do usuário (fonte: AuthContext,
 * resolvida do backend). Regras (Fase Frontend RBAC):
 *   - item sem `allowedRoles` -> público para qualquer usuário autenticado;
 *   - item com `allowedRoles` -> só aparece se `role` estiver na lista;
 *   - `role === null` (não resolvida ou ausente) -> só itens públicos aparecem
 *     (mesmo princípio fail-closed do backend: ausência de role = ausência
 *     de autoridade);
 *   - grupo com `children` desaparece inteiramente se, após o filtro, nenhum
 *     filho sobrar — nunca é exibido um grupo vazio.
 */
export function filterNavigationByRole(items: NavItem[], role: AppRole | null, pontoFocal = false): NavItem[] {
  const isAllowed = ({ allowedRoles, pontoFocal: abreAoPontoFocal }: NavItem): boolean => {
    if (!allowedRoles || (pontoFocal && abreAoPontoFocal)) return true;
    return role !== null && allowedRoles.includes(role);
  };

  return items.reduce<NavItem[]>((acc, item) => {
    if (item.children && item.children.length > 0) {
      const filteredChildren = filterNavigationByRole(item.children, role, pontoFocal);
      if (filteredChildren.length > 0) {
        acc.push({ ...item, children: filteredChildren });
      }
      return acc;
    }

    if (isAllowed(item)) {
      acc.push(item);
    }
    return acc;
  }, []);
}

export interface BreadcrumbEntry {
  label: string;
  route?: string;
}

const staticRouteLabels: Record<string, string> = {
  '/instrumentos': 'Início',
  '/atas': 'Carteira de Atas',
  '/atas/montar': 'Atas a montar',
  '/itens': 'Carteira de Itens',
  '/atas/distribuicao': 'Distribuição',
  '/contratos': 'Carteira de Contratos',
  '/configuracoes/modelos': 'Modelos de Gestão',
  '/configuracoes/programas': 'Programas',
  '/pagamentos': 'Pagamentos',
  '/empenhos': 'Empenhos',
  '/vinculacao/contratos': 'Contratos à ata',
  '/vinculacao/empenhos-itens': 'Empenhos aos itens',
  '/vinculacao/empenhos-contrato': 'Empenhos ao contrato',
  '/alocacao': 'Alocação',
  '/admin/departamentos': 'Unidades Internas',
  '/admin/usuarios': 'Usuários e Servidores',
  '/admin/perfis': 'Perfis e Permissões'
};

export function getBreadcrumbs(pathname: string): BreadcrumbEntry[] {
  if (pathname === '/' || pathname === '/instrumentos') {
    return [{ label: 'Início' }];
  }

  // Item de topo do menu: não herda o "Carteira de Atas" do prefixo /atas da rota.
  if (pathname === '/atas/distribuicao') {
    return [
      { label: 'Início', route: '/instrumentos' },
      { label: 'Distribuição', route: '/atas/distribuicao' }
    ];
  }

  const segments = pathname.split('/').filter(Boolean);
  const crumbs: BreadcrumbEntry[] = [{ label: 'Início', route: '/instrumentos' }];
  let accPath = '';

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    accPath += `/${segment}`;
    const label = staticRouteLabels[accPath];
    if (label) {
      crumbs.push({ label, route: accPath });
    } else if (segments[i - 1] === 'contratos') {
      crumbs.push({ label: `Contrato ${decodeURIComponent(segment)}`, route: accPath });
    } else if (segments[i - 1] === 'detalhe' && segments[i - 2] === 'atas') {
      // Chave "00059/2025-200331": o rótulo mostra só o número da Ata.
      crumbs.push({ label: `Ata ${decodeURIComponent(segment).replace(/-\d{6}$/, '')}`, route: accPath });
    } else if (segments[i - 1] === 'itens' && segments[i - 3] === 'detalhe' && segments[i - 4] === 'atas') {
      crumbs.push({ label: `Item ${decodeURIComponent(segment)}`, route: accPath });
    }
  }

  return crumbs;
}
