# BrisaBase Cloud — checklist permanente de execução

Atualização inicial: 2026-12-28. Base preservada: `da739c72c18c3a2e69b88c1672d08f93d3c2caad`.
Objetivo: infraestrutura própria self-hosted em VPS, sem contratar serviços de banco/storage por aplicativo. Nenhum deploy, compra, exclusão ou migração de dados reais nesta rodada.

## Regra de conclusão

Uma fase só fica CONCLUÍDA quando os critérios de aceite estão verdes, com SHA e links de evidência registrados. Código implementado, PR aberto ou testes antigos não significam conclusão. Não avançar com migração real antes das fases 1–10 aprovadas. Proteger main e manter rollback. Não ativar cobrança ou serviços externos sem aprovação expressa. Testes em dados sintéticos, com orçamento e cotas verificados.

| Fase | Estado | Critérios de aceite |
|---|---|---|
| 01 Estabilização e governança | HOMOLOGAÇÃO TÉCNICA APROVADA; GOVERNANÇA PENDENTE | CI com diagnóstico completo, manifesto válido, auditoria de dependências, typecheck, testes e build; regras de main verificadas; Production Gate atual |
| 02 Central de infraestrutura | EM IMPLEMENTAÇÃO | Revisar PR 43; isolamento por projeto; agentes com tokens rotacionáveis; jobs com leases, retry e idempotência; deploy healthcheck/rollback; limites e testes |
| 03 Database/Auth | PENDENTE | Papéis de runtime e migração separados, RLS, isolamento, rotação, recuperação de conta, testes negativos e pool |
| 04 Storage | PENDENTE | S3 compatível mantido; streaming, multipart concorrente e retomável, quotas, checksums, lifecycle, testes de objetos grandes |
| 05 Realtime | PENDENTE | Autorização, reconexão, entrega/idempotência, backpressure, carga e recuperação |
| 06 Hosting/Deploy | PENDENTE | HTTPS, isolamento de workloads, publicação e rollback verificados; sem Docker socket exposto ao plano público |
| 07 Segurança e backup | PENDENTE | Backups independentes, restauração de DB e objetos, RPO/RTO, firewall, segredos e revisão de segurança |
| 08 Console | PENDENTE | Painel mobile, métricas por projeto, quotas, alertas e trilha de auditoria |
| 09 Certificação integrada | PENDENTE | Gate completo no SHA candidato, carga mista, browser, restauração e release imutável |
| 10 Implantação VPS | DEPENDE DE CONTRATAÇÃO | DNS/TLS/WSS, capacidade, disco, monitoramento, smoke, backup e rollback no servidor real |
| 11 Migração de aplicativos | DEPENDE DA FASE 10 | Piloto de baixo risco, reconciliação, rollback, migração gradual e Diga Aí por último |

## Fase 01 — checklist detalhado

- [x] Inventário de main e PRs; main permanece preservada.
- [x] Evidências históricas: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/33265069384), [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/33265069366), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52301616311).
- [x] Causa do bloqueio identificada: manifesto desatualizado impede etapas posteriores em [PR 43](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/37807936683) e [atualizações](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/45172165291).
- [x] Alteração proposta: CI executa testes antes do manifesto obrigatório; gera candidato como artefato diagnóstico, mantendo falha e permissões somente leitura.
- [x] Manifesto validado e CodeQL aprovado no SHA a056b5d3c83f0089208268c452bbb08d4f6f9f62; [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52320973764), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52320973793).
- [x] CI anterior: testes, build, TypeScript, Docker Hobby/Enterprise e manifesto passaram; auditoria das versões antigas falhou (1 crítica, 6 altas, 4 moderadas). [Execução e auditoria do candidato](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52322027636).
- [x] Aplicar patch do candidato aprovado (Nodemailer 10.6.11, Sharp 0.35.6 e atualizações transitivas), conferindo cada hunk, lockfile e manifesto; remover job temporário de diagnóstico do candidato.
- [x] SHA f2ef89df: instalação, auditoria de produção (limiar high), Docker, TypeScript, manifesto e CodeQL aprovados. [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52326318743), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52326318804).
- [x] Diagnóstico da falha do CI: teste exigia lista de branches exatamente [main], rejeitando a adição da branch de homologação. Ajustar contrato para exigir main e impedir filtros de commits, sem dispensar a certificação.
- [x] Diagnóstico do [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52326310531): auditoria integral com limiar low detectou tar (alto), qs e express (moderados). A auditoria de produção com limiar high não basta.
- [x] SHA f7d454ea: [CI completo](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52326989944) e [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52326989913) aprovados. O candidato de dependências passou instalação, auditorias integral e de produção no limiar low (0 vulnerabilidades), contrato de release, TypeScript, testes e build. Patch aplicado e job temporário retirado; CI permanente agora exige as duas auditorias no limiar low.
- [x] SHA 15484241: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52329068005) e [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52329067994) aprovados; auditorias integral e de produção, typecheck, testes, build, manifesto e perfis Docker aprovados.
- [x] [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52329056996): gate 1/8 aprovado; gate 2/8 bloqueado pelo pull de minio/mc no Docker Hub. Corrigidas as referências do compose local, resolução de digests e exemplo de produção para o registro Quay, mantendo as versões existentes e adicionando teste de consistência.
- [x] SHA 138b51377: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52330988416) e [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52330988299) aprovados. Quay retornou 401 no [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52330976267), bloqueando gate 2/8.
- [x] Antecipar qualificação de RustFS 1.0.7 (Apache-2.0) em container descartável; teste do adaptador real, credenciais não-root, acesso negativo a bucket de outro projeto, URL assinada, range, persistência e backup. Workflow independente não substitui o Production Gate.
- [x] SHA fb29cec7: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52332266143) e [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52332266110) aprovados. [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52332254880): pull, buckets, CRUD, range, copy, list, URL assinada, privacidade e IAM restrito aprovados. Readiness após restart falhou; persistência não comprovada. Production Gate ainda bloqueado pelo MinIO.
- [x] Ajustar qualificação: fixar digest observado, volumes descartáveis explícitos com UID/GID 10001, parada graciosa, resolver novamente porta publicada após restart e diagnosticar readiness interna/externa e estado do container. Causa exata do timeout ainda não comprovada.
- [x] SHA 2b53200b: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52333883314) e [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52333883262) aprovados; [qualificação](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52333870632) falhou antes de iniciar o container por caractere inválido no nome do volume (erro de geração do script). Corrigir nome via BASHPID, validar formato e manter teste de saúde via endpoint acessível ao consumidor, com diagnóstico interno auxiliar. Persistência ainda não comprovada.
- [x] SHA d60dadb8: [qualificação RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52341577433), [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52341583109) e [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52341583247) aprovados. Reinício remapeou porta 32768 para 32769; releitura dos objetos e IAM após restart passaram. Gate anterior falhou apenas na inicialização do MinIO indisponível.
- [x] Integrar candidato RustFS 1.0.7 por digest ao compose local e self-hosted, inicializador rc com IAM restrito, volumes novos e permissão inicial; manter DNS e chaves MINIO_* legadas apenas para compatibilidade. Não reutilizar minio_data. Console nativo desabilitado (administração via BrisaBase).
- [x] SHA dd45aa74: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52342333921), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52342333962) e [qualificação RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52342324347) aprovados; [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52342324383) bloqueado no contrato legado da fase 6 (comando mc substituído por rc), antes dos testes Docker integrados.
- [x] Atualizar contrato cumulativo da fase 6 para verificar os dois buckets, identidade distinta de root e política restrita; executar contratos cumulativos também no CI de cada PR para detectar divergências antes da certificação Docker.
- [x] Base certificada SHA 68181bde: [Production Gate 8/8](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52347766218), [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52347775444), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52347775533), [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52347766372). Governança main ainda pendente.
- [ ] Fase 04: homologar substituto S3 mantido, incluindo migração explícita de objetos e isolamento de credenciais. Proibido reutilizar volume MinIO em outro motor sem migração verificada.
- [x] Habilitar execução do Production Gate isolado também na branch da fase 01, sem publicação ou deploy.
- [ ] Confirmar Production Gate do novo SHA e arquivar evidências.
- [ ] Revisar e atualizar dependências (PRs abertas), sem promover atualizações incompatíveis.
- [ ] Revisar alertas de dependências e imagens; documentar exceções.
- [ ] Configurar e verificar proteção da main pelo administrador do GitHub.
- [ ] Production Gate atualizado e evidências arquivadas.

## Fase 02 — central de infraestrutura

Branch de evolução: `hardening/brisabase-cloud-phase-02`, baseada no SHA verde `68181bdeb743f63af96d1714d7a138d706afbbfc`.

- [x] Revisar PR 43: não importar provisionamento externo Hetzner/Neon, segredo padrão, endpoints com credenciais ou Docker destrutivo.
- [x] Implementar catálogo de módulos existentes e central de reservas com escopo organização/projeto/ambiente.
- [x] Implementar persistência SQL, integridade de escopo, idempotência, cancelamento auditado e cotas por projeto (4 reservas, 2 vCPU, 2 GiB).
- [x] Impedir parâmetros privilegiados, imagens sem digest, chaves de API de aplicação e operações por não administradores.
- [x] Adicionar painel responsivo de solicitações, sem alegar containers ativos.
- [x] Adicionar testes de política e integração real no gate Docker.
- [x] SHA 1c009415: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52352171955), [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52352140681) e [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52352140697) aprovados. CodeQL não executou pois PR 61 tem base na branch 01; ampliar gatilho.
- [x] Implementar protocolo de agente: matrícula única atômica de 15 minutos, credenciais hash, escopo triplo, rotação/revogação, heartbeat, lease de 2 minutos, limite de 3 tentativas e resultado não reaproveitável. CLI de qualificação de especificação sem execução Docker.
- [x] Implementar teste integrado de matrícula concorrente, claim exclusivo, lease inválido/replay, rotação e revogação.
- [x] SHA d1afe4c: [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52354590124) e [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52354580325) aprovados; [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52354590109) e [Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52354580009) falharam em typecheck por variável anonymous duplicada no teste integrado, antes de executar o protocolo.
- [x] Corrigir colisão de variáveis; incluir status da qualificação na API e painel, limpar leases em cancelamento, testar ausência de credenciais no inventário; implementar painel de agentes por escopo explícito, matrícula temporária exibida somente em memória, rotação e revogação.
- [ ] Homologar protocolo, painel e CLI; testar expiração real, isolamento negativo entre ambientes e falhas de comunicação.
- [x] SHA f6f22887: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52355595263), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52355595270) e [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52355586751) aprovados; [Production Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52355586669) aprovado. Protocolo HTTP integrado validado; testes específicos de CLI, expiração e isolamento entre ambientes permanecem pendentes.
- [x] Implementar candidato experimental de executor local sem integração com API/agente: allowlist local imutável, sem pull implícito, usuário não-root, rede none, rootfs read-only, sem mounts de host, CPU/RAM/PIDs/logs limitados, healthcheck obrigatório e preservação do container anterior se candidato falhar. Cotas e lock apenas no grupo descartável.
- [x] Adicionar workflow Docker independente com imagens de teste descartáveis, verificação das restrições, candidato defeituoso, preservação da versão saudável, capacidade e limpeza.
- [x] SHA 38608794: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52357202370), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52357202682), [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52357196767) e [executor isolado](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52357197027) aprovados. Logs comprovam limites, não-root, filesystem read-only, ausência de portas/mounts de host, preservação do candidato anterior e limpeza. [Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52357196932) aprovado.
- [x] Ampliar executor experimental para contabilizar todas as reservas etiquetadas de vários grupos no mesmo host de teste, inclusive containers parados, usando política e trava compartilhadas; negar remoção de outro grupo e reservas sem capacidade. Adicionar testes Docker concorrentes e isolamento entre grupos.
- [x] SHA 16199f54: [CI](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52358770011), [CodeQL](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52358770097), [RustFS](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52358762949) e [executor compartilhado](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52358763057) aprovados; logs comprovam isolamento entre grupos, trava concorrente e reservas paradas. [Gate](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/52358763078) ainda em execução na consulta.
- [x] Adicionar política experimental de orçamento com totais do daemon Docker Linux e reserva explícita para serviços essenciais; negar orçamento superior ao disponível após reserva. Reconciliação somente leitura, escopo de grupo, classificação de saúde e reconstrução de inventário após reinício do controlador. Testes de limites e Docker real.
- [ ] Homologar orçamento e reconciliação. Configurar política fixa de host e verificar cgroups, uso real, disco e necessidades dos serviços essenciais no VPS. Totais do daemon não são memória livre nem capacidade garantida. Implementar executor operacional, roteamento seguro, allowlist administrada e promoção/rollback de tráfego. Nenhuma execução de solicitações habilitada até certificação.
- [ ] Validar limite global do host, isolamento de rede e execução de containers, imagem imutável, healthcheck e rollback.
- [ ] Validar falhas, retries, auditoria, concorrência, isolamento negativo multi-tenant e recuperação.
- [ ] Homologar a fase completa. Sem Docker socket no plano público, sem provisionamento pago, sem migração real.

## Limites de escopo

Self-hosted é single-host, não HA. A capacidade de um VPS deve ser aferida com carga realista. Push nativo, e-mail, SMS, chamadas, pagamentos e IA externa podem exigir integrações. E2EE do Diga Aí continua sendo requisito da aplicação, não propriedade automática do BaaS. Não hospedar dados pessoais antes de certificar autorização e recuperação.
