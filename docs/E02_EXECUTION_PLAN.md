# E02 — plano de execução dos 102 requisitos

Status original do dossiê não equivale a homologação. Todos os itens começam sem aceite integral E02; vincular evidências de execução por SHA. E01-S preservada, nenhuma contratação ou deploy. Prioridade Android, independência e segurança.

## Segurança (17)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 27-01 | Isolamento entre organizações e projetos | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 27-02 | RLS e políticas de acesso | Existente | Pendente |
| 27-03 | RBAC e funções personalizadas | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 27-04 | Criptografia de segredos | Existente | Pendente |
| 27-05 | Rotação de chaves | Existente | Pendente |
| 27-06 | Proteção contra brute force | Existente | Pendente |
| 27-07 | Proteção CORS e CSRF aplicável | Existente | Pendente |
| 27-08 | Proteção SSRF | Existente | Pendente |
| 27-09 | Auditoria de atividades | Existente | Pendente |
| 27-10 | Análise de dependências | Existente | Pendente |
| 27-11 | CodeQL | Existente | Aceite técnico E02-D: 0 achados/551 artifacts |
| 27-12 | SBOM | Existente | Pendente |
| 27-13 | IP Allowlist | Existente | Pendente |
| 27-15 | Firewall de aplicações integrado | Parcial | Pendente |
| 27-17 | App Attestation semelhante ao App Check | Não identificado | Pendente |
| 27-18 | Detecção de anomalias | Proposto | Pendente |
| 27-19 | Recomendações automáticas de segurança | Proposto | Pendente |

## Backup e recuperação (12)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 28-01 | Backups automáticos | Existente | Pendente |
| 28-02 | Agendamento | Existente | Pendente |
| 28-03 | Criptografia de backups | Existente | Pendente |
| 28-04 | Verificação de integridade | Existente | Pendente |
| 28-05 | Retenção configurável | Existente | Pendente |
| 28-06 | Histórico de backups | Existente | Pendente |
| 28-07 | Simulação de recuperação | Existente | Pendente |
| 28-08 | Restauração do banco | Parcial | Pendente |
| 28-09 | Point-in-Time Recovery (PITR) | Parcial | Pendente |
| 28-10 | Recuperação granular de tabelas | Parcial | Pendente |
| 28-11 | Recuperação de arquivos | Parcial | Pendente |
| 28-13 | Recuperação completa e coordenada do projeto | Proposto | Pendente |

## Infraestrutura (16)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 29-01 | Self-Hosted | Existente | Pendente |
| 29-02 | Ambiente local Docker | Existente | Pendente |
| 29-03 | Perfil Enterprise | Existente | Pendente |
| 29-04 | PostgreSQL externo | Existente | Pendente |
| 29-05 | Redis externo | Existente | Pendente |
| 29-06 | Storage S3 externo | Existente | Pendente |
| 29-07 | Monitoramento de serviços | Existente | Pendente |
| 29-08 | Health Checks | Existente | Pendente |
| 29-09 | Logs operacionais | Existente | Pendente |
| 29-10 | Status Page | Existente | Pendente |
| 29-11 | Gerenciamento de incidentes | Existente | Pendente |
| 29-12 | Infrastructure as Code | Existente | Pendente |
| 29-13 | Integração Terraform | Parcial | Pendente |
| 29-15 | Provisionamento automático de projetos | Parcial | Pendente |
| 29-19 | Gerenciamento inteligente de recursos | Proposto | Pendente |
| 29-20 | Otimização automática de custos | Proposto | Pendente |

## Planos, cotas e consumo (16)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 30-01 | Plano Free | Existente | Pendente |
| 30-02 | Estrutura de planos Pro, Team e Enterprise | Existente | Pendente |
| 30-03 | Controle de consumo | Existente | Pendente |
| 30-04 | Quotas de utilização | Existente | Pendente |
| 30-05 | Ledger de consumo | Existente | Pendente |
| 30-06 | Organizações e equipes | Existente | Pendente |
| 30-07 | Permissões administrativas | Existente | Pendente |
| 30-08 | Domínios empresariais verificados | Existente | Pendente |
| 30-09 | Custom Roles | Existente | Pendente |
| 30-10 | Compliance Center | Existente | Pendente |
| 30-11 | OIDC | Parcial | Pendente |
| 30-12 | SAML SSO | Parcial | Pendente |
| 30-13 | SCIM | Parcial | Pendente |
| 30-18 | Simulador de custos | Proposto | Pendente |
| 30-19 | Orçamento máximo por projeto | Proposto | Pendente |
| 30-20 | Relatórios financeiros personalizados | Proposto | Pendente |

## Autenticação (13)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 03-01 | Cadastro e login por e-mail | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 03-02 | Recuperação de senha | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 03-03 | Verificação de e-mail | Existente | Pendente |
| 03-04 | Login anônimo | Existente | Pendente |
| 03-10 | Magic Link | Existente | Pendente |
| 03-11 | OTP por e-mail | Existente | Pendente |
| 03-12 | MFA/TOTP | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 03-13 | Passkeys e WebAuthn | Existente | Pendente |
| 03-14 | Gerenciamento de sessões | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 03-15 | Vinculação de contas | Existente | Pendente |
| 03-16 | Custom Claims | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 03-18 | Autenticação empresarial SSO | Parcial | Pendente |
| 03-20 | Detecção inteligente de login suspeito | Proposto | Pendente |

## Armazenamento (15)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 04-01 | Buckets públicos e privados | Existente | Pendente |
| 04-02 | Compatibilidade S3 e MinIO | Existente | Pendente |
| 04-03 | Upload e download | Existente | Pendente |
| 04-04 | Upload interrompido e retomável | Existente | Pendente |
| 04-05 | URLs assinadas | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 04-06 | Versionamento de arquivos | Existente | Pendente |
| 04-07 | Permissões de acesso | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 04-08 | Limites de tamanho e formato | Existente | Pendente |
| 04-09 | Configuração CORS | Existente | Pendente |
| 04-10 | Expiração automática de arquivos | Existente | Pendente |
| 04-11 | Redimensionamento de imagens | Existente | Pendente |
| 04-12 | Conversão WebP, AVIF, JPEG e PNG | Existente | Pendente |
| 04-13 | Multipart nativo com streaming | Parcial | Pendente |
| 04-15 | Verificação de arquivos maliciosos | Não identificado | Pendente |
| 04-16 | Deduplicação inteligente | Proposto | Pendente |

## Realtime (13)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 05-01 | WebSockets | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 05-02 | Eventos de alteração do banco | Existente | Pendente |
| 05-03 | Subscriptions | Existente | Pendente |
| 05-04 | Broadcast | Existente | Pendente |
| 05-05 | Presence | Existente | Pendente |
| 05-06 | Canais privados | Existente | Parcial: E02-D aprovado; demais critérios pendentes |
| 05-07 | Filtros de eventos | Existente | Pendente |
| 05-08 | Reconexão automática | Existente | Pendente |
| 05-09 | Redis Pub/Sub | Existente | Pendente |
| 05-10 | Controle de conexões | Existente | Pendente |
| 05-11 | Rate limiting distribuído | Existente | Pendente |
| 05-12 | Recuperação de eventos perdidos | Parcial | Pendente |
| 05-13 | Sincronização offline | Não identificado | Pendente |

## Ordem sugerida

B: sessão e concorrência; C: Auth/credenciais e isolamento negativo; D: Storage e Realtime; E: RLS/RBAC e segurança; F: backups e PITR local; G: infraestrutura e cotas; H: regressão cumulativa e evidência por requisito. Ajustar lotes a dependências. SSO/OIDC/SAML/SCIM e serviços externos só em testes locais autorizados, sem provedores pagos; lacunas cross-stage (05-13 offline e App Attestation Android) não marcar prontas antes de prova. Planos e consumo locais sem pagamentos. Não confundir aceite técnico com produção.

E02-B: 1/102 aceite técnico (CodeQL), 5/102 com evidência parcial registrada, 96/102 demais sem aceite individual registrado neste ciclo. E02-C não homologado ainda; classificação original preservada.

E02-C falhou em contrato estático legado antes das provas funcionais. E02-D reúne correção do contrato, credenciais concorrentes, revogação administrativa, negativos de ambiente, URLs assinadas e autenticação Realtime. IDs alvo: 03-01/02/12/14/16, 04-05/07, 05-01/06, 27-01/03. Não promover status individual até confirmação de provas; 1/102 aceito no B, 5 com evidência parcial anterior, demais aguardando. Próximos blocos de Storage/Realtime, RLS/RBAC, backup/PITR, cotas e infraestrutura continuam no plano.

E02-D aprovada (6/6), E02-C absorvida. 1/102 aceite técnico, 11/102 parciais, 90/102 restantes sem aceite individual. E02-E alvo 27-01/02/03,30-03/04, com provas de políticas e cotas; status só evolui após teste confirmado.

E02-F/G consolidado: validação de snapshot/restore, retenção, agendamentos e status por escopo; prova física PostgreSQL WAL/PITR separada; manter provas RLS e cotas concorrentes do E. IDs alvo 28-01/02/03/04/05/06/07/08/09/11/13, 29-01/02/04/07/08 e 27-01/02/09, 30-03/04. Não equivale a aceite individual. PITR da API, recuperação granular, disponibilidade multi-host, attestation Android, offline, recursos empresariais externos e outros itens sem evidência continuam abertos. Ver E02_LOCAL_PITR.md. E02-E ainda em execução na última verificação anterior ao commit, cinco jobs verdes; resultados novos pendentes.
