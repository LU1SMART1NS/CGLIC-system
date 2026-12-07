-- Post-Authentication do esquema "Keycloak" (Social Sign-In, OpenID/OAuth2 genérico).
-- Diferenças em relação ao procedimento do protótipo (prc_oauth_token_keycloak):
--   * NÃO guarda o access token no estado da sessão (não é usado e amplia a superfície de ataque);
--   * cria/atualiza o usuário em TB_USUARIO, mas NÃO concede perfil (acesso só com perfil atribuído);
--   * falha no cadastro derruba o login em vez de ser engolida em silêncio.
CREATE OR REPLACE PROCEDURE prc_pos_login AS
  l_token    VARCHAR2(4000);
  l_decoded  apex_jwt.t_token;
  l_nome     VARCHAR2(250);
  l_email    VARCHAR2(255);
BEGIN
  l_token   := TRIM(apex_json.get_clob('access_token'));
  l_decoded := apex_jwt.decode(p_value => l_token);
  l_nome    := json_value(l_decoded.payload, '$.name');
  l_email   := json_value(l_decoded.payload, '$.email');

  apex_util.set_session_state('G_NOME_COMPLETO', UPPER(l_nome));
  pkg_seguranca.pos_login(p_email => l_email, p_nome => l_nome);
EXCEPTION
  WHEN OTHERS THEN
    apex_debug.error('Falha no pós-login: %s', SQLERRM);
    RAISE;
END prc_pos_login;
/
