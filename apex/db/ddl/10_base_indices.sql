-- Índices (gerado)
CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_role_permissions_permission_key ON role_permissions (permission_key);
CREATE INDEX idx_sincronizacao_fontes_em_andamento_por ON sincronizacao_fontes (em_andamento_por);
CREATE INDEX idx_user_roles_role_id ON user_roles (role_id);
