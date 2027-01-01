# E02-V — prova física de Passkeys no Android

O E02-U já provou o servidor e o adaptador WebAuthn em Chromium virtual. Esta página opt-in passa a usar todo o fluxo do SDK JS/TS com uma conta descartável. Não substitui o SDK Kotlin nativo da E04 nem prova aparelho físico por emulação.

## Preparação do operador (sem publicar serviço)

- Use uma instância **descartável**, com um hostname HTTPS válido acessível ao celular, em rede controlada. Configure o certificado e o proxy TLS por conta do ambiente; não ignore avisos TLS, não use IP HTTP da LAN e não use túnel público sem autorização.
- No Compose local, configure BRISABASE_PASSKEY_LAB_ENABLED=true, BRISABASE_PUBLIC_URL=https://<hostname>, BRISABASE_WEBAUTHN_RP_ID=<hostname> e BRISABASE_WEBAUTHN_ORIGINS=https://<hostname>. Configure o CORS e WebSocket compatíveis com a instalação. Não altere a validação de origem; use o mesmo hostname para página e API.
- Crie um projeto/ambiente e usuário de teste sem dados reais. Habilite Passkeys e prepare o login por senha nesse projeto. Não use uma conta administrativa.
- Reconstrua apenas a stack de homologação. Acesse https://<hostname>/passkey-lab.html no Chrome do aparelho. A página retorna 404 por padrão quando a opção está desabilitada; a CI habilita somente na stack descartável.

## Teste no aparelho

1. Preencha projeto, ambiente, e-mail, senha e SHA da versão efetivamente instalada. Selecione Android físico e informe modelo/versão.
2. Login com senha; cadastro de Passkey pela confirmação do Android. Verifique que o gerenciador de credenciais do aparelho, e não um segundo dispositivo, realizou a operação.
3. Logout; o laboratório verifica que access e refresh revogados recebem 401.
4. Login com Passkey pela confirmação do Android, sem senha.
5. Refresh; valide rotação e o mesmo usuário.
6. Exclusão da credencial criada no servidor, logout-all e negativas de access/refresh. Remova a credencial do gerenciador do aparelho se ainda estiver disponível.
7. Salve o JSON e registre uma captura da tela final sem dados da conta. O relatório não inclui tokens, senha, e-mail, IDs de usuário ou credencial. A indicação de aparelho físico é declaração do operador, não attestation. O replay de challenge é qualificado separadamente no gate Chromium.
8. Desabilite o laboratório e remova o usuário/projeto descartável. Se uma etapa falhar, não classifique como verde; registre o erro e limpe a conta pelo painel de teste. Não reutilize dados de usuários reais.

A aprovação depende de resultado efetivo em aparelho com Android, build identificado e origem válida. Não há URL de teste provisionada por este commit. SSO empresarial permanece parcial: o U qualificou OIDC independente restrito a viewer em harness TLS, ainda falta IdP self-hosted real e o escopo empresarial não liberado.
