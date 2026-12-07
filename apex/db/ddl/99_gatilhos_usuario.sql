-- Preenche as colunas que no Postgres tinham DEFAULT auth.uid() com o usuário da sessão APEX.
-- Requer o package PKG_SEGURANCA (apex/db/packages).
CREATE OR REPLACE TRIGGER trg_alert_settings_usr_updated_by
  BEFORE INSERT ON alert_settings FOR EACH ROW
BEGIN
  IF :NEW.updated_by IS NULL THEN :NEW.updated_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_arp_item_contract_dismissals_usr_dismissed_by
  BEFORE INSERT ON arp_item_contract_dismissals FOR EACH ROW
BEGIN
  IF :NEW.dismissed_by IS NULL THEN :NEW.dismissed_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_avisos_resolvidos_usr_resolvido_por
  BEFORE INSERT ON avisos_resolvidos FOR EACH ROW
BEGIN
  IF :NEW.resolvido_por IS NULL THEN :NEW.resolvido_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contract_payment_cycle_checklist_usr_conferido_por
  BEFORE INSERT ON contract_payment_cycle_checklist FOR EACH ROW
BEGIN
  IF :NEW.conferido_por IS NULL THEN :NEW.conferido_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contract_payment_cycle_documents_usr_created_by
  BEFORE INSERT ON contract_payment_cycle_documents FOR EACH ROW
BEGIN
  IF :NEW.created_by IS NULL THEN :NEW.created_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contract_payment_cycle_events_usr_registrado_por
  BEFORE INSERT ON contract_payment_cycle_events FOR EACH ROW
BEGIN
  IF :NEW.registrado_por IS NULL THEN :NEW.registrado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contrato_execucao_decisoes_usr_decidido_por
  BEFORE INSERT ON contrato_execucao_decisoes FOR EACH ROW
BEGIN
  IF :NEW.decidido_por IS NULL THEN :NEW.decidido_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_contrato_expectativa_pagamento_usr_atualizado_por
  BEFORE INSERT ON contrato_expectativa_pagamento FOR EACH ROW
BEGIN
  IF :NEW.atualizado_por IS NULL THEN :NEW.atualizado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_holidays_usr_updated_by
  BEFORE INSERT ON holidays FOR EACH ROW
BEGIN
  IF :NEW.updated_by IS NULL THEN :NEW.updated_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_limites_lei_14133_art75_usr_updated_by
  BEFORE INSERT ON limites_lei_14133_art75 FOR EACH ROW
BEGIN
  IF :NEW.updated_by IS NULL THEN :NEW.updated_by := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_prazos_emendas_usr_atualizado_por
  BEFORE INSERT ON prazos_emendas FOR EACH ROW
BEGIN
  IF :NEW.atualizado_por IS NULL THEN :NEW.atualizado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_previsao_pagamentos_usr_enviado_por
  BEFORE INSERT ON previsao_pagamentos FOR EACH ROW
BEGIN
  IF :NEW.enviado_por IS NULL THEN :NEW.enviado_por := pkg_seguranca.usuario_id; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_previsao_pagamentos_ajustes_usr_ajustado_por
  BEFORE INSERT ON previsao_pagamentos_ajustes FOR EACH ROW
BEGIN
  IF :NEW.ajustado_por IS NULL THEN :NEW.ajustado_por := pkg_seguranca.usuario_id; END IF;
END;
/
