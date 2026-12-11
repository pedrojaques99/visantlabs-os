# Entrar com Visant

Como um app (da casa ou parceiro) usa a conta Visant pra **login** ou pra **vincular** uma
conta que já existe no app. É OAuth 2.1 + PKCE com o escopo `identity`: o app fica sabendo
quem é a pessoa (nome, e-mail, foto) e mais nada. O token não abre a MCP nem a API REST.

Plano e decisões: [`.agent/plans/ENTRAR-COM-VISANT.md`](../.agent/plans/ENTRAR-COM-VISANT.md).
Os outros fluxos de login: [AUTH_FLOWS.md](./AUTH_FLOWS.md).

## Endereços

| O quê         | URL                                                                     |
| ------------- | ----------------------------------------------------------------------- |
| Metadados     | `GET https://api.visantlabs.com/.well-known/oauth-authorization-server` |
| Autorizar     | `GET https://api.visantlabs.com/oauth/authorize`                        |
| Trocar o code | `POST https://api.visantlabs.com/oauth/token`                           |
| Quem é        | `GET https://api.visantlabs.com/oauth/userinfo`                         |

## Escopos

| Escopo                       | Dá acesso a                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `identity`                   | Só `GET /oauth/userinfo`                                                       |
| `openid`, `profile`, `email` | Viram `identity` (nomes que libs de login mandam)                              |
| `read`, `write`, `generate`  | MCP e API REST (e também `/oauth/userinfo`)                                    |
| `board`                      | Visant Board (ver [Servidores de recurso](#servidores-de-recurso-atlas-board)) |

Sem `scope` na URL, vale o padrão antigo (`read write generate`). **Sempre mande
`scope=identity`** num login.

Token só com `identity` (ou `identity board`) chamando `/api/mcp` ou a API REST recebe
`403 insufficient_scope`. `board` sozinho não abre nada do Labs.

### Gastar crédito da pessoa (texto estruturado)

Com `scope=identity generate`, o app também chama `POST /api/ai/json`: manda um prompt e um
JSON Schema, recebe um JSON que segue o schema e a conta da pessoa paga em créditos
(custo real do provedor × 3, mínimo 1 crédito). Sem crédito, `402` com
`plansUrl`. Contrato, preço e erros: [AI-JSON.md](./AI-JSON.md).

## Clientes da casa

Ficam fixos em `server/lib/oauth-first-party.ts` (não passam pelo cadastro aberto) e o
servidor garante o cadastro ao subir. Pra eles, com `scope=identity`, a tela é
"Entrar no {app} com sua conta Visant" com um botão "Continuar", sem a lista de
permissões de agente.

| client_id                              | App           | Endereços de volta                                                                                                                                    |
| -------------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visant-board`                         | Visant Board  | `https://www.visant.co` e `https://visant.co` + `localhost`, cada um com `/api/auth/callback/visant` (login) e `/api/visant/link/callback` (vincular) |
| `visant-atlas`                         | Visant Atlas  | `https://atlas.visantlabs.com/api/auth/callback/visant`, `http://localhost/api/auth/callback/visant`                                                  |
| `visant-cli`                           | Visant CLI    | `http://localhost` (porta aleatória); pede `read write generate`, então vê a tela de permissões                                                       |
| `a33aec17-14f9-472a-8ec9-5393b7290272` | Builder World | `https://builder-world-livid.vercel.app/api/auth/visant/volta`, `http://localhost/api/auth/visant/volta`                                              |

`localhost` vale em qualquer porta. Endereço novo = editar a lista e subir o servidor
(o seed só acrescenta, nunca apaga).

App de fora usa o cadastro aberto (`POST /oauth/register`) e vê a tela de
consentimento normal, com a linha "Ver seu nome, e-mail e foto".

### A cara de cada tela

Cada cliente da casa aponta pra uma marca em `server/lib/app-brands.ts` (nome, frase,
cor, selo, capa). Os popups do plugin, Club e CLI também, pela origem `?source=`.
O nível vem do registro, nunca do que o cliente manda:

- `visant`: marca do app com "by Visant" ao lado do nome (Atlas, Board, Club, Copilot, CLI).
- `partner`: marca do parceiro e a linha "Entrar com Visant" (Builder World).
- sem entrada: tela neutra da Visant, nome do app só em texto e o aviso "App externo,
  não verificado pela Visant". Logo mandado pelo cliente nunca aparece.

App novo = uma entrada em `APP_BRANDS` + `brand` no cliente. A cor só vale se o texto
do botão passar AA; senão fica o botão padrão.

## Passo a passo

1. **Começo (servidor do app).** Gere `state` (aleatório) e `code_verifier` (43+ caracteres
   aleatórios). `code_challenge = base64url(sha256(code_verifier))`. Guarde `state` e
   `code_verifier` num cookie HttpOnly de vida curta.
2. **Mande o navegador pra**

   ```
   https://api.visantlabs.com/oauth/authorize
     ?client_id=visant-board
     &redirect_uri=https://www.visant.co/api/auth/callback/visant
     &response_type=code
     &scope=identity
     &state=<state>
     &code_challenge=<code_challenge>
     &code_challenge_method=S256
   ```

   A pessoa entra (se ainda não estiver logada) e clica em "Continuar".

3. **Volta no `redirect_uri`** com `?code=...&state=...`. Confira o `state` contra o cookie.
   Se vier `?error=access_denied`, a pessoa recusou.
4. **Troque o code NO SERVIDOR** (não no navegador):

   ```http
   POST /oauth/token
   Content-Type: application/x-www-form-urlencoded

   grant_type=authorization_code&code=<code>&code_verifier=<code_verifier>
   &client_id=visant-board&redirect_uri=https://www.visant.co/api/auth/callback/visant
   ```

   Resposta: `{ access_token, token_type: "Bearer", expires_in: 3600, refresh_token, scope: "identity" }`.
   Não vem `id_token` (o NextAuth v4 recusa a resposta se vier um sem OIDC configurado).
   Não tem `client_secret` (`token_endpoint_auth_method: none`); o PKCE faz esse papel.

5. **Pergunte quem é:**

   ```http
   GET /oauth/userinfo
   Authorization: Bearer <access_token>
   ```

   ```json
   {
     "sub": "6650f0c2a1b2c3d4e5f60718",
     "name": "Maria Silva",
     "preferred_username": "maria",
     "email": "maria@exemplo.com",
     "email_verified": true,
     "picture": "https://..."
   }
   ```

   `name`, `preferred_username` e `picture` podem vir `null`. Token inválido, vencido ou de
   conta apagada: `401` com `WWW-Authenticate: Bearer error="invalid_token"`.

6. **Descarte o token.** Login não precisa guardar nada. Só guarde o `refresh_token` se o
   app for agir em nome da pessoa depois.

## Regra de vínculo

- A chave é `(provedor = 'visant', sub)`. **Nunca** o e-mail: e-mail muda e pode não estar
  confirmado (`email_verified: false`).
- **Entrar:** acha o usuário pelo `sub`; se não existir, cria (ou recusa, se o app só aceita
  quem já está cadastrado).
- **Vincular:** com a pessoa já logada no app, grava o `sub` na conta dela. Se esse `sub` já
  estiver ligado a OUTRA conta, recuse (coluna única no banco).

## NextAuth v4 (provider custom)

```ts
import type { OAuthConfig } from 'next-auth/providers/oauth';

interface VisantProfile {
  sub: string;
  name: string | null;
  preferred_username: string | null;
  email: string;
  email_verified: boolean;
  picture: string | null;
}

const VISANT_API = 'https://api.visantlabs.com';

export const VisantProvider: OAuthConfig<VisantProfile> = {
  id: 'visant',
  name: 'Visant',
  type: 'oauth',
  clientId: 'visant-board',
  // Cliente público: sem segredo, quem protege é o PKCE.
  client: { token_endpoint_auth_method: 'none' },
  checks: ['pkce', 'state'],
  authorization: {
    url: `${VISANT_API}/oauth/authorize`,
    params: { scope: 'identity' },
  },
  token: `${VISANT_API}/oauth/token`,
  userinfo: `${VISANT_API}/oauth/userinfo`,
  profile(p) {
    return {
      id: p.sub,
      name: p.name ?? p.preferred_username ?? p.email,
      email: p.email,
      image: p.picture,
    };
  },
};
```

Callback que o NextAuth usa: `{NEXTAUTH_URL}/api/auth/callback/visant`. Ele precisa estar na
lista do cliente (ver tabela acima).

## Servidores de recurso (Atlas, Board)

Alguns apps da casa **recebem** token da Visant e precisam conferir quem é a pessoa: o
Visant Board (quando o Atlas age lá) e o Atlas na nuvem (quando o MCP local manda o token
do device flow). Cada um tem sua audiência (`aud`, RFC 8707): token com a audiência de um
deles **só vale lá**. A API do Labs e a MCP recusam (`401 invalid_token`). O servidor
confere o token em `POST /oauth/introspect` (RFC 7662) com o segredo dele.

Fonte única: `server/lib/oauth-resource-servers.ts`.

| Servidor | client_id      | Audiência (`resource`)                                  | Escopos que o token leva        | Segredo (env)                |
| -------- | -------------- | ------------------------------------------------------- | ------------------------------- | ---------------------------- |
| Board    | `visant-board` | `https://www.visant.co` (`https://visant.co` é apelido) | `board`                         | `VISANT_BOARD_CLIENT_SECRET` |
| Atlas    | `visant-atlas` | `https://atlas.visantlabs.com`                          | `identity`, `generate`, `board` | `VISANT_ATLAS_CLIENT_SECRET` |

O segredo vale só pra introspecção e troca de token. O login desses apps continua público
com PKCE. Mesmo valor no env do Labs e no do app; vazio no Labs = 401 pra esse servidor.

### Pedir um token com a audiência de um servidor

`resource=<audiência>` em qualquer um destes:

- **Login (`/oauth/authorize`)** ou **device flow (`/oauth/device/code`)**: o token de acesso
  já sai com `aud` = servidor e escopo = concedido ∩ escopos do servidor. Vem
  `refresh_token`, e o refresh guarda o grant do Labs: um refresh comum devolve token do Labs.
- **Refresh com resource** (o Atlas segura 2 tokens do mesmo refresh: um do Labs pra
  `/api/ai/json`, outro pro Board):

  ```http
  POST /oauth/token
  Content-Type: application/x-www-form-urlencoded

  grant_type=refresh_token&refresh_token=<refresh>&client_id=visant-atlas
  &resource=https://www.visant.co&scope=board
  ```

  ```json
  { "access_token": "<jwt>", "token_type": "Bearer", "expires_in": 3600, "scope": "board" }
  ```

  - **Não vem `refresh_token`** e o refresh **não gira nem ganha vida nova**.
  - `scope` opcional; só estreita. Pedir escopo fora do concedido ∩ servidor, ou o grant
    não ter nenhum (ex.: login sem `board`): `400 invalid_scope`.
  - Refresh inválido ou vencido: `400 invalid_grant`.

### Atlas → Board (passo a passo)

1. Atlas faz login com `scope=identity generate board`. A pessoa vê a linha "Acessar e
   operar suas demandas no Visant Board". Atlas guarda o `refresh_token`.
2. Atlas pega o token do Board com o refresh acima (ou troca, ver abaixo).
3. Atlas chama o Board com `Authorization: Bearer <token>`.
4. Board confere em `/oauth/introspect` (abaixo).
5. Regras do Board: aceitar só se `active === true`, `aud === "https://www.visant.co"` e
   `scope` contém `board`; cache de **no máximo 60 s** (chave = hash do token, nunca além do
   `exp`); achar o usuário por `(visant, sub)` ([Regra de vínculo](#regra-de-vínculo));
   vincular por e-mail automaticamente **só com `email_verified: true`**.

### Introspecção

```http
POST /oauth/introspect
Authorization: Basic base64(visant-board:<VISANT_BOARD_CLIENT_SECRET>)
Content-Type: application/x-www-form-urlencoded

token=<access_token>&token_type_hint=access_token
```

Também aceita `client_id` + `client_secret` no corpo (form ou JSON).

```json
{
  "active": true,
  "sub": "6650f0c2a1b2c3d4e5f60718",
  "client_id": "visant-atlas",
  "scope": "board",
  "aud": "https://www.visant.co",
  "exp": 1765450000,
  "iat": 1765446400,
  "email": "maria@exemplo.com",
  "email_verified": true
}
```

- Cada servidor só enxerga tokens da **própria** audiência. Token de outra audiência
  (inclusive do Labs), vencido, inválido, de conta apagada ou de app que a pessoa
  **revogou** (apps conectados / `oauth-revoke-app`): `200 { "active": false }`.
- Sem autenticação, segredo errado ou segredo vazio no Labs: `401 invalid_client`. Sem
  `token`: `400 invalid_request`. Limite 600/min por IP. Sempre `Cache-Control: no-store`.

### Troca de token (RFC 8693)

O servidor que recebeu um token com a audiência DELE troca por um token curto pro Labs
(ex.: Atlas na nuvem chamando `/api/ai/json` com o token que veio do MCP local) ou pra outro
servidor (ex.: Atlas → Board).

```http
POST /oauth/token
Authorization: Basic base64(visant-atlas:<VISANT_ATLAS_CLIENT_SECRET>)
Content-Type: application/x-www-form-urlencoded

grant_type=urn:ietf:params:oauth:grant-type:token-exchange
&subject_token=<token com aud https://atlas.visantlabs.com>
&subject_token_type=urn:ietf:params:oauth:token-type:access_token
&resource=<vazio = Labs | https://www.visant.co>
&scope=generate
```

```json
{
  "access_token": "<jwt>",
  "issued_token_type": "urn:ietf:params:oauth:token-type:access_token",
  "token_type": "Bearer",
  "expires_in": 600,
  "scope": "generate"
}
```

- Destino: Labs (sem `resource` ou `https://api.visantlabs.com/api/mcp`) ou outro servidor
  registrado que não seja quem chama. Outro valor: `400 invalid_target`.
- Escopo = pedido ∩ do subject ∩ teto do destino. Teto do Labs: `read`, `generate` (nunca
  `write`). Teto de servidor: os escopos dele. Sobrou nada útil: `400 invalid_scope`.
- subject inválido, vencido, de outra audiência ou de app revogado: `400 invalid_grant`.
- Sem segredo / segredo errado: `401 invalid_client`.
- 10 minutos, **sem `refresh_token`**. `client_id` do token novo = quem trocou (os usos
  contam pra ele), com `act: { client_id }` e `grant_client_id` = o app que a pessoa autorizou
  (é esse grant que a revogação derruba).
- Limite 600/min por IP só nesse grant.

## Testar local

1. `npm run dev:all` no visantlabs-os.
2. No app, aponte `VISANT_API` pra `http://localhost:3001` (ou a porta do servidor).
3. O `redirect_uri` `http://localhost:<porta>/...` já é aceito pelos clientes da casa.
