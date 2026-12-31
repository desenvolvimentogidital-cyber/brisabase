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
