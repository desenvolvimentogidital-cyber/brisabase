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

## E02-X — JIT com autorização prévia

E02-W comprovado: run 53212467907, SHA 0ee4f1fc16e6e66127d36429b78536c313162e1c, 6/6, job 164784776617 confirma Keycloak 26.8.4 real, login HTTPS, PKCE/nonce, assinatura OIDC, identidade não autorizada negada, ticket único, refresh e revogação. Android preservado.
A conexão OIDC pode optar por jitProvisioning=true somente com defaultRole=viewer e pelo menos uma entrada de confiança com provision=true. Essa entrada contém subject, e-mail verificado e ID BrisaBase previamente definidos pelo operador. Não é provisionamento aberto por domínio; nunca agrega membros a uma conta já existente por coincidência de e-mail, nem cria senha ou função privilegiada. Remova o vínculo da configuração antes de excluir uma conta JIT para impedir sua recriação autorizada. Desabilite a conexão para revogar as sessões durante alterações de confiança. O perfil independente mantém SAML nativo e enforcement bloqueados; MFA privilegiado não foi liberado. E02-X depende da nova CI.

## E02-Y — MFA para membro admin pré-autorizado

E02-X homologada 6/6: run 53216144554, SHA 35805354d472cebf2774c6c3180f04fbd7ff955c, job 164796417731 confirma JIT restrito com Keycloak, concorrência, colisão, negação e viewer. E02-W/V preservadas.
Uma entrada com privileged=true exige conta preexistente com role global viewer e associação admin exclusiva à organização, sem ownership e sem JIT. Inscreva o TOTP pelo fluxo de senha protegido antes de usar SSO. Após callback, cliente chama POST /api/admin/auth/sso/exchange com ticket e totp_code (TOTP atual, não recovery code). Ticket consumido mesmo em caso de falha; reinicie SSO se faltar código ou estiver inválido. O mesmo TOTP não pode ser reutilizado. Sessão mantém escopo de organização e versão do fator; alterações de fator ou função revogam acesso. Não permite gerir MFA pela sessão local. Integração da interface de console para coleta do TOTP ainda requer prova; uso de API qualificado somente após CI. SAML nativo e política obrigatória permanecem bloqueados.

## E02-Y2 — SSO obrigatório opt-in (candidato)

Configure recoveryUserId de um owner global ativo, proprietário da organização, senha e TOTP previamente inscritos, fora da lista de identidades SSO. Faça login normal com senha e TOTP para obter sessão de recuperação. O owner pode habilitar enforce_sso somente quando todos os membros não-owner tiverem identidade autorizada e houver sessão SSO privilegiada válida e recente. Essa política bloqueia sessões comuns dos membros inclusive em rotas sem escopo; usuários com outras organizações não devem ser adicionados à organização obrigatória. Apenas o owner de recuperação autenticado pode desabilitar. Se o IdP falhar, a instância inicia com a política válida e o owner pode recuperar acesso sem o IdP; não alterar fatores do owner enquanto a configuração de recuperação estiver ativa. Não habilitar enforced nas conexões: a política organizacional é distinta. A CI precisa aprovar. SAML nativo ainda não implementado; não usar o gateway HMAC como prova de SAML XML.

## E02-Y3 — SAML 2.0 nativo (candidato)

Configure no JSON de confiança a chave saml com entryPoint HTTPS do mesmo realm, idpIssuer idêntico ao issuer, spEntityId HTTPS da origem BrisaBase e idpCert PEM RSA do IdP obtido pelo operador. A cada identidade SAML, atribua samlSubject explicitamente; o IdP deve mapear atributo assinado bb_subject estável e email, ambos exatamente como definidos pelo operador. O primeiro escopo exige mesmo hostname HTTPS para SP/IdP; não aceite certificado inválido ou flexibilize cookies para domínios distintos. Registre ACS /enterprise/v1/sso/ID/saml/callback com HTTP-POST e resposta+asserção assinadas RSA-SHA256; inicie em /enterprise/v1/sso/ID/saml/start. O serviço verifica via Node-SAML 5.3.0 com assinatura, audience, issuer, destino, InResponseTo, validade e replay Redis, depois aplica as mesmas regras de vinculação, MFA, função e revogação. SAML não substitui o OIDC de recuperação/preflight, não implementa logout federado ou criptografia de asserções. Nunca use dados da resposta não validada como identidade. CI deve confirmar dependências e interoperabilidade real.

## E02-Y4 — política de referência do IdP

No realm SAML aprovado, configure Browser Security Headers / Referrer-Policy como strict-origin (somente a origem em HTTPS). Keycloak 26.8.4 usa no-referrer por padrão, que pode provocar Origin:null no POST HTML. BrisaBase continua exigindo a origem exata do IdP, cookie SameSite Strict, estado de uso único, resposta e asserção assinadas e correspondência de destino, receptor e request ID. Não liberar Origin:null nem retirar controles de CORS. Diagnósticos identificam somente a etapa de rejeição, sem dados de identidade ou asserção. A causa do run Y3 ainda é hipótese, a confirmar por CI Y4.

## E02-Y4 — resultado confirmado

E02-Y4 homologada em 02/01/2027, run 53275664034, SHA 9cfdbed54c7ceacee275bc2f2e7c97afc1db2691. Jobs: policy 164986375057, cumulative-docker-browser 164986765225, rustfs-and-executor 164986765228, codeql-local 164986765244, Redis 164986765274 e Valkey 164986765347; todos success. Log cumulativo confirma E02-Y native SAML, mandatory local SSO e privileged local OIDC: PASS; assinatura adulterada negada, identidade não autorizada negada, replay negado; callback válido emitiu ticket; revogação aprovada. E02-X/W e gates cumulativos preservados. O registro Y3 5/6 é histórico, não omitido. A origem esperada e o cookie foram observados em Y4; a causa isolada da falha de Y3 não foi demonstrada retrospectivamente.

Fechamento técnico do módulo 1: 13/13 aceites no escopo backend/API e navegador homologado, zero IDs parciais ou pendentes no módulo. Limites formais: um domínio/organização de confiança, JIT viewer pré-autorizado, MFA de administrador pré-inscrito, owner de recuperação, SAML SP-initiated no mesmo hostname HTTPS, sem SLO, sem prova da interface de console coletando TOTP/SSO ou de implantação empresarial de produção. A cobertura ampliada de SAML, OIDC, DNS e políticas mantém os estados dos IDs 30-12, 30-11, 30-08 e 29-03; Kotlin/atestação permanecem E04/E10. Não constitui aceite funcional irrestrito da interface ou autorização de deploy. Próximo módulo E02: Storage. E02 permanece aberta.
