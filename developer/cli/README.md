# BrisaBase CLI

> **Atualização de continuidade — 31/12/2026.** Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

CLI/SDK 1.0.1-beta.1 candidato, não publicado nem promovido. Usar localmente conforme guia; nenhuma publicação, deploy ou migração autorizada.

[Roadmap](../../docs/EVOLUTION_ROADMAP.md) · [Matriz](../../docs/FEATURE_MATRIX.md) · [Independência](../../docs/SELF_HOSTED_INDEPENDENCE.md) · [Auditoria E01](../../docs/E01_AUDIT.md)

---

Cliente oficial de linha de comando do BrisaBase. Durante o beta fechado, instale somente o tarball gerado por um workflow **BrisaBase Production Gate** aprovado e confira o SHA-256 publicado no mesmo artefato de evidências.

```bash
npm install --global ./brisabase-cli-<version>.tgz
brisabase --version
brisabase doctor
```

O CLI usa `brisabase.json` e os perfis/targets documentados em `docs/DEPLOYMENT_PROFILES.md`. A publicação em registro público permanece bloqueada até a escolha e aprovação da licença do projeto.
