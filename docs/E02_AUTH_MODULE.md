# E02 — módulo 1, Autenticação (13 requisitos)

Base J homologada 6/6 (run 53063928592). K homologada 6/6 após isolar a conta da carga mista sem relaxar o limite público (run 53067668789, SHA 78cd3bb72c8973157d583dcd10b911385743f7b5). L homologada 6/6 (run 53069841716, SHA 5357724af77a4db48fdf2caf0005b9a08953e234): escopo passwordless, revogação multi-método e claims no JWT após refresh. M homologada 6/6 (run 53073069997, SHA bf3057696622ace0c5ae9b86bb583293dbfd4fe0): advisory adaptativo por ambiente. N homologada 6/6 (run 53075820216, SHA 2220d320ac42bddf0a026597e73c82c797f39a52): Custom Claims no REST, GraphQL e Storage privados. O homologada 6/6 (run 53119464128, SHA 1c999c7da1bf39a21c0a58b855262f712aac37c6): matriz de cadastro e login. P homologada 6/6 (run 53122255228, SHA 7bb65cadc11baa0cc44c8a80a7c70933261eb8f0). Q homologada 6/6 (run 53124714924, SHA 13cf0b227b0761c5d3b8cd6fae8e023c3b5fa664): vínculo positivo no repositório PostgreSQL e callback/ticket SAML com asserção assinada descartável. R homologada 6/6 (run 53127422185, SHA 9915c3448c90e7a4e616af76851f8177f8e8cf95): prova OIDC assinada RS256 e transporte local de teste. S homologada 6/6 (run 53146425750, SHA 5f6f2e26c45fcb90d4611390cfea269da047cb7f): callback HTTP real, IdP loopback, PostgreSQL/Redis e troca administrativa na stack legado; Functions RPC aplica claims também ao Storage. T homologada 6/6 (run 53184235544, SHA 5f77b779a8a9b9cd5c6f67e67a6614fdb2a77222): callback OAuth positivo, versão de configuração, conflito, login, refresh/logout-all, unlink e Chromium WebAuthn. Aceite técnico servidor não equivale a prova Android física ou produção. Sem SSO externo, custos ou deploy.

| ID | Estado | Evidência ou próxima condição |
|---|---|---|
| 03-01 | Aceite técnico | J/K/O homologados: login, MFA no cadastro, concorrência, entrada inválida, cadastro desativado, senha fraca, SMTP obrigatório, login normalizado e revogação. Matriz ampliada em Redis/Valkey descartáveis. |
| 03-02 | Aceite técnico | SMTP local, privacidade, token único, reset concorrente, revogação e login com nova senha (jobs Redis/Valkey/Docker). |
| 03-03 | Aceite técnico | I: SMTP confirmação do e-mail, consumo único e login verificado nos três stacks; aceite técnico local. |
| 03-04 | Aceite técnico | I: modo desativado, habilitação, conflito, conversão mesma identidade, verificação SMTP e replay; aceite técnico local. |
| 03-10 | Aceite técnico | I/K/L: SMTP, consumo único, redirect negado, replay, expiração, política atual, destinatário e isolamento entre ambientes homologados. |
| 03-11 | Aceite técnico | I/K/L: SMTP, replay, orçamento concorrente, expiração, política atual, destinatário e isolamento entre ambientes homologados. |
| 03-12 | Aceite técnico | J: MFA TOTP data-plane, enrollment, challenge/recovery, replay e disable aprovados em Redis, Valkey e legado. Android físico na E04/E10; K amplia cadastro MFA. |
| 03-13 | Aceite técnico | J/P/T/U/V: WebAuthn API, replay, concorrência, revogação e exclusão; Chromium CTAP2 virtual e fluxo SDK JS/TS completo (run 53199240960). Prova Android físico declarada pelo operador, capturas e JSON de 2027-01-01: 6/6 etapas concluídas em HTTPS com backend real, primeira tentativa de cadastro NotAllowedError e repetição bem-sucedida. Aceite do escopo WebAuthn web/API. SDK Kotlin nativo e atestação específica permanecem em E04/E10. |
| 03-14 | Aceite técnico | J/L/P/Q/S/T homologadas: emissão, limites de sessões, refresh, revogação e logout-all em senha, magic link, OTP, anônimo, MFA, passkey, OAuth e SSO legado em ambiente descartável; T confirma sessão OAuth e rejeição de refresh revogado. Aceite do gerenciamento de sessões dos métodos qualificados, não habilitação de SSO independente (03-18). |
| 03-15 | Aceite técnico | J/K/P/Q/T homologadas: vínculo explícito com sessão ativa, repositório PostgreSQL, conflito e escopo, idempotência, callback HTTP do adaptador Google com transporte local, cookie/state, rotação da configuração, concorrência, login e desvinculação com revogação. Sem credenciais Google reais; não certifica provedor externo nem todos os adaptadores. |
| 03-16 | Aceite técnico | Claims alteradas e sessão revogada, leitura atual; L homologada: claims no JWT e refresh; N corrige propagação ao Storage e testa REST, GraphQL e Storage com concessão, refresh, header forjado e revogação. N homologada 6/6; P homologada: entrega Realtime por claim e revogação de socket ativo; S homologada: RPC Database/Storage de Functions com execução user, negativa de escrita e revogação. Aceite técnico dos consumidores de RLS REST, GraphQL, Storage, Realtime e Functions, não certificação de toda API futura. |
| 03-18 | Aceite técnico | U/W/X/Y4: OIDC e SAML 2.0 SP-initiated com Keycloak real, TLS/CA/IP fixados para OIDC, assinatura RSA-SHA256 de resposta e asserção SAML, origem/cookie, subject explícito, ticket único, JIT restrito, MFA TOTP privilegiado, política obrigatória opt-in com owner de recuperação, revogação e negativas. Run 53275664034 6/6. Aceite do backend/API e navegador no escopo local homologado; não certifica toda implantação empresarial, interface do console, SLO, IdP externo ou SAML multi-host. |
| 03-20 | Aceite técnico | H/M homologados: eventos reais auth.login_failed, agregação/privacidade/escopo, comparação de falhas recentes com baseline de 50 minutos, limiar variável e supressão em amostras incompletas. Não classifica pessoas ou bloqueia automaticamente. |

## Saída

Não concluir o módulo antes de resolver ou formalizar dependências. SSO independente e cobertura Android física ainda pendentes; vínculo positivo e sessões qualificados no escopo descartável. K amplia cadastro/MFA, expiração e políticas Magic Link/OTP, propriedade de identidade e consumo atômico de tickets SSO. Não altera guard independente.

## Limites residuais de P

Não equivale a habilitação de IdP interno, OIDC/SAML ponta a ponta ou prova física Android. O guard independente permanece intacto; não usar modo mock como evidência de produção. A validação P deve aprovar os gates sem retirar os requisitos ainda não comprovados.

## Limites residuais de Q

O teste de gateway usa asserção HMAC descartável e domínio/conexão semeados diretamente no PostgreSQL, sem provar DNS, login no IdP, OIDC ou SAML nativo. O teste de identidade exerce o repositório real sob role restrita, não o callback OAuth. Prova física Android continua fora desta execução. Não promover o módulo a 100% com base nesses testes isolados.

## Limites residuais de R

OIDC legado passa a exigir issuer, discovery de mesma origem, RS256 e ID token assinado com nonce; conexões antigas sem issuer ou com endpoints em origens diferentes devem ser reconfiguradas. A prova HTTP local testa o mesmo helper de troca de código utilizado pelo callback, não o callback HTTP completo nem um IdP de produção. A política de provedores externos do perfil independente permanece intacta. Não contabilizar prova Android física ou SSO independente completo.

E02-R: run 53126919250 falhou no contrato cumulativo `scripts/verify-phase8.cjs`, que ainda procurava a validação de e-mail no arquivo anterior. Correção mantém verificação no helper OIDC e exige sua chamada pelo engine, assinatura, issuer/audience/nonce, expiração, subject e origem. Nova homologação 53127422185 aprovada 6/6; nenhum gate removido.

## Limites de S

O fixture OIDC usa a mesma factory de router e engine, com transporte loopback implementado somente por subclasse no teste; usa PostgreSQL e Redis reais e troca o ticket na API da stack legado. O transporte padrão permanece HTTPS/publicHttps e o perfil independente continua bloqueando provedores externos. Não equivale a provisionamento de IdP independente para uso real, OAuth social positivo ou autenticação Android física. Functions RPC passa a respeitar RLS no download, URL assinada e upload; funções em modo user que dependiam de acesso implícito devem receber política explícita.

E02-S: run 53144881057 aprovou 5/6 jobs, inclusive prova real de Custom Claims em Functions (Database/Storage RPC). Docker cumulativo falhou antes do OIDC por role proprietária incompatível com modo de migração externa. Fixture corrigido para provisionar role descartável restrita, sem privilégios administrativos ou escrita no histórico de migração, mantendo validação de migrações e removendo grants/role no cleanup. Nova homologação 53146425750 aprovada 6/6, inclusive OIDC router e troca administrativa real.

## Limites de T

O adaptador Google real troca código e lê UserInfo via transporte local de fixture, sem acesso ao Google; não prova credenciais de terceiros em produção. O callback usa versão da configuração persistida, state e sessão ativa. Aceite de Custom Claims baseado em S já homologada. Android físico e implantação do IdP independente permanecem explícitos; não se declara fechamento integral sem essas provas.

T inclui teste Playwright Chromium com autenticador virtual CTAP2/UV, registro e assertion pela API WebAuthn real, challenge único e revogação; roda apenas no stack descartável com localhost RP ID/origem permitida explicitamente. Não equivale ao Android físico.

### Checklist de encerramento residual

- Android físico: em instalação de teste com HTTPS e RP ID correspondente ao hostname, criar usuário descartável, cadastrar passkey com confirmação do sistema Android, sair, autenticar novamente, rejeitar assertion repetida, revogar sessão e excluir usuário/passkey; registrar modelo/versão, resultado e SHA sem exportar tokens ou credenciais. Não usar HTTP LAN ou desativar a validação de origem.
- IdP independente: falta provisionar e qualificar um IdP self-hosted real em rede controlada, TLS/issuer/endpoints confiáveis, credenciais e chaves próprias, persistência e isolamento de tenant. Não habilitar provedor externo nem relaxar `publicHttps`, `assertExternalProviderAllowed` ou política de SSO obrigatório para contornar a dependência. A integração descartável homologada em S não substitui essa implantação.

E02-T: run 53166611875 falhou 4/6 (CodeQL js/insufficient-password-hash em jwt.ts:68 e callback OAuth 200 em caso negativo). Revisão encontrou atualização direta de auth_provider_configs sem o contexto obrigatório de RLS (migration 030), que não altera a linha. Fixture passa a usar updateProviderConfig, confirma alteração e versão, exige OAUTH_CONFIG_CHANGED e restaura via repositório; versão de configuração avança pelo menos 1 ms e callback revalida após troca externa. Fixture deixa de fabricar JWT com dados de usuário criados por senha, usando login HTTP real. HS256 e KDF de senha mantidos, sem supressão de CodeQL. Diagnóstico CodeQL e nova homologação ainda precisam ser confirmados; não declarar aceite T antecipadamente.

E02-T: run 53182272562 aprovou 5/6, inclusive CodeQL sem achados; Docker falhou na assertiva do redirect OAuth porque o login HTTP real inicializa a configuração na origem da API principal, não na porta do router descartável. Fixture corrige exclusivamente o redirect do projeto temporário com transação e contexto RLS (migration 030), exige exatamente uma linha atualizada, confirma URL persistida e confere redirect_uri na autorização. Prova de revogação usa a sessão OAuth recém-renovada. Sem mudanças na política RLS, JWT, CodeQL ou produção; nova execução ainda necessária.

## Aceite consolidado após T

E02-T homologada 6/6 no run 53184235544, SHA 5f77b779a8a9b9cd5c6f67e67a6614fdb2a77222; log do job 164695231327 confirma callback OAuth e teste Playwright Chromium. Módulo 1: 11/13 aceites técnicos, 1 parcial (03-13) e 1 pendente (03-18). O aceite é delimitado ao ambiente homologado; não encerra o módulo nem comprova produção, SSO independente ou Android físico.

## E02-U — integração local OIDC (candidata)

Perfil independente permanece bloqueado por padrão. Opção de operador `BRISABASE_LOCAL_OIDC_TRUST` permite somente uma organização/domínio, issuer e quatro endpoints HTTPS exatos, endereço IPv4 local fixado e CA própria com validação TLS; sem DNS, redirects ou proxy no transporte servidor. Identidades vinculadas por subject/e-mail/userId provisionados pelo operador; primeiro escopo restrito a viewer ativo sem MFA e pertencente exclusivamente à organização. Sem JIT, SAML, SSO obrigatório, privilégios administrativos ou provedor externo; sessões conferem vínculo, versão, conexão, associação e política atuais. Browser state vinculado a cookie seguro. Não é um servidor IdP completo; falta integração com IdP self-hosted real e homologação. Android físico permanece parcial.

E02-U: primeiro commit falhou em typecheck por aspas SQL no callback; corrigido. Acrescentada prova descartável de perfil independente no engine real, HTTPS com CA/SNI e endereço fixo, domínio aprovado, conta viewer real, negativos de identidade/nonce/JWKS, cookie, troca administrativa, refresh e revogação. A origem HTTP loopback do router é fixture apenas; cookie seguro é enviado explicitamente pelo harness, não prova navegador HTTPS de produção. Novo gate em validação, não declarar aceite antes do resultado.

E02-U: SDK JS/TS adiciona registro e autenticação WebAuthn nativos do navegador, gerenciamento e proteção contra troca de sessão durante a interação. Playwright reutiliza o adaptador real do SDK em vez de cópia do serializador. Android físico ainda não realizado; o SDK Kotlin permanece dependência E04. Novo código depende de typecheck, testes cumulativos e evidência browser.

E02-U run 53188679264: 4/6 aprovados, regressão E02-T passou no Docker antes da nova prova; fixture U bloqueada pela política de SMTP independente (external-smtp) e CodeQL js/file-access-to-http na leitura do certificado de laboratório. Ajuste somente no harness: SMTP e telemetria desativados explicitamente antes do import de config, chave TLS efêmera e certificado público gerados em memória sem readFile, validação TLS/CA/SNI mantida; Mailpit e política independente continuam cobertos pelos gates Compose. Diagnóstico de status HTTP por cenário. Nenhuma supressão CodeQL. Aceite depende da nova execução.

E02-U run 53190095183: 5/6 aprovados, CodeQL verde; Docker passou novamente pelo E02-T, mas OpenSSL não conseguiu abrir /dev/stdin (descritor do runner não reabrível como arquivo). Ajuste: chave efêmera escrita com permissão 0600 e criação exclusiva em diretório temporário, removido em finally; certificado público capturado de stdout, sem leitura de arquivo. Verificação local do comando com Node 22 e OpenSSL 3.5.5 aprovada, incluindo hostname, correspondência chave/certificado e contexto TLS. Nova homologação integral necessária; nenhuma alteração nos controles de autenticação ou TLS.

E02-U run 53192019892: 5/6 aprovados, CodeQL verde, certificado TLS gerado e banco inicializado. Docker falhou com `inconsistent types deduced for parameter $3`. A consulta de verificação de domínio usa o parâmetro tanto na coluna varchar quanto na comparação textual; tipagem explícita varchar em ambos os usos. O teste passa a informar a etapa precisa em caso de falha. Sessões SSO locais rejeitadas por perda de autorização são revogadas permanentemente ao serem detectadas, com teste de não reativação após restaurar função, seguido de login novo e logout. Alterações aguardam prova cumulativa; não representam homologação integral.

## Aceite consolidado após U

E02-U homologada 6/6 no run 53193883044, SHA 3f2888379b48cebcd11dad08c8abe4dead5425e0. Job 164725821854 confirma SSO OIDC independente com TLS real e WebAuthn Chromium usando adaptador SDK; CodeQL job 164725821861 aprovado.
11/13 aceites técnicos integrais, 2 parciais e zero sem evidência funcional. OIDC independente restrito a viewer e adaptador WebAuthn do SDK homologados em laboratório. Não declarar 13/13 integrais: Android físico/Kotlin e qualificação de IdP real com escopo empresarial restante ainda requerem provas. Nenhum serviço pago ou deploy externo. E02 permanece aberta.

## E02-V — candidato para prova física

Página de laboratório opt-in de mesma origem, build separado Vite, RP ID configurável na stack local, teste Playwright do fluxo SDK completo e relatório sanitizado. Ainda requer CI verde, uma instância descartável HTTPS acessível ao celular e confirmação física. Ver docs/ANDROID_PASSKEY_LAB.md. SSO empresarial permanece parcial; nenhuma flexibilização de proteção ou implantação de IdP neste lote.

## E02-V — aceite físico WebAuthn

E02-V: CI 6/6 no run 53199240960, SHA 5a3c3095390ffe50dd3e8f55b3651c199df4f026; job 164742810399 confirma teste Chromium do fluxo SDK completo e regressão U. Prova física do operador em 01/01/2027, branch qualification/android-passkey-render, build 1faa63aa6f0708a509314548bb00129834fb83e1, deploy Render dep-dcs1rqm8bjmc739mf6pg confirmado live. Laboratório descartável gratuito, backend real de autenticação e PostgreSQL/Redis locais isolados, não certificação da topologia integral em produção. Relatório complete=true, secureContext=true, mode=operator-declared-android; 6 etapas aprovadas, 1 tentativa inicial NotAllowedError sem causa comprovada, repetição aprovada. Capturas mostram diálogo de criação de chave do Android e resultado final. Campo device vazio no JSON; aparelho A54 declarado na conversa, não attestation criptográfica. Nenhum dado pessoal, imagem bruta, senha, token ou credencial foi copiado ao repositório. Kotlin nativo permanece E04 e atestação E10.

Painel corrente: Auth 12/13 aceites técnicos, 1 parcial (03-18 SSO empresarial), 0 sem prova funcional. E02: 28 aceites técnicos, 56 parciais, 18 pendentes (102 IDs). E02 permanece aberta; restante do escopo empresarial e demais módulos não promovidos. Main preservada.

## E02-W — IdP próprio real (candidato)

Preserva o aceite físico Android registrado em 083d4f20e57e23031727cb5e2f5e965a26ef6532. Acrescenta teste de interoperabilidade de verdade com Keycloak 26.8.4 descartável, Chromium e TLS, sem transporte simulado no callback e sem alterar o perfil independente. Reforça relação domínio/organização e monotonicidade de versão da conexão. Aguardando CI; mantém 03-18 parcial até a cobertura empresarial restante. Não confundir interoperabilidade com JIT, MFA privilegiado, SAML nativo e enforcement.

## E02-X — JIT restrito (candidato)

E02-W comprovado: run 53212467907, SHA 0ee4f1fc16e6e66127d36429b78536c313162e1c, 6/6, job 164784776617 confirma Keycloak 26.8.4 real, login HTTPS, PKCE/nonce, assinatura OIDC, identidade não autorizada negada, ticket único, refresh e revogação. Android preservado.
JIT independente opcional por subject/e-mail/userId explícitos do operador, exclusivamente viewer, sem vincular e-mail preexistente. Criação transacional sob lock de conexão/domínio e prova de concorrência com Keycloak. Testes de negação com JIT desabilitado, identidade não autorizada, tentativa de privilégio e colisão de e-mail. Aguardando CI. MFA privilegiado, SAML nativo e política SSO obrigatório permanecem abertos. Auth 12/13; nenhum aceite antecipado.

## E02-Y — MFA privilegiado (candidato)

E02-X homologada 6/6: run 53216144554, SHA 35805354d472cebf2774c6c3180f04fbd7ff955c, job 164796417731 confirma JIT restrito com Keycloak, concorrência, colisão, negação e viewer. E02-W/V preservadas.
Binding opcional privileged=true (incompatível com JIT) autoriza apenas usuário global viewer já existente, membro admin exclusivo da organização, não owner, com fator TOTP previamente inscrito. O ticket exige prova TOTP de uso único; mudança de fator ou função invalida sessão. Acesso de escrita exige escopo e MFA; gestão de fatores não é permitida pela sessão local SSO. Teste Keycloak amplia casos positivos/negativos e valida middleware real. Sem SAML nativo e enforcement nesta alteração; CI ainda não comprovada. Auth 12/13.

E02-Y2 candidato: SSO obrigatório independente opt-in com recoveryUserId explicitamente configurado. Ativação/remoção somente pelo owner de recuperação com sessão de senha+TOTP, exige membros aprovados e sessão SSO privilegiada recente. Bloqueia login/refresh e sessões de senha dos membros; mantém recuperação durante indisponibilidade do IdP e startup seguro. Prova real Keycloak ampliada. Aguardar CI; não liberar SAML nativo sem validador XML independente. Auth permanece 12/13.

E02-Y3 candidato: inclui SAML 2.0 nativo SP-initiated sobre conexão local aprovada, Node-SAML 5.3.0 fixado e XML DOM 0.8.15 para restrições adicionais. Exige assinatura de Response e Assertion RSA-SHA256, certificado fixado, issuer/audience, InResponseTo, TTL, Redis replay atômico, RelayState/cookie SameSite Strict e mapeamento explícito de subject/e-mail. Keycloak real recebe cliente SAML e testes de alteração/replay/identidade/sessão. Corrige alertas CodeQL js/missing-rate-limiting em rotas auxiliares de Y, acrescenta rate limit no exchange e valida forma do valor de enforce_sso. Dependências foram obtidas de lock upstream com integridade, instalação local indisponível (DNS npm); CI precisa confirmar npm ci e todas as provas. Auth 12/13 até validação. SAML primeiro escopo exige IdP e SP HTTPS no mesmo hostname (portas distintas permitidas), sem logout federado, sem SAML gateway como substituto. MFA e política obrigatória permanecem candidatos.

E02-Y3 run 53221598283: 5/6, CodeQL e instalação npm aprovados. Teste real Keycloak completou os asserts MFA e SSO obrigatório antes do SAML, mas retorno SAML válido não emitiu ticket. Hipótese baseada na política default Keycloak no-referrer (pode gerar Origin:null em POST de formulário); não comprovada no log anterior. E02-Y4 configura o realm descartável com strict-origin, preserva origem exata e cookie Strict, não reescreve POST válido, acrescenta diagnóstico por etapa sem credenciais e rejeição explícita de Destination/Recipient/InResponseTo divergentes antes da validação criptográfica. Aguardando CI. Não promover Auth 13/13 antecipadamente.

## E02-Y4 — fechamento técnico do módulo 1

E02-Y4 homologada em 02/01/2027, run 53275664034, SHA 9cfdbed54c7ceacee275bc2f2e7c97afc1db2691. Jobs: policy 164986375057, cumulative-docker-browser 164986765225, rustfs-and-executor 164986765228, codeql-local 164986765244, Redis 164986765274 e Valkey 164986765347; todos success. Log cumulativo confirma E02-Y native SAML, mandatory local SSO e privileged local OIDC: PASS; assinatura adulterada negada, identidade não autorizada negada, replay negado; callback válido emitiu ticket; revogação aprovada. E02-X/W e gates cumulativos preservados. O registro Y3 5/6 é histórico, não omitido. A origem esperada e o cookie foram observados em Y4; a causa isolada da falha de Y3 não foi demonstrada retrospectivamente.

Fechamento técnico do módulo 1: 13/13 aceites no escopo backend/API e navegador homologado, zero IDs parciais ou pendentes no módulo. Limites formais: um domínio/organização de confiança, JIT viewer pré-autorizado, MFA de administrador pré-inscrito, owner de recuperação, SAML SP-initiated no mesmo hostname HTTPS, sem SLO, sem prova da interface de console coletando TOTP/SSO ou de implantação empresarial de produção. A cobertura ampliada de SAML, OIDC, DNS e políticas mantém os estados dos IDs 30-12, 30-11, 30-08 e 29-03; Kotlin/atestação permanecem E04/E10. Não constitui aceite funcional irrestrito da interface ou autorização de deploy. Próximo módulo E02: Storage. E02 permanece aberta.
