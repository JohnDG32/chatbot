export interface MessageMetrics {
  totalDurationMs?: number;
  loadDurationMs?: number;
  promptEvalCount?: number;
  promptEvalDurationMs?: number;
  evalCount?: number;
  evalDurationMs?: number;
}

export interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  timestamp: Date;
  thinking?: string;
  error?: string;
  errorSuggestion?: string;
  stopped?: boolean;
  metrics?: MessageMetrics;
}

export interface GenerationOptions {
  temperature?: number;
  topP?: number;
  topK?: number;
  numCtx?: number;
  seed?: number;
  repeatPenalty?: number;
}

export interface ConfigPreset {
  id: string;
  name: string;
  systemPrompt: string;
  generationOptions: GenerationOptions;
  builtIn?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  createdAt: Date;
  updatedAt: Date;
  isPinned: boolean;
  model?: string;
  systemPrompt?: string;
  generationOptions?: GenerationOptions;
}

const STORAGE_KEY = 'ollama_chat_sessions';

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function parseGenerationOptions(raw: unknown): GenerationOptions | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const options: GenerationOptions = {};

  const temperature = asFiniteNumber(r.temperature);
  const topP = asFiniteNumber(r.topP ?? r.top_p);
  const topK = asFiniteNumber(r.topK ?? r.top_k);
  const numCtx = asFiniteNumber(r.numCtx ?? r.num_ctx);
  const seed = asFiniteNumber(r.seed);
  const repeatPenalty = asFiniteNumber(r.repeatPenalty ?? r.repeat_penalty);

  if (temperature !== undefined) options.temperature = temperature;
  if (topP !== undefined) options.topP = topP;
  if (topK !== undefined) options.topK = topK;
  if (numCtx !== undefined) options.numCtx = Math.trunc(numCtx);
  if (seed !== undefined) options.seed = Math.trunc(seed);
  if (repeatPenalty !== undefined) options.repeatPenalty = repeatPenalty;

  return Object.keys(options).length > 0 ? options : undefined;
}

function parseMessageMetrics(raw: unknown): MessageMetrics | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const m: MessageMetrics = {};
  const map: Array<[keyof MessageMetrics, string[]]> = [
    ["totalDurationMs", ["totalDurationMs", "total_duration"]],
    ["loadDurationMs", ["loadDurationMs", "load_duration"]],
    ["promptEvalCount", ["promptEvalCount", "prompt_eval_count"]],
    ["promptEvalDurationMs", ["promptEvalDurationMs", "prompt_eval_duration"]],
    ["evalCount", ["evalCount", "eval_count"]],
    ["evalDurationMs", ["evalDurationMs", "eval_duration"]],
  ];
  for (const [key, keys] of map) {
    let val: unknown;
    for (const k of keys) { if (r[k] !== undefined) { val = r[k]; break; } }
    const n = asFiniteNumber(val);
    if (n !== undefined) m[key] = n;
  }
  return Object.keys(m).length > 0 ? m : undefined;
}

function parseMessage(raw: unknown): Message | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const role = record.role === "user" || record.role === "assistant" ? record.role : null;
  if (!role) return null;

  const metrics = parseMessageMetrics(record.metrics);
  return {
    id: typeof record.id === "string" ? record.id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    content: typeof record.content === "string" ? record.content : "",
    role,
    timestamp: toDate(record.timestamp),
    ...(typeof record.thinking === "string" ? { thinking: record.thinking } : {}),
    ...(typeof record.error === "string" ? { error: record.error } : {}),
    ...(typeof record.errorSuggestion === "string" ? { errorSuggestion: record.errorSuggestion } : {}),
    ...(typeof record.stopped === "boolean" ? { stopped: record.stopped } : {}),
    ...(metrics ? { metrics } : {}),
  };
}

function parseSession(raw: unknown): ChatSession | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const rawMessages = Array.isArray(record.messages) ? record.messages : [];
  const messages = rawMessages
    .map(parseMessage)
    .filter((m): m is Message => m !== null);

  const generationOptions = parseGenerationOptions(record.generationOptions ?? record.options);

  return {
    id: typeof record.id === "string" ? record.id : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    title: typeof record.title === "string" && record.title.trim() ? record.title : "Nuevo chat",
    messages,
    createdAt: toDate(record.createdAt),
    updatedAt: toDate(record.updatedAt),
    isPinned: typeof record.isPinned === "boolean" ? record.isPinned : false,
    ...(typeof record.model === "string" && record.model.trim() ? { model: record.model } : {}),
    ...(typeof record.systemPrompt === "string" && record.systemPrompt.trim() ? { systemPrompt: record.systemPrompt } : {}),
    ...(generationOptions ? { generationOptions } : {}),
  };
}

export function getAllSessions(): ChatSession[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];

    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map(parseSession)
      .filter((s): s is ChatSession => s !== null);
  } catch (error) {
    console.error('Error al cargar las sesiones de chat:', error);
    return [];
  }
}

export function getSession(sessionId: string): ChatSession | null {
  const sessions = getAllSessions();
  return sessions.find(s => s.id === sessionId) || null;
}

export function saveSession(session: ChatSession): void {
  try {
    const sessions = getAllSessions();
    const existingIndex = sessions.findIndex(s => s.id === session.id);

    if (existingIndex >= 0) {
      sessions[existingIndex] = session;
    } else {
      sessions.push(session);
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (error) {
    console.error('Error saving chat session:', error);
  }
}

export function deleteSession(sessionId: string): void {
  try {
    const sessions = getAllSessions();
    const filtered = sessions.filter(s => s.id !== sessionId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  } catch (error) {
    console.error('Error deleting chat session:', error);
  }
}

export function updateSessionTitle(sessionId: string, newTitle: string): void {
  try {
    const sessions = getAllSessions();
    const session = sessions.find(s => s.id === sessionId);

    if (session) {
      session.title = newTitle;
      session.updatedAt = new Date();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    }
  } catch (error) {
    console.error('Error updating session title:', error);
  }
}

export function togglePinSession(sessionId: string): void {
  try {
    const sessions = getAllSessions();
    const session = sessions.find(s => s.id === sessionId);

    if (session) {
      session.isPinned = !session.isPinned;
      session.updatedAt = new Date();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
    }
  } catch (error) {
    console.error('Error toggling pin status:', error);
  }
}

export function clearAllSessions(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.error('Error clearing all sessions:', error);
  }
}

export function createNewSession(
  model?: string,
  options?: { systemPrompt?: string; generationOptions?: GenerationOptions }
): ChatSession {
  // Generate a unique ID using timestamp + random string to avoid collisions
  const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

  const newSession: ChatSession = {
    id: uniqueId,
    title: 'Nuevo chat',
    messages: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    isPinned: false,
    ...(model ? { model } : {}),
    ...(options?.systemPrompt?.trim() ? { systemPrompt: options.systemPrompt.trim() } : {}),
    ...(options?.generationOptions ? { generationOptions: options.generationOptions } : {}),
  };

  // Save the new session immediately to localStorage
  saveSession(newSession);

  return newSession;
}

export function generateSessionTitle(messages: Message[]): string {
  if (messages.length === 0) return 'Nuevo chat';

  const firstUserMessage = messages.find(m => m.role === 'user');
  if (!firstUserMessage) return 'Nuevo chat';

  const title = firstUserMessage.content.slice(0, 50);
  return title.length < firstUserMessage.content.length ? `${title}...` : title;
}

export interface ChatExportPayload {
  format: "simple-ollama-chat.sessions";
  version: 1;
  exportedAt: string;
  sessions: ChatSession[];
}

export function exportSessionsAsJson(sessions: ChatSession[]): string {
  const payload: ChatExportPayload = {
    format: "simple-ollama-chat.sessions",
    version: 1,
    exportedAt: new Date().toISOString(),
    sessions,
  };
  return JSON.stringify(payload, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function importSessionsFromJson(raw: string): ChatSession[] {
  const parsed: unknown = JSON.parse(raw);
  const candidateSessions: unknown[] = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.sessions)
      ? parsed.sessions
      : [];

  if (candidateSessions.length === 0) {
    throw new Error("No se encontraron sesiones de chat en el archivo seleccionado.");
  }

  const imported = candidateSessions
    .map(parseSession)
    .filter((s): s is ChatSession => s !== null);

  if (imported.length === 0) {
    throw new Error("El archivo no contiene sesiones de chat válidas.");
  }

  return imported;
}

export function mergeImportedSessions(
  existing: ChatSession[],
  imported: ChatSession[]
): { merged: ChatSession[]; added: number; replaced: number } {
  const byId = new Map(existing.map((s) => [s.id, s]));
  let added = 0;
  let replaced = 0;

  for (const session of imported) {
    const current = byId.get(session.id);
    if (!current) {
      byId.set(session.id, session);
      added++;
      continue;
    }

    const currentTime = current.updatedAt.getTime();
    const incomingTime = session.updatedAt.getTime();
    if (incomingTime >= currentTime) {
      byId.set(session.id, session);
      replaced++;
    }
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
  );
  return { merged, added, replaced };
}

export function saveAllSessions(sessions: ChatSession[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (error) {
    console.error("Error al guardar las sesiones de chat:", error);
    throw error;
  }
}

function formatTimestamp(date: Date): string {
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
}

export function exportSessionAsMarkdown(session: ChatSession): string {
  const lines: string[] = [];
  lines.push(`# ${session.title || "Chat"}`);
  lines.push("");
  lines.push(`- Exported: ${formatTimestamp(new Date())}`);
  lines.push(`- Created: ${formatTimestamp(session.createdAt)}`);
  lines.push(`- Updated: ${formatTimestamp(session.updatedAt)}`);
  if (session.model) lines.push(`- Model: ${session.model}`);
  if (session.systemPrompt?.trim()) {
    lines.push("");
    lines.push("### System Prompt");
    lines.push("");
    lines.push(session.systemPrompt);
  }
  if (session.generationOptions && Object.keys(session.generationOptions).length > 0) {
    lines.push("");
    lines.push("### Generation Options");
    lines.push("");
    lines.push("```json");
    lines.push(JSON.stringify(session.generationOptions, null, 2));
    lines.push("```");
  }
  lines.push("");

  for (const message of session.messages) {
    const roleLabel = message.role === "user" ? "User" : "Assistant";
    lines.push(`## ${roleLabel}`);
    lines.push("");
    lines.push(`_${formatTimestamp(message.timestamp)}_`);
    lines.push("");
    if (message.thinking?.trim()) {
      lines.push("<details>");
      lines.push("<summary>Thinking</summary>");
      lines.push("");
      lines.push(message.thinking);
      lines.push("");
      lines.push("</details>");
      lines.push("");
    }
    lines.push(message.content || "");
    if (message.error?.trim()) {
      lines.push("");
      lines.push(`> Error: ${message.error}`);
    }
    if (message.stopped) {
      lines.push("");
      lines.push("> _Generación detenida._");
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}