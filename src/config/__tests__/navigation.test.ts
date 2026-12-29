import { describe, it, expect } from 'vitest';
import { navigationConfig, getBreadcrumbs, filterNavigationByRole, findAreaForTabs, rotaInicialDoPerfil } from '../navigation';
import { areaTarget, isExactChildActive, isItemActive } from '../../components/layout/Sidebar';

function flatLabels(items: ReturnType<typeof filterNavigationByRole>): string[] {
  return items.flatMap((item) => [item.label, ...(item.children?.map((c) => c.label) || [])]);
}

describe('Navigation Config & Breadcrumbs — Fase 9-C2 Shell & Navegação', () => {
  describe('Menu chave com 4 áreas e páginas como abas', () => {
    it('deve conter as 10 áreas do menu chave, com Ajustes no pé', () => {
      expect(navigationConfig.map((item) => item.id)).toEqual([
        'visao-geral',
        'pca',
        'licitacao',
        'carteira',
        'alocacao',
        'vinculacao',
        'fiscalizacao',
        'emendas',
        'execucao-financeira',
        'configuracoes'
      ]);
      expect(navigationConfig.map((item) => item.label)).toEqual(['Início', 'Planejamento', 'Licitação', 'Atas e Contratos', 'Alocação', 'Vínculos', 'Fiscalização', 'Emendas', 'Financeiro', 'Ajustes']);
      expect(navigationConfig.find((i) => i.id === 'configuracoes')?.placement).toBe('bottom');
      expect(navigationConfig.every((i) => (i.children?.length ?? 0) > 0)).toBe(true);
    });

    it('Início tem os grupos na ordem do menu lateral e continua abrindo em Atas e Contratos; o Painel próprio de cada gestor fica sem grupo', () => {
      const area = navigationConfig.find((i) => i.id === 'visao-geral')!;
      expect(area.children!.map((c) => [c.label, c.route, c.group])).toEqual([
        ['Painel', '/pca/inicio', undefined],
        ['Painel', '/pca/inicio', 'Planejamento'],
        ['Painel', '/instrumentos', 'Atas e Contratos'],
        ['Distribuição', '/atas/distribuicao', 'Atas e Contratos'],
        ['Painel', '/fiscalizacao/inicio', undefined],
        ['Painel', '/fiscalizacao/inicio', 'Fiscalização'],
        ['Distribuição', '/fiscalizacao/distribuicao', 'Fiscalização'],
        ['Painel', '/emendas/inicio', undefined],
        ['Painel', '/emendas/inicio', 'Emendas']
      ]);
      expect(area.children!.find((c) => c.route === '/instrumentos')!.matchPrefixes).toContain('/prazos');
      const inicioDe = (role: Parameters<typeof filterNavigationByRole>[1]) => areaTarget(filterNavigationByRole(navigationConfig, role).find((i) => i.id === 'visao-geral')!);
      expect(inicioDe('admin')).toBe('/instrumentos');
      expect(inicioDe('leitor')).toBe('/instrumentos');
      expect(inicioDe('gestor_pca')).toBe('/pca/inicio');
    });

    it('Carteira tem as abas Atas (Registradas · A montar), Contratos e Itens (unidade interna e órgão partícipe são filtros)', () => {
      const area = navigationConfig.find((i) => i.id === 'carteira')!;
      expect(area.children!.map((c) => [c.group, c.label, c.route])).toEqual([
        ['Atas', 'Registradas', '/atas'],
        ['Atas', 'A montar', '/atas/montar'],
        ['Contratos', 'Contratos', '/contratos'],
        ['Itens', 'Itens', '/itens']
      ]);
    });

    it('Alocação tem uma página só (itens às unidades); Vínculos tem as três filas de vínculo na ordem do caminho', () => {
      const alocacao = navigationConfig.find((i) => i.id === 'alocacao')!;
      expect(alocacao.children!.map((c) => [c.label, c.route])).toEqual([['Itens às unidades', '/alocacao']]);
      const area = navigationConfig.find((i) => i.id === 'vinculacao')!;
      expect(area.children!.map((c) => [c.label, c.route])).toEqual([
        ['Contratos à ata', '/vinculacao/contratos'],
        ['Empenhos ao contrato', '/vinculacao/empenhos-contrato'],
        ['Empenhos aos itens', '/vinculacao/empenhos-itens']
      ]);
      // O gestor de saldos vê a Alocação e não os Vínculos.
      const saldos = filterNavigationByRole(navigationConfig, 'gestor_saldos').map((i) => i.id);
      expect(saldos).toContain('alocacao');
      expect(saldos).not.toContain('vinculacao');
      // Gestor de atas e contratos e consulta não veem a Alocação (lá só consultariam); só o coordenador e o gestor de saldo.
      expect(filterNavigationByRole(navigationConfig, 'gestor').map((i) => i.id)).not.toContain('alocacao');
      expect(filterNavigationByRole(navigationConfig, 'leitor').map((i) => i.id)).not.toContain('alocacao');
      // Página única: a área não mostra abas no topo.
      expect(findAreaForTabs(filterNavigationByRole(navigationConfig, 'admin'), '/alocacao')?.children).toHaveLength(1);
    });

    it('Financeiro tem as abas Empenhos e Pagamentos (a previsão é um botão em Pagamentos)', () => {
      const area = navigationConfig.find((i) => i.id === 'execucao-financeira')!;
      expect(area.children!.map((c) => [c.label, c.route])).toEqual([
        ['Empenhos', '/empenhos'],
        ['Pagamentos', '/pagamentos']
      ]);
      expect(area.children!.every((c) => c.status === 'active')).toBe(true);
    });

    it('Ajustes tem Acesso primeiro e depois as áreas, na ordem do menu lateral', () => {
      const area = navigationConfig.find((i) => i.id === 'configuracoes')!;
      expect(area.children!.map((c) => [c.label, c.route])).toEqual([
        ['Usuários e Servidores', '/admin/usuarios'],
        ['Perfis e Permissões', '/admin/perfis'],
        ['Cargas', '/pca/cargas'],
        ['Áreas', '/pca/areas'],
        ['Pontos focais', '/pca/pontos-focais'],
        ['Etapas da licitação', '/configuracoes/etapas-licitacao'],
        ['Modelos de cronograma', '/configuracoes/cronogramas'],
        ['Modelos de Gestão', '/configuracoes/modelos'],
        ['Regras de Alertas', '/admin/regras-alertas'],
        ['Feriados', '/admin/feriados'],
        ['Grupos das UASGs', '/admin/grupos-uasgs'],
        ['Unidades Internas', '/admin/departamentos'],
        ['Programas', '/configuracoes/programas'],
        ['Beneficiários', '/emendas/beneficiarios'],
        ['Grupos dos beneficiários', '/emendas/grupos-beneficiarios'],
        ['ASPAR dos órgãos', '/emendas/aspar']
      ]);
      const grupos = [...new Set(area.children!.map((c) => c.group))];
      expect(grupos).toEqual(['Acesso', 'Planejamento', 'Licitação', 'Atas e Contratos', 'Fiscalização', 'Emendas']);
      const menu = navigationConfig.map((i) => i.label);
      expect(menu.filter((l) => grupos.includes(l))).toEqual(grupos.slice(1));
    });

    it('Licitação só aparece para o coordenador até o módulo abrir para as EPCs', () => {
      expect(filterNavigationByRole(navigationConfig, 'admin').find((i) => i.id === 'licitacao')?.children?.map((c) => c.route)).toEqual(['/licitacao/epcs']);
      for (const role of ['gestor', 'gestor_saldos', 'gestor_emendas', 'gestor_fiscalizacao', 'gestor_pca', 'demandante', 'leitor'] as const) {
        const menu = filterNavigationByRole(navigationConfig, role);
        expect(menu.map((i) => i.id)).not.toContain('licitacao');
        expect(menu.find((i) => i.id === 'configuracoes')?.children?.map((c) => c.group) ?? []).not.toContain('Licitação');
      }
    });

    it('não deve conter itens legados isolados no menu (SEI, Exportar Excel, Prorrogações soltas)', () => {
      const allIds = navigationConfig.flatMap((i) => [i.id, ...(i.children?.map((c) => c.id) || [])]);
      expect(allIds).not.toContain('processos-sei');
      expect(allIds).not.toContain('execucao-exportar');
      expect(allIds).not.toContain('contratos-aditivos');
    });
  });

  describe('Abas da área (findAreaForTabs)', () => {
    it('mostra as abas da área só nas páginas de lista', () => {
      const admin = filterNavigationByRole(navigationConfig, 'admin');
      expect(findAreaForTabs(admin, '/atas')?.id).toBe('carteira');
      expect(findAreaForTabs(admin, '/contratos')?.id).toBe('carteira');
      expect(findAreaForTabs(admin, '/itens')?.id).toBe('carteira');
      expect(findAreaForTabs(admin, '/atas/distribuicao')?.id).toBe('visao-geral');
      expect(findAreaForTabs(admin, '/admin/feriados')?.id).toBe('configuracoes');
      expect(findAreaForTabs(admin, '/admin/departamentos')?.id).toBe('configuracoes');
    });

    it('telas de detalhe (Ata 360, Item, Contrato 360) e subpáginas não recebem as abas da área', () => {
      const admin = filterNavigationByRole(navigationConfig, 'admin');
      expect(findAreaForTabs(admin, '/atas/detalhe/00011%2F2026-200331')).toBeNull();
      expect(findAreaForTabs(admin, '/atas/detalhe/00011%2F2026-200331/itens/00003')).toBeNull();
      expect(findAreaForTabs(admin, '/contratos/200331-00015-2026')).toBeNull();
    });

    it('o gestor vê o Início com uma aba só (sem Distribuição)', () => {
      const gestor = filterNavigationByRole(navigationConfig, 'gestor');
      expect(findAreaForTabs(gestor, '/instrumentos')?.children?.map((c) => c.label)).toEqual(['Painel']);
    });
  });

  describe('Geração de Breadcrumbs Hierárquicos', () => {
    it('deve gerar breadcrumb para a rota raiz / (redireciona para /instrumentos)', () => {
      const crumbs = getBreadcrumbs('/');
      expect(crumbs).toEqual([{ label: 'Início' }]);
    });

    it('deve gerar breadcrumb para /instrumentos (Início)', () => {
      const crumbs = getBreadcrumbs('/instrumentos');
      expect(crumbs).toEqual([{ label: 'Início' }]);
    });

    it('deve gerar breadcrumb para /prazos (rota legada, redireciona para /instrumentos)', () => {
      const crumbs = getBreadcrumbs('/prazos');
      expect(crumbs).toEqual([{ label: 'Início', route: '/instrumentos' }]);
    });

    it('deve gerar breadcrumb para /contratos', () => {
      const crumbs = getBreadcrumbs('/contratos');
      expect(crumbs).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Carteira de Contratos', route: '/contratos' }
      ]);
    });

    it('deve gerar breadcrumb dinâmico para a rota dedicada /contratos/:contractKey', () => {
      const crumbs = getBreadcrumbs('/contratos/200331-00015-2026');
      expect(crumbs).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Carteira de Contratos', route: '/contratos' },
        { label: 'Contrato 200331-00015-2026', route: '/contratos/200331-00015-2026' }
      ]);
    });

    it('deve gerar breadcrumb para /pagamentos', () => {
      const crumbs = getBreadcrumbs('/pagamentos');
      expect(crumbs).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Pagamentos', route: '/pagamentos' }
      ]);
    });

    it('deve gerar breadcrumb para /empenhos', () => {
      const crumbs = getBreadcrumbs('/empenhos');
      expect(crumbs).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Empenhos', route: '/empenhos' }
      ]);
    });

    it('deve gerar breadcrumb para /atas, subrotas e itens', () => {
      expect(getBreadcrumbs('/atas')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Carteira de Atas', route: '/atas' }
      ]);
      expect(getBreadcrumbs('/itens')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Carteira de Itens', route: '/itens' }
      ]);
      expect(getBreadcrumbs('/atas/distribuicao')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Distribuição', route: '/atas/distribuicao' }
      ]);
      expect(getBreadcrumbs('/configuracoes/modelos')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Modelos de Gestão', route: '/configuracoes/modelos' }
      ]);
    });

    it('deve gerar breadcrumb dinâmico para a rota dedicada /atas/detalhe/:ataKey', () => {
      const crumbs = getBreadcrumbs('/atas/detalhe/00011%2F2026-200331');
      expect(crumbs).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Carteira de Atas', route: '/atas' },
        { label: 'Ata 00011/2026', route: '/atas/detalhe/00011%2F2026-200331' }
      ]);
    });

    it('deve gerar breadcrumb Carteira › Ata › Item para o endereço próprio do item', () => {
      expect(getBreadcrumbs('/atas/detalhe/00011%2F2026-200331/itens/00003')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Carteira de Atas', route: '/atas' },
        { label: 'Ata 00011/2026', route: '/atas/detalhe/00011%2F2026-200331' },
        { label: 'Item 00003', route: '/atas/detalhe/00011%2F2026-200331/itens/00003' }
      ]);
    });

    it('deve gerar breadcrumb para rotas de administração', () => {
      expect(getBreadcrumbs('/admin/usuarios')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Usuários e Servidores', route: '/admin/usuarios' }
      ]);
      expect(getBreadcrumbs('/admin/perfis')).toEqual([
        { label: 'Início', route: '/instrumentos' },
        { label: 'Perfis e Permissões', route: '/admin/perfis' }
      ]);
    });
  });

  describe('Match Prefixes para Destaque Ativo de Navegação', () => {
    const area = (id: string) => navigationConfig.find((item) => item.id === id)!;
    const child = (areaId: string, id: string) => area(areaId).children!.find((c) => c.id === id)!;

    it('mantém Contratos ativo na tela 360° do contrato (/contratos/:id)', () => {
      const pathname = '/contratos/50_2024';
      expect(isExactChildActive(child('carteira', 'contratos-acompanhamento'), pathname)).toBe(true);
      expect(isItemActive(area('carteira'), pathname)).toBe(true);
    });

    it('deve incluir matchPrefixes nas rotas do Financeiro', () => {
      expect(child('execucao-financeira', 'execucao-pagamentos').matchPrefixes).toContain('/pagamentos');
      expect(child('execucao-financeira', 'execucao-empenhos').matchPrefixes).toContain('/empenhos');
    });

    it('em /itens só Itens fica selecionada, sem Atas nem Contratos', () => {
      const pathname = '/itens';
      expect(isExactChildActive(child('carteira', 'itens-carteira'), pathname)).toBe(true);
      expect(isExactChildActive(child('carteira', 'atas-consulta'), pathname)).toBe(false);
      expect(isExactChildActive(child('carteira', 'contratos-acompanhamento'), pathname)).toBe(false);
      expect(isItemActive(area('carteira'), pathname)).toBe(true);
    });

    it('em /atas/distribuicao só o Início fica ativa, sem acender a Carteira', () => {
      const pathname = '/atas/distribuicao';
      expect(isItemActive(area('visao-geral'), pathname)).toBe(true);
      expect(isItemActive(area('carteira'), pathname)).toBe(false);
    });

    it('em /configuracoes/modelos só Ajustes fica ativa', () => {
      const pathname = '/configuracoes/modelos';
      expect(isExactChildActive(child('configuracoes', 'config-modelos'), pathname)).toBe(true);
      expect(isItemActive(area('configuracoes'), pathname)).toBe(true);
      expect(isItemActive(area('carteira'), pathname)).toBe(false);
    });

    it('a Ata 360 mantém a Carteira ativa', () => {
      expect(isItemActive(area('carteira'), '/atas/detalhe/00011%2F2026-200331')).toBe(true);
    });

    it('o cadastro de unidades internas fica em Ajustes, não na Carteira', () => {
      expect(isItemActive(area('configuracoes'), '/admin/departamentos')).toBe(true);
      expect(isItemActive(area('carteira'), '/admin/departamentos')).toBe(false);
    });
  });

  describe('filterNavigationByRole — Autorização de Navegação por Perfil (Fase Frontend RBAC)', () => {
    it('Coordenador (admin) vê o menu completo, incluindo Usuários, Perfis e Itens', () => {
      const visible = filterNavigationByRole(navigationConfig, 'admin');
      const labels = flatLabels(visible);

      expect(labels).toContain('Início');
      expect(labels).toContain('Itens');
      expect(labels).toContain('Modelos de Gestão');
      expect(labels).toContain('Distribuição');
      expect(labels).toContain('Usuários e Servidores');
      expect(labels).toContain('Perfis e Permissões');
    });

    it('Gestor de Contratos (gestor) vê Atas, Contratos e Itens, mas NÃO vê Usuários ou Perfis', () => {
      const visible = filterNavigationByRole(navigationConfig, 'gestor');
      const labels = flatLabels(visible);

      expect(labels).toContain('Início');
      expect(labels).toContain('Registradas');
      expect(labels).toContain('A montar');
      expect(labels).toContain('Contratos');
      expect(labels).toContain('Itens');
      expect(labels).toContain('Modelos de Gestão');
      expect(labels).toContain('Pagamentos');
      expect(labels).toContain('Empenhos');

      // A distribuição por gestor é visão de coordenação: o gestor já vê só a própria carteira.
      expect(labels).not.toContain('Distribuição');
      expect(labels).not.toContain('Usuários e Servidores');
      expect(labels).not.toContain('Perfis e Permissões');

      // Ajustes aparece para o gestor com os modelos de gestão e a consulta dos grupos das UASGs e das unidades internas
      const config = visible.find((i) => i.id === 'configuracoes');
      expect(config?.children?.map((c) => c.label)).toEqual(['Modelos de Gestão', 'Grupos das UASGs', 'Unidades Internas']);
    });

    it('Gestor de Saldo (gestor_saldos) vê Início (restrita a saldos), Atas e Itens — sem Contratos, Financeiro, Usuários ou Perfis', () => {
      const visible = filterNavigationByRole(navigationConfig, 'gestor_saldos');
      const labels = flatLabels(visible);

      expect(labels).toContain('Itens');
      expect(labels).not.toContain('Distribuição');

      expect(labels).toContain('Início');
      expect(labels).toContain('Registradas');
      // Carteira dele é Atas · Itens: contratos são do gestor da ata (o empenhado por unidade fica na Alocação e no Item)
      expect(visible.find((i) => i.id === 'carteira')?.children?.map((c) => c.label)).toEqual(['Registradas', 'Itens']);
      expect(labels).not.toContain('Contratos');
      expect(labels).not.toContain('Modelos de Gestão');
      // Ajustes aparece com a consulta dos grupos das UASGs e o cadastro de unidades internas, que ele mantém
      expect(visible.find((i) => i.id === 'configuracoes')?.children?.map((c) => c.label)).toEqual(['Grupos das UASGs', 'Unidades Internas']);
      expect(labels).not.toContain('Pagamentos');
      expect(labels).not.toContain('Empenhos');
      expect(labels).not.toContain('Usuários e Servidores');
      expect(labels).not.toContain('Perfis e Permissões');

      // Financeiro some do menu: Empenhos e Pagamentos ficam fechados para ele
      expect(labels).not.toContain('Financeiro');
      expect(labels).toContain('Atas e Contratos');
    });

    it('Gestor de Emendas (CAEP) vê o Início dele, Emendas, a Carteira só com Atas e Itens e Ajustes só com Beneficiários — sem Contratos, Alocação, Vínculos ou Financeiro', () => {
      const visible = filterNavigationByRole(navigationConfig, 'gestor_emendas');
      expect(visible.map((i) => i.id)).toEqual(['visao-geral', 'carteira', 'emendas', 'configuracoes']);
      expect(visible.find((i) => i.id === 'visao-geral')?.children?.map((c) => [c.label, c.route])).toEqual([['Painel', '/emendas/inicio']]);
      expect(visible.find((i) => i.id === 'carteira')?.children?.map((c) => c.label)).toEqual(['Registradas', 'Itens']);
      expect(visible.find((i) => i.id === 'emendas')?.children?.map((c) => [c.label, c.route])).toEqual([
        ['Parlamentares', '/emendas/parlamentares'],
        ['Emendas', '/emendas/emendas'],
        ['Pedidos', '/emendas/pedidos'],
        ['Itens', '/emendas/itens']
      ]);
      // As abas seguem a cadeia, mas o menu abre a área em Pedidos (trabalho do dia a dia)
      expect(areaTarget(visible.find((i) => i.id === 'emendas')!)).toBe('/emendas/pedidos');
      // Beneficiários é cadastro de apoio: fica em Ajustes, no grupo Emendas
      expect(visible.find((i) => i.id === 'configuracoes')?.children?.map((c) => [c.label, c.route, c.group])).toEqual([
        ['Beneficiários', '/emendas/beneficiarios', 'Emendas'],
        ['Grupos dos beneficiários', '/emendas/grupos-beneficiarios', 'Emendas'],
        ['ASPAR dos órgãos', '/emendas/aspar', 'Emendas']
      ]);
      expect(findAreaForTabs(visible, '/emendas/beneficiarios')?.id).toBe('configuracoes');
    });

    it('Demandante só vê Planejamento › Demandas e entra por ela', () => {
      const menu = filterNavigationByRole(navigationConfig, 'demandante');
      expect(menu.flatMap((i) => i.children?.map((c) => c.route) ?? [i.route])).toEqual(['/pca/demandas']);
      expect(rotaInicialDoPerfil('demandante')).toBe('/pca/demandas');
    });

    it('quem é ligado a uma unidade na coleta ganha Planejamento › Demandas, e nada mais, seja qual for o perfil', () => {
      const rotas = (pontoFocal: boolean) => filterNavigationByRole(navigationConfig, 'gestor', pontoFocal).flatMap((i) => i.children?.map((c) => c.route) ?? [i.route]);
      expect(rotas(false)).not.toContain('/pca/demandas');
      expect(rotas(true).filter((r) => !rotas(false).includes(r))).toEqual(['/pca/demandas']);
    });

    it('Gestor de PCA vê o Painel dele no Início e a área Planejamento (DFDs · Contratações · Itens · Execução · Demandas) e, em Ajustes, Cargas, Áreas, Pontos focais e Unidades Internas; a consulta também vê o PCA', () => {
      const menu = filterNavigationByRole(navigationConfig, 'gestor_pca');
      expect(menu.map((i) => i.id)).toEqual(['visao-geral', 'pca', 'configuracoes']);
      expect(menu[0].children?.map((c) => [c.label, c.route, c.group])).toEqual([['Painel', '/pca/inicio', undefined]]);
      expect(menu[1].children?.map((c) => [c.label, c.route])).toEqual([['DFDs', '/pca/dfds'], ['Contratações', '/pca/contratacoes'], ['Itens', '/pca/itens'], ['Execução', '/pca/execucao'], ['Demandas', '/pca/demandas']]);
      expect(filterNavigationByRole(navigationConfig, 'leitor').find((i) => i.id === 'pca')?.children?.some((c) => c.id === 'pca-demandas')).toBe(false);
      expect(menu[2].children?.map((c) => [c.label, c.route, c.group])).toEqual([['Cargas', '/pca/cargas', 'Planejamento'], ['Áreas', '/pca/areas', 'Planejamento'], ['Pontos focais', '/pca/pontos-focais', 'Planejamento'], ['Unidades Internas', '/admin/departamentos', 'Atas e Contratos']]);
      expect(rotaInicialDoPerfil('gestor_pca')).toBe('/pca/inicio');
      for (const role of ['admin', 'leitor'] as const) {
        const inicio = filterNavigationByRole(navigationConfig, role).find((i) => i.id === 'visao-geral');
        expect(inicio?.children?.find((c) => c.route === '/pca/inicio')?.group).toBe('Planejamento');
      }
      expect(filterNavigationByRole(navigationConfig, 'leitor').some((i) => i.id === 'pca')).toBe(true);
      expect(filterNavigationByRole(navigationConfig, 'admin').some((i) => i.id === 'pca')).toBe(true);
      for (const role of ['gestor', 'gestor_saldos', 'gestor_emendas', 'gestor_fiscalizacao'] as const) {
        expect(filterNavigationByRole(navigationConfig, role).some((i) => i.id === 'pca')).toBe(false);
      }
    });

    it('ao entrar, o gestor de emendas vai ao Início dele e os demais a Atas e Contratos', () => {
      expect(rotaInicialDoPerfil('gestor_emendas')).toBe('/emendas/inicio');
      for (const role of ['admin', 'gestor', 'gestor_saldos', 'leitor', null] as const) expect(rotaInicialDoPerfil(role)).toBe('/instrumentos');
    });

    it('o resumo das emendas aparece no Início do gestor de emendas, do coordenador e da consulta (Painel em todos), e de mais ninguém', () => {
      const inicioDoCoordenador = filterNavigationByRole(navigationConfig, 'admin').find((i) => i.id === 'visao-geral');
      expect(inicioDoCoordenador?.children?.map((c) => [c.label, c.route])).toEqual([
        ['Painel', '/pca/inicio'],
        ['Painel', '/instrumentos'],
        ['Distribuição', '/atas/distribuicao'],
        ['Painel', '/fiscalizacao/inicio'],
        ['Distribuição', '/fiscalizacao/distribuicao'],
        ['Painel', '/emendas/inicio']
      ]);
      const inicioDaConsulta = filterNavigationByRole(navigationConfig, 'leitor').find((i) => i.id === 'visao-geral');
      expect(inicioDaConsulta?.children?.map((c) => [c.label, c.route])).toEqual([
        ['Painel', '/pca/inicio'],
        ['Painel', '/instrumentos'],
        ['Painel', '/fiscalizacao/inicio'],
        ['Painel', '/emendas/inicio']
      ]);
      for (const role of ['gestor', 'gestor_saldos'] as const) {
        const inicio = filterNavigationByRole(navigationConfig, role).find((i) => i.id === 'visao-geral');
        expect(inicio?.children?.map((c) => c.route)).not.toContain('/emendas/inicio');
      }
    });

    it('o gestor de fiscalização vê o Painel dele no Início e só Contratos na Carteira; a Distribuição é do coordenador', () => {
      const menu = filterNavigationByRole(navigationConfig, 'gestor_fiscalizacao');
      expect(menu.find((i) => i.id === 'visao-geral')?.children?.map((c) => [c.label, c.route, c.group])).toEqual([['Painel', '/fiscalizacao/inicio', undefined]]);
      expect(menu.find((i) => i.id === 'carteira')?.children?.map((c) => c.route)).toEqual(['/contratos']);
      // Financeiro em consulta: acompanha empenhos e pagamentos dos contratos que fiscaliza.
      expect(menu.find((i) => i.id === 'execucao-financeira')?.children?.map((c) => c.route)).toEqual(['/empenhos', '/pagamentos']);
      expect(menu.find((i) => i.id === 'fiscalizacao')?.children?.map((c) => c.route)).toEqual(['/fiscalizacao/programas', '/fiscalizacao/contratos', '/fiscalizacao/beneficiarios', '/fiscalizacao/itens']);
      // O cadastro dos programas fica em Ajustes › Fiscalização, para o gestor de fiscalização e o admin.
      expect(menu.find((i) => i.id === 'configuracoes')?.children?.map((c) => c.route)).toContain('/configuracoes/programas');
      expect(filterNavigationByRole(navigationConfig, 'gestor').find((i) => i.id === 'configuracoes')?.children?.map((c) => c.route)).not.toContain('/configuracoes/programas');
      expect(filterNavigationByRole(navigationConfig, 'gestor').map((i) => i.id)).not.toContain('fiscalizacao');
      expect(menu.map((i) => i.id)).not.toContain('emendas');
      for (const role of ['gestor', 'gestor_saldos', 'gestor_emendas', 'leitor'] as const) {
        const inicio = filterNavigationByRole(navigationConfig, role).find((i) => i.id === 'visao-geral');
        expect(inicio?.children?.map((c) => c.route)).not.toContain('/fiscalizacao/distribuicao');
      }
    });

    it('Emendas fica fora do menu do gestor de atas e contratos e do gestor de saldo', () => {
      expect(filterNavigationByRole(navigationConfig, 'gestor').map((i) => i.id)).not.toContain('emendas');
      expect(filterNavigationByRole(navigationConfig, 'gestor_saldos').map((i) => i.id)).not.toContain('emendas');
      expect(filterNavigationByRole(navigationConfig, 'admin').map((i) => i.id)).toContain('emendas');
    });

    it('Consulta/Auditoria (leitor) consulta os módulos permitidos, sem Usuários, Perfis', () => {
      const visible = filterNavigationByRole(navigationConfig, 'leitor');
      const labels = flatLabels(visible);

      expect(labels).toContain('Início');
      expect(labels).toContain('Registradas');
      expect(labels).not.toContain('A montar');
      expect(labels).toContain('Contratos');
      expect(labels).toContain('Pagamentos');
      expect(labels).toContain('Empenhos');
      expect(labels).toContain('Itens');

      // Vínculos, Alocação e Distribuição são filas de trabalho: a consulta vê o resultado na Carteira e nas telas 360.
      // A Distribuição também mostra o nível de cada gestor, que fica só com o coordenador (25/10/2026).
      expect(labels).not.toContain('Distribuição');
      const areas = visible.map((i) => i.id);
      expect(areas).not.toContain('vinculacao');
      expect(areas).not.toContain('alocacao');
      expect(areas).toEqual(['visao-geral', 'pca', 'carteira', 'fiscalizacao', 'emendas', 'execucao-financeira', 'configuracoes']);

      expect(labels).not.toContain('Modelos de Gestão');
      // Ajustes aparece para o leitor só com as consultas dos grupos das UASGs, das unidades internas e dos beneficiários (e dos grupos deles)
      expect(visible.find((i) => i.id === 'configuracoes')?.children?.map((c) => c.label)).toEqual(['Cargas', 'Áreas', 'Grupos das UASGs', 'Unidades Internas', 'Beneficiários', 'Grupos dos beneficiários']);
      expect(labels).not.toContain('Usuários e Servidores');
      expect(labels).not.toContain('Perfis e Permissões');
    });

    it('role null (não resolvida ou ausente) só mostra itens públicos, nunca um grupo vazio', () => {
      const visible = filterNavigationByRole(navigationConfig, null);

      // Todo item hoje declara allowedRoles, então nada restrito deveria aparecer
      const labels = flatLabels(visible);
      expect(labels).not.toContain('Usuários e Servidores');
      expect(labels).not.toContain('Perfis e Permissões');
      expect(labels).not.toContain('Por unidade interna');

      // Nenhum grupo com children deve sobrar vazio
      visible.forEach((item) => {
        if (item.children) {
          expect(item.children.length).toBeGreaterThan(0);
        }
      });
    });

    it('itens sem allowedRoles permanecem públicos para qualquer role autenticada', () => {
      const semRestricao = { id: 'x', label: 'Público', status: 'active' as const };
      expect(filterNavigationByRole([semRestricao], 'leitor')).toHaveLength(1);
      expect(filterNavigationByRole([semRestricao], null)).toHaveLength(1);
    });
  });
});
