# E02 — plano de execução dos 102 requisitos

Status original do dossiê não equivale a homologação. Todos os itens começam sem aceite integral E02; vincular evidências de execução por SHA. E01-S preservada, nenhuma contratação ou deploy. Prioridade Android, independência e segurança.

## Segurança (17)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 27-01 | Isolamento entre organizações e projetos | Existente | Parcial: Isolamento ambiente e produção descartável bidirecional, backup preserva projeto estrangeiro; cobertura completa multi-organização pendente. |
| 27-02 | RLS e políticas de acesso | Existente | Parcial: RLS real, nativa, política imutável, negativo cross-scope e restore; consistência multi-instância pendente. |
| 27-03 | RBAC e funções personalizadas | Existente | Parcial: Roles/claims/membros e viewer negativos; matriz custom roles completa pendente. |
| 27-04 | Criptografia de segredos | Existente | Parcial: Custódia de identidade criptografada, chaves e backup; inventário de todos segredos pendente. |
| 27-05 | Rotação de chaves | Existente | Parcial: Rotação backup/mTLS testada; cobertura de API keys, JWT e demais segredos pendente. |
| 27-06 | Proteção contra brute force | Existente | Parcial: OTP concorrente, limites login existentes e testes focais; brute force distribuído completo pendente. |
| 27-07 | Proteção CORS e CSRF aplicável | Existente | Parcial: Fetch metadata e middleware contratos aprovados; matriz CORS/CSRF por rota pendente. |
| 27-08 | Proteção SSRF | Existente | Parcial: Contratos SSRF, DNS/topologia e egress descartável; redirecionamento/DNS rebinding em todos provedores pendentes. |
| 27-09 | Auditoria de atividades | Existente | Parcial: Auditoria de cotas e escopo, logs persistidos; cobertura e retenção de todos eventos pendentes. |
| 27-10 | Análise de dependências | Existente | Aceite técnico F/G: npm audit cumulativo zero vulnerabilidades reportadas; não garantia de ausência universal. |
| 27-11 | CodeQL | Existente | Aceite técnico F/G: CodeQL security-extended: 0 resultados, 551 artifacts, job 164289307475. |
| 27-12 | SBOM | Existente | Aceite técnico F/G: CycloneDX SBOM 315 componentes no gate Docker; não inventário integral de imagens/OS. |
| 27-13 | IP Allowlist | Existente | Pendente: Provar IP allowlist em todas rotas e proxies confiáveis. |
| 27-15 | Firewall de aplicações integrado | Parcial | Pendente: WAF local: política, falsos positivos, limites e testes de bypass; rate limiting não equivale a WAF. |
| 27-17 | App Attestation semelhante ao App Check | Não identificado | Pendente: Atestação Android real sem Firebase: dependências E04/E10; não declarar prova por passkey. |
| 27-18 | Detecção de anomalias | Proposto | Parcial: Alertas por limiar existentes; novos insights H em validação, não detecção adaptativa. |
| 27-19 | Recomendações automáticas de segurança | Proposto | Parcial: Simulação de políticas existente; recomendações locais H em validação. |

## Backup e recuperação (12)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 28-01 | Backups automáticos | Existente | Parcial: Snapshot real e scheduler existente; execução automática/retomada multi-instância pendente. |
| 28-02 | Agendamento | Existente | Parcial: Criação/pausa/exclusão e negativos de agendamento reais; tick real e concorrência entre processos pendentes. |
| 28-03 | Criptografia de backups | Existente | Aceite técnico F/G: AES-256-GCM, rotação chave, tamper e chave revogada; artefato criptografado real verificado. |
| 28-04 | Verificação de integridade | Existente | Aceite técnico F/G: Checksum real, stream limitado, réplica verificada, SHA-256 preservado após restart. |
| 28-05 | Retenção configurável | Existente | Parcial: Retenção inválida negada; expiração real, preservação de cadeias e execução concorrente pendentes. |
| 28-06 | Histórico de backups | Existente | Aceite técnico F/G: Catálogo e artefato persistidos após restart; listagem, verificação e recuperação. |
| 28-07 | Simulação de recuperação | Existente | Aceite técnico F/G: Preview e restore real de banco/Storage/segurança em três stacks; gate de certificação negativo. |
| 28-08 | Restauração do banco | Parcial | Parcial: Restauração real de banco e tabelas, preservação de projeto estrangeiro; produção e granularidade pendentes. |
| 28-09 | Point-in-Time Recovery (PITR) | Parcial | Parcial: PITR físico timestamp real aprovado job 164289307522; API, cópia WAL criptografada e perda de host pendentes. |
| 28-10 | Recuperação granular de tabelas | Parcial | Parcial: Extração seletiva H implementada em fixture, resultado pendente; API granular continua desabilitada. |
| 28-11 | Recuperação de arquivos | Parcial | Parcial: Restauração de componente Storage real; granularidade de arquivo isolado pendente. |
| 28-13 | Recuperação completa e coordenada do projeto | Proposto | Parcial: Banco, Storage, segurança restaurados; Auth/config/functions reais e coordenação transacional pendentes. |

## Infraestrutura (16)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 29-01 | Self-Hosted | Existente | Aceite técnico F/G: Stacks self-hosted descartáveis Redis/Valkey, sem credenciais externas no perfil independente. |
| 29-02 | Ambiente local Docker | Existente | Aceite técnico F/G: Docker real local com serviços separados, regressão e restart. |
| 29-03 | Perfil Enterprise | Existente | Parcial: Contratos de configuração enterprise e SSO obrigatório fail-closed; IdP/infra multi-host pendentes. |
| 29-04 | PostgreSQL externo | Existente | Parcial: PostgreSQL real isolado, papéis separados; topologia externa operacional pendente. |
| 29-05 | Redis externo | Existente | Parcial: Redis/Valkey reais aprovados; instância externa/HA operacional pendente. |
| 29-06 | Storage S3 externo | Existente | Parcial: RustFS S3 real e réplica separada testada; provedor externo operacional não autorizado. |
| 29-07 | Monitoramento de serviços | Existente | Parcial: Health, métricas/traces persistidos e console real; alarmes operacionais multi-host pendentes. |
| 29-08 | Health Checks | Existente | Aceite técnico F/G: Health checks reais e falha fechada, recuperação API após restart de cache. |
| 29-09 | Logs operacionais | Existente | Parcial: Logs estruturados e sanitização em suíte, métricas/traces persistidos; retenção operacional pendente. |
| 29-10 | Status Page | Existente | Parcial: Status e health existentes, teste de UI; prova pública de incidentes sem dados de tenant pendente. |
| 29-11 | Gerenciamento de incidentes | Existente | Pendente: Provar ciclo de incidentes, permissão do operador e filtragem por escopo. |
| 29-12 | Infrastructure as Code | Existente | Pendente: Provar export/diff/aplicação IaC segura e idempotente; sem deploy. |
| 29-13 | Integração Terraform | Parcial | Pendente: Provar Terraform local/dry-run, estado e escopo; nenhuma infraestrutura externa autorizada. |
| 29-15 | Provisionamento automático de projetos | Parcial | Parcial: Criação projeto/ambientes em suíte e Docker, worker real; provisionamento completo externo pendente. |
| 29-19 | Gerenciamento inteligente de recursos | Proposto | Parcial: cgroup CPU/RAM/swap/PID, admissão e reserva de host reais; otimização automática completa pendente. |
| 29-20 | Otimização automática de custos | Proposto | Pendente: Provar estimativa e recomendação de custos com medição real, sem preços inventados. |

## Planos, cotas e consumo (16)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 30-01 | Plano Free | Existente | Parcial: Free local, billing desabilitado testado no navegador; limites integrais e contrato por plano pendentes. |
| 30-02 | Estrutura de planos Pro, Team e Enterprise | Existente | Parcial: Catálogo planos existente, billing desabilitado; entitlements de todos planos pendentes. |
| 30-03 | Controle de consumo | Existente | Parcial: Consumo API/Storage e contabilização exata concorrente; métricas restantes pendentes. |
| 30-04 | Quotas de utilização | Existente | Parcial: REST 4/2 e Storage 4/2, bytes exatos; quotas de funções/banco/banda completas pendentes. |
| 30-05 | Ledger de consumo | Existente | Parcial: Ledger existente, cotas persistidas; conciliação idempotente de todas métricas pendente. |
| 30-06 | Organizações e equipes | Existente | Parcial: Membros/roles em suíte, escopo real; organizações independentes completas pendentes. |
| 30-07 | Permissões administrativas | Existente | Parcial: Viewer/credenciais data plane negados e roles testados; matriz administrativa completa pendente. |
| 30-08 | Domínios empresariais verificados | Existente | Pendente: DNS de domínio empresarial: fluxo local controlado e prova de posse, sem ativar domínio real. |
| 30-09 | Custom Roles | Existente | Parcial: Roles e custom claims existentes; matriz custom roles em todos recursos pendente. |
| 30-10 | Compliance Center | Existente | Pendente: Compliance Center: provas de controles, export e escopo; não alegar certificação legal. |
| 30-11 | OIDC | Parcial | Pendente: OIDC IdP local, assinatura/state/nonce e revogação; sem provedor externo. |
| 30-12 | SAML SSO | Parcial | Pendente: SAML IdP local, assinatura, audience e replay; sem provedor externo. |
| 30-13 | SCIM | Parcial | Pendente: SCIM local, escopo, tokens, idempotência e desprovisionamento; sem ativar externo. |
| 30-18 | Simulador de custos | Proposto | Pendente: Simulador com tarifa configurável e métricas reais, não cotação ou cobrança. |
| 30-19 | Orçamento máximo por projeto | Proposto | Pendente: Orçamento por projeto e concorrência; distinguir limite de uso e custo monetário. |
| 30-20 | Relatórios financeiros personalizados | Proposto | Pendente: Relatórios financeiros locais, privacidade e reconciliação; cobrança desativada. |

## Autenticação (13)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 03-01 | Cadastro e login por e-mail | Existente | Parcial: Signup/login reais; falta prova negativa completa de cadastro/concorrência e política de verificação em todos modos. |
| 03-02 | Recuperação de senha | Existente | Aceite técnico F/G: SMTP local, privacidade, token único, reset concorrente, revogação e login com nova senha (jobs Redis/Valkey/Docker). |
| 03-03 | Verificação de e-mail | Existente | Parcial: AUTH SIGNUP VERIFICATION CONSISTENCY aprovado; falta entrega/consumo de token de verificação real. |
| 03-04 | Login anônimo | Existente | Pendente: Provar login anônimo desativado por padrão, habilitação e conversão sem vazamento. |
| 03-10 | Magic Link | Existente | Pendente: Provar magic link real SMTP, expiração, consumo único e escopo. |
| 03-11 | OTP por e-mail | Existente | Parcial: OTP e-mail concorrente e exaustão comprovados; falta ciclo completo de entrega e expiração em todos modos. |
| 03-12 | MFA/TOTP | Existente | Parcial: MFA browser TOTP válido/inválido, recovery/disable; falta passagens completas de tickets e Android. |
| 03-13 | Passkeys e WebAuthn | Existente | Pendente: Provar WebAuthn real e Android; não confundir browser responsivo com dispositivo. |
| 03-14 | Gerenciamento de sessões | Existente | Parcial: SDK, seis logins/duas sessões, troca de senha e claims; falta concorrência logout-all/refresh em todas modalidades. |
| 03-15 | Vinculação de contas | Existente | Pendente: Provar vinculação/desvinculação sem provedor pago, conflito de identidades e revogação. |
| 03-16 | Custom Claims | Existente | Parcial: Claims alteradas e sessão revogada, leitura atual; falta aplicação em todos consumidores. |
| 03-18 | Autenticação empresarial SSO | Parcial | Pendente: SSO independente requer IdP local e prova de integração; não ativar provedor externo. |
| 03-20 | Detecção inteligente de login suspeito | Proposto | Parcial: Eventos auth.login_failed existentes; insights H implementado, ainda não homologado. |

## Armazenamento (15)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 04-01 | Buckets públicos e privados | Existente | Parcial: Buckets/privado e RLS testados; falta matriz pública/privada completa. |
| 04-02 | Compatibilidade S3 e MinIO | Existente | Parcial: RustFS S3 PUT/GET, IAM, paginação e fail-closed aprovados; MinIO alternativo não requalificado no SHA. |
| 04-03 | Upload e download | Existente | Aceite técnico F/G: Docker real: upload, download, bytes e metadados; recuperação de objeto nos três stacks. |
| 04-04 | Upload interrompido e retomável | Existente | Aceite técnico F/G: Gate Docker: SDK retomou 112 MiB após recriação do runtime, SHA-256 e limites físicos. |
| 04-05 | URLs assinadas | Existente | Parcial: URL válida, assinatura, segmento, path/operação adulterados negados; expiração e upload assinado completos pendentes. |
| 04-06 | Versionamento de arquivos | Existente | Parcial: Versões reais listadas e testes de rollback em suíte; falta prova integral de restauração/versionamento sob concorrência. |
| 04-07 | Permissões de acesso | Existente | Parcial: Storage RLS, credencial e escopo negativos; falta matriz completa de operações. |
| 04-08 | Limites de tamanho e formato | Existente | Parcial: MIME/magic bytes/tamanho testados; falta matriz real de limites de cada rota. |
| 04-09 | Configuração CORS | Existente | Parcial: CORS/gateway existente, testes fetch metadata; política específica de Storage por bucket pendente. |
| 04-10 | Expiração automática de arquivos | Existente | Parcial: Lifecycle literal prefix e cleanup no gate 112 MiB; agendamento e retenção real completos pendentes. |
| 04-11 | Redimensionamento de imagens | Existente | Parcial: Transformações em suíte de Storage; prova real de limites e tamanho pendente. |
| 04-12 | Conversão WebP, AVIF, JPEG e PNG | Existente | Parcial: Transformação existente, falta prova real de todos quatro formatos. |
| 04-13 | Multipart nativo com streaming | Parcial | Parcial: Multipart real concorrente, streaming assembly, checksum, replay e resume 112 MiB; memória por transferência e limites globais pendentes. |
| 04-15 | Verificação de arquivos maliciosos | Não identificado | Pendente: Scanner local/quarentena, negativos e limites de recurso; hashes não são antivírus. |
| 04-16 | Deduplicação inteligente | Proposto | Pendente: Deduplicação tenant-scoped, referência, concorrência, cobrança e exclusão; não deduplicar entre tenants. |

## Realtime (13)

| ID | Requisito | Origem | Aceite E02 |
|---|---|---|---|
| 05-01 | WebSockets | Existente | Aceite técnico F/G: WebSocket real Docker, autenticação serializada, escopo e revogação de chave ao vivo. |
| 05-02 | Eventos de alteração do banco | Existente | Aceite técnico F/G: Docker WebSocket CDC INSERT/UPDATE/DELETE e isolamento; teste V2 real local. |
| 05-03 | Subscriptions | Existente | Aceite técnico F/G: Subscription lifecycle e conexão real; produção descartável provou join pipeline e rebind negado. |
| 05-04 | Broadcast | Existente | Aceite técnico: RT-FINAL-2 run 53328525758, Docker 165153994515: broadcast bidirecional entre runtimes reais, exclusão de eco, isolamento e evento inválido; aceite técnico efêmero, sem garantia de entrega durável. |
| 05-05 | Presence | Existente | Aceite técnico: RT-FINAL-2 run 53328525758, Docker 165153994515: estado compartilhado, track/untrack, remoção após desconexão e reconexão entre runtimes; aceite técnico. |
| 05-06 | Canais privados | Existente | Aceite técnico RT-06: ACL por usuário e nome exato, revogação ativa, positivos e negativos reais; não motor RLS arbitrário. |
| 05-07 | Filtros de eventos | Existente | Parcial: Filtro coluna/operação testado em suíte; falta matriz real de autorização e filtros. |
| 05-08 | Reconexão automática | Existente | Parcial: Replay/restart aprovado; falta prova de reconexão automática SDK em perda de rede Android. |
| 05-09 | Redis Pub/Sub | Existente | Aceite técnico: RT-FINAL-2 run 53328525758, RustFS/executor 165153994378: Pub/Sub entre processos em Redis e Valkey, escopo e exclusão de eco; Docker confirmou recuperação durável durante outage. Aceite técnico, não HA de produção. |
| 05-10 | Controle de conexões | Existente | Parcial: 12 conexões/revogação ao vivo; limites concorrentes e multi-instância pendentes. |
| 05-11 | Rate limiting distribuído | Existente | Parcial: Rate limiting em suíte e Redis real; prova distribuída sob concorrência e degradação pendente. |
| 05-12 | Recuperação de eventos perdidos | Parcial | Aceite técnico F/G: Replay durável 12 conexões após restart, repetição antes do ACK e ausência após ACK em dois cenários. |
| 05-13 | Sincronização offline | Não identificado | Pendente: Outbox, cache offline, tombstones/conflito e Android: dependência E05. |

## Ordem sugerida

B: sessão e concorrência; C: Auth/credenciais e isolamento negativo; D: Storage e Realtime; E: RLS/RBAC e segurança; F: backups e PITR local; G: infraestrutura e cotas; H: regressão cumulativa e evidência por requisito. Ajustar lotes a dependências. SSO/OIDC/SAML/SCIM e serviços externos só em testes locais autorizados, sem provedores pagos; lacunas cross-stage (05-13 offline e App Attestation Android) não marcar prontas antes de prova. Planos e consumo locais sem pagamentos. Não confundir aceite técnico com produção.

E02-B: 1/102 aceite técnico (CodeQL), 5/102 com evidência parcial registrada, 96/102 demais sem aceite individual registrado neste ciclo. E02-C não homologado ainda; classificação original preservada.

E02-C falhou em contrato estático legado antes das provas funcionais. E02-D reúne correção do contrato, credenciais concorrentes, revogação administrativa, negativos de ambiente, URLs assinadas e autenticação Realtime. IDs alvo: 03-01/02/12/14/16, 04-05/07, 05-01/06, 27-01/03. Não promover status individual até confirmação de provas; 1/102 aceito no B, 5 com evidência parcial anterior, demais aguardando. Próximos blocos de Storage/Realtime, RLS/RBAC, backup/PITR, cotas e infraestrutura continuam no plano.

E02-D aprovada (6/6), E02-C absorvida. 1/102 aceite técnico, 11/102 parciais, 90/102 restantes sem aceite individual. E02-E alvo 27-01/02/03,30-03/04, com provas de políticas e cotas; status só evolui após teste confirmado.

E02-F/G consolidado: validação de snapshot/restore, retenção, agendamentos e status por escopo; prova física PostgreSQL WAL/PITR separada; manter provas RLS e cotas concorrentes do E. IDs alvo 28-01/02/03/04/05/06/07/08/09/11/13, 29-01/02/04/07/08 e 27-01/02/09, 30-03/04. Não equivale a aceite individual. PITR da API, recuperação granular, disponibilidade multi-host, attestation Android, offline, recursos empresariais externos e outros itens sem evidência continuam abertos. Ver E02_LOCAL_PITR.md. E02-E ainda em execução na última verificação anterior ao commit, cinco jobs verdes; resultados novos pendentes.


E02-E e F/G aprovados 6/6 cada. Registro atualizado: [E02_EVIDENCE_REGISTER.md](E02_EVIDENCE_REGISTER.md), 17 aceites técnicos, 62 parciais, 23 pendentes. E02-H insights e extração granular aguardando homologação. Não há aceite integral E02.

E02-H 6/6 confirmado no run 53058714584; extração seletiva e insights locais aprovados no escopo descrito. E02-I: provas de 03-03/04/10/11 e 04-05 adicionadas ao fluxo cumulativo real, ainda pendentes. Contagem de aceite permanece 17/102, 62 parciais e 23 pendentes. Ver registro individual atualizado.

E02-I 6/6 confirmado; E02-J concentra módulo 1 (03-01/02/03/04/10/11/12/13/14/15/16/18/20). Atualização de evidência 03-03/04, testes Passkey/MFA e revogação; consultar registro individual para estado corrente. Contagem 19/64/19; sem aceite de SSO/Android ou E02 integral.

E02-J aprovada 6/6; MFA servidor aceito, Passkeys software comprovadas. E02-K concentra cadastro/MFA, expiração e política de métodos passwordless, proteção de desvinculação, single-use SSO. 20/63/19; ver E02_AUTH_MODULE.md. Aguardando homologação.

## RT-FINAL-2 homologado / RT-FINAL-3 candidato — canais privados e aliases

[Run 53328525758](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53328525758), SHA `f57a6b20d07774cb240bfd90b0655fed3162c012`, 6/6 success. Jobs policy 165153420934, RustFS/executor 165153994378, CodeQL 165153994453 (0 resultados/567 artifacts), Redis 165153994466, Valkey 165153994480, Docker/browser 165153994515. Logs confirmam IPC Pub/Sub real em Redis e Valkey, reconexão SDK após interrupção, dois runtimes completos, Presence e outage preservando replay. Aceites técnicos 05-04, 05-05, 05-09. Realtime 9 verdes/3 parciais/1 pendente; E02 45/41/16 (102). 05-06 permanece parcial: políticas arbitrárias não comprovadas; 05-08 permanece parcial: Android físico não comprovado; 05-10 permanece parcial: controle global multi-host não comprovado. RT-FINAL-3 corrige registro duplicado de aliases de caixa no mesmo socket, pois o gerenciador de canais compartilha uma chave case-insensitive; a saída de um alias removia a associação compartilhada deixando outro alias ativo no socket. Teste real acrescenta negativas em join/subscribe/broadcast/presence, serviço positivo entre runtimes e rejeição de alias em join/subscribe até saída. Candidato, ainda não homologado; mantém testes anteriores, limites, escopo de recuperação e 16 vermelhos intactos. Sem produção, merge ou contratação.

## RT-FINAL-3 homologado — 2027-01-02

[Run 53336055517](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53336055517), SHA `2f6b81ef4289edbb6d47ea1f95a1e6a1c199c6e9`, 6/6 success. Policy 165177441390, Docker/browser 165177857980, RustFS/executor 165177857988, Valkey 165177858005, CodeQL 165177858039, Redis 165177858049. Logs Docker confirmam negativas de canais privados reservados, serviço positivo entre runtimes, consistência de aliases, broadcast/Presence distribuídos, reconexão do SDK após interrupção e recuperação durável durante outage. REST 600/600, zero falhas, p95 747.2 ms (orçamento 2000 ms); carga mista 72 operações reconciliadas, zero falhas. CodeQL zero resultados/567 artifacts. 05-06: prova adicional de canais reservados, não prova de políticas personalizadas arbitrárias; mantém parcial. 05-08: SDK comprovado em CI, Android físico não comprovado. 05-10: limites por conexão em dois runtimes, cotas globais multi-host não comprovadas. Painel oficial permanece 45/41/16; Realtime 9/3/1. Aceite técnico de desenvolvimento, não produção. Conforme nova ordem do operador, concluir requisitos individualmente dentro de um módulo antes de passar ao próximo, Realtime primeiro e Storage em seguida, inclusive pendentes vermelhos de cada módulo. Sem alterar runtime, main ou produção nesta atualização documental; sem contratação.

## E02-RT-06 — política granular de canais privados (candidato)

Escopo exclusivo 05-06. Novo namespace `private:custom:<nome>` com ACL de até 32 nomes exatos no custom claim administrativo `realtime_private_channels`. O grant exige usuário JWT autenticado e coincidência com o claim persistido no escopo; não aceita API keys, metadados do usuário, curingas, listas inválidas ou namespaces desconhecidos. Canais reservados self/service preservados. Join, subscribe, broadcast, Presence, dispatch CDC e renovação do lease usam a política; perda de grant impede renovação. Teste cumulativo Docker amplia a prova existente de custom claims: negativa pré-grant, negativa outro usuário e outro nome, serviço reservado negado a usuário, inscrição, broadcast, Presence, revogação de duas conexões e negativa após novo login. Sem novo serviço ou dependência, alteração de schema, deploy ou main. ACL exata por usuário/canal, não motor de expressão RLS arbitrária nem prova física multi-host. RT-06 ainda candidato, não contar verde antes do CI; E02 45/41/16, Realtime 9/3/1. Demais IDs intocados.

## E02-ST-15 — verificação de arquivos maliciosos (primeiro candidato)

Nova sequência solicitada pelo operador: tratar 04-15 e 04-16 individualmente para zerar Storage; RT-06 mantém seu run independente no SHA anterior. Implementação inicial do cliente ClamAV clamd INSTREAM, chunks de 64 KiB, limite de 512 MiB, duas varreduras simultâneas por processo, prazo total de 120 s, resposta limitada, falha fechada quando configurado/obrigatório, sem publicar conteúdo detectado. Integra upload direto/assinado e interno, conclusão multipart, copy, move e restauração de versão/tombstone antes de publicar. Configuração exclusivamente do operador: BRISABASE_STORAGE_SCAN_REQUIRED=true, BRISABASE_STORAGE_SCAN_HOST e porta opcional (3310); usar daemon próprio em rede privada, sem expor porta. Sem configuração permanece compatível com perfil anterior, portanto NÃO é proteção universal habilitada. Gate cumulativo candidato acrescenta daemon ClamAV real descartável com assinatura local inofensiva determinística, provas de limpo/detectado, tamanho, falhas, resposta truncada/desconhecida e indisponibilidade. Ainda faltam provisionamento integrado de scanner com base oficial atualizada, testes HTTP de todas vias com scanner ativo, política de quarentena/aborto, proteção de restores de backup e objetos históricos, testes de recursos e avaliação de cobertura. Não equivale a antivírus infalível, nem a certificação de produção. Nenhuma contratação, deploy ou alteração main. 04-15 continua vermelho; 04-16 permanece intacto; painel oficial 45/41/16, Storage 13/0/2, Realtime 9/3/1 até aceite específico.

## RT-06 e ST-15 homologados / ST-15B candidato — 2027-01-02

RT-06 [53339580012](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53339580012) 6/6, SHA 28c8fab5d0401be3879bd5e0960244dbac1d2d8a; Docker 165189196944 confirma ACL exata com grant, negativas, subscribe/broadcast/Presence, revogação ativa e novo login; aceite técnico 05-06 no escopo implementado, sem alegar RLS arbitrário ou Android/multi-host. ST-15 [53340239333](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53340239333) 6/6, SHA a90d85377d225c436b3fd6cf83f1ffa111770285; RustFS/executor 165191414554 ClamAV 1.5.5 real com assinatura descartável, limpo/detectado, tamanho, resposta inválida e outage PASS; Docker 165191414559 RT-06 novamente PASS e carga 600/600 p95 927.7 ms; CodeQL 165191414602 zero resultados/569 artifacts. E02 46/40/16; Realtime 10/2/1, Storage 13/0/2. Não promover 04-15 com scanner isolado apenas.

ST-15B: API produção-compose descartável agora tem gate próprio com clamd privado, base local inofensiva e limite CPU/memória, scanner obrigatório por env, provas HTTP raw/JSON/signed/multipart e sobrescrita, copy/move/tombstone/version restore, 422 para detecção e 503 outage. Multipart detectado entra atomicamente em estado aborted antes de cleanup; scanner indisponível permite retry sem publicar. Corrige encerramento de stream tardio. Mantém testes cumulativos e 120/min. Configuração de produção passa as variáveis do operador, sem ativação real ou implantação. Ainda não é auditoria de arquivos já armazenados ou backups; base oficial atualizada e provisionamento operacional não demonstrados, nem stress de scanner no teto 512 MiB. 04-15 continua vermelho até prova e avaliação de cobertura; 04-16 não iniciado. Sem main, deploy ou serviço pago.
