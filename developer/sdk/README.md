# BrisaBase JavaScript / TypeScript SDK

> **Atualização de continuidade — 31/12/2026.** Fase 09 homologada tecnicamente em ambiente descartável (31/12/2026), candidato `1.0.1-beta.1`, SHA `c36ca0c24c79d420c6beb09d5e3266fa366a662a`, [PR #68 aberta e sem merge](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68), [aceite registrado](https://github.com/desenvolvimentogidital-cyber/brisabase/pull/68#issuecomment-8260844200). Main não promovida. Fases operacionais 10/11 adiadas; E01–E11 são o ciclo de evolução, não certificação de produção. Sem contratação, deploy, migração, tag, publicação ou merge sem autorização. Android primeiro.

JS/TS é o SDK empacotado no candidato. Kotlin real e app demonstrador serão entregues E04, após contratos de dados E03; geradores/previews não são SDK funcional.

[Roadmap](../../docs/EVOLUTION_ROADMAP.md) · [Matriz](../../docs/FEATURE_MATRIX.md) · [Independência](../../docs/SELF_HOSTED_INDEPENDENCE.md) · [Auditoria E01](../../docs/E01_AUDIT.md)

---

The official browser/Node client is exposed from `developer/sdk` while the package is prepared for standalone publication.

```ts
import { createClient } from './developer/sdk';

const brisabase = createClient({
  url: 'https://your-brisabase.example.com',
  projectId: 'proj_...',
  environmentId: 'env_...',
  apiKey: 'bb_pub_...',
  onSession(session) {
    // Persist the user session if your application needs session restoration.
  },
});

await brisabase.auth.signIn({ email: 'user@example.com', password: '...' });
const rows = await brisabase.from('tasks').select('*').order('created_at', { ascending: false }).get();
await brisabase.from('tasks').insert({ title: 'Ship BrisaBase' });
```

The client covers Auth/session refresh, PostgreSQL REST CRUD, Storage, Functions, Realtime and the GraphQL transport. It deliberately never sends a public API key together with an authenticated user JWT so RLS and Storage ownership continue to evaluate the user principal.

### Segurança do cache opcional (DeveloperSdkCore)

A partir da evolução E02, trocar token (inclusive logout/refresh) invalida cache; resposta ou refresh de sessão anterior em andamento é rejeitado com SDK_SESSION_CHANGED. O cache é volátil, limitado a 256 entradas, destinado apenas a GET sem opções adicionais e sem interceptores ativos. Escritas invalidam cache; operações com headers próprios, interceptores, signals ou outras opções não usam respostas compartilhadas. Remover interceptor permite cache novamente. O TTL não substitui revogação no servidor; para endpoints sensíveis use cache desativado. Não é sincronização offline. Não repetir automaticamente uma mutação só porque a resposta foi rejeitada após troca de sessão; a operação pode ter sido confirmada no servidor.

## Passkeys (WebAuthn no navegador)

Em navegador compatível e origem HTTPS/RP ID configurados, após login execute `await client.auth.registerPasskey('Meu Android')` em resposta a uma ação do usuário. Para entrar novamente, use `await client.auth.signInWithPasskey(email)`. `listPasskeys()` e `deletePasskey(id)` permitem gerenciar credenciais. O SDK converte os dados binários WebAuthn em base64url e atualiza a sessão autenticada; a biometria permanece no autenticador. Cancelamento e erro do navegador são propagados, sem fallback inseguro. O cliente Android nativo Kotlin e a prova física ainda dependem da E04/E10; não usar HTTP em rede LAN ou RP ID incompatível. O navegador Chromium virtual é teste de compatibilidade, não certificação Android.

### Laboratório de aparelho físico

A página opt-in `/passkey-lab.html` usa os métodos reais do SDK, incluindo `auth.signOutAll()`, listagem, exclusão, refresh e verificação explícita de revogação. Consulte [procedimento Android](../../docs/ANDROID_PASSKEY_LAB.md). Não publique o laboratório ou use credenciais reais.
