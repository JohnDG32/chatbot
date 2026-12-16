export class HttpRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "HttpRequestError";
    this.status = status;
  }
}

export function isNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof Error && /Failed to fetch|NetworkError|Load failed/i.test(error.message))
  );
}

/**
 * Traduce un error técnico a un mensaje comprensible en español.
 */
export function describeRequestError(error: unknown): string {
  if (error instanceof HttpRequestError) {
    if (error.status === 403) {
      return "Ollama rechazó la solicitud (posible Origin/CORS/OLLAMA_ORIGINS).";
    }
    if (error.status === 502 || error.status === 503 || error.status === 504) {
      return "No se pudo conectar con Ollama (proxy o servidor caído).";
    }
    return error.message;
  }
  if (isNetworkError(error)) {
    return "No hay conexión con el servidor configurado.";
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return "Error inesperado.";
}

/**
 * Sugerencia accionable para el error indicado, o cadena vacía si no hay.
 */
export function getErrorSuggestion(error: unknown): string {
  if (error instanceof HttpRequestError) {
    if (error.status === 403) {
      return "Revisa la URL del servidor Ollama y la configuración de CORS/OLLAMA_ORIGINS en Ollama.";
    }
    if (error.status === 502 || error.status === 503 || error.status === 504) {
      return "Verifica que Ollama esté en ejecución y que el proxy /api apunte a él (por ejemplo, http://localhost:11434).";
    }
  }
  if (isNetworkError(error)) {
    return "Comprueba que el navegador tenga acceso a la URL del servidor (http://IP:8080 en LAN).";
  }
  return "";
}

/**
 * Convierte una respuesta HTTP de error en HttpRequestError conservando el
 * detalle del cuerpo (si lo hay).
 */
export async function createHttpRequestError(response: Response): Promise<HttpRequestError> {
  const detail = `HTTP error! status: ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
  try {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await response.json();
      if (typeof data?.error === "string" && data.error.trim()) {
        return new HttpRequestError(data.error, response.status);
      }
      if (typeof data?.message === "string" && data.message.trim()) {
        return new HttpRequestError(data.message, response.status);
      }
    } else {
      const text = (await response.text()).trim();
      if (text) return new HttpRequestError(text.slice(0, 300), response.status);
    }
  } catch {
    // ignore parse errors and use fallback detail
  }
  return new HttpRequestError(detail, response.status);
}
