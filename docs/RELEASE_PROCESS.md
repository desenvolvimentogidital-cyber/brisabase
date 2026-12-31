# Processo de release beta

> **Atualização de continuidade — 31/12/2026.** Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

Sem nova tag, release, npm publish ou promoção sem autorização. Cada etapa consolida um SHA, manifesto e gates pertinentes; preservar histórico e tags. A cadeia de PRs anteriores permanece aberta/não integrada conforme registro da Fase 09.

[Roadmap](EVOLUTION_ROADMAP.md) · [Matriz](FEATURE_MATRIX.md) · [Independência](SELF_HOSTED_INDEPENDENCE.md) · [Auditoria E01](E01_AUDIT.md)

---

## Candidato

1. Integre mudanças na `main` exclusivamente por pull request e, quando a proteção estiver habilitada, sem push direto.
2. Atualize `SOURCE_SHA256SUMS.txt` com `npm run release:manifest:generate` e confirme com `npm run release:manifest:verify`.
3. Aguarde CI, CodeQL e **BrisaBase Production Gate** verdes no mesmo SHA.
4. Baixe `brisabase-release-evidence-<sha>` do gate e preserve o SBOM, manifesto, identidade do commit, lista de imagens, logs, traces e pacotes do CLI/SDK.
5. Execute o checklist operacional do `docs/PUBLIC_BETA_RUNBOOK.md` no ambiente que realmente receberá usuários.
6. Siga `docs/EXTERNAL_CREDENTIALS_IMPLEMENTATION.md` para provisionamento, rotação e validação de provedores/segredos.
7. Confirme os itens humanos, jurídicos e externos do `docs/GO_LIVE_CHECKLIST.md`.

## Publicação

Crie uma nova tag beta anotada e imutável; não mova nem substitua `v1.0.0`. Use uma versão posterior, por exemplo `v1.0.1-beta.1`, desde que coincida com as versões dos pacotes que serão distribuídos.

Publique uma GitHub Release para a tag e anexe:

- `SOURCE_SHA256SUMS.txt`;
- `RELEASE_SHA256SUMS.txt`;
- `brisabase.cdx.json`;
- `release-evidence.json`;
- `container-images.txt`;
- tarballs aprovados do CLI e SDK;
- notas com limitações, migração e rollback.

Registre na release o link do Production Gate verde. Se qualquer artefato ou arquivo do candidato for alterado, ele constitui um novo candidato e exige novo gate e nova versão/tag.

## Beta público gratuito

Durante o beta público, `BILLING_PROVIDER=disabled` é obrigatório e o plano efetivo é Free. Paddle permanece preparado para ativação futura, mas nenhuma credencial live, checkout ou cobrança é requisito para a abertura do beta gratuito.

O cadastro só deve ser aberto depois que o ambiente real passar pelo smoke test, backup/restore e rollback descritos no runbook e os Termos/Privacidade aplicáveis estiverem publicados após revisão responsável.

## Instalação beta do CLI e SDK

Durante o beta, os tarballs do gate/release são o canal oficial; o pacote raiz continua privado e não deve ser publicado por acidente.

```bash
npm install --global ./brisabase-cli-<version>.tgz
npm install ./brisabase-js-<version>.tgz
```

Compare os tarballs com `RELEASE_SHA256SUMS.txt` antes da instalação. A publicação em npm fica bloqueada até a licença e a política de distribuição serem aprovadas.
