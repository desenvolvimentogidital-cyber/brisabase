# E02 — registro individual de evidências e lacunas (102 IDs)

Base exata `82e385f44ef8dbf6a5dc90c17f34860fa25734e7`, [run 53055845470](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470), todos os seis jobs verdes; [run E02-E 53055045659](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055045659) também verde. Aceite técnico somente desenvolvimento descartável: 17/102; evidência parcial ou candidato implementado: 62/102; sem prova específica suficiente: 23/102. Evidência parcial não é aprovação. E02-H confirmado 6/6 no run 53058714584; candidatos I aguardam homologação. Não mudar status original do dossiê. A matriz tem todos os IDs, não equivale a 102 implementações novas. Gate H exige revalidação cumulativa.

Jobs: [policy 164288851963](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470/job/164288851963), [Redis 164289307449](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470/job/164289307449), [Valkey 164289307506](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470/job/164289307506), [Docker/browser 164289307478](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470/job/164289307478), [CodeQL 164289307475](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470/job/164289307475), [RustFS/executor/PITR 164289307522](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470/job/164289307522).

| ID | Estado E02 | Evidência ou condição de aceite restante |
|---|---|---|
| 27-01 | Parcial | Isolamento ambiente e produção descartável bidirecional, backup preserva projeto estrangeiro; cobertura completa multi-organização pendente. |
| 27-02 | Parcial | RLS real, nativa, política imutável, negativo cross-scope e restore; consistência multi-instância pendente. |
| 27-03 | Parcial | Roles/claims/membros e viewer negativos; matriz custom roles completa pendente. |
| 27-04 | Parcial | Custódia de identidade criptografada, chaves e backup; inventário de todos segredos pendente. |
| 27-05 | Parcial | Rotação backup/mTLS testada; cobertura de API keys, JWT e demais segredos pendente. |
| 27-06 | Parcial | OTP concorrente, limites login existentes e testes focais; brute force distribuído completo pendente. |
| 27-07 | Parcial | Fetch metadata e middleware contratos aprovados; matriz CORS/CSRF por rota pendente. |
| 27-08 | Parcial | Contratos SSRF, DNS/topologia e egress descartável; redirecionamento/DNS rebinding em todos provedores pendentes. |
| 27-09 | Parcial | Auditoria de cotas e escopo, logs persistidos; cobertura e retenção de todos eventos pendentes. |
| 27-10 | Aceite técnico | npm audit cumulativo zero vulnerabilidades reportadas; não garantia de ausência universal. |
| 27-11 | Aceite técnico | CodeQL security-extended: 0 resultados, 552 artifacts, job 164298541828 (H). |
| 27-12 | Aceite técnico | CycloneDX SBOM 315 componentes no gate Docker; não inventário integral de imagens/OS. |
| 27-13 | Pendente | Provar IP allowlist em todas rotas e proxies confiáveis. |
| 27-15 | Pendente | WAF local: política, falsos positivos, limites e testes de bypass; rate limiting não equivale a WAF. |
| 27-17 | Pendente | Atestação Android real sem Firebase: dependências E04/E10; não declarar prova por passkey. |
| 27-18 | Parcial | H comprovou limiares, amostra limitada, isolamento e privacidade com eventos reais; detecção adaptativa não comprovada. |
| 27-19 | Parcial | H comprovou recomendações determinísticas locais e isolamento; cobertura contextual completa ainda pendente. |
| 28-01 | Parcial | Snapshot real e scheduler existente; execução automática/retomada multi-instância pendente. |
| 28-02 | Parcial | Criação/pausa/exclusão e negativos de agendamento reais; tick real e concorrência entre processos pendentes. |
| 28-03 | Aceite técnico | AES-256-GCM, rotação chave, tamper e chave revogada; artefato criptografado real verificado. |
| 28-04 | Aceite técnico | Checksum real, stream limitado, réplica verificada, SHA-256 preservado após restart. |
| 28-05 | Parcial | Retenção inválida negada; expiração real, preservação de cadeias e execução concorrente pendentes. |
| 28-06 | Aceite técnico | Catálogo e artefato persistidos após restart; listagem, verificação e recuperação. |
| 28-07 | Aceite técnico | Preview e restore real de banco/Storage/segurança em três stacks; gate de certificação negativo. |
| 28-08 | Parcial | Restauração real de banco e tabelas, preservação de projeto estrangeiro; produção e granularidade pendentes. |
| 28-09 | Parcial | PITR físico timestamp real aprovado job 164289307522; API, cópia WAL criptografada e perda de host pendentes. |
| 28-10 | Parcial | H job 164298541838: extração seletiva aprovada para volume novo, tabela alheia preservada; API granular continua desabilitada. |
| 28-11 | Parcial | Restauração de componente Storage real; granularidade de arquivo isolado pendente. |
| 28-13 | Parcial | Banco, Storage, segurança restaurados; Auth/config/functions reais e coordenação transacional pendentes. |
| 29-01 | Aceite técnico | Stacks self-hosted descartáveis Redis/Valkey, sem credenciais externas no perfil independente. |
| 29-02 | Aceite técnico | Docker real local com serviços separados, regressão e restart. |
| 29-03 | Parcial | Contratos de configuração enterprise e SSO obrigatório fail-closed; IdP/infra multi-host pendentes. |
| 29-04 | Parcial | PostgreSQL real isolado, papéis separados; topologia externa operacional pendente. |
| 29-05 | Parcial | Redis/Valkey reais aprovados; instância externa/HA operacional pendente. |
| 29-06 | Parcial | RustFS S3 real e réplica separada testada; provedor externo operacional não autorizado. |
| 29-07 | Parcial | Health, métricas/traces persistidos e console real; alarmes operacionais multi-host pendentes. |
| 29-08 | Aceite técnico | Health checks reais e falha fechada, recuperação API após restart de cache. |
| 29-09 | Parcial | Logs estruturados e sanitização em suíte, métricas/traces persistidos; retenção operacional pendente. |
| 29-10 | Parcial | Status e health existentes, teste de UI; prova pública de incidentes sem dados de tenant pendente. |
| 29-11 | Pendente | Provar ciclo de incidentes, permissão do operador e filtragem por escopo. |
| 29-12 | Pendente | Provar export/diff/aplicação IaC segura e idempotente; sem deploy. |
| 29-13 | Pendente | Provar Terraform local/dry-run, estado e escopo; nenhuma infraestrutura externa autorizada. |
| 29-15 | Parcial | Criação projeto/ambientes em suíte e Docker, worker real; provisionamento completo externo pendente. |
| 29-19 | Parcial | cgroup CPU/RAM/swap/PID, admissão e reserva de host reais; otimização automática completa pendente. |
| 29-20 | Pendente | Provar estimativa e recomendação de custos com medição real, sem preços inventados. |
| 30-01 | Parcial | Free local, billing desabilitado testado no navegador; limites integrais e contrato por plano pendentes. |
| 30-02 | Parcial | Catálogo planos existente, billing desabilitado; entitlements de todos planos pendentes. |
| 30-03 | Parcial | Consumo API/Storage e contabilização exata concorrente; métricas restantes pendentes. |
| 30-04 | Parcial | REST 4/2 e Storage 4/2, bytes exatos; quotas de funções/banco/banda completas pendentes. |
| 30-05 | Parcial | Ledger existente, cotas persistidas; conciliação idempotente de todas métricas pendente. |
| 30-06 | Parcial | Membros/roles em suíte, escopo real; organizações independentes completas pendentes. |
| 30-07 | Parcial | Viewer/credenciais data plane negados e roles testados; matriz administrativa completa pendente. |
| 30-08 | Pendente | DNS de domínio empresarial: fluxo local controlado e prova de posse, sem ativar domínio real. |
| 30-09 | Parcial | Roles e custom claims existentes; matriz custom roles em todos recursos pendente. |
| 30-10 | Pendente | Compliance Center: provas de controles, export e escopo; não alegar certificação legal. |
| 30-11 | Parcial | U/W/Y4: OIDC Keycloak real, assinatura, PKCE/nonce, cookie, refresh/revogação, MFA e JIT restritos homologados. Cobertura multi-host e implantação empresarial ainda não certificadas. |
| 30-12 | Parcial | Y4: Keycloak SAML nativo SP-initiated, assinatura Response/Assertion, audience, destino, replay, identidade e revogação homologados no mesmo hostname. SLO, multi-host e implantação empresarial pendentes. |
| 30-13 | Pendente | SCIM local, escopo, tokens, idempotência e desprovisionamento; sem ativar externo. |
| 30-18 | Pendente | Simulador com tarifa configurável e métricas reais, não cotação ou cobrança. |
| 30-19 | Pendente | Orçamento por projeto e concorrência; distinguir limite de uso e custo monetário. |
| 30-20 | Pendente | Relatórios financeiros locais, privacidade e reconciliação; cobrança desativada. |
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
| 04-01 | Aceite técnico | ST-A2: alternância privado/público, leitura pública sem credencial, retorno a privado, método de escrita negado e limpeza do bucket; isolamento de credenciais anterior. Escopo backend local. |
| 04-02 | Aceite técnico | ST-D3: MinIO alternativo e RustFS reais, isolamento IAM, streaming, paginação, falha fechada e restart. |
| 04-03 | Aceite técnico | Docker real: upload, download, bytes e metadados; recuperação de objeto nos três stacks. |
| 04-04 | Aceite técnico | Gate Docker: SDK retomou 112 MiB após recriação do runtime, SHA-256 e limites físicos. |
| 04-05 | Aceite técnico | I/ST-A2: signed read/expiry, upload uso único, concorrência, criação sem sobrescrita, expiração, ID original de bucket e stale capability negados. |
| 04-06 | Aceite técnico | ST-A2: versões imutáveis, rollback por API com checksum e compare-and-swap, duas chamadas concorrentes (200/409), preservação de históricos e negativo de outro tenant. UI/SDK de rollback não certificados. |
| 04-07 | Aceite técnico | ST-B2/ST-C cumulativo: credenciais, isolamento, claims, RLS sob lock para publicação direta/multipart, copy/move, colisão, delete/restore e tombstone. Escopo API real homologado, não toda expressão de política. |
| 04-08 | Aceite técnico | ST-D3: MIME e assinatura limitada nas rotas raw/JSON/signed/multipart; limites de tamanho e negativos, não antivírus. |
| 04-09 | Aceite técnico | ST-A2: CORS de entrega pública GET/HEAD, preflight, origem/método/header aprovados e negados, max-age zero. CORS não é autenticação, não prova CORS de escrita. |
| 04-10 | Aceite técnico | ST-C: scheduler real após recriação, expiração lógica com prefixo literal, abort de multipart e preservação de controles; cleanup posterior e regras inválidas negadas. Purge permanente e retenção ampliada de históricos não certificados. |
| 04-11 | Aceite técnico | ST-D3: formatos, dimensões/pixels, entrada/saída limitadas e guardas locais; sem prova de stress multi-host. |
| 04-12 | Aceite técnico | ST-A2: JPEG, PNG, WebP e AVIF reais por HTTP, MIME e dimensões verificados com decodificação. |
| 04-13 | Aceite técnico | ST-D3: admissão 4 receptores, quinto negado, retomada 112 MiB e RSS incremental amostrado 52116 KiB. |
| 04-15 | Pendente | Scanner local/quarentena, negativos e limites de recurso; hashes não são antivírus. |
| 04-16 | Pendente | Deduplicação tenant-scoped, referência, concorrência, cobrança e exclusão; não deduplicar entre tenants. |
| 05-01 | Aceite técnico | WebSocket real Docker, autenticação serializada, escopo e revogação de chave ao vivo. |
| 05-02 | Aceite técnico | Docker WebSocket CDC INSERT/UPDATE/DELETE e isolamento; teste V2 real local. |
| 05-03 | Aceite técnico | Subscription lifecycle e conexão real; produção descartável provou join pipeline e rebind negado. |
| 05-04 | Aceite técnico | RT-FINAL-2 run 53328525758, Docker 165153994515: broadcast bidirecional entre runtimes reais, exclusão de eco, isolamento e evento inválido; aceite técnico efêmero, sem garantia de entrega durável. |
| 05-05 | Aceite técnico | RT-FINAL-2 run 53328525758, Docker 165153994515: estado compartilhado, track/untrack, remoção após desconexão e reconexão entre runtimes; aceite técnico. |
| 05-06 | Aceite técnico | RT-06: ACL de nomes exatos por usuário, negativa de outro usuário/nome, subscribe, broadcast, Presence, revogação de duas sessões ativas e novo login negado; não motor RLS arbitrário. |
| 05-07 | Aceite técnico | RT-A: filtros de campo/operação reais, escopo, campos protegidos, entradas inválidas e sanitização; não toda expressão RLS. |
| 05-08 | Parcial | Replay/restart aprovado; falta prova de reconexão automática SDK em perda de rede Android. |
| 05-09 | Aceite técnico | RT-FINAL-2 run 53328525758, RustFS/executor 165153994378: Pub/Sub entre processos em Redis e Valkey, escopo e exclusão de eco; Docker confirmou recuperação durável durante outage. Aceite técnico, não HA de produção. |
| 05-10 | Parcial | 12 conexões/revogação ao vivo; limites concorrentes e multi-instância pendentes. |
| 05-11 | Aceite técnico | RT-B 6/6: contadores atômicos Redis/Valkey concorrentes, TTL, isolamento, outage fail-closed com replay disponível. |
| 05-12 | Aceite técnico | Replay durável 12 conexões após restart, repetição antes do ACK e ausência após ACK em dois cenários. |
| 05-13 | Pendente | Outbox, cache offline, tombstones/conflito e Android: dependência E05. |

## Bloqueios de encerramento

Não encerrar E02 nem iniciar E03 como etapa homologada antes de resolver ou formalizar explicitamente as dependências, sem reclassificação silenciosa. 05-13 e 27-17 dependem de E05/E04/E10, mas permanecem contabilizados na E02. SSO/OIDC/SAML/SCIM e domínio exigem ambiente controlado local, sem contratação. PITR/extração não liberam API ou produção. Licenciamento de redistribuição e egress de host continuam bloqueados. H é lote consolidado, não aceite final integral.

E02-H: run 53058714584, SHA dd2234f01d3e08904f06b9d53e47c78069de1d55, 6/6 success; evidências H confirmadas sem inflar aceites integrais. E02-I adiciona testes reais de autenticação e Storage, sem novas dependências. 17 aceites, 62 parciais, 23 pendentes permanecem até provas de I e nova revisão.

E02-I homologada 6/6 no SHA a5ffc81a7341aa4c96b775fe18da038d75a0b0e0, run 53060897911. Registro corrente após I e preparação J: 19 aceites técnicos, 64 parciais (inclui candidatos J não homologados), 19 pendentes. J não encerra módulo 1: SSO, identidade local, expiração e cobertura completa/Android permanecem abertos.

E02-J homologada 6/6 no SHA 4c0e0c9989986c1e0fb053d0f5be309e8c5605c4, run 53063928592. Registro corrente após J e preparação K: 20 aceites técnicos, 63 parciais, 19 pendentes. MFA servidor aceito; K aguarda execução. IdP local/SSO e prova Android continuam abertos.

E02-S homologada 6/6 (run 53146425750, SHA 5f6f2e26c45fcb90d4611390cfea269da047cb7f). Registro consolidado após S, antes da homologação T: 25 aceites técnicos, 58 parciais, 19 pendentes (102 requisitos). Módulo 1: 9 aceites, 3 parciais e 1 pendente; T não aceito antecipadamente.

E02-T homologada 6/6 no run 53184235544, SHA 5f77b779a8a9b9cd5c6f67e67a6614fdb2a77222; log do job 164695231327 confirma callback OAuth e teste Playwright Chromium. Registro corrente: 27 aceites técnicos, 56 parciais, 19 pendentes (102 IDs). Auth: 11/13 aceites, Passkeys parcial por Android físico e SSO independente pendente. Restam 75 IDs E02 sem aceite integral, incluindo dependências E04/E05/E10. E02 não encerrada.

E02-U homologada 6/6 no run 53193883044, SHA 3f2888379b48cebcd11dad08c8abe4dead5425e0. Job 164725821854 confirma SSO OIDC independente com TLS real e WebAuthn Chromium usando adaptador SDK; CodeQL job 164725821861 aprovado. Registro corrente: 27 aceites técnicos, 57 parciais, 18 pendentes (102 IDs). Auth 11 aceites, 2 parciais, 0 pendentes sem prova. OIDC independente restrito e adaptador SDK homologados, sem promover as demais funcionalidades empresariais nem prova física Android. E02 ainda não encerrada.

E02-V: CI 6/6 no run 53199240960, SHA 5a3c3095390ffe50dd3e8f55b3651c199df4f026; job 164742810399 confirma teste Chromium do fluxo SDK completo e regressão U. Prova física do operador em 01/01/2027, branch qualification/android-passkey-render, build 1faa63aa6f0708a509314548bb00129834fb83e1, deploy Render dep-dcs1rqm8bjmc739mf6pg confirmado live. Laboratório descartável gratuito, backend real de autenticação e PostgreSQL/Redis locais isolados, não certificação da topologia integral em produção. Relatório complete=true, secureContext=true, mode=operator-declared-android; 6 etapas aprovadas, 1 tentativa inicial NotAllowedError sem causa comprovada, repetição aprovada. Capturas mostram diálogo de criação de chave do Android e resultado final. Campo device vazio no JSON; aparelho A54 declarado na conversa, não attestation criptográfica. Nenhum dado pessoal, imagem bruta, senha, token ou credencial foi copiado ao repositório. Kotlin nativo permanece E04 e atestação E10.

Painel corrente: Auth 12/13 aceites técnicos, 1 parcial (03-18 SSO empresarial), 0 sem prova funcional. E02: 28 aceites técnicos, 56 parciais, 18 pendentes (102 IDs). E02 permanece aberta; restante do escopo empresarial e demais módulos não promovidos. Main preservada.

E02-W comprovado: run 53212467907, SHA 0ee4f1fc16e6e66127d36429b78536c313162e1c, 6/6, job 164784776617 confirma Keycloak 26.8.4 real, login HTTPS, PKCE/nonce, assinatura OIDC, identidade não autorizada negada, ticket único, refresh e revogação. Android preservado.
E02-X candidato; painel preservado 28 aceites, 56 parciais, 18 pendentes (102); Auth 12/13.

E02-X homologada 6/6: run 53216144554, SHA 35805354d472cebf2774c6c3180f04fbd7ff955c, job 164796417731 confirma JIT restrito com Keycloak, concorrência, colisão, negação e viewer. E02-W/V preservadas.
E02-Y candidato: MFA privilegiado API e escopo. Painel mantém 28 aceites, 56 parciais, 18 pendentes; Auth 12/13.

E02-Y2 candidato: política SSO obrigatória opt-in e recuperação owner por senha/TOTP, teste de Keycloak real ampliado. MFA privilegiado e política ainda aguardam CI; SAML nativo permanece aberto. Auth 12/13; 28 aceites, 56 parciais, 18 pendentes.

E02-Y3 candidato a concluir o escopo 03-18 após confirmação cumulativa; 28 aceites, 56 parciais, 18 pendentes, Auth 12/13. SAML mesmo hostname, sem SLO, com mapeamento explícito; requisitos amplos 30-12 e demais módulos não promovidos antecipadamente.

E02-Y3: run 53221598283 5/6; MFA e enforcement chegaram ao final de suas asserções, SAML válido falhou. E02-Y4 candidato: compatibilidade da política de referência Keycloak, validação adicional de destino e diagnóstico sanitizado. Auth 12/13, E02 28 aceites, 56 parciais, 18 pendentes.

E02-Y4 homologada em 02/01/2027, run 53275664034, SHA 9cfdbed54c7ceacee275bc2f2e7c97afc1db2691. Jobs: policy 164986375057, cumulative-docker-browser 164986765225, rustfs-and-executor 164986765228, codeql-local 164986765244, Redis 164986765274 e Valkey 164986765347; todos success. Log cumulativo confirma E02-Y native SAML, mandatory local SSO e privileged local OIDC: PASS; assinatura adulterada negada, identidade não autorizada negada, replay negado; callback válido emitiu ticket; revogação aprovada. E02-X/W e gates cumulativos preservados. O registro Y3 5/6 é histórico, não omitido. A origem esperada e o cookie foram observados em Y4; a causa isolada da falha de Y3 não foi demonstrada retrospectivamente.

Fechamento técnico do módulo 1: 13/13 aceites no escopo backend/API e navegador homologado, zero IDs parciais ou pendentes no módulo. Limites formais: um domínio/organização de confiança, JIT viewer pré-autorizado, MFA de administrador pré-inscrito, owner de recuperação, SAML SP-initiated no mesmo hostname HTTPS, sem SLO, sem prova da interface de console coletando TOTP/SSO ou de implantação empresarial de produção. A cobertura ampliada de SAML, OIDC, DNS e políticas mantém os estados dos IDs 30-12, 30-11, 30-08 e 29-03; Kotlin/atestação permanecem E04/E10. Não constitui aceite funcional irrestrito da interface ou autorização de deploy. Próximo módulo E02: Storage. E02 permanece aberta.

Registro corrente E02: 29 aceites técnicos, 55 parciais, 18 pendentes (102 IDs), 73 sem aceite integral. Escopo ativo E02–E10: 340 IDs, 29 aceites, 311 sem aceite integral; 71 futuros fora do escopo ativo. Nenhum outro ID promovido.

## E02-ST-A — início Storage e reconciliação transversal

E02-Y4 run 53275664034 confirma os testes locais OIDC/SAML reais; no registro transversal 30-11/30-12 passam de pendente para parcial (há prova real restrita, não aceite integral multi-host).

E02-ST-A candidato: Storage sobre API HTTP real/Postgres/S3. Corrige ranges (sufixo, limites, 416), prefixos literais, validação de MIME/tamanho de bucket e base64, canonicalização de RLS, vínculo de versão na leitura/transformação, limite de entrada/saída/pixels/concorrrência por processo e formatos JPEG/PNG/WebP/AVIF; upload assinado cria somente novo caminho, token uso único Redis de até 300 s, vínculo ao ID do bucket e verificação sob lock; CORS público valida origem/método/headers e preflight, ambiente e projeto. Teste produção amplia positivos/negativos. Sem aceite antecipado; CI precisa provar. Não representa scanner antivírus, deduplicação, rollback concorrente de versões, retenção completa, matriz RLS integral, quota global de memória ou topologia S3 multi-host. O signed upload exige política INSERT no emissor e reavaliação de RLS na redenção como serviço sem bypass; tentativas falhas consomem token.

Painel: 29 aceites técnicos, 57 parciais, 16 pendentes (102), 73 sem aceite integral. Auth 13/13 no escopo técnico; Storage 2/15, Realtime 4/13, Segurança 3/17, Backup 4/12, Infra 3/16, Planos 0/16. Nenhuma contratação, promoção de main ou deploy.

E02-ST-A2: TypeScript corrigido (run ST-A 53289773925 falhou antes dos gates). Ordenação de rotas públicas, métodos explícitos, cleanup do teste e rollback concorrente de versão real; 04-06 candidato, sem aceite antes de CI. Contagem preservada 29/57/16.

## ST-A2 aprovado / ST-B candidato

ST-A2 homologado 02/01/2027: SHA 25fe42cb6b1318a794ef156c397507c426f0002e, run 53290126490 6/6. Job cumulativo 165032942772: tamanho/MIME, prefixo literal, ranges/416, quatro formatos, upload assinado atômico/expiração, bucket público/privado/CORS, rollback concorrente e token de bucket recriado: PASS. CodeQL 165032942760; demais gates verdes. Aceite técnico de 04-01, 04-05, 04-06, 04-09 (CORS público GET/HEAD), 04-12. Limites: não prova todas as políticas RLS, todos limites físicos por instância, CORS de escrita ou UI de rollback.

ST-B candidato: reavaliação INSERT/UPDATE sob lock na publicação direta/multipart, inclusive tombstone. Move exige SELECT além de DELETE e INSERT. Testes reais de concorrência e negação INSERT-only, sem elevar 04-07 antes de matriz completa. Não implementa scanner ou dedup. Prioridade autorizada: concluir TODOS os IDs parciais dos sete módulos E02 antes de iniciar os IDs pendentes (vermelhos); manter dependências de fase explicitamente registradas.

Painel corrente: 34 aceites, 52 parciais, 16 pendentes (102). Storage 7 aceites/6 parciais/2 pendentes. Auth 13/13. Realtime 4/8/1, Segurança 3/11/3, Backup 4/8/0, Infra 3/9/4, Planos 0/10/6. Nenhum ID vermelho antecipado.

ST-B2 candidato: ST-B run 53292876794: 5/6. Job cumulativo 165041521823 confirmou ST-A e ST-B RLS: PASS, mas retomada SDK falhou com 'Storage request limit exceeded.' após ampliação da matriz. ST-B2 preserva 120/min, Redis persistente e todos os asserts; usa fronteiras naturais de 61 s entre exercícios independentes. Cópia verifica bytes e checksum sob lock; rename atômico preserva ID, owner, chave e históricos; destino ocupado/tombstone não é sobrescrito. Delete confere versão autorizada; restore avalia UPDATE no tombstone real. Novos testes HTTP cobrem copy/move sem SELECT, concorrência de cópia (201/409), rename, colisão, restore sem UPDATE e autorizado. CI ainda não concluída. Vermelhos permanecem intocados.
Painel permanece 34 aceites, 52 parciais, 16 pendentes. Prioridade dos amarelos preservada.

ST-C candidato: lifecycle já existente agora valida dias inteiros e regra/prefixo, executa seleção de regra, expiração e abort de multipart na mesma transação sob locks de organização/bucket, efetua cleanup somente após commit e evita sobreposição local do timer. CI prepara objetos e uploads com prefixos literal old_%/ e controle old_X/, envelhece apenas fixtures descartáveis, recria runtime restrito com timer de 5s permitido somente na overlay descartável e verifica expiração/abort automáticos e preservação dos controles. Restaura timer horário antes dos testes de Redis. Testes negativos de regras inválidas. Não implementa novas capacidades vermelhas; retenção de arquivos expirados continua soft-delete, não purge de dados/versionamento. Aguardar homologação integral; 04-10 permanece parcial até prova. ST-B2 policy passou; gates restantes ainda em execução no run 53296235766 quando ST-C foi criado.
Contagens oficiais ainda 34/52/16. Sem antecipar vermelho.

## ST-B2 e ST-C homologados — 02/01/2027

ST-B2 homologado: SHA 8108dc5762b7b3ffe8d7bd760a052e3261690d73, run 53296235766, 6/6; job cumulativo 165051987830 confirma RLS de publicação, transferência e restore, retomada de 112 MiB e gates finais PASS. ST-C homologado: SHA 1d6908da77de02a7721c1754ddfe6960ece24251, run 53296710747, 6/6; policy 165053080877, RustFS/Executor 165053528640, CodeQL 165053528646, cumulativo 165053528665, Redis 165053528671, Valkey 165053528678. Cumulativo confirma ST-A, ST-B2, multipart real, retomada SDK, cap físico e scheduler automático: PASS. O limite original de 120 requisições/min foi preservado; a falha anterior de ST-B permanece no histórico.

Aceite técnico 04-07 no escopo de API Storage real testada: INSERT/UPDATE sob lock, credenciais/tenant, Custom Claims, SELECT e transferência, colisão, tombstone e restauração, sem afirmar exaustividade de toda expressão/política. Aceite técnico 04-10 no escopo do lifecycle existente: expiração lógica (soft-delete), prefixos literais, abort e limpeza de partes, scheduler real no runtime restrito e controles de preservação; purge permanente e políticas ampliadas de retenção de históricos não foram homologados. Quatro parciais ainda abertos: 04-02 MinIO alternativo; 04-08 validação do conteúdo/MIME e limites por rota (arquivo fake.png ainda é aceito no upload e rejeitado no transform); 04-11 prova de limites reais de processamento, memória e concorrência; 04-13 memória por transferência e limites globais. 04-15/04-16 vermelhos reservados para o último bloco. Nenhum aceite antecipado.

E02: 36 aceites técnicos, 50 parciais, 16 pendentes (102); Storage 9/15 aceites, 4 parciais, 2 pendentes. Auth 13/13 no escopo técnico. Realtime 4/8/1; Segurança 3/11/3; Backup 4/8/0; Infra 3/9/4; Planos 0/10/6. Meta antes dos vermelhos: 86/102 aceites, zero parciais. Main preservada; sem contratação ou deploy.

ST-D candidato: 04-02 MinIO alternativo via go install oficial RELEASE.2025-10-15T17-29-55Z e mc RELEASE.2025-08-13T08-35-41Z, loopback descartável, IAM restrito, CRUD/range/cópia/assinatura/stream/paginação, outage/restart. Imagens públicas antigas retiradas; build oficial precisa confirmar disponibilidade. RustFS permanece padrão. 04-08 validação de assinatura/terminação PNG/JPEG/GIF/WebP/AVIF/PDF e extensão conhecida, sintaxe MIME, teto upload direto 100 MiB; buffer e staging multipart/cópia/rollback. Não é antivírus nem parser integral. Provas raw, JSON, signed, multipart e limites negativos. 04-11 buffer de entrada exato, verificação de assinatura, limite de pixels e dimensões/rotação de saída, concorrência local 2, timeout Sharp; imagem 4100x4100 e dimensões inválidas. 04-13 admissão 4 receptores e 2 completions por processo, lock global de bytes existente, fechamento de stream em falha e quinto receptor 429; amostragem RSS do processo durante retomada 112 MiB e pressão física, orçamento incremental 160 MiB. RSS amostrado em stack único, não teto absoluto multi-host. CI pendente; não promover os quatro IDs antecipadamente. Vermelhos 04-15/04-16 intactos.
Contagem oficial permanece 36 aceites, 50 parciais, 16 pendentes; Storage 9/4/2. Nenhum aceite antecipado.

## ST-D2 — correção de segurança (candidato)

ST-D run 53300213918: 5/6; CodeQL job 165064587203 detectou js/type-confusion-through-parameter-tampering em server/storage/contentValidation.ts:26. Gates Docker e S3 aprovados: MinIO alternativo real com isolamento, falha fechada e restart (job 165064587189); MIME raw/JSON/signed/multipart, limites de pixels, quatro receptores e quinto negado, memória incremental amostrada 65232 KiB de orçamento 163840 KiB (job 165064587175). ST-D2 valida explicitamente tipos primitivos e Buffer real antes de acessar comprimento, fatias e operações de arquivo; regressão negativa para arrays, objetos array-like, Uint8Array e tipos inválidos. Não suprime alertas, não reduz limites e não promove os quatro IDs até a nova execução cumulativa 6/6. Painel permanece 36 aceites, 50 parciais, 16 pendentes; Storage 9/4/2. Vermelhos preservados.

## ST-D3 — correção da recorrência CodeQL (candidato)

ST-D2 run 53303376553: 5/6, CodeQL job 165074436763 permaneceu com js/type-confusion-through-parameter-tampering em contentValidation.ts:29:33 (acesso a content.length). Os demais cinco gates passaram. A regra upstream identifica acesso à propriedade length em entradas HTTP de tipo ambíguo e reconhece guardas typeof object/string. ST-D3 mantém Buffer.isBuffer e validação de primitivos, acrescenta guarda explícita typeof object e calcula tamanhos de Buffer pela API nativa Buffer.byteLength, também na leitura de assinatura do cabeçalho. Testes preservam rejeições anteriores e acrescentam getter length hostil, janela de Buffer e Buffer vazio no validador (API de upload continua a rejeitar vazio). Não suprime alertas nem altera limites ou critérios. Aguardar seis gates no novo SHA. Painel 36/50/16; Storage 9/4/2; main e vermelhos preservados.

## ST-D3 homologada / Storage — 02/01/2027

Run 53306063082, SHA da2c32d2b518e9e85c559d0e07728016bca5a774, 6/6. CodeQL 165082859046: zero resultados (564 artifacts). S3 165082859036: MinIO real, IAM, stream SHA-256, paginação, indisponibilidade fail-closed e persistência após restart. Docker 165082859070: guardas de tipos, MIME raw/JSON/signed/multipart, assinatura truncada e pixels excessivos negados; quatro receptores admitidos e quinto negado; retomada e RSS incremental 52116 KiB (orçamento 163840 KiB). Aceite técnico 04-02, 04-08, 04-11 e 04-13 no escopo local comprovado: validações limitadas de assinatura, processamento e limites por processo; não implica antivírus, parser integral, teto absoluto de memória multi-host, stress exaustivo de concorrência de transformação ou produção. Storage 13/15 aceites, zero parciais, dois pendentes 04-15/04-16 reservados. E02: 40 aceites, 46 parciais, 16 pendentes. Main e vermelhos preservados.

## E02-RT-A — Realtime filtros e isolamento (candidato)

Primeiro pacote dos oito parciais Realtime, foco 05-07. Valida tipo e tamanho do filtro antes do parse, rejeita campos protegidos pela mesma regra de sanitização do payload, propriedades herdadas e valores não escalares; protege tipos de schema/table/event na inscrição. Teste real WebSocket e PostgreSQL: filtro de campo e operação, evento positivo, não correspondente, mesmo nome de tabela em outro projeto, assinatura de campos protegidos e entradas inválidas negadas, sanitização de payload. Não homologa antecipadamente 05-07, nem declara prova exaustiva de RLS, Pub/Sub multi-instância, Android ou demais IDs. Realtime 4/8/1; E02 40/46/16. 05-13 e demais vermelhos preservados. Sem contratação, deploy ou merge.

## E02-RT-A homologada — 02/01/2027

Run 53310067004, SHA ec2b487d6dd1ab4d91a014788e648d3186a90d24, 6/6. Docker job 165095508506 confirmou filtro INSERT, campo, isolamento de projeto, negativos de tipo/campo protegido e sanitização; CodeQL job 165095508547 zero resultados (564 artifacts). Aceite técnico 05-07 no escopo testado de filtro de campo/operação e autorização; não implica matriz exaustiva de toda expressão RLS. Realtime 5/13 aceites, 7 parciais, 1 pendente. E02: 41 aceites, 45 parciais, 16 pendentes.

## E02-RT-B — limite distribuído (candidato)

Foco 05-11. Substitui INCR seguido de EXPIRE por Lua atômico existente, corrige TTL ausente, verifica cache pronto e limita espera a 1 segundo com falha fechada; mantém os limites originais e a recuperação local durável. Provas candidatas em Redis e Valkey descartáveis reais, dois processos concorrentes, isolamento de escopo e contadores, recuperação de janela e TTL ausente. Gate Docker adicional nega broadcast durante a parada real de Redis preservando replay PostgreSQL. Não declara aprovação antes dos seis gates; não certifica HA ou perda física. Realtime 5/7/1; E02 41/45/16. Main, serviços pagos, deploy e vermelhos preservados.

## RT-B — falha de desempenho e repetição / RT-C candidato

Run 53313954164 tentativa 1: 5/6; job Docker 165107644767 interrompido no load-smoke REST anterior às provas de outage: 600/600, p95 2156.3 ms acima de 2000 ms. Redis/Valkey independentes 561.7 e 990.4 ms, zero falhas; job 165107644754 confirmou limites distribuídos, TTL e fail-closed nos dois caches. CodeQL 165107644682 zero resultados. Reexecução somente do job falho solicitada no mesmo SHA 8f7ed37c3f23289e616fb7d358bf32f712fc3e47, orçamento intacto; causa de latência não demonstrada. RT-C candidato adicional sobre RT-B: fanout efêmero de broadcast WebSocket cliente via Pub/Sub com envelope validado, IDs de escopo/organização, exclusão de emissor e de eco local, publish com disponibilidade e timeout, testes reais de transporte entre dois processos em Redis e Valkey e destinatários de teste isolados. Não certifica entrega durável de broadcast, múltiplos runtimes WebSocket completos, Presence distribuída nem todos negativos; sem alterar limite de desempenho. 05-04/05-09 e 05-11 permanecem parciais até evidência suficiente; painel oficial 41/45/16. Meta 86/0/16 antes dos vermelhos. Sem deploy, merge ou contratação.

## E02-RT-B homologada / pacote consolidado RT-FINAL (candidato)

RT-B run 53313954164 reexecutado, 6/6, Docker job 165114883981 p95 541.4 ms/2000 ms, 600/600, outage broadcast negado e replay preservado. Aceite técnico 05-11. Painel oficial E02 42/44/16; Realtime 6/6/1. RT-C run 53316706412: 5/6, job 165116294924 ReferenceError RealtimeConnectionManager antes da inicialização. RT-FINAL extrai política pura de campos protegidos para interromper dependência circular filters -> authorization -> runtime, preserva validação e verifica permissões privadas nas operações. Presence valida objeto/2KiB, limita lease à autorização, limpa após desconexão e confirma snapshots de track/untrack. SDK restabelece inscrições antes de indicar conectado, mantém metadata de presença e cancela timers antigos; teste de interrupção real de socket. Novo teste Docker com dois runtimes completos descartáveis, broadcast bidirecional, isolamento de canal, negativos, presença compartilhada, reconexão e limites concorrentes de canais. Todos seis parciais 05-04/05-05/05-06/05-08/05-09/05-10 continuam candidatos, sem aceite antecipado; Android físico, políticas arbitrárias de canal e cotas globais multi-host ainda exigem comprovação adicional. 05-13 vermelho intacto. Nenhum deploy ou merge, sem contratação.

## RT-FINAL-2 — correção do contrato IPC e evidências do consolidado

Run RT-FINAL 53323542612, SHA c332f2216f11ae5dd6123b7d8f81b110316ee4cc: 5/6. Docker/browser 165138082820 aprovado: SDK reconectou e reinscreveu após interrupção, dois runtimes completos provaram broadcast bidirecional, exclusão de eco, isolamento de canal, negativo private:user, Presence compartilhada e reconexão, limites concorrentes de canais, outage Redis com replay disponível. Load-smoke 600/600 p95 646.8 ms (orçamento 2000 ms). CodeQL 165138082889 zero resultados/567 artifacts. Redis e Valkey independentes verdes. Falha única job 165138082845, teste Pub/Sub entre processos: `once(receiver,'message')` retornou `['broadcast-pass', undefined]` (payload e sendHandle), comparado incorretamente com array unitário. RT-FINAL-2 compara explicitamente o primeiro argumento, preserva as asserções de entrega/isolamento e exige mensagens ready e códigos de saída 0 dos workers sem sinal. Reproduzido o formato IPC e a comparação correta em Node local. Não altera runtime, quotas, orçamento, nem remove gate. Seis IDs 05-04/05-05/05-06/05-08/05-09/05-10 continuam parciais até nova homologação e avaliação de escopo; Android físico, políticas arbitrárias e cotas globais não são comprovados pelos testes locais. Painel 42/44/16; Realtime 6/6/1. Sem deploy, merge ou contratação.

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
