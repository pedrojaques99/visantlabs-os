# "Entrar com Visant" / "Vincular com Visant" — padrão único (2026-12-11)

Consumidores: **visant-board** (Next + NextAuth v4), **Builder World** (já tem os dois fluxos),
**Atlas** (`Z:\Cursor\visant-map`, ainda não tem). Provedor: api.visantlabs.com (este repo).

## Fluxo padrão (o que o Builder World já faz)
1. App gera `state` + `code_verifier` (PKCE S256), guarda em cookie HttpOnly.
2. Navegador → `GET /oauth/authorize?client_id&redirect_uri&code_challenge&state&scope=identity`.
3. Volta no `redirect_uri` do app → servidor do app faz `POST /oauth/token` (troca no SERVIDOR,
   sem CORS).
4. Servidor do app → `GET /oauth/userinfo` (Bearer) → `{ sub, name, preferred_username, email,
   email_verified, picture }`.
5. **Entrar:** acha/cria usuário por `(provedor='visant', sub)`. **Vincular:** liga o `sub` à
   conta já logada; recusa se esse `sub` já estiver ligado a outra conta.
6. Token descartado (só guarda refresh se o app for agir em nome do usuário).

## Mudanças no visantlabs-os (provedor)
1. `GET /oauth/userinfo` (Bearer; confere que o usuário existe) + `userinfo_endpoint` nos
   metadados `/.well-known/oauth-authorization-server`.
2. Escopo `identity` (alias `openid profile email`): só identidade; MCP e REST recusam token só
   com ele (não vira chave pra ler marcas).
3. Clientes de primeira mão por seed (não DCR): `visant-board`, `visant-atlas`, `builder-world`
   (mantém o client_id que o BW já usa), com `firstParty: true` e redirects fixos (prod +
   localhost). Pra eles + escopo `identity`: tela "Entrar no {app} com sua conta Visant"
   (sem a lista de permissões de agente).
4. `authenticate`: ramo OAuth confere que o usuário ainda existe.
5. Doc `docs/ENTRAR-COM-VISANT.md` com o passo a passo + exemplo NextAuth (provider custom).

## Depois (decisão do dono)
- Sessão própria no domínio da API (cookie) pra não pedir senha de novo no 2º app.
- `id_token` assinado (RS256 + JWKS) se algum app precisar de OIDC completo.

## visant-board
- `AdminAuthWall`: botão "Entrar com Visant" ao lado do Google (provider OAuth custom do
  NextAuth: `checks: ['pkce','state']`, `token_endpoint_auth_method: 'none'`, `userinfo` =
  `/oauth/userinfo`), passando pelo mesmo `resolveRole`.
- Configurações: seção "Vincular com Visant" (ao lado de Integrações); coluna
  `visant_user_id` (única) em `admin_team_members`.

## Builder World / Atlas
- BW: trocar `initialize`+`account-profile` por `/oauth/userinfo` e `scope=identity` quando o
  provedor subir (compatível: o caminho atual continua funcionando).
- Atlas: segue o doc quando o dono pedir.
