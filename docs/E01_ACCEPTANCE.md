# E01 — critérios de aceite e evidências cumulativas

Estado: candidato em validação. Não é release, deploy ou homologação integral. Base F09 imutável `c36ca0c24c79d420c6beb09d5e3266fa366a662a`. Main imutável `da739c72c18c3a2e69b88c1672d08f93d3c2caad`. E01-N SHA `e30ba03b01c7c87cd992668696a0a1f41b0bd379`, [execução aprovada 53033236060](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53033236060).

| Critério | Evidência confirmada E01-N | Estado |
|---|---|---|
| Inventário e referências individuais | 411/411; 71 FUTURO separados, lacunas preservadas | Passagem estática concluída |
| Política de provedores opt-in | testes focal/legacy, guardas em runtime, DNS Hosting | Aprovado focal |
| Topologia e credenciais locais | seis serviços saudáveis sem credenciais verificadas, endpoints Compose restritos | Aprovado para stack descartável |
| Rede | bridge interna, ausência de portas host, sentinela IPv4 inacessível a API/executor | Aprovado no escopo; não firewall geral/DNS/IPv6 |
| SMTP | recuperação local completa via Mailpit | Aprovado para teste; MTA público E06 |
| Backup e transição | backup criptografado preservado após restart, restore banco/storage/security, recusa SSO obrigatório | Aprovado no escopo; PITR local E02 |
| Regressão legada | npm run test:ci, build SDK e phase8:verify | Aprovado no SHA E01-N |
| Carga REST | 600/600, 15 concorrentes, p95 1004,1 ms <= 2000, zero falhas | Aprovado |
| Licenças npm | 428 entradas lockfile, 315 instaladas, 113 não instaladas, 22 sem arquivo de licença top-level | Inventário parcial; distribuição não liberada |
| Regressão Docker/browser/produção descartável | mesmo script integral da F09, perfil legacy | E01-O pendente |
| RustFS/replica/executor | mesmas provas existentes de F09 | E01-O pendente |
| CodeQL security-extended | SARIF local com contagem obrigatória; nenhum upload extra | E01-O pendente |
| Imagens/OS e evidências de licença | identidade da imagem e metadados disponíveis, busca delimitada de notices | E01-O pendente; revisão de obrigações ainda necessária |

## Limites e decisões

E01-O não altera código de runtime. Reexecuta os scripts legados integrais em runners padrão; fixtures são exclusivamente descartáveis. O gate independente mantém os testes da E01-N. O gate legado usa legacy porque contratos anteriores incluem integrações que o perfil independente suspende; não confundir teste legacy com homologação de todas as funcionalidades em independent. CodeQL local usa as mesmas queries da F09, mas não publica SARIF em Code Scanning e não substitui os dois eventos push/PR históricos. Não haverá upload de pacotes ou artefatos de release, cache novo ou publicação; somente logs das execuções. Não afirmar custo operacional zero.

Depois do resultado, revisar evidências por SHA, classificação dos itens de licença faltantes, licenças das imagens e obrigações de distribuição, eventuais achados de segurança, escopo e lacunas de egress (inclusive DNS forwarding/IPv6). Para produção: domínio/TLS, MTA público, capacidade, backup físico independente e regras de acesso exigem etapas e autorização próprias. E02 não liberada automaticamente por um job verde; consolidar o aceite e as pendências explícitas.

## Resultado E01-O e nova tentativa E01-P

[Run 53034674808](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53034674808) falhou apesar de policy verde e todas as provas funcionais independentes verdes (600/600 REST, p95 706,6 ms). Inventário de imagens falhou por label ausente; três jobs adicionais não iniciaram por resolução de checkout. Inventário npm localizou um arquivo adicional; 21 pacotes sem arquivo localizado, revisão permanece aberta. E01-P corrige coleta e usa Git público com SHA verificado e Node 22 já instalado nos três jobs, mantendo todos os gates. Aceite pendente.

## Resultado E01-P e diagnóstico E01-Q

[Run 53035987825](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53035987825): quatro jobs verdes, incluindo 91 browser tests, 72 operações mixed, RustFS/replica/executor, carga independente 600/600 p95 688,9 ms e inventário das seis imagens. CodeQL produziu quatro resultados, cujo assert zero falhou. Não é falha de preparação; os resultados exigem triagem. E01-Q registra regras e localizações seguras no log e conserva a condição de zero resultados. Revisão de licenças e limites de egress continua aberta; aceite integral não concedido.

## Resultado E01-Q e remediação E01-R

[Run 53038293150](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53038293150) quatro de cinco jobs aprovados. Diagnóstico encontrou três fluxos arquivo/HTTP em teste de backup e uma corrida de leitura no inventário. E01-R elimina arquivo de prova e abre/valida/lê cada licença com mesmo descritor e limite de tamanho. Sem alteração de regras CodeQL, sem exclusão de arquivos ou redução de testes. Aguardar novo resultado antes de aceitar E01; revisão de distribuição e egress permanece aberta.

## Resultado E01-R e qualificação E01-S

[Run 53040767318](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53040767318) aprovado 5/5 no SHA `52802683bbe185d5a3beb6e2e1580193815f35a9`. CodeQL 0 resultados/550 artifacts; 91 browser, 72 mixed, carga independente 600/600 p95 1025,8 ms, zero falhas, inventário seis imagens. A revisão de licenças identificou Redis 7.4 (RSALv2/SSPLv1) como risco de compatibilidade para oferta de serviço. E01-S testa Valkey 8.1.13 BSD ao lado de Redis em matriz de ambientes descartáveis e reforça DNS/IPv6, sem mudar padrão legado. Não migrar volumes Redis 7.4+ para Valkey. Aceite técnico integral pendente dos resultados e delimitação de licença/egress; redistribuição não liberada.

## E01-S — aceite técnico limitado ao desenvolvimento (31/12/2026)

[Run 53043722472](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53043722472), SHA `e47cf99a2286e1e56d5193c7c9bb94cadbfc4f59`: 6/6 jobs verdes, 0 achados CodeQL, Redis e Valkey 600/600 cada, 91 browser, 72 mixed, recuperação e qualificação de cache/isolamento aprovadas. Valkey selecionado como candidato independente de desenvolvimento; Redis legado preservado. E01 técnica de desenvolvimento aceita nesse SHA e branch congelada; E02 prossegue em branch separada. **Não é aceite integral de licenciamento, egress de host, distribuição ou produção.** 21 pacotes sem arquivo localizado, textos/obrigações de distribuição de componentes nativos e OS/imagens ainda em revisão. Não há autorização para distribuir, ativar perfil em produção, migrar volumes ou promover branches. Teste DNS e rede não provam ausência absoluta de forwarding. Estes limites permanecem abertos e devem ser resolvidos antes de distribuição/produção. [E02](E02_AUDIT.md).
