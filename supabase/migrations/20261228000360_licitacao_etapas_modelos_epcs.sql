-- 360 — Licitação, entrega 1: etapas, modelos de cronograma e EPCs (protótipo aprovado em 28/12/2026).
--
-- 1) Permissões licitacao.view e licitacao.manage, por enquanto só do coordenador (admin): o módulo abre para a equipe
--    na entrega 3. Nenhum perfil novo: quem trabalha no processo é membro da EPC, com o perfil que já tem.
--
-- 2) licitacao_atividades: catálogo das atividades do cronograma (papel sugerido, documento, unidade que faz). `final`
--    encerra a licitação (homologação ou autorização da contratação direta); `automatica` conclui sozinha.
--    licitacao_modelos + licitacao_modelo_atividades: quais atividades e quantos dias úteis em cada modelo.
--
-- 3) licitacao_etapas: a etapa que o coordenador acompanha, ligada a UMA atividade obrigatória do cronograma (o marco):
--    a etapa conclui quando essa atividade conclui, e a atividade não sai do cronograma nem do modelo.
--
-- 4) licitacao_epcs, _membros e _portarias: Equipe de Planejamento da Contratação, cadastrada pela portaria. No mínimo
--    três pessoas diferentes: um agente de contratação (líder), integrante técnico e integrante administrativo. A
--    portaria pode vir depois. Cada portaria nova fica no histórico, com quem saiu e quem entrou.
--
-- Os dias dos modelos são ponto de partida: o coordenador ajusta em Ajustes antes de distribuir o primeiro processo.
-- Grava só por RPC (licitacao.manage). Mudar etapa ou modelo não mexe em processo que já começou (entrega 2 grava a
-- cópia no processo). Teste: supabase/tests/licitacao_etapas_modelos_epcs_regression.sql

-- 1) Permissões ---------------------------------------------------------------------------------
DO $$
DECLARE v_nome TEXT;
BEGIN
  FOR v_nome IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.permissions'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%domain%'
  LOOP
    EXECUTE format('ALTER TABLE public.permissions DROP CONSTRAINT %I', v_nome);
  END LOOP;
  ALTER TABLE public.permissions ADD CONSTRAINT permissions_domain_check
    CHECK (domain IN ('contracts', 'financial', 'allocations', 'departments', 'governance', 'reports', 'emendas',
                      'fiscalizacao', 'pca', 'licitacao'));
END $$;

INSERT INTO public.permissions (key, domain) VALUES
  ('licitacao.view', 'licitacao'), ('licitacao.manage', 'licitacao')
ON CONFLICT (key) DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_key) VALUES
  ('admin', 'licitacao.view'), ('admin', 'licitacao.manage')
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- 2) Atividades e modelos -----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.licitacao_atividades (
  id           VARCHAR(40)   PRIMARY KEY,
  ordem        INTEGER       NOT NULL,
  fase         VARCHAR(12)   NOT NULL,
  nome         VARCHAR(120)  NOT NULL,
  acao         VARCHAR(80)   NOT NULL,
  feito        VARCHAR(140)  NOT NULL,
  documento    VARCHAR(80)   NOT NULL,
  data_rotulo  VARCHAR(40)   NOT NULL,
  detalhe      VARCHAR(300)  NOT NULL,
  papel        VARCHAR(12)   NOT NULL,
  com_quem     VARCHAR(80),
  opcional     BOOLEAN       NOT NULL DEFAULT FALSE,
  automatica   BOOLEAN       NOT NULL DEFAULT FALSE,
  final        BOOLEAN       NOT NULL DEFAULT FALSE,
  uso          VARCHAR(8)    NOT NULL,
  CONSTRAINT licitacao_atividades_fase CHECK (fase IN ('PREPARACAO', 'EDITAL', 'SELECAO')),
  CONSTRAINT licitacao_atividades_papel CHECK (papel IN ('LIDER', 'TECNICO', 'ADMIN', 'CONTRATOS', 'REQUISITANTE')),
  CONSTRAINT licitacao_atividades_uso CHECK (uso IN ('PREGAO', 'DIRETA', 'TODOS'))
);
COMMENT ON TABLE public.licitacao_atividades IS
  'Catálogo das atividades do cronograma de licitação (migration 360). `com_quem`: outra unidade faz e a EPC cobra.';

CREATE TABLE IF NOT EXISTS public.licitacao_modelos (
  id                   VARCHAR(40)   PRIMARY KEY,
  nome                 VARCHAR(120)  NOT NULL,
  quando               VARCHAR(200)  NOT NULL,
  direta               BOOLEAN       NOT NULL DEFAULT FALSE,
  ordem                INTEGER       NOT NULL,
  atualizado_por_nome  VARCHAR(200),
  atualizado_em        TIMESTAMPTZ
);
COMMENT ON TABLE public.licitacao_modelos IS 'Modelos de cronograma da licitação (migration 360).';

CREATE TABLE IF NOT EXISTS public.licitacao_modelo_atividades (
  modelo_id     VARCHAR(40)  NOT NULL REFERENCES public.licitacao_modelos(id) ON DELETE CASCADE,
  atividade_id  VARCHAR(40)  NOT NULL REFERENCES public.licitacao_atividades(id),
  dias          INTEGER      NOT NULL,
  PRIMARY KEY (modelo_id, atividade_id),
  CONSTRAINT licitacao_modelo_atividades_dias CHECK (dias BETWEEN 1 AND 999)
);
COMMENT ON TABLE public.licitacao_modelo_atividades IS
  'Atividades de cada modelo, com os dias úteis. A ordem é a do catálogo (migration 360).';

-- 3) Etapas de acompanhamento ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.licitacao_etapas (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          VARCHAR(120)  NOT NULL,
  atividade_id  VARCHAR(40)   NOT NULL UNIQUE REFERENCES public.licitacao_atividades(id)
);
COMMENT ON TABLE public.licitacao_etapas IS
  'Etapa que o coordenador acompanha e a atividade obrigatória que a conclui, o marco (migration 360).';

-- 4) EPCs ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.licitacao_epcs (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           INTEGER      NOT NULL,
  ano              INTEGER      NOT NULL,
  portaria_numero  VARCHAR(12),
  portaria_data    DATE,
  portaria_sei     VARCHAR(10),
  criado_por       UUID,
  criado_por_nome  VARCHAR(200),
  criado_em        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (ano, numero),
  CONSTRAINT licitacao_epcs_portaria CHECK (
    (portaria_numero IS NULL AND portaria_data IS NULL AND portaria_sei IS NULL)
    OR (portaria_numero ~ '^[0-9]{1,5}/[0-9]{4}$' AND portaria_data IS NOT NULL AND portaria_sei ~ '^[0-9]{7,10}$'
        AND portaria_numero IS NOT NULL AND portaria_sei IS NOT NULL))
);
COMMENT ON TABLE public.licitacao_epcs IS
  'Equipe de Planejamento da Contratação, com a portaria vigente (nula enquanto aguarda) (migration 360).';

-- A chave por pessoa impede a mesma pessoa em dois papéis da mesma EPC.
CREATE TABLE IF NOT EXISTS public.licitacao_epc_membros (
  epc_id   UUID          NOT NULL REFERENCES public.licitacao_epcs(id) ON DELETE CASCADE,
  user_id  UUID          NOT NULL,
  nome     VARCHAR(200)  NOT NULL,
  papel    VARCHAR(12)   NOT NULL,
  PRIMARY KEY (epc_id, user_id),
  CONSTRAINT licitacao_epc_membros_papel CHECK (papel IN ('LIDER', 'TECNICO', 'ADMIN', 'CONTRATOS', 'REQUISITANTE'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_licitacao_epc_lider ON public.licitacao_epc_membros (epc_id) WHERE papel = 'LIDER';
CREATE INDEX IF NOT EXISTS ix_licitacao_epc_membros_pessoa ON public.licitacao_epc_membros (user_id);
COMMENT ON TABLE public.licitacao_epc_membros IS 'Membros atuais da EPC, um papel por pessoa (migration 360).';

CREATE TABLE IF NOT EXISTS public.licitacao_epc_portarias (
  id                   BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  epc_id               UUID          NOT NULL REFERENCES public.licitacao_epcs(id) ON DELETE CASCADE,
  portaria_numero      VARCHAR(12),
  data                 DATE          NOT NULL,
  sei                  VARCHAR(10),
  texto                VARCHAR(1000) NOT NULL,
  registrado_por_nome  VARCHAR(200),
  registrado_em        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_licitacao_epc_portarias ON public.licitacao_epc_portarias (epc_id, id);
COMMENT ON TABLE public.licitacao_epc_portarias IS
  'Histórico da EPC: cadastro e cada portaria, com quem saiu e quem entrou (migration 360).';

-- 5) Segurança: leitura por licitacao.view; escrita só pelas RPCs --------------------------------
ALTER TABLE public.licitacao_atividades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_atividades" ON public.licitacao_atividades;
CREATE POLICY "Leitura da licitacao: licitacao_atividades" ON public.licitacao_atividades
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_atividades;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_atividades AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_atividades FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_atividades TO authenticated;
GRANT ALL ON public.licitacao_atividades TO service_role;

ALTER TABLE public.licitacao_modelos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_modelos" ON public.licitacao_modelos;
CREATE POLICY "Leitura da licitacao: licitacao_modelos" ON public.licitacao_modelos
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_modelos;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_modelos AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_modelos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_modelos TO authenticated;
GRANT ALL ON public.licitacao_modelos TO service_role;

ALTER TABLE public.licitacao_modelo_atividades ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_modelo_atividades" ON public.licitacao_modelo_atividades;
CREATE POLICY "Leitura da licitacao: licitacao_modelo_atividades" ON public.licitacao_modelo_atividades
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_modelo_atividades;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_modelo_atividades AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_modelo_atividades FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_modelo_atividades TO authenticated;
GRANT ALL ON public.licitacao_modelo_atividades TO service_role;

ALTER TABLE public.licitacao_etapas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_etapas" ON public.licitacao_etapas;
CREATE POLICY "Leitura da licitacao: licitacao_etapas" ON public.licitacao_etapas
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_etapas;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_etapas AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_etapas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_etapas TO authenticated;
GRANT ALL ON public.licitacao_etapas TO service_role;

ALTER TABLE public.licitacao_epcs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_epcs" ON public.licitacao_epcs;
CREATE POLICY "Leitura da licitacao: licitacao_epcs" ON public.licitacao_epcs
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_epcs;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_epcs AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_epcs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_epcs TO authenticated;
GRANT ALL ON public.licitacao_epcs TO service_role;

ALTER TABLE public.licitacao_epc_membros ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_epc_membros" ON public.licitacao_epc_membros;
CREATE POLICY "Leitura da licitacao: licitacao_epc_membros" ON public.licitacao_epc_membros
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_epc_membros;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_epc_membros AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_epc_membros FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_epc_membros TO authenticated;
GRANT ALL ON public.licitacao_epc_membros TO service_role;

ALTER TABLE public.licitacao_epc_portarias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Leitura da licitacao: licitacao_epc_portarias" ON public.licitacao_epc_portarias;
CREATE POLICY "Leitura da licitacao: licitacao_epc_portarias" ON public.licitacao_epc_portarias
  FOR SELECT TO authenticated USING ((SELECT public.has_permission('licitacao.view')));
DROP POLICY IF EXISTS "Somente usuario ativo" ON public.licitacao_epc_portarias;
CREATE POLICY "Somente usuario ativo" ON public.licitacao_epc_portarias AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.usuario_ativo())) WITH CHECK ((SELECT public.usuario_ativo()));
REVOKE ALL ON public.licitacao_epc_portarias FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.licitacao_epc_portarias TO authenticated;
GRANT ALL ON public.licitacao_epc_portarias TO service_role;

DO $$
DECLARE v_tab TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trg_audit_log_capture') THEN
    FOREACH v_tab IN ARRAY ARRAY['licitacao_atividades', 'licitacao_modelos', 'licitacao_modelo_atividades',
                                 'licitacao_etapas', 'licitacao_epcs', 'licitacao_epc_membros'] LOOP
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'trg_audit_' || v_tab, v_tab);
      EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I '
                     'FOR EACH ROW EXECUTE FUNCTION public.trg_audit_log_capture()', 'trg_audit_' || v_tab, v_tab);
    END LOOP;
  END IF;
END $$;

-- 6) Dados de partida -----------------------------------------------------------------------------
INSERT INTO public.licitacao_atividades
  (id, ordem, fase, nome, acao, feito, documento, data_rotulo, detalhe, papel, com_quem, opcional, automatica, final, uso)
VALUES
  ('autuar', 10, 'PREPARACAO', 'Processo SEI com o DFD', 'Registrar o processo', 'Processo registrado', 'DFD no SEI', 'Aberto em', 'Abra ou localize o processo no SEI e informe o número.', 'ADMIN', NULL, FALSE, FALSE, FALSE, 'TODOS'),
  ('equipe', 20, 'PREPARACAO', 'EPC vinculada e cronograma pactuado', 'Registrar', 'EPC vinculada e cronograma pactuado', 'Pactuação', 'Pactuado em', 'Conclui sozinha quando o agente fecha a 1ª pactuação.', 'LIDER', NULL, FALSE, TRUE, FALSE, 'TODOS'),
  ('irp', 30, 'PREPARACAO', 'Consolidação da IRP', 'Registrar a IRP', 'IRP consolidada', 'Consolidação da IRP', 'Consolidada em', 'Só no registro de preços. Sem IRP, marque "Não se aplica" com o motivo.', 'ADMIN', NULL, TRUE, FALSE, FALSE, 'PREGAO'),
  ('audiencia', 40, 'PREPARACAO', 'Ata da audiência pública', 'Registrar a audiência', 'Audiência pública realizada', 'Ata da audiência', 'Realizada em', 'Só quando o objeto exige. Sem audiência, marque "Não se aplica" com o motivo.', 'TECNICO', NULL, TRUE, FALSE, FALSE, 'PREGAO'),
  ('precos', 50, 'PREPARACAO', 'Termo de conformidade dos preços', 'Registrar a pesquisa', 'Pesquisa de preços concluída', 'Termo de conformidade', 'Conformidade em', 'Cotações, nota técnica e termo de conformidade.', 'ADMIN', NULL, FALSE, FALSE, FALSE, 'TODOS'),
  ('etp', 60, 'PREPARACAO', 'ETP e mapa de riscos', 'Registrar o ETP', 'ETP assinado', 'ETP', 'Assinado em', 'A área elabora o estudo técnico com a EPC.', 'TECNICO', 'Área requisitante', FALSE, FALSE, FALSE, 'TODOS'),
  ('tr', 70, 'PREPARACAO', 'Termo de referência', 'Registrar o TR', 'TR assinado', 'Termo de referência', 'Assinado em', 'A área assina o TR com as quantidades finais.', 'TECNICO', 'Área requisitante', FALSE, FALSE, FALSE, 'TODOS'),
  ('minutas', 80, 'PREPARACAO', 'Envio das minutas à CONJUR', 'Registrar o envio à CONJUR', 'Minutas enviadas à CONJUR', 'Despacho para a CONJUR', 'Enviado em', 'Edital, minuta da ata e do contrato e lista de verificação da AGU.', 'ADMIN', NULL, FALSE, FALSE, FALSE, 'TODOS'),
  ('conjur', 90, 'EDITAL', 'Parecer da CONJUR', 'Registrar o parecer', 'Parecer recebido', 'Parecer', 'Recebido em', 'Análise jurídica das minutas.', 'LIDER', 'CONJUR', FALSE, FALSE, FALSE, 'TODOS'),
  ('saneamento', 100, 'EDITAL', 'Nota de saneamento', 'Registrar o saneamento', 'Apontamentos saneados', 'Nota de saneamento', 'Assinada em', 'Atenda aos apontamentos do parecer.', 'ADMIN', NULL, FALSE, FALSE, FALSE, 'TODOS'),
  ('edital', 110, 'EDITAL', 'Edital publicado', 'Registrar a publicação', 'Edital publicado', 'Edital publicado', 'Publicado em', 'Compras.gov.br e PNCP. Informe o número do pregão.', 'LIDER', NULL, FALSE, FALSE, FALSE, 'PREGAO'),
  ('esclarecimentos', 120, 'SELECAO', 'Respostas divulgadas', 'Registrar as respostas', 'Pedidos respondidos', 'Decisão', 'Divulgada em', 'Responda aos pedidos até a abertura da sessão.', 'LIDER', NULL, FALSE, FALSE, FALSE, 'PREGAO'),
  ('disputa', 130, 'SELECAO', 'Sessão pública', 'Registrar a sessão', 'Sessão realizada', 'Ata da sessão', 'Realizada em', 'Sessão pública no Compras.gov.br.', 'LIDER', NULL, FALSE, FALSE, FALSE, 'PREGAO'),
  ('julgamento', 140, 'SELECAO', 'Julgamento da proposta', 'Registrar o julgamento', 'Proposta aceita', 'Nota técnica', 'Concluído em', 'Análise da proposta e da amostra.', 'LIDER', NULL, FALSE, FALSE, FALSE, 'PREGAO'),
  ('habilitacao', 150, 'SELECAO', 'Habilitação do fornecedor', 'Registrar a habilitação', 'Fornecedor habilitado', 'Lista de verificação', 'Concluída em', 'Análise dos documentos de habilitação.', 'LIDER', NULL, FALSE, FALSE, FALSE, 'PREGAO'),
  ('recursos', 160, 'SELECAO', 'Decisão dos recursos', 'Registrar a decisão', 'Recursos decididos', 'Relatório ou decisão', 'Decidido em', 'Sem recurso, marque "Não se aplica".', 'LIDER', NULL, TRUE, FALSE, FALSE, 'PREGAO'),
  ('homologacao', 170, 'SELECAO', 'Termo de homologação', 'Registrar a homologação', 'Homologado', 'Termo de homologação', 'Homologado em', 'A autoridade homologa. O processo passa para a Gestão de Atas.', 'LIDER', 'DGFNSP', FALSE, FALSE, TRUE, 'PREGAO'),
  ('direta', 180, 'SELECAO', 'Autorização da contratação direta', 'Registrar a autorização', 'Contratação autorizada', 'Autorização', 'Autorizada em', 'A autoridade autoriza a dispensa ou a inexigibilidade. O processo passa para Contratos.', 'LIDER', 'DGFNSP', FALSE, FALSE, TRUE, 'DIRETA')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.licitacao_modelos (id, nome, quando, direta, ordem) VALUES
  ('simples', 'Pregão · objeto simples', 'Bem ou serviço comum, com especificação conhecida', FALSE, 10),
  ('complexo', 'Pregão · objeto complexo', 'Exige amostra, teste ou estudo técnico maior', FALSE, 20),
  ('urgente', 'Pregão · urgente', 'Prazos reduzidos, com motivo registrado', FALSE, 30),
  ('direta', 'Contratação direta', 'Dispensa ou inexigibilidade, sem disputa', TRUE, 40)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.licitacao_modelo_atividades (modelo_id, atividade_id, dias) VALUES
  ('simples', 'autuar', 3), ('simples', 'equipe', 1), ('simples', 'irp', 10), ('simples', 'audiencia', 5), ('simples', 'precos', 15), ('simples', 'etp', 20), ('simples', 'tr', 10), ('simples', 'minutas', 5), ('simples', 'conjur', 20), ('simples', 'saneamento', 5), ('simples', 'edital', 3), ('simples', 'esclarecimentos', 10), ('simples', 'disputa', 1), ('simples', 'julgamento', 5), ('simples', 'habilitacao', 5), ('simples', 'recursos', 10), ('simples', 'homologacao', 3),
  ('complexo', 'autuar', 3), ('complexo', 'equipe', 1), ('complexo', 'irp', 10), ('complexo', 'audiencia', 10), ('complexo', 'precos', 25), ('complexo', 'etp', 35), ('complexo', 'tr', 15), ('complexo', 'minutas', 5), ('complexo', 'conjur', 20), ('complexo', 'saneamento', 8), ('complexo', 'edital', 3), ('complexo', 'esclarecimentos', 15), ('complexo', 'disputa', 1), ('complexo', 'julgamento', 20), ('complexo', 'habilitacao', 5), ('complexo', 'recursos', 10), ('complexo', 'homologacao', 3),
  ('urgente', 'autuar', 2), ('urgente', 'equipe', 1), ('urgente', 'irp', 8), ('urgente', 'audiencia', 3), ('urgente', 'precos', 10), ('urgente', 'etp', 12), ('urgente', 'tr', 6), ('urgente', 'minutas', 3), ('urgente', 'conjur', 15), ('urgente', 'saneamento', 3), ('urgente', 'edital', 2), ('urgente', 'esclarecimentos', 8), ('urgente', 'disputa', 1), ('urgente', 'julgamento', 5), ('urgente', 'habilitacao', 3), ('urgente', 'recursos', 8), ('urgente', 'homologacao', 2),
  ('direta', 'autuar', 3), ('direta', 'equipe', 1), ('direta', 'precos', 10), ('direta', 'etp', 12), ('direta', 'tr', 8), ('direta', 'minutas', 4), ('direta', 'conjur', 15), ('direta', 'saneamento', 4), ('direta', 'direta', 3)
ON CONFLICT (modelo_id, atividade_id) DO NOTHING;

INSERT INTO public.licitacao_etapas (atividade_id, nome) VALUES
  ('autuar', 'Procedimentos iniciais (DFD)'),
  ('equipe', 'Instituição da EPC'),
  ('irp', 'Análise da IRP'),
  ('audiencia', 'Realização de audiência pública'),
  ('precos', 'Pesquisa de preço'),
  ('tr', 'Elaboração dos artefatos digitais'),
  ('minutas', 'Elaboração das minutas de contrato, ARP e edital'),
  ('saneamento', 'Saneamento de aspectos jurídicos'),
  ('edital', 'Publicação do edital'),
  ('esclarecimentos', 'Análise dos pedidos de esclarecimentos, impugnações e recursos'),
  ('disputa', 'Disputa'),
  ('julgamento', 'Julgamento'),
  ('habilitacao', 'Habilitação'),
  ('recursos', 'Recursal'),
  ('homologacao', 'Adjudicação e homologação'),
  ('direta', 'Contratação direta (dispensa e inexigibilidade)')
ON CONFLICT (atividade_id) DO NOTHING;

-- 7) Modelo: grava as atividades e os dias ----------------------------------------------------------
-- p_dias: {"etp": 20, "tr": 10, ...} com TODAS as atividades que ficam no modelo. A que não vier sai, menos a que
-- conclui uma etapa. Só entra atividade do catálogo que serve para o tipo do modelo.
CREATE OR REPLACE FUNCTION public.salvar_modelo_licitacao(p_modelo_id TEXT, p_dias JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_direta BOOLEAN;
  v_nome TEXT;
BEGIN
  IF public.has_permission('licitacao.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador muda os modelos de cronograma.' USING ERRCODE = '42501';
  END IF;

  SELECT direta INTO v_direta FROM public.licitacao_modelos WHERE id = p_modelo_id FOR UPDATE;
  IF v_direta IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: modelo de cronograma não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF jsonb_typeof(p_dias) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe os dias de cada atividade.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each_text(p_dias) d WHERE d.value IS NULL OR d.value !~ '^[1-9][0-9]{0,2}$') THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: cada atividade precisa de 1 a 999 dias úteis.' USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(d.key, ', ') INTO v_nome FROM jsonb_each_text(p_dias) d
   WHERE NOT EXISTS (SELECT 1 FROM public.licitacao_atividades a WHERE a.id = d.key
                        AND a.uso IN ('TODOS', CASE WHEN v_direta THEN 'DIRETA' ELSE 'PREGAO' END));
  IF v_nome IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: atividade que não serve para este modelo: %.', v_nome USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(a.nome, ', ' ORDER BY a.ordem) INTO v_nome
    FROM public.licitacao_modelo_atividades m
    JOIN public.licitacao_atividades a ON a.id = m.atividade_id
    JOIN public.licitacao_etapas e ON e.atividade_id = m.atividade_id
   WHERE m.modelo_id = p_modelo_id AND NOT p_dias ? m.atividade_id;
  IF v_nome IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: atividade obrigatória não sai do modelo: %.', v_nome USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.licitacao_modelo_atividades WHERE modelo_id = p_modelo_id AND NOT p_dias ? atividade_id;
  INSERT INTO public.licitacao_modelo_atividades AS t (modelo_id, atividade_id, dias)
  SELECT p_modelo_id, d.key, d.value::INTEGER FROM jsonb_each_text(p_dias) d
  ON CONFLICT (modelo_id, atividade_id) DO UPDATE SET dias = EXCLUDED.dias WHERE t.dias IS DISTINCT FROM EXCLUDED.dias;
  UPDATE public.licitacao_modelos
     SET atualizado_em = NOW(), atualizado_por_nome = left(public.nome_do_usuario_logado(), 200)
   WHERE id = p_modelo_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_modelo_licitacao(TEXT, JSONB) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_modelo_licitacao(TEXT, JSONB) TO authenticated;
COMMENT ON FUNCTION public.salvar_modelo_licitacao(TEXT, JSONB) IS
  'Grava as atividades e os dias úteis de um modelo de cronograma (migration 360). licitacao.manage.';

-- 8) Etapas -----------------------------------------------------------------------------------------
-- p_nova (opcional) cria a atividade e a põe nos modelos: {"nome", "depois_de", "papel", "dias", "uso", "opcional"}.
CREATE OR REPLACE FUNCTION public.salvar_etapa_licitacao(
  p_id UUID, p_nome TEXT, p_atividade_id TEXT, p_nova JSONB DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID := p_id;
  v_nome TEXT := btrim(COALESCE(p_nome, ''));
  v_atividade TEXT := NULLIF(btrim(COALESCE(p_atividade_id, '')), '');
  v_atual TEXT;
  v_nova_nome TEXT := btrim(COALESCE(p_nova->>'nome', ''));
  v_uso TEXT := COALESCE(p_nova->>'uso', '');
  v_dias TEXT := COALESCE(p_nova->>'dias', '');
  v_ordem INTEGER;
  v_fase TEXT;
BEGIN
  IF public.has_permission('licitacao.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador muda as etapas da licitação.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('licitacao_etapas', 0));
  IF v_nome = '' OR length(v_nome) > 120 THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe o nome da etapa (até 120 letras).' USING ERRCODE = '22023';
  END IF;
  IF v_id IS NOT NULL THEN
    SELECT atividade_id INTO v_atual FROM public.licitacao_etapas WHERE id = v_id;
    IF v_atual IS NULL THEN
      RAISE EXCEPTION 'NOT_FOUND: etapa não encontrada.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF p_nova IS NOT NULL THEN
    IF v_nova_nome = '' OR length(v_nova_nome) > 120 THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: informe o nome da atividade (até 120 letras).' USING ERRCODE = '22023';
    END IF;
    IF v_dias !~ '^[1-9][0-9]{0,2}$' OR v_uso NOT IN ('PREGAO', 'DIRETA', 'TODOS')
       OR COALESCE(p_nova->>'papel', '') NOT IN ('LIDER', 'TECNICO', 'ADMIN', 'CONTRATOS', 'REQUISITANTE') THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: confira os dias úteis, o responsável e os modelos da atividade.' USING ERRCODE = '22023';
    END IF;
    SELECT ordem, fase INTO v_ordem, v_fase FROM public.licitacao_atividades
     WHERE id = p_nova->>'depois_de' AND NOT final;
    IF v_ordem IS NULL THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: escolha depois de qual atividade a nova entra.' USING ERRCODE = '22023';
    END IF;
    v_atividade := 'a' || replace(gen_random_uuid()::TEXT, '-', '');
    UPDATE public.licitacao_atividades SET ordem = ordem + 10 WHERE ordem > v_ordem;
    INSERT INTO public.licitacao_atividades
      (id, ordem, fase, nome, acao, feito, documento, data_rotulo, detalhe, papel, opcional, uso)
    VALUES (v_atividade, v_ordem + 10, v_fase, v_nova_nome, 'Registrar a conclusão', v_nova_nome || ': concluída',
            'Documento', 'Concluída em', 'Atividade obrigatória da etapa.', p_nova->>'papel',
            COALESCE((p_nova->>'opcional')::BOOLEAN, FALSE), v_uso);
    INSERT INTO public.licitacao_modelo_atividades (modelo_id, atividade_id, dias)
    SELECT m.id, v_atividade, v_dias::INTEGER FROM public.licitacao_modelos m
     WHERE v_uso = 'TODOS' OR m.direta = (v_uso = 'DIRETA');
  ELSIF v_atividade IS NULL OR NOT EXISTS (SELECT 1 FROM public.licitacao_modelo_atividades WHERE atividade_id = v_atividade) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: escolha a atividade obrigatória da etapa.' USING ERRCODE = '22023';
  END IF;

  IF v_atual IS DISTINCT FROM v_atividade
     AND EXISTS (SELECT 1 FROM public.licitacao_atividades WHERE id = v_atual AND final) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: esta etapa encerra a licitação: a atividade dela não muda.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.licitacao_etapas WHERE atividade_id = v_atividade AND id IS DISTINCT FROM v_id) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: essa atividade já conclui outra etapa.' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.licitacao_etapas (nome, atividade_id) VALUES (v_nome, v_atividade) RETURNING id INTO v_id;
  ELSE
    UPDATE public.licitacao_etapas SET nome = v_nome, atividade_id = v_atividade
     WHERE id = v_id AND (nome, atividade_id) IS DISTINCT FROM (v_nome, v_atividade);
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_etapa_licitacao(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_etapa_licitacao(UUID, TEXT, TEXT, JSONB) TO authenticated;
COMMENT ON FUNCTION public.salvar_etapa_licitacao(UUID, TEXT, TEXT, JSONB) IS
  'Cria ou muda a etapa e a atividade obrigatória dela; pode criar a atividade (migration 360). licitacao.manage.';

CREATE OR REPLACE FUNCTION public.retirar_etapa_licitacao(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('licitacao.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador muda as etapas da licitação.' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.licitacao_etapas e JOIN public.licitacao_atividades a ON a.id = e.atividade_id
              WHERE e.id = p_id AND a.final) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: esta etapa encerra a licitação e não pode ser retirada.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.licitacao_etapas WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.retirar_etapa_licitacao(UUID) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.retirar_etapa_licitacao(UUID) TO authenticated;
COMMENT ON FUNCTION public.retirar_etapa_licitacao(UUID) IS
  'Retira a etapa; a atividade continua nos modelos, agora livre (migration 360). licitacao.manage.';

-- 9) EPC --------------------------------------------------------------------------------------------
-- p_epc_id NULL cadastra. p_portaria: {"numero", "data", "sei"}, ou NULL só no cadastro (aguardando a portaria).
-- p_membros: [{"user_id", "papel"}], a equipe inteira. Portaria nova troca a vigente e os membros.
CREATE OR REPLACE FUNCTION public.salvar_epc_licitacao(p_epc_id UUID, p_portaria JSONB, p_membros JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id UUID := p_epc_id;
  v_hoje DATE := public.hoje_brasilia();
  v_tem BOOLEAN := p_portaria IS NOT NULL AND jsonb_typeof(p_portaria) = 'object';
  v_numero TEXT := btrim(COALESCE(p_portaria->>'numero', ''));
  v_sei TEXT := btrim(COALESCE(p_portaria->>'sei', ''));
  v_data DATE;
  v_quem TEXT := left(public.nome_do_usuario_logado(), 200);
  v_novos JSONB;
  v_ruim TEXT;
  v_tinha TEXT;
  v_sai TEXT;
  v_entra TEXT;
  v_texto TEXT;
  v_ano INTEGER := EXTRACT(YEAR FROM v_hoje)::INTEGER;
BEGIN
  IF public.has_permission('licitacao.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador cadastra EPC e portaria.' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_membros) IS DISTINCT FROM 'array' OR jsonb_array_length(p_membros) > 30
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_membros) m
                 WHERE COALESCE(m->>'user_id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                    OR COALESCE(m->>'papel', '') NOT IN ('LIDER', 'TECNICO', 'ADMIN', 'CONTRATOS', 'REQUISITANTE')) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: escolha a pessoa e o papel de cada membro.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FILTER (WHERE m->>'papel' = 'LIDER') <> 1 OR count(*) FILTER (WHERE m->>'papel' = 'TECNICO') = 0
          OR count(*) FILTER (WHERE m->>'papel' = 'ADMIN') = 0 FROM jsonb_array_elements(p_membros) m) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a EPC precisa de um agente de contratação, um integrante técnico e um integrante administrativo.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) <> count(DISTINCT lower(m->>'user_id')) FROM jsonb_array_elements(p_membros) m) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: a mesma pessoa está em dois papéis. A EPC precisa de pessoas diferentes.' USING ERRCODE = '22023';
  END IF;

  IF v_tem THEN
    BEGIN
      v_data := NULLIF(p_portaria->>'data', '')::DATE;
    EXCEPTION WHEN others THEN v_data := NULL;
    END;
    IF v_numero !~ '^[0-9]{1,5}/[0-9]{4}$' OR v_sei !~ '^[0-9]{7,10}$' OR v_data IS NULL OR v_data > v_hoje THEN
      RAISE EXCEPTION 'INVALID_PAYLOAD: confira o número (58/2027), a data e o número SEI da portaria.' USING ERRCODE = '22023';
    END IF;
  ELSIF v_id IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: informe a portaria.' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NOT NULL THEN
    PERFORM 1 FROM public.licitacao_epcs WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: EPC não encontrada.' USING ERRCODE = 'P0002';
    END IF;
    SELECT portaria_numero INTO v_tinha FROM public.licitacao_epcs WHERE id = v_id;
  END IF;

  -- Nome atual de cada pessoa; quem entra agora precisa ser usuário ativo do sistema.
  SELECT jsonb_agg(jsonb_build_object('user_id', x.uid, 'papel', x.papel, 'nome', COALESCE(u.nome, a.nome))),
         string_agg(CASE WHEN u.id IS NULL AND a.user_id IS NULL THEN x.uid::TEXT END, ', ')
    INTO v_novos, v_ruim
    FROM (SELECT (m->>'user_id')::UUID AS uid, m->>'papel' AS papel FROM jsonb_array_elements(p_membros) m) x
    LEFT JOIN (SELECT s.id, left(COALESCE(NULLIF(s.raw_user_meta_data->>'nome', ''),
                                          NULLIF(s.raw_user_meta_data->>'full_name', ''), split_part(s.email, '@', 1)), 200) AS nome
                 FROM auth.users s
                WHERE (s.banned_until IS NULL OR s.banned_until <= NOW())
                  AND EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = s.id)) u ON u.id = x.uid
    LEFT JOIN public.licitacao_epc_membros a ON a.epc_id = v_id AND a.user_id = x.uid;
  IF v_ruim IS NOT NULL THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: só usuário ativo do sistema entra na EPC.' USING ERRCODE = '22023';
  END IF;

  IF v_id IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('licitacao_epcs', v_ano));
    INSERT INTO public.licitacao_epcs (numero, ano, portaria_numero, portaria_data, portaria_sei, criado_por, criado_por_nome)
    SELECT COALESCE(max(e.numero), 0) + 1, v_ano, CASE WHEN v_tem THEN v_numero END, v_data, CASE WHEN v_tem THEN v_sei END,
           auth.uid(), v_quem
      FROM public.licitacao_epcs e WHERE e.ano = v_ano
    RETURNING id INTO v_id;
    v_texto := CASE WHEN v_tem THEN 'Portaria ' || v_numero || ': equipe designada'
                    ELSE 'EPC cadastrada, aguardando a portaria' END;
  ELSE
    SELECT string_agg(a.nome, ', ' ORDER BY a.nome) INTO v_sai FROM public.licitacao_epc_membros a
     WHERE a.epc_id = v_id AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_novos) n WHERE (n->>'user_id')::UUID = a.user_id);
    SELECT string_agg(n->>'nome', ', ' ORDER BY n->>'nome') INTO v_entra FROM jsonb_array_elements(v_novos) n
     WHERE NOT EXISTS (SELECT 1 FROM public.licitacao_epc_membros a WHERE a.epc_id = v_id AND a.user_id = (n->>'user_id')::UUID);
    v_texto := concat_ws('; ', 'saiu ' || v_sai, 'entrou ' || v_entra);
    v_texto := 'Portaria ' || v_numero || ': ' || CASE WHEN v_texto <> '' THEN v_texto
                 WHEN v_tinha IS NULL THEN 'equipe designada' ELSE 'sem troca de pessoas' END;
    UPDATE public.licitacao_epcs SET portaria_numero = v_numero, portaria_data = v_data, portaria_sei = v_sei WHERE id = v_id;
    DELETE FROM public.licitacao_epc_membros WHERE epc_id = v_id;
  END IF;

  INSERT INTO public.licitacao_epc_membros (epc_id, user_id, nome, papel)
  SELECT v_id, (n->>'user_id')::UUID, n->>'nome', n->>'papel' FROM jsonb_array_elements(v_novos) n;
  INSERT INTO public.licitacao_epc_portarias (epc_id, portaria_numero, data, sei, texto, registrado_por_nome)
  VALUES (v_id, CASE WHEN v_tem THEN v_numero END, COALESCE(v_data, v_hoje), CASE WHEN v_tem THEN v_sei END,
          left(v_texto, 1000), v_quem);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.salvar_epc_licitacao(UUID, JSONB, JSONB) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_epc_licitacao(UUID, JSONB, JSONB) TO authenticated;
COMMENT ON FUNCTION public.salvar_epc_licitacao(UUID, JSONB, JSONB) IS
  'Cadastra a EPC (com ou sem portaria) ou registra portaria nova, com a equipe inteira (migration 360). licitacao.manage.';

-- Cadastro feito por engano. A entrega 2 liga o processo à EPC por chave estrangeira: EPC com processo não se exclui.
CREATE OR REPLACE FUNCTION public.excluir_epc_licitacao(p_epc_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.has_permission('licitacao.manage') IS NOT TRUE THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Só o coordenador exclui EPC.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.licitacao_epcs WHERE id = p_epc_id;
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_epc_licitacao(UUID) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.excluir_epc_licitacao(UUID) TO authenticated;
COMMENT ON FUNCTION public.excluir_epc_licitacao(UUID) IS
  'Exclui a EPC cadastrada por engano (migration 360). licitacao.manage.';
