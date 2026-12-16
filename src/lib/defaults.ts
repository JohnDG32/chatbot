import type { GenerationOptions } from "@/lib/chatHistory";

/**
 * Prompt interno por defecto (se envía como mensaje `system` a Ollama).
 * Hace que la IA responda en español y evite alucinar cuando falta contexto.
 */
export const DEFAULT_SYSTEM_PROMPT =
  "Responde siempre en español. Si no sabes algo o falta contexto, dilo claramente. No inventes datos, pasos ni citas. Sé claro y breve.";

/**
 * Parámetros de generación por defecto (estilo "preciso") cuando el
 * usuario no ha configurado ninguno en global/local del chat.
 */
export const DEFAULT_GENERATION_OPTIONS: GenerationOptions = {
  temperature: 0.3,
  topP: 0.9,
  repeatPenalty: 1.1,
};
