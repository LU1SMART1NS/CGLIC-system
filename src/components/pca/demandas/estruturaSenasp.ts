/** Organograma da SENASP de 2024 (Decreto nº 11.348/2023, alterado pela Portaria MJSP nº 690/2024), público. */
export interface DiretoriaSenasp { sigla: string; nome: string; coordenacoes: { nome: string; cg: string }[] }

export const ESTRUTURA_SENASP: DiretoriaSenasp[] = [
  { sigla: "GAB", nome: "Gabinete", coordenacoes: [
    { nome: "Coordenação de Apoio Técnico e Administrativo", cg: "" },
    { nome: "Coordenação de Planejamento Estratégico e Avaliação", cg: "" },
    { nome: "Coordenação de Análise Técnica e Integridade", cg: "" },
    { nome: "Coordenação de Relações Institucionais", cg: "" }
  ] },
  { sigla: "DSUSP", nome: "Diretoria do Sistema Único de Segurança Pública", coordenacoes: [
    { nome: "Coordenação de Promoção e Proteção de Direitos", cg: "Coordenação-Geral de Valorização Profissional" },
    { nome: "Coordenação de Saúde e Qualidade de Vida", cg: "Coordenação-Geral de Valorização Profissional" },
    { nome: "Coordenação de Políticas de Prevenção e Polícia Comunitária", cg: "Coordenação-Geral de Políticas de Prevenção à Violência e à Criminalidade" },
    { nome: "Coordenação de Políticas sobre Pessoas Desaparecidas", cg: "Coordenação-Geral de Políticas de Prevenção à Violência e à Criminalidade" },
    { nome: "Coordenação de Prevenção às Violências contra Mulheres", cg: "Coordenação-Geral de Políticas de Prevenção à Violência e à Criminalidade" },
    { nome: "Coordenação de Planejamento e Gestão", cg: "Coordenação-Geral de Governança e Gestão do SUSP" },
    { nome: "Coordenação de Acompanhamento e Monitoramento", cg: "Coordenação-Geral de Governança e Gestão do SUSP" },
    { nome: "Coordenação de Articulação Interfederativa", cg: "Coordenação-Geral de Governança e Gestão do SUSP" },
    { nome: "Coordenação de Normalização e Metrologia", cg: "Coordenação-Geral de Modernização Tecnológica" }
  ] },
  { sigla: "DGI", nome: "Diretoria de Gestão e Integração de Informações", coordenacoes: [
    { nome: "Coordenação de Gestão Administrativa", cg: "" },
    { nome: "Coordenação de Implantação, Suporte e Sustentação", cg: "Coordenação-Geral do Sistema Nacional de Informações de Segurança Pública" },
    { nome: "Coordenação de Integração de Dados", cg: "Coordenação-Geral de Gestão e Integração de Dados" },
    { nome: "Coordenação de Gestão de Dados", cg: "Coordenação-Geral de Gestão e Integração de Dados" },
    { nome: "Coordenação de Estatística", cg: "Coordenação-Geral de Estatística e Análise" },
    { nome: "Coordenação de Análise de Dados", cg: "Coordenação-Geral de Estatística e Análise" }
  ] },
  { sigla: "DFNSP", nome: "Diretoria da Força Nacional de Segurança Pública", coordenacoes: [
    { nome: "Coordenação de Logística", cg: "Coordenação-Geral de Administração" },
    { nome: "Coordenação de Gestão de Mobilizados", cg: "Coordenação-Geral de Administração" },
    { nome: "Coordenação de Polícias Judiciária e Científica", cg: "Coordenação-Geral de Polícias Judiciária e Científica" },
    { nome: "Coordenação de Aviação", cg: "Coordenação-Geral de Operações da Força Nacional" }
  ] },
  { sigla: "DIOPI", nome: "Diretoria de Operações Integradas e de Inteligência", coordenacoes: [
    { nome: "Coordenação Administrativa", cg: "" },
    { nome: "Coordenação Regional do Arco Norte - Rio Branco/AC", cg: "Coordenação-Geral de Fronteiras e Amazônia" },
    { nome: "Coordenação Regional do Arco Central - Campo Grande/MS", cg: "Coordenação-Geral de Fronteiras e Amazônia" },
    { nome: "Coordenação Regional do Arco Sul - Curitiba/PR", cg: "Coordenação-Geral de Fronteiras e Amazônia" },
    { nome: "Coordenação de Inteligência", cg: "Coordenação-Geral de Inteligência" },
    { nome: "Coordenação de Contrainteligência", cg: "Coordenação-Geral de Inteligência" },
    { nome: "Coordenação de Integração do Subsistema de Inteligência de Segurança Pública", cg: "Coordenação-Geral de Inteligência" },
    { nome: "Coordenação de Operações Integradas", cg: "Coordenação-Geral de Operações Integradas e Combate ao Crime Organizado" }
  ] },
  { sigla: "DGFNSP", nome: "Diretoria de Gestão do Fundo Nacional de Segurança Pública", coordenacoes: [
    { nome: "Coordenação de Logística", cg: "" },
    { nome: "Coordenação de Procedimentos Licitatórios, Contratos e Gestão de Atas", cg: "Coordenação-Geral de Licitações e Contratos" },
    { nome: "Coordenação de Orçamento", cg: "Coordenação-Geral de Orçamento e Finanças" },
    { nome: "Coordenação de Finanças", cg: "Coordenação-Geral de Orçamento e Finanças" },
    { nome: "Coordenação de Celebração", cg: "Coordenação-Geral de Convênios e Contratos de Repasse" },
    { nome: "Coordenação de Acompanhamento e Fiscalização", cg: "Coordenação-Geral de Convênios e Contratos de Repasse" },
    { nome: "Coordenação de Prestação de Contas e Apurações", cg: "Coordenação-Geral de Convênios e Contratos de Repasse" },
    { nome: "Coordenação de Formalização da Transferência Fundo a Fundo", cg: "Coordenação-Geral de Transferências Fundo a Fundo" },
    { nome: "Coordenação de Gestão da Execução Financeira da Transferência Fundo a Fundo", cg: "Coordenação-Geral de Transferências Fundo a Fundo" }
  ] },
  { sigla: "DEP", nome: "Diretoria de Ensino e Pesquisa", coordenacoes: [
    { nome: "Coordenação de Gerenciamento de Projetos", cg: "" },
    { nome: "Coordenação de Estudos e Pesquisas em Segurança Pública", cg: "Coordenação-Geral de Pesquisa" },
    { nome: "Coordenação de Ensino Presencial", cg: "Coordenação-Geral de Ensino" },
    { nome: "Coordenação de Ensino a Distância", cg: "Coordenação-Geral de Ensino" },
    { nome: "Coordenação Pedagógica", cg: "Coordenação-Geral de Ensino" }
  ] }
];
