# Perfil independente — decisão de arquitetura

Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

Perfil planejado, ainda não implementado/homologado. Infra local Linux/Docker/Caddy/PostgreSQL/Redis compatível/RustFS; Valkey e pgvector condicionados a qualificação, recursos e licenças. SQL/JSONB/FTS, serviços isolados, métricas/logs/alertas locais, auditoria, backup/restauração e cotas próprias. JS/TS e Kotlin; Android primeiro, receptor e demonstrador separados no monorepo. Nenhuma assinatura adicional, nenhum concorrente obrigatório em runtime; GitHub/CI é ferramenta de desenvolvimento, respeitar franquia e não ativar cobrança. CPU/RAM/disco/tráfego/domínio/backup físico têm limites reais; adiar compras e upgrades.

## Requisitos E01 (pendentes de teste)

Flags explícitas, padrão seguro, egress por serviço e validação sem credenciais externas; bloquear execução, não só menus; preservar adaptadores legados inativos e falhar fechado. Inventariar chamadas/segredos/licenças/recursos; DNS/TLS/SMTP estritamente conforme perfil autorizado, manter defesa SSRF. Não remover recurso já homologado. Testar em stack descartável sem credenciais externas, registrar chamadas permitidas/bloqueadas, regressão cumulativa e medição. Sem Firebase/FCM, APNs, Twilio, Neon gerenciado, Stripe/Paddle Live, SaaS obrigatório. OAuth externos, web push dependente de navegador, SMS/MMS, IA e iOS adiados. Não confundir biblioteca local com serviço externo.

## Push e mail próprios (E06)

Registro autenticado/revogável por usuário/projeto/ambiente, fila persistente, lease, retry, TTL, deduplicação, ACK entrega/leitura, auditoria e limites. WSS/HTTPS, avaliar UnifiedPush auto-hospedado. App aberto: entrega e replay; background/Doze: medir latência/consumo; force-stop: não garantir entrega até reabertura. Kotlin/receptor no mesmo repo. SMTP local com cliente existente e MTA condicionado à licença/recursos; sem open relay, tokens únicos, limites, bounce. Entrega pública depende de saída porta 25, DNS/PTR/SPF/DKIM/DMARC/reputação e Fase 10. Sem custo adicional autorizado.
