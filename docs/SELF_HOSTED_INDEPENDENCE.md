# Perfil independente — decisão de arquitetura

Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

Perfil opt-in independente implementado e qualificado no escopo Compose descartável pelos lotes E01-G a E01-S. Não é homologação integral, perfil de produção ou firewall geral. O perfil legacy permanece padrão. Ver E01_ACCEPTANCE.md para provas e pendências. Infra local Linux/Docker/Caddy/PostgreSQL/Redis compatível/RustFS; Valkey e pgvector condicionados a qualificação, recursos e licenças. SQL/JSONB/FTS, serviços isolados, métricas/logs/alertas locais, auditoria, backup/restauração e cotas próprias. JS/TS e Kotlin; Android primeiro, receptor e demonstrador separados no monorepo. Nenhuma assinatura adicional, nenhum concorrente obrigatório em runtime; GitHub/CI é ferramenta de desenvolvimento, respeitar franquia e não ativar cobrança. CPU/RAM/disco/tráfego/domínio/backup físico têm limites reais; adiar compras e upgrades.

## Requisitos E01 (em validação cumulativa)

Flags explícitas, padrão seguro, egress por serviço e validação sem credenciais externas; bloquear execução, não só menus; preservar adaptadores legados inativos e falhar fechado. Inventariar chamadas/segredos/licenças/recursos; DNS/TLS/SMTP estritamente conforme perfil autorizado, manter defesa SSRF. Não remover recurso já homologado. Testar em stack descartável sem credenciais externas, registrar chamadas permitidas/bloqueadas, regressão cumulativa e medição. Sem Firebase/FCM, APNs, Twilio, Neon gerenciado, Stripe/Paddle Live, SaaS obrigatório. OAuth externos, web push dependente de navegador, SMS/MMS, IA e iOS adiados. Não confundir biblioteca local com serviço externo.

## Push e mail próprios (E06)

Registro autenticado/revogável por usuário/projeto/ambiente, fila persistente, lease, retry, TTL, deduplicação, ACK entrega/leitura, auditoria e limites. WSS/HTTPS, avaliar UnifiedPush auto-hospedado. App aberto: entrega e replay; background/Doze: medir latência/consumo; force-stop: não garantir entrega até reabertura. Kotlin/receptor no mesmo repo. SMTP local com cliente existente e MTA condicionado à licença/recursos; sem open relay, tokens únicos, limites, bounce. Entrega pública depende de saída porta 25, DNS/PTR/SPF/DKIM/DMARC/reputação e Fase 10. Sem custo adicional autorizado.

## E01-S — candidato de cache e rede

Redis 7.4.5 permanece no legado; por licenciamento RSALv2/SSPLv1, testar Valkey 8.1.13 BSD apenas no CI isolado. Não usar volumes existentes, nem alegar migração binária compatível (https://valkey.io/topics/migration/). A matriz executa todos os testes independentes para ambos; nenhum padrão de produção foi modificado. DNS local/loopback fallback e IPv6 desativado na rede CI, não equivale a certificação de firewall geral. Resultado e revisão de licenças pendentes.

E01-S aprovado 6/6; Valkey candidato de desenvolvimento selecionado. Aceite E01 restrito ao ambiente descartável, não produção/distribuição; revisão de licenças e limites de host continuam abertas. E02 branch separada, sem alterar E01-S.
