# E02 — módulo 1, Autenticação (13 requisitos)

Base J homologada 6/6 (run 53063928592). K em validação. Aceite técnico servidor não equivale a prova Android física ou produção. Sem SSO externo, custos ou deploy.

| ID | Estado | Evidência ou próxima condição |
|---|---|---|
| 03-01 | Parcial | J: login e credenciais aprovados; K corrige cadastro com MFA obrigatório e prova concorrência; pendente de homologação. |
| 03-02 | Aceite técnico | SMTP local, privacidade, token único, reset concorrente, revogação e login com nova senha (jobs Redis/Valkey/Docker). |
| 03-03 | Aceite técnico | I: SMTP confirmação do e-mail, consumo único e login verificado nos três stacks; aceite técnico local. |
| 03-04 | Aceite técnico | I: modo desativado, habilitação, conflito, conversão mesma identidade, verificação SMTP e replay; aceite técnico local. |
| 03-10 | Parcial | I: SMTP, consumo, redirect negado e replay aprovado; K testa expiração real, política atual e destinatário; escopo entre ambientes ainda pendente. |
| 03-11 | Parcial | I: sucesso SMTP, replay e orçamento concorrente aprovados; K testa expiração real, política atual e destinatário. |
| 03-12 | Aceite técnico | J: MFA TOTP data-plane, enrollment, challenge/recovery, replay e disable aprovados em Redis, Valkey e legado. Android físico na E04/E10; K amplia cadastro MFA. |
| 03-13 | Parcial | J: API P-256 real em 3 stacks, ID/origem/contador/replay/logout/exclusão aprovados com software authenticator; Android físico e compatibilidade cliente pendentes. |
| 03-14 | Parcial | J: logout-all e rejeição de refresh, anteriores seis logins/duas sessões e replay concorrente aprovados; cobertura entre todos emissores pendente. |
| 03-15 | Parcial | J protege upsert de identidade e retorna ID; K adiciona desvinculação transacional e negativas de propriedade; vínculo positivo com IdP local pendente. |
| 03-16 | Parcial | Claims alteradas e sessão revogada, leitura atual; falta aplicação em todos consumidores. |
| 03-18 | Pendente | K torna consumo de state/ticket SSO atômico em legado, guard independente preservado; IdP local/OIDC/SAML não qualificado. |
| 03-20 | Parcial | H comprovou eventos reais auth.login_failed e advisory local, agregação/privacidade/escopo; detecção adaptativa pendente. |

## Saída

Não concluir o módulo antes de resolver ou formalizar dependências. SSO/IdP local e vínculo positivo ainda pendentes, bem como cobertura restante do cliente Android. K amplia cadastro/MFA, expiração e políticas Magic Link/OTP, propriedade de identidade e consumo atômico de tickets SSO. Não altera guard independente.
