# SSO OIDC independente — instalação controlada (E02-U)

O perfil independente continua negando provedores externos por padrão. Esta opção é **opcional**, para um IdP OIDC próprio com TLS, administrado pelo operador da instalação. Não é um IdP embutido nem dispensa a configuração do IdP. O primeiro escopo é propositalmente restrito: usuários viewer preexistentes, ativos, sem MFA, com uma única associação à organização; sem JIT, SSO obrigatório, SAML nativo ou login privilegiado. Não desabilite MFA para adaptar uma conta administrativa.

## Configuração

1. Em uma rede de teste privada, configure um IdP OIDC self-hosted que emita ID tokens RS256, forneça discovery, JWKS, UserInfo com sub/email/email_verified e suporte authorization code, PKCE S256 e nonce. Configure certificado HTTPS válido para seu hostname e a CA de confiança.
2. Crie cliente confidencial no IdP; cadastre o callback exato da conexão BrisaBase: https://seu-brisa/enterprise/v1/sso/ID/callback. Não use wildcard.
3. Crie a organização e os usuários viewer pelo fluxo normal. Confirme o subject estável no IdP, e-mail verificado e ID de usuário BrisaBase. A configuração de confiança deve ser controlada pelo operador, nunca pelo cliente HTTP ou tenant.
4. Configure a variável BRISABASE_LOCAL_OIDC_TRUST como JSON de uma linha com as chaves abaixo. Os exemplos são placeholders, não segredos válidos. Compose local e produção repassam a variável. O IP deve ser IPv4 privado ou loopback, com rota para o IdP; hostname deve ser o do certificado. Os endpoints são HTTPS na mesma origem; registre os quatro endpoints exatamente como aparecem no discovery. CA em PEM com quebras de linha escapadas em JSON. Não use TLS desabilitado.

    {
      "organizationId": "org_exemplo",
      "domain": "empresa.example",
      "issuer": "https://idp.empresa.example/realms/empresa",
      "authorizationEndpoint": "https://idp.empresa.example/realms/empresa/protocol/openid-connect/auth",
      "tokenEndpoint": "https://idp.empresa.example/realms/empresa/protocol/openid-connect/token",
      "userinfoEndpoint": "https://idp.empresa.example/realms/empresa/protocol/openid-connect/userinfo",
      "jwksUri": "https://idp.empresa.example/realms/empresa/protocol/openid-connect/certs",
      "clientId": "brisabase",
      "ip": "10.0.0.20",
      "caPem": "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----",
      "identities": [{"subject":"SUB_ESTAVEL","userId":"usr_exemplo","email":"viewer@empresa.example"}]
    }

5. O owner/admin pode criar e verificar somente o domínio aprovado (atestação local do operador, não DNS público). Salve a conexão OIDC com os mesmos endpoints, cliente, secret e issuer; desmarque JIT e enforced. A operação requer os controles de administração existentes. Configure callback no IdP após obter o ID da conexão.
6. Acesse a URL /enterprise/v1/sso/ID/start pelo navegador no hostname HTTPS da instalação. O callback exige o cookie seguro e state correspondente. Revogue pelo logout-all normal. Para desativar, desabilite a conexão ou remova a configuração de confiança e reinicie o runtime; sessões locais falham na revalidação. Mantenha acesso administrativo de recuperação por senha/MFA.

## Limites

Não promove main, não instala IdP, não cria domínio público e não habilita SSO obrigatório. A integração HTTPS local descartável é prova de protocolo/integração do BrisaBase, não de um produto IdP de terceiros, disponibilidade em produção ou de login privilegiado. Próxima qualificação: IdP real, isolamento de múltiplos tenants, MFA/roles e política de recuperação. Não afrouxe a proteção de provedores externos para contornar limites.

## E02-W: IdP real em homologação descartável

A qualificação cumulativa inclui Keycloak 26.8.4 (imagem oficial versionada, ID do conteúdo registrado no log), realm e cliente OIDC confidencial importados para o teste, credenciais e TLS gerados por execução, bind somente em loopback e remoção do contêiner ao terminar. O Chromium segue o fluxo de login real em HTTPS, sem cookies sintéticos; confia exclusivamente na chave pública TLS descartável. O backend continua validando hostname e CA e fixando os endpoints. Testes: usuário previamente autorizado, identidade não cadastrada, ticket único, refresh, revogação por elevação de privilégio e desativação da conexão. A conexão passa a conferir o domínio da mesma organização e versionar alterações monotonamente. CI ainda não comprovada; nenhuma liberação de JIT, SAML nativo, acesso privilegiado ou SSO obrigatório. A prova de interoperabilidade Keycloak não equivale à homologação desses recursos.
