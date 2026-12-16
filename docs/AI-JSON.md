# Texto estruturado: `POST /api/ai/json`

Um app manda um pedido em texto e um JSON Schema; a Visant devolve um JSON que segue o
schema. Pensado pro Visant Atlas e pra apps parceiros que já usam
[Entrar com Visant](./ENTRAR-COM-VISANT.md). Cobra crédito da conta da pessoa.

Código: `server/routes/aiJson.ts`. Testes: `tests/integration/routes/ai-json.test.ts`.

## Quem pode chamar

| Credencial                          | Precisa                                                     |
| ----------------------------------- | ----------------------------------------------------------- |
| Token OAuth (Entrar com Visant)     | escopo `generate`. Só `identity` → `403 insufficient_scope` |
| Chave de API (`Bearer visant_sk_…`) | escopo `generate` na chave                                  |
| Sessão do site (JWT de login)       | nada a mais (acesso completo)                               |

Pra um app pedir crédito em nome da pessoa, o `authorize` precisa de
`scope=identity generate` (ou `read generate`). A tela de consentimento mostra a permissão.

## Pedido

```http
POST https://api.visantlabs.com/api/ai/json
Authorization: Bearer <access_token>
Content-Type: application/json

{
  "prompt": "Sugira 3 nomes para uma padaria artesanal em Curitiba.",
  "schema": {
    "type": "object",
    "properties": {
      "names": { "type": "array", "items": { "type": "string" } }
    },
    "required": ["names"]
  },
  "temperature": 0.2
}
```

| Campo         | Obrigatório | Regra                                                                                                                                                                                                                     |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prompt`      | sim         | texto, até 60.000 caracteres                                                                                                                                                                                              |
| `schema`      | sim         | objeto JSON Schema, até 20.000 caracteres serializado                                                                                                                                                                     |
| `model`       | não         | `gemini-3-flash-preview`, `gemini-3.1-flash-lite`, `gemini-2.5-flash`, `gpt-4o-mini`, `gpt-4o`. Sem `model`, vale a cascata (abaixo)                                                                                      |
| `temperature` | não         | número; preso entre 0 e 1. Padrão 0.2                                                                                                                                                                                     |
| `images`      | não         | até 4 imagens (base64 cru ou data URI, até 10.000.000 caracteres cada). Com imagem, só responde quem enxerga (Gemini, gpt-4o): o modelo lê a imagem e o prompt juntos. A reserva de crédito soma ~1.600 tokens por imagem |

A lista de modelos mora em `TEXT_JSON_MODELS` (`src/constants/geminiModels.ts`).

## Quem responde

A rota roda na cascata de texto da casa (`server/lib/ai-providers/cheapText.ts`, tier
`quality`). Na ordem `quality` (padrão, env `AI_JSON_PROVIDER_ORDER`): **Gemini 3 Flash →
OpenAI (gpt-4o) → Llama 3.3 70B (Groq, Cerebras, NVIDIA, OpenRouter)** como reserva. Provider
sem chave ou em pausa é pulado. Com `AI_JSON_PROVIDER_ORDER=cost`, o mais barato vai primeiro.
Com `model` no pedido, o provider desse modelo vai primeiro, com esse modelo; o resto segue de
reserva. Gemini e OpenAI recebem o schema como `json_schema` nativo; os Llama recebem o schema
no prompt.

## Resposta

```json
{
  "json": { "names": ["Fermento Curitiba", "Casa do Levain", "Pão de Pinhão"] },
  "usage": {
    "inputTokens": 52,
    "outputTokens": 21,
    "credits": 1,
    "model": "gemini-3-flash-preview"
  }
}
```

`usage.inputTokens`/`outputTokens` são os do provedor (somando a retentativa, se houve).
`usage.model` é o modelo que respondeu (pode ser a reserva). `usage.credits` é o que saiu da
conta: `0` pra admin ou quando respondeu a chave do próprio usuário (BYOK, Gemini ou OpenAI).

## Preço

**créditos = max(1, ⌈custo do provedor em US$ × 3 ÷ valor do crédito⌉)**

- Custo = tokens reais de entrada e saída × preço do modelo na tabela de
  `server/lib/ai/cost.ts` (a mesma conta do `usage_record`). Somando a retentativa, se houve.
- Margem (`TEXT_COST_MARGIN = 3`) e valor do crédito (`CREDIT_USD`, o crédito mais barato
  vendido, hoje US$ 0,072 no pacote de 500) moram em `server/lib/pricing-data.ts`. A regra é
  `creditsFromCostUsd` em `src/utils/creditCalculator.ts`. O guarda `creditPricingGuard.test.ts`
  trava a paridade.
- Na prática: chamada de até US$ 0,024 de custo = 1 crédito. Um pedido curto no Gemini 3 Flash
  custa frações de centavo, então 1 crédito.
- Antes de chamar, a Visant reserva o pior caso estimado (entrada ≈ caracteres ÷ 4, saída no
  teto de 8.192 tokens, duas tentativas, modelo mais caro da cascata), limitado ao saldo, e
  exige saldo ≥ 1. Depois acerta pelo custo real: devolve a diferença (uma vez só). Se a
  reserva ficou abaixo do custo real (saldo curto), cobra o resto se houver; senão a Visant
  absorve.
- Se o modelo devolver algo que não é JSON, a Visant tenta de novo uma vez.

## Erros

| Status | `error`                   | Quando                                     | Crédito   |
| ------ | ------------------------- | ------------------------------------------ | --------- |
| 400    | `invalid_request`         | `prompt` vazio ou `schema` não é objeto    | não cobra |
| 400    | `invalid_model`           | modelo fora da lista (vem `allowedModels`) | não cobra |
| 401    | `Authentication required` | sem credencial ou token inválido           | não cobra |
| 402    | `insufficient_credits`    | saldo abaixo de 1 crédito                  | não cobra |
| 403    | `insufficient_scope`      | token só `identity`, ou sem `generate`     | não cobra |
| 413    | `prompt_too_large`        | prompt acima de 60.000 caracteres          | não cobra |
| 413    | `schema_too_large`        | schema acima de 20.000 caracteres          | não cobra |
| 429    | `rate_limited`            | mais de 30 chamadas por minuto por pessoa  | não cobra |
| 502    | `invalid_model_output`    | duas respostas seguidas que não são JSON   | estornado |
| 502    | `provider_error`          | nenhum provider da cascata respondeu       | estornado |

Formato do 402:

```json
{
  "error": "insufficient_credits",
  "required": 1,
  "available": 0,
  "plansUrl": "https://visantlabs.com/pricing"
}
```

O app deve mandar a pessoa pro `plansUrl`.

## Contabilização

Toda tentativa, em todo provider da cascata, grava um `usage_record` com
`operation: 'ai-json'` (`recordAiUsage`, `server/lib/ai/metered.ts`): sucesso, erro e
retentativa.
