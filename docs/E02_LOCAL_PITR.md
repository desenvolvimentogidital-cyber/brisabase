# E02 — PostgreSQL local PITR, qualificação controlada

O gate CI usa a mesma imagem PostgreSQL 16.10 da stack local, volumes novos com nomes UUID, rede none, sem portas e sem acesso aos volumes originais do projeto. A prova é física: pg_basebackup, pg_verifybackup, INSERT posterior à base, timestamp UTC obtido do PostgreSQL, novo INSERT posterior ao alvo, pg_switch_wal e arquivo WAL, recovery.signal e recovery_target_time em volume separado. Exige que o alvo promovido contenha exatamente os dois registros anteriores/até o alvo e não o posterior. O log registra timestamp e resultado; não contém dados reais. Recursos descartáveis removidos ao final. Não se conecta ao PostgreSQL do BrisaBase.

## Limites de escopo

PITR de PostgreSQL é do cluster inteiro, não um restore isolado por projeto. Nunca executar esta prova em dados de clientes ou promover automaticamente um cluster real. A prova não habilita PITR na API (continua bloqueado no perfil independente), não comprova retenção externa, criptografia física, perda do host, RPO/RTO, replay contínuo em produção nem consistência coordenada com S3/Auth. O teste existente de recuperação de snapshot criptografado continua obrigatório em paralelo. Recuperação granular exige extração validada do cluster restaurado, escopo e autorização, sem aplicar automaticamente no banco ativo. Gate de produção permanece fechado.

## Próximas evidências

Inventário e retenção de base/WAL, cópia independente criptografada e verificada, alertas sobre atraso do arquivamento, lacuna de segmentos, restauração em host separado, extração granular, protocolo de aprovação e rollback, coordenação de Storage e metadados, medição de RPO/RTO. Sem custos adicionais de serviço na CI pública; infraestrutura operacional depende de autorização e capacidade.

## E02-F/G confirmado e extensão E02-H

[Run 53055845470](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53055845470), job 164289307522: pg_verifybackup, WAL e PITR físico aprovado no timestamp 2026-12-31 23:33:12.962001+00, exatamente dois registros, terceiro ausente. E02-H adiciona extração pg_dump de tabela fixture selecionada para um quarto volume novo, transação psql e prova de preservação de tabela não selecionada; proíbe sobrescrita de segmento WAL existente divergente no teste. Este gate é prova de procedimento operador, não API granular, não restauração de dados reais. Resultado H pendente.

E02-H confirmado: [job 164298541838](https://github.com/desenvolvimentogidital-cyber/brisabase/actions/runs/53058714584/job/164298541838), extração de tabela selecionada em quarto volume descartável, preservação da tabela não selecionada. Continua sem API granular ou prova de produção.
