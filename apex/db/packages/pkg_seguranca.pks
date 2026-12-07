CREATE OR REPLACE PACKAGE pkg_seguranca AUTHID DEFINER AS
  /*
    Segurança do CGLIC: usuário da sessão, perfis (roles), permissões e escopo.
    Equivalente às funções has_role, has_permission, has_scope e usuario_ativo do Postgres.
    Regras: usuário sem perfil, desativado ou bloqueado não tem acesso a nada; o perfil
    'admin' (Coordenador) vale para qualquer verificação de perfil.
    Uso em Authorization Scheme do APEX (tipo "Função PL/SQL que retorna booleano"):
        RETURN pkg_seguranca.tem_algum_perfil('admin:gestor');
  */
  c_sistema CONSTANT VARCHAR2(30) := 'SISTEMA';

  FUNCTION login_atual RETURN VARCHAR2;
  FUNCTION usuario_id RETURN VARCHAR2;
  FUNCTION usuario_ativo RETURN BOOLEAN;
  FUNCTION perfil_atual RETURN VARCHAR2;
  FUNCTION tem_perfil(p_perfil IN VARCHAR2) RETURN BOOLEAN;
  FUNCTION tem_algum_perfil(p_lista IN VARCHAR2) RETURN BOOLEAN;   -- perfis separados por ':'
  FUNCTION tem_permissao(p_chave IN VARCHAR2) RETURN BOOLEAN;
  FUNCTION tem_escopo(p_dominio IN VARCHAR2, p_tipo IN VARCHAR2, p_valor IN VARCHAR2) RETURN BOOLEAN;

  PROCEDURE exigir_perfil(p_lista IN VARCHAR2);
  PROCEDURE exigir_permissao(p_chave IN VARCHAR2);

  -- Chamada depois do login (Post-Authentication). Cria/atualiza o usuário; NUNCA concede perfil.
  PROCEDURE pos_login(p_email IN VARCHAR2 DEFAULT NULL, p_nome IN VARCHAR2 DEFAULT NULL);

  -- Gestão de usuários (só Coordenador)
  PROCEDURE cadastrar_usuario(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2, p_perfil IN VARCHAR2);
  PROCEDURE alterar_perfil(p_usuario_id IN VARCHAR2, p_perfil IN VARCHAR2);
  PROCEDURE definir_ativo(p_usuario_id IN VARCHAR2, p_ativo IN NUMBER);

  -- Primeiro Coordenador: só funciona enquanto não existe nenhum (executar na instalação, como dono do schema)
  PROCEDURE criar_primeiro_coordenador(p_login IN VARCHAR2, p_email IN VARCHAR2, p_nome IN VARCHAR2);
END pkg_seguranca;
/
