// Server settings, read from .env at use time. See README "Environment variables".
export const ENV = {
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  get geminiApiKey() { return process.env.GEMINI_API_KEY ?? ""; },
};

/** Google's OpenAI-compatible Gemini endpoint (chat/completions, models). */
export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
