/**
 * AI error classes shared by browser and server. Kept out of geminiService so
 * importing an error class doesn't pull the Gemini SDK (and its key lookup)
 * into the public bundle. geminiService re-exports them — same identity.
 */
export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class ModelOverloadedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelOverloadedError';
  }
}

export class ModelResponseTextError extends Error {
  modelResponse: string;
  constructor(modelResponse: string) {
    super(`MODEL_RESPONSE_TEXT:${modelResponse}`);
    this.name = 'ModelResponseTextError';
    this.modelResponse = modelResponse;
  }
}
