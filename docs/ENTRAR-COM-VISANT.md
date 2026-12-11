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

| Escopo                       | Dá acesso a                                       |
| ---------------------------- | ------------------------------------------------- |
| `identity`                   | Só `GET /oauth/userinfo`                          |
| `openid`, `profile`, `email` | Viram `identity` (nomes que libs de login mandam) |
| `read`, `write`, `generate`  | MCP e API REST (e também `/oauth/userinfo`)       |

Sem `scope` na URL, vale o padrão antigo (`read write generate`). **Sempre mande
`scope=identity`** num login.

Token só com `identity` chamando `/api/mcp` ou a API REST recebe `403 insufficient_scope`.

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

## Testar local

1. `npm run dev:all` no visantlabs-os.
2. No app, aponte `VISANT_API` pra `http://localhost:3001` (ou a porta do servidor).
3. O `redirect_uri` `http://localhost:<porta>/...` já é aceito pelos clientes da casa.
