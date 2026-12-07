CREATE OR REPLACE PACKAGE BODY pkg_seguranca AS

  FUNCTION login_atual RETURN VARCHAR2 IS
  BEGIN
    RETURN COALESCE(SYS_CONTEXT('APEX$SESSION', 'APP_USER'), c_sistema);
  END login_atual;

  FUNCTION usuario_id RETURN VARCHAR2 IS
    v_id tb_usuario.id%TYPE;
  BEGIN
    SELECT u.id INTO v_id FROM tb_usuario u WHERE LOWER(u.login) = LOWER(login_atual);
    RETURN v_id;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN RETURN NULL;
  END usuario_id;

  FUNCTION usuario_ativo RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n
      FROM tb_usuario u
     WHERE LOWER(u.login) = LOWER(login_atual)
       AND u.ativo = 1
       AND (u.bloqueado_ate IS NULL OR u.bloqueado_ate <= SYSTIMESTAMP)
       AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id);
    RETURN v_n > 0;
  END usuario_ativo;

  FUNCTION perfil_atual RETURN VARCHAR2 IS
    v_perfil user_roles.role_id%TYPE;
  BEGIN
    IF NOT usuario_ativo THEN RETURN NULL; END IF;
    SELECT MIN(ur.role_id) KEEP (DENSE_RANK FIRST ORDER BY CASE ur.role_id WHEN 'admin' THEN 0 ELSE 1 END, ur.role_id)
      INTO v_perfil
      FROM user_roles ur
     WHERE ur.user_id = usuario_id;
    RETURN v_perfil;
  END perfil_atual;

  FUNCTION tem_perfil(p_perfil IN VARCHAR2) RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    IF NOT usuario_ativo THEN RETURN FALSE; END IF;
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
     WHERE ur.user_id = usuario_id
       AND (ur.role_id = p_perfil OR ur.role_id = 'admin');
    RETURN v_n > 0;
  END tem_perfil;

  FUNCTION tem_algum_perfil(p_lista IN VARCHAR2) RETURN BOOLEAN IS
    v_perfis apex_t_varchar2 := apex_string.split(p_lista, ':');
  BEGIN
    FOR i IN 1 .. v_perfis.COUNT LOOP
      IF tem_perfil(TRIM(v_perfis(i))) THEN RETURN TRUE; END IF;
    END LOOP;
    RETURN FALSE;
  END tem_algum_perfil;

  FUNCTION tem_permissao(p_chave IN VARCHAR2) RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    IF NOT usuario_ativo THEN RETURN FALSE; END IF;
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
      JOIN role_permissions rp ON rp.role_id = ur.role_id
     WHERE ur.user_id = usuario_id
       AND rp.permission_key = p_chave;
    RETURN v_n > 0;
  END tem_permissao;

  FUNCTION tem_escopo(p_dominio IN VARCHAR2, p_tipo IN VARCHAR2, p_valor IN VARCHAR2) RETURN BOOLEAN IS
    v_n NUMBER;
  BEGIN
    IF usuario_id IS NULL THEN RETURN FALSE; END IF;
    -- GLOBAL: nenhuma atribuição individual é exigida
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
      JOIN role_domain_scopes rds
        ON rds.role_id = ur.role_id AND rds.domain = p_dominio AND rds.scope_type = 'GLOBAL'
     WHERE ur.user_id = usuario_id;
    IF v_n > 0 THEN RETURN TRUE; END IF;
    -- UNIT/ARP/ASSIGNED: papel com o mesmo tipo + atribuição individual correspondente
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur
      JOIN role_domain_scopes rds
        ON rds.role_id = ur.role_id AND rds.domain = p_dominio AND rds.scope_type = p_tipo
      JOIN user_scope_assignments usa
        ON usa.user_id = ur.user_id AND usa.domain = p_dominio
       AND usa.scope_type = p_tipo AND usa.scope_value = p_valor
     WHERE ur.user_id = usuario_id;
    RETURN v_n > 0;
  END tem_escopo;

  PROCEDURE exigir_perfil(p_lista IN VARCHAR2) IS
  BEGIN
    IF NOT tem_algum_perfil(p_lista) THEN
      RAISE_APPLICATION_ERROR(-20403, 'Privilégios insuficientes para esta operação.');
    END IF;
  END exigir_perfil;

  PROCEDURE exigir_permissao(p_chave IN VARCHAR2) IS
  BEGIN
    IF NOT tem_permissao(p_chave) THEN
      RAISE_APPLICATION_ERROR(-20403, 'Privilégios insuficientes para esta operação.');
    END IF;
  END exigir_permissao;

  PROCEDURE pos_login(p_email IN VARCHAR2 DEFAULT NULL, p_nome IN VARCHAR2 DEFAULT NULL) IS
    v_login tb_usuario.login%TYPE := login_atual;
  BEGIN
    IF v_login = c_sistema THEN RETURN; END IF;
    MERGE INTO tb_usuario u
    USING (SELECT v_login AS login, p_email AS email, p_nome AS nome FROM dual) s
       ON (LOWER(u.login) = LOWER(s.login))
     WHEN MATCHED THEN UPDATE SET
          u.email = COALESCE(s.email, u.email),
          u.nome = COALESCE(s.nome, u.nome),
          u.ultimo_acesso_em = SYSTIMESTAMP
     WHEN NOT MATCHED THEN INSERT (login, email, nome, ultimo_acesso_em)
          VALUES (s.login, s.email, s.nome, SYSTIMESTAMP);
  END pos_login;

  -- número de coordenadores ativos
  FUNCTION qtd_admins RETURN NUMBER IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n
      FROM user_roles ur JOIN tb_usuario u ON u.id = ur.user_id
     WHERE ur.role_id = 'admin' AND u.ativo = 1;
    RETURN v_n;
  END qtd_admins;

  PROCEDURE valida_perfil(p_perfil IN VARCHAR2) IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n FROM roles WHERE id = p_perfil;
    IF v_n = 0 THEN
      RAISE_APPLICATION_ERROR(-20400, 'Perfil desconhecido: ' || p_perfil);
    END IF;
  END valida_perfil;

  -- um perfil por usuário (como no sistema atual)
  PROCEDURE grava_perfil(p_usuario_id IN VARCHAR2, p_perfil IN VARCHAR2) IS
  BEGIN
    DELETE FROM user_roles WHERE user_id = p_usuario_id AND role_id <> p_perfil;
    MERGE INTO user_roles ur
    USING (SELECT p_usuario_id AS user_id, p_perfil AS role_id FROM dual) s
       ON (ur.user_id = s.user_id AND ur.role_id = s.role_id)
     WHEN NOT MATCHED THEN INSERT (user_id, role_id) VALUES (s.user_id, s.role_id);
  END grava_perfil;

  PROCEDURE cadastrar_usuario(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2, p_perfil IN VARCHAR2) IS
    v_id tb_usuario.id%TYPE;
  BEGIN
    exigir_permissao('governance.manage_users');
    valida_perfil(p_perfil);
    MERGE INTO tb_usuario u
    USING (SELECT TRIM(p_login) AS login, TRIM(p_email) AS email, TRIM(p_nome) AS nome FROM dual) s
       ON (LOWER(u.login) = LOWER(s.login))
     WHEN MATCHED THEN UPDATE SET u.email = COALESCE(s.email, u.email), u.nome = COALESCE(s.nome, u.nome), u.ativo = 1
     WHEN NOT MATCHED THEN INSERT (login, email, nome) VALUES (s.login, s.email, s.nome);
    SELECT id INTO v_id FROM tb_usuario WHERE LOWER(login) = LOWER(TRIM(p_login));
    grava_perfil(v_id, p_perfil);
  END cadastrar_usuario;

  PROCEDURE alterar_perfil(p_usuario_id IN VARCHAR2, p_perfil IN VARCHAR2) IS
    v_era_admin NUMBER;
  BEGIN
    exigir_permissao('governance.manage_users');
    valida_perfil(p_perfil);
    SELECT COUNT(*) INTO v_era_admin FROM user_roles WHERE user_id = p_usuario_id AND role_id = 'admin';
    IF v_era_admin > 0 AND p_perfil <> 'admin' AND qtd_admins <= 1 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Não é possível retirar o perfil do último Coordenador.');
    END IF;
    grava_perfil(p_usuario_id, p_perfil);
  END alterar_perfil;

  PROCEDURE definir_ativo(p_usuario_id IN VARCHAR2, p_ativo IN NUMBER) IS
    v_admin NUMBER;
  BEGIN
    exigir_permissao('governance.manage_users');
    IF p_ativo NOT IN (0, 1) THEN
      RAISE_APPLICATION_ERROR(-20400, 'Valor inválido para ativo.');
    END IF;
    SELECT COUNT(*) INTO v_admin FROM user_roles WHERE user_id = p_usuario_id AND role_id = 'admin';
    IF p_ativo = 0 AND v_admin > 0 AND qtd_admins <= 1 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Não é possível desativar o último Coordenador.');
    END IF;
    UPDATE tb_usuario SET ativo = p_ativo WHERE id = p_usuario_id;
  END definir_ativo;

  PROCEDURE criar_primeiro_coordenador(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2) IS
    v_id tb_usuario.id%TYPE;
  BEGIN
    IF qtd_admins > 0 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Já existe um Coordenador; use o cadastro de usuários do sistema.');
    END IF;
    MERGE INTO tb_usuario u
    USING (SELECT TRIM(p_login) AS login, TRIM(p_email) AS email, TRIM(p_nome) AS nome FROM dual) s
       ON (LOWER(u.login) = LOWER(s.login))
     WHEN MATCHED THEN UPDATE SET u.email = s.email, u.nome = s.nome, u.ativo = 1
     WHEN NOT MATCHED THEN INSERT (login, email, nome) VALUES (s.login, s.email, s.nome);
    SELECT id INTO v_id FROM tb_usuario WHERE LOWER(login) = LOWER(TRIM(p_login));
    grava_perfil(v_id, 'admin');
    COMMIT;
  END criar_primeiro_coordenador;

END pkg_seguranca;
/
