# E02 — módulo 1, Autenticação (13 requisitos)

Base J homologada 6/6 (run 53063928592). K homologada 6/6 após isolar a conta da carga mista sem relaxar o limite público (run 53067668789, SHA 78cd3bb72c8973157d583dcd10b911385743f7b5). L homologada 6/6 (run 53069841716, SHA 5357724af77a4db48fdf2caf0005b9a08953e234): escopo passwordless, revogação multi-método e claims no JWT após refresh. M homologada 6/6 (run 53073069997, SHA bf3057696622ace0c5ae9b86bb583293dbfd4fe0): advisory adaptativo por ambiente. N homologada 6/6 (run 53075820216, SHA 2220d320ac42bddf0a026597e73c82c797f39a52): Custom Claims no REST, GraphQL e Storage privados. O homologada 6/6 (run 53119464128, SHA 1c999c7da1bf39a21c0a58b855262f712aac37c6): matriz de cadastro e login. P em validação: cinco requisitos residuais, com limites explícitos de evidência. Aceite técnico servidor não equivale a prova Android física ou produção. Sem SSO externo, custos ou deploy.

| ID | Estado | Evidência ou próxima condição |
|---|---|---|
| 03-01 | Aceite técnico | J/K/O homologados: login, MFA no cadastro, concorrência, entrada inválida, cadastro desativado, senha fraca, SMTP obrigatório, login normalizado e revogação. Matriz ampliada em Redis/Valkey descartáveis. |
| 03-02 | Aceite técnico | SMTP local, privacidade, token único, reset concorrente, revogação e login com nova senha (jobs Redis/Valkey/Docker). |
| 03-03 | Aceite técnico | I: SMTP confirmação do e-mail, consumo único e login verificado nos três stacks; aceite técnico local. |
| 03-04 | Aceite técnico | I: modo desativado, habilitação, conflito, conversão mesma identidade, verificação SMTP e replay; aceite técnico local. |
| 03-10 | Aceite técnico | I/K/L: SMTP, consumo único, redirect negado, replay, expiração, política atual, destinatário e isolamento entre ambientes homologados. |
| 03-11 | Aceite técnico | I/K/L: SMTP, replay, orçamento concorrente, expiração, política atual, destinatário e isolamento entre ambientes homologados. |
| 03-12 | Aceite técnico | J: MFA TOTP data-plane, enrollment, challenge/recovery, replay e disable aprovados em Redis, Valkey e legado. Android físico na E04/E10; K amplia cadastro MFA. |
| 03-13 | Parcial | J: API P-256 real em 3 stacks, ID/origem/contador/replay/logout/exclusão aprovados com software authenticator; P testa política atual e consumo concorrente de desafio; Android físico e compatibilidade cliente pendentes. |
| 03-14 | Parcial | J: logout-all e rejeição de refresh, anteriores seis logins/duas sessões e replay concorrente aprovados; L homologada: revogação por senha, OTP, passkey e magic link; P testa revogação de sessões anônimas e MFA; OAuth/SSO ainda não qualificados. |
| 03-15 | Parcial | J protege upsert de identidade e retorna ID; K adiciona desvinculação transacional e negativas de propriedade; P torna vínculo explícito transacional com lock de conta e sessão, conflito preservado; vínculo positivo com IdP local ainda pendente. |
| 03-16 | Parcial | Claims alteradas e sessão revogada, leitura atual; L homologada: claims no JWT e refresh; N corrige propagação ao Storage e testa REST, GraphQL e Storage com concessão, refresh, header forjado e revogação. N homologada 6/6; P prova entrega Realtime por claim e revogação de socket ativo; outros consumidores a revisar. |
| 03-18 | Pendente | K torna consumo de state/ticket SSO atômico em legado, guard independente preservado; P revalida conexão, versão, domínio, associação e usuário ativo ao trocar ticket; IdP local/OIDC/SAML positivo não qualificado. |
| 03-20 | Aceite técnico | H/M homologados: eventos reais auth.login_failed, agregação/privacidade/escopo, comparação de falhas recentes com baseline de 50 minutos, limiar variável e supressão em amostras incompletas. Não classifica pessoas ou bloqueia automaticamente. |

## Saída

Não concluir o módulo antes de resolver ou formalizar dependências. SSO/IdP local e vínculo positivo ainda pendentes, bem como cobertura restante do cliente Android. K amplia cadastro/MFA, expiração e políticas Magic Link/OTP, propriedade de identidade e consumo atômico de tickets SSO. Não altera guard independente.

## Limites residuais de P

Não equivale a habilitação de IdP interno, OIDC/SAML ponta a ponta ou prova física Android. O guard independente permanece intacto; não usar modo mock como evidência de produção. A validação P deve aprovar os gates sem retirar os requisitos ainda não comprovados.
