# E02 — módulo 1, Autenticação (13 requisitos)

Base I homologada; J ainda não executada. Sem ativar SSO externo, sem custos, sem deploy. O autenticador software P-256 não representa hardware Android.

| ID | Estado | Evidência ou próxima condição |
|---|---|---|
| 03-01 | Parcial | Signup/login reais; falta prova negativa completa de cadastro/concorrência e política de verificação em todos modos. |
| 03-02 | Aceite técnico | SMTP local, privacidade, token único, reset concorrente, revogação e login com nova senha (jobs Redis/Valkey/Docker). |
| 03-03 | Aceite técnico | I: SMTP confirmação do e-mail, consumo único e login verificado nos três stacks; aceite técnico local. |
| 03-04 | Aceite técnico | I: modo desativado, habilitação, conflito, conversão mesma identidade, verificação SMTP e replay; aceite técnico local. |
| 03-10 | Parcial | I: SMTP, consumo, redirect negado e replay aprovado; expiração e escopo adicionais pendentes. |
| 03-11 | Parcial | I: sucesso SMTP, replay e orçamento concorrente aprovados; expiração adicional pendente. |
| 03-12 | Parcial | MFA existente; J adiciona enrolamento, ticket e recuperação data-plane real, aguardando homologação; Android depende E04/E10. |
| 03-13 | Parcial | J implementa validação CBOR/ID/origem e sessão transacional; teste P-256 API com autenticador software pendente; Android físico não comprovado. |
| 03-14 | Parcial | B–I: cache e sessões concorrentes aprovados; J serializa logout-all e acrescenta teste de refresh/revogação. |
| 03-15 | Parcial | J protege conflito de upsert de identidade e expõe ID de vínculo; prova OAuth/IdP local e desvinculação completa pendentes. |
| 03-16 | Parcial | Claims alteradas e sessão revogada, leitura atual; falta aplicação em todos consumidores. |
| 03-18 | Pendente | SSO independente exige IdP local e contrato de integração; não ativar provedor externo; não concluído. |
| 03-20 | Parcial | H job 164298541804: eventos reais auth.login_failed e advisory local, agregação/privacidade/escopo aprovados; não detecção adaptativa. |

## Saída

Todos os 13 IDs precisam de evidência compatível com o escopo, ou dependências formalmente registradas e autorizadas. Não promover SSO, vinculação OAuth, expiração de OTP/Magic Link ou Android sem prova. O módulo não está integralmente concluído. Próximo lote concentrado nas lacunas identificadas, sem avançar para o módulo 2 até revisão.
