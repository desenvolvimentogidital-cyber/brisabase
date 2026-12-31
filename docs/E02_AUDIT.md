# E02 — Segurança e recuperação

Base de desenvolvimento: E01-S `e47cf99a2286e1e56d5193c7c9bb94cadbfc4f59`, [homologação 53043722472](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53043722472), 6/6 jobs. Branch E01 permanece nesse SHA; F09/main intocadas. Aceite E01 restrito à qualificação de desenvolvimento descartável; distribuição/licenças, firewall host e produção não liberados. Valkey selecionado como candidato independente, Redis mantido no legado; nenhum volume real migrado.

## Escopo verificável: 102 IDs exclusivos

| Grupo | IDs | Quantidade | Aceite |
|---|---|---:|---|
| Auth | 03-01–04, 03-10–16, 03-18, 03-20 | 13 | Sessões, revogação, MFA, passkeys, escopo, recuperação, abuso |
| Storage | 04-01–13, 04-15–16 | 15 | Isolamento, URLs, multipart, integridade, limites e lacunas |
| Realtime | 05-01–13 | 13 | Isolamento, replay, quotas, revogação, restart |
| Segurança | 27-01–13, 27-15, 27-17–19 | 17 | RLS/RBAC, chaves, limites, negativo multi-tenant |
| Backup | 28-01–11, 28-13 | 12 | Restore separado, criptografia, WAL/PITR local |
| Infraestrutura | 29-01–13, 29-15, 29-19–20 | 16 | Recursos, limites, recuperação, degradação |
| Billing/cotas | 30-01–13, 30-18–20 | 16 | Cotas locais, corrida, medição, sem pagamentos externos |
| Total | IDs da FEATURE_MATRIX | 102 | Evidências por ID antes de homologar |

## E02-A — isolamento de cache e sessão do SDK

Risco registrado na E01-M: DeveloperSdkCore indexava cache por método/path sem invalidar troca de token. A correção invalida a cada troca/logout/refresh, rejeita resposta ou refresh obsoleto quando muda a sessão, não usa cache com headers específicos/interceptors ou mutações em andamento, invalida antes/depois de escrita e evita preencher cache com GET anterior a escrita. Cache limitado a 256 entradas e escopo de opções copiado. Não é cache offline, nem revogação server-side; não garante revalidação de token expirado enquanto TTL válido. Teste focal sintético cobre oito grupos de cenários (mock fetch), integrado a test:security e CI cumulativa. Vincular a 03-14, 27-01 como prova parcial de SDK, sem marcar IDs completos. Não alterar original do dossiê. Próximos lotes: Auth server-side e isolamento negativo real, quotas concorrentes, Storage/Realtime e WAL/PITR. 0/102 IDs integralmente homologados na E02; E02-A pendente de run.

## Condições não negociáveis

Nenhuma promoção de main, F09, implantação, serviço pago, migração de dados ou publicação. Gates E01 completos, incluindo Redis e Valkey, browser, CodeQL zero achados, RustFS/executor, permanecem no workflow da E02. Pendências de licença e de isolamento de host são bloqueios de distribuição/produção; não certificadas pela E02-A.

## E02-A — resultado e E02-B — correção consolidada

[Run 53046684723](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53046684723), SHA `fe770821375feddeaad6aa27c043941c71bfe50a`: policy falhou em regressão legada após os oito cenários focais SDK aprovados. Phase12 esperava duas chamadas com interceptor ativo, incompatível com a nova proteção. Jobs dependentes não executados. E02-B mantém refresh e interceptor reais e cache GET, testa separadamente bypass com interceptor (3 chamadas) e cache GET após remoção (4 chamadas totais), não restaura compartilhamento inseguro. Atualiza documentação pública do SDK.

E02-B também substitui revogação/INSERT de sessão/INSERT de refresh em três operações independentes por transação única com lock no usuário ativo e escopo. A emissão comum e MFA compartilham limite de sessões, considerando o limite atual do banco e o snapshot (mais restritivo), com ordem determinística e rollback se inserção falhar. Teste real no fluxo de recuperação existente ajusta limite descartável a 2, faz 6 logins concorrentes e exige exatamente 2 sessões válidas e 4 revogadas; restaura configuração em finally. Executa no Redis e Valkey e nos gates legados que já chamam recuperação. Não resolve todos os fluxos de verificação de credenciais concorrentes, logout/refresh ou limite em outros emissores ainda não auditados. Não é aceite integral de 03-14/27-01, que continuam parciais. Nenhum requisito integralmente homologado ainda (0/102). E02-B aguardando execução.

## E02-B — homologação confirmada

[Run 53047408571](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53047408571), SHA `de8f7cb3e80215ca490a9eb8741cfaa4e05af61d`, 6/6 jobs success: policy 164261281710, RustFS/executor 164261858169, Docker/browser 164261858237, Redis 164261858251, Valkey 164261858293, CodeQL 164261858311. Oito cenários SDK e regressão Phase12 aprovados. Limite real de seis logins, dois ativos/quatro revogados, aprovado em Redis, Valkey e legacy. CodeQL 0 resultados/551 artifacts; 91 browser; 72 mixed; legacy REST 600/600 p95 569,6 ms; Redis 600/600 p95 935,9 ms, 25,3 req/s; Valkey 600/600 p95 590,9 ms, 43 req/s. Zero falhas de carga. Snapshots Redis 213,036/414,49 MiB, Valkey 210,93/408,80 MiB; não representam picos. Correção E02-A comprovada no B. Evidências parciais 03-14/27-01; 27-11 CodeQL homologado no escopo de desenvolvimento pelo gate cumulativo sem suppressão, mantendo revalidação. 1/102 IDs aceito no escopo (B), outros 101 pendentes integralmente.

## E02-C — alterações concorrentes de credenciais

Atualização de conta passa a escrever apenas campos fornecidos via SQL fixo parametrizado, escopo na mesma instrução, sem read/modify/write de senha/status/email_verified. Troca de senha exige usuário/sessão ativos sob lock, hash exato previamente verificado, atualização, invalidação de tokens de reset ainda não consumidos e revogação de sessões pares na mesma transação; conserva sessão iniciadora. Refresh de sessões revogadas não pode rotacionar pelo guard existente; não altera semântica de reuso. Login senha normal revalida hash original na emissão transacional; login direto MFA usa emissor já verificado, revalida fator e hash sob lock. Não cobre todos os tickets preauth/passwordless nem prova isolamento de todas as rotas. Teste real estende fluxo anterior: duas trocas concorrentes na mesma sessão, só uma deve confirmar, sessão iniciadora permanece, outra revogada, somente nova senha vencedora funciona. Contrato estático verifica controles. Sem deploy, nova dependência ou alteração main/F09/E01. E02-C pendente; 03-01,03-02,03-12,03-14,27-01 continuam parciais; 27-11 aceito em B, revalidação necessária a cada SHA. Próximo bloco: negativos entre projetos/ambientes e credenciais, Storage/Realtime.

## E02-C — resultado confirmado e lote consolidado E02-D

[Run 53049505784](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53049505784), SHA `750d08fefb1e34f029a978e3ebc70a6ee940ffe0`: policy 164268124867 falhou em Legacy static contracts, regex antiga exigia revokeUserSessionsExcept(auth.user.id,auth.payload.session_id), substituída por changePasswordForSession transacional em C. Outros jobs skipped. Não houve teste funcional de C. E02-D mantém asserções SQL/lock/revogação do novo contrato, corrige a asserção antiga, conserva todos os gates.

Consolidação: mantém correções de senha e patch parcial de C; status e custom claims agora atualizam conta e revogam sessões no mesmo commit de banco com escopo, preservando reativação sem reviver sessões antigas; teste real acrescenta troca concorrente de senha, alteração de claims, bloqueio, reativação e rejeição de sessão obsoleta. Realtime exige token de acesso explícito (ou legado compatível) em ambas as modalidades. Storage exige token HMAC de exatamente dois segmentos, base64url canônico do payload, validade finita, escopo, bucket e caminho normalizado exato, sem mudar significado de URL bearer válida. Novos testes de integração no ambiente Docker legado descartável usam ambiente secundário já criado pela prova de workers: listar usuários, negar alteração de status/claims/revogação fora do escopo, preservar sessão original, negar conexão Realtime de credencial com ambiente errado, negar acesso Storage com headers divergentes e URLs assinadas adulteradas por segmento, assinatura, caminho ou operação. Não afirma isolamento completo de duas organizações; isso permanece pendente. URLs assinadas existentes continuam capacidades bearer até expiração; não é revogação imediata dessas URLs. As novas provas dependem do run E02-D, sem nova dependência, migração, deploy ou mudança main/F09/E01. 1/102 aceito no SHA B (CodeQL); 5 parciais registrados anteriormente; 96 outros aguardam aceite, incluindo as novas provas de Storage/Realtime até confirmação. E02-D é lote consolidado, não encerramento da etapa.
