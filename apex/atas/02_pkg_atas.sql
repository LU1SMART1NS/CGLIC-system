-- ATAS no APEX · Passo 2: segurança e regras das atas (package PKG_ATAS).
CREATE OR REPLACE PACKAGE pkg_atas AUTHID DEFINER AS
  /*
    Regras de perfil e de prazo das atas, iguais às do sistema atual:
      - sem perfil ativo = sem acesso a nada;
      - admin (Coordenador) vale para qualquer verificação de perfil;
      - gestor só vê as atas atribuídas a ele; admin, gestor_saldos, gestor_emendas e leitor veem todas.
    Para Authorization Scheme do APEX (função PL/SQL que retorna booleano):
        RETURN pkg_atas.tem_perfil('admin');            -- só Coordenador
        RETURN pkg_atas.tem_acesso = 1;                 -- qualquer perfil ativo
  */
  FUNCTION login_atual RETURN VARCHAR2;
  FUNCTION perfil_atual RETURN VARCHAR2;
  FUNCTION tem_perfil(p_lista IN VARCHAR2) RETURN BOOLEAN;   -- perfis separados por ':'
  FUNCTION tem_acesso RETURN NUMBER;                         -- 1 ou 0
  FUNCTION ve_ata(p_ata_key IN VARCHAR2) RETURN NUMBER;      -- 1 ou 0
  FUNCTION faixa_critico RETURN NUMBER;
  FUNCTION faixa_atencao RETURN NUMBER;

  PROCEDURE atribuir_gestor(p_ata_key IN VARCHAR2, p_gestor_login IN VARCHAR2);   -- só Coordenador
  PROCEDURE remover_gestor(p_ata_key IN VARCHAR2);                                 -- só Coordenador
  PROCEDURE cadastrar_usuario(p_login IN VARCHAR2, p_nome IN VARCHAR2, p_email IN VARCHAR2, p_perfil IN VARCHAR2);  -- só Coordenador
  PROCEDURE criar_primeiro_coordenador(p_login IN VARCHAR2, p_nome IN VARCHAR2, p_email IN VARCHAR2);
END pkg_atas;
/
CREATE OR REPLACE PACKAGE BODY pkg_atas AS

  FUNCTION login_atual RETURN VARCHAR2 IS
  BEGIN
    RETURN LOWER(COALESCE(SYS_CONTEXT('APEX$SESSION', 'APP_USER'), V('APP_USER'), 'sistema'));
  END login_atual;

  FUNCTION perfil_atual RETURN VARCHAR2 IS
    v_perfil tb_perfil_usuario.perfil%TYPE;
  BEGIN
    SELECT p.perfil INTO v_perfil
      FROM tb_perfil_usuario p
     WHERE p.login = login_atual AND p.ativo = 1;
    RETURN v_perfil;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN RETURN NULL;
  END perfil_atual;

  FUNCTION tem_perfil(p_lista IN VARCHAR2) RETURN BOOLEAN IS
    v_perfil tb_perfil_usuario.perfil%TYPE := perfil_atual;
  BEGIN
    IF v_perfil IS NULL THEN RETURN FALSE; END IF;
    IF v_perfil = 'admin' THEN RETURN TRUE; END IF;
    RETURN INSTR(':' || p_lista || ':', ':' || v_perfil || ':') > 0;
  END tem_perfil;

  FUNCTION tem_acesso RETURN NUMBER IS
  BEGIN
    RETURN CASE WHEN perfil_atual IS NOT NULL THEN 1 ELSE 0 END;
  END tem_acesso;

  FUNCTION ve_ata(p_ata_key IN VARCHAR2) RETURN NUMBER IS
    v_perfil tb_perfil_usuario.perfil%TYPE := perfil_atual;
    v_n      NUMBER;
  BEGIN
    IF v_perfil IS NULL THEN RETURN 0; END IF;
    IF v_perfil IN ('admin', 'gestor_saldos', 'gestor_emendas', 'leitor') THEN RETURN 1; END IF;
    IF v_perfil = 'gestor' THEN
      SELECT COUNT(*) INTO v_n
        FROM tb_arp_ata_gestor g
       WHERE g.ata_key = p_ata_key AND g.gestor_login = login_atual;
      RETURN CASE WHEN v_n > 0 THEN 1 ELSE 0 END;
    END IF;
    RETURN 0;
  END ve_ata;

  FUNCTION parametro(p_chave IN VARCHAR2, p_padrao IN NUMBER) RETURN NUMBER IS
    v_valor NUMBER;
  BEGIN
    SELECT valor INTO v_valor FROM tb_arp_parametro WHERE chave = p_chave;
    RETURN v_valor;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN RETURN p_padrao;
  END parametro;

  FUNCTION faixa_critico RETURN NUMBER IS
  BEGIN
    RETURN parametro('faixa_critico_dias', 30);
  END faixa_critico;

  FUNCTION faixa_atencao RETURN NUMBER IS
  BEGIN
    RETURN parametro('faixa_atencao_dias', 90);
  END faixa_atencao;

  PROCEDURE exigir_admin IS
  BEGIN
    IF NOT tem_perfil('admin') THEN
      RAISE_APPLICATION_ERROR(-20403, 'Privilégios insuficientes: só o Coordenador pode fazer esta operação.');
    END IF;
  END exigir_admin;

  PROCEDURE atribuir_gestor(p_ata_key IN VARCHAR2, p_gestor_login IN VARCHAR2) IS
    v_login    tb_perfil_usuario.login%TYPE := LOWER(TRIM(p_gestor_login));
    v_nome     tb_perfil_usuario.nome%TYPE;
    v_n        NUMBER;
    v_anterior tb_arp_ata_gestor.gestor_login%TYPE;
  BEGIN
    exigir_admin;
    SELECT COUNT(*) INTO v_n
      FROM tb_arp_cabecalho c
     WHERE c.numero_ata || '-' || c.codigo_uasg = p_ata_key;
    IF v_n = 0 THEN
      RAISE_APPLICATION_ERROR(-20404, 'Ata não encontrada: ' || p_ata_key);
    END IF;
    BEGIN
      SELECT p.nome INTO v_nome
        FROM tb_perfil_usuario p
       WHERE p.login = v_login AND p.ativo = 1 AND p.perfil IN ('gestor', 'admin');
    EXCEPTION
      WHEN NO_DATA_FOUND THEN
        RAISE_APPLICATION_ERROR(-20400, 'O usuário precisa estar ativo com perfil Gestor ou Coordenador.');
    END;
    BEGIN
      SELECT g.gestor_login INTO v_anterior FROM tb_arp_ata_gestor g WHERE g.ata_key = p_ata_key;
    EXCEPTION
      WHEN NO_DATA_FOUND THEN v_anterior := NULL;
    END;
    IF v_anterior IS NOT NULL AND v_anterior = v_login THEN RETURN; END IF;
    MERGE INTO tb_arp_ata_gestor g
    USING (SELECT p_ata_key AS ata_key FROM dual) s
       ON (g.ata_key = s.ata_key)
     WHEN MATCHED THEN UPDATE SET g.gestor_login = v_login, g.gestor_nome = v_nome,
                                  g.atribuido_por = login_atual, g.atribuido_em = SYSTIMESTAMP
     WHEN NOT MATCHED THEN INSERT (ata_key, gestor_login, gestor_nome, atribuido_por)
                           VALUES (p_ata_key, v_login, v_nome, login_atual);
    INSERT INTO tb_arp_ata_gestor_hist (ata_key, gestor_anterior, gestor_novo, feito_por)
    VALUES (p_ata_key, v_anterior, v_login, login_atual);
  END atribuir_gestor;

  PROCEDURE remover_gestor(p_ata_key IN VARCHAR2) IS
    v_anterior tb_arp_ata_gestor.gestor_login%TYPE;
  BEGIN
    exigir_admin;
    BEGIN
      SELECT g.gestor_login INTO v_anterior FROM tb_arp_ata_gestor g WHERE g.ata_key = p_ata_key;
    EXCEPTION
      WHEN NO_DATA_FOUND THEN RETURN;
    END;
    DELETE FROM tb_arp_ata_gestor WHERE ata_key = p_ata_key;
    INSERT INTO tb_arp_ata_gestor_hist (ata_key, gestor_anterior, gestor_novo, feito_por)
    VALUES (p_ata_key, v_anterior, NULL, login_atual);
  END remover_gestor;

  PROCEDURE cadastrar_usuario(p_login IN VARCHAR2, p_nome IN VARCHAR2, p_email IN VARCHAR2, p_perfil IN VARCHAR2) IS
  BEGIN
    exigir_admin;
    MERGE INTO tb_perfil_usuario u
    USING (SELECT LOWER(TRIM(p_login)) AS login FROM dual) s
       ON (u.login = s.login)
     WHEN MATCHED THEN UPDATE SET u.nome = p_nome, u.email = p_email, u.perfil = p_perfil, u.ativo = 1
     WHEN NOT MATCHED THEN INSERT (login, nome, email, perfil) VALUES (s.login, p_nome, p_email, p_perfil);
  END cadastrar_usuario;

  PROCEDURE criar_primeiro_coordenador(p_login IN VARCHAR2, p_nome IN VARCHAR2, p_email IN VARCHAR2) IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n FROM tb_perfil_usuario WHERE perfil = 'admin' AND ativo = 1;
    IF v_n > 0 THEN
      RAISE_APPLICATION_ERROR(-20409, 'Já existe um Coordenador. Use o cadastro de usuários.');
    END IF;
    MERGE INTO tb_perfil_usuario u
    USING (SELECT LOWER(TRIM(p_login)) AS login FROM dual) s
       ON (u.login = s.login)
     WHEN MATCHED THEN UPDATE SET u.nome = p_nome, u.email = p_email, u.perfil = 'admin', u.ativo = 1
     WHEN NOT MATCHED THEN INSERT (login, nome, email, perfil) VALUES (s.login, p_nome, p_email, 'admin');
    COMMIT;
  END criar_primeiro_coordenador;

END pkg_atas;
/
