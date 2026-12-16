import { useEffect, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import type { Message, ChatSession, GenerationOptions, MessageMetrics } from "@/lib/chatHistory";
import { DEFAULT_GENERATION_OPTIONS, DEFAULT_SYSTEM_PROMPT } from "@/lib/defaults";
import {
  saveSession,
  generateSessionTitle,
} from "@/lib/chatHistory";

interface UseChatStateProps {
  ollamaUrl: string;
  selectedModel: string;
  thinkingMode: boolean;
  streamingMode: boolean;
  systemPrompt?: string;
  generationOptions?: GenerationOptions;
  currentSession: ChatSession | null;
  onSessionUpdate: (session: ChatSession) => void;
}

function messagesSignature(messages: Message[]): string {
  return JSON.stringify(
    messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      thinking: m.thinking ?? "",
      error: m.error ?? "",
      stopped: m.stopped ?? false,
      // timestamp is serialized for stability; enough for change detection
      t: m.timestamp instanceof Date ? m.timestamp.toISOString() : String(m.timestamp),
    }))
  );
}

async function readErrorMessage(response: Response): Promise<string> {
  const fallback = `HTTP error! status: ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
  try {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await response.json();
      if (typeof data?.error === "string" && data.error.trim()) return data.error;
      if (typeof data?.message === "string" && data.message.trim()) return data.message;
    } else {
      const text = (await response.text()).trim();
      if (text) return text.slice(0, 300);
    }
  } catch {
    // ignore parse errors and use fallback
  }
  return fallback;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return "Unexpected error occurred.";
}

/**
 * Red de seguridad: si el llamador no especificó ningún prompt, se usa el
 * recomendado (español, menos alucinaciones). Si se pasó explícitamente
 * (incluso vacío), se respeta.
 */
function resolveSystemPrompt(prompt?: string): string {
  if (prompt === undefined) return DEFAULT_SYSTEM_PROMPT;
  return prompt.trim();
}

/**
 * Combina los parámetros de la configuración efectiva con los valores por
 * defecto (estilo "preciso") solo para los campos que no hayan sido
 * configurados explícitamente.
 */
function resolveGenerationOptions(options?: GenerationOptions): GenerationOptions {
  if (!options) return { ...DEFAULT_GENERATION_OPTIONS };
  return { ...DEFAULT_GENERATION_OPTIONS, ...options };
}

function buildOllamaOptions(options?: GenerationOptions): Record<string, number> | undefined {
  if (!options) return undefined;
  const out: Record<string, number> = {};
  if (typeof options.temperature === "number") out.temperature = options.temperature;
  if (typeof options.topP === "number") out.top_p = options.topP;
  if (typeof options.topK === "number") out.top_k = Math.trunc(options.topK);
  if (typeof options.numCtx === "number") out.num_ctx = Math.trunc(options.numCtx);
  if (typeof options.seed === "number") out.seed = Math.trunc(options.seed);
  if (typeof options.repeatPenalty === "number") out.repeat_penalty = options.repeatPenalty;
  return Object.keys(out).length > 0 ? out : undefined;
}

function nsToMs(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round((value / 1_000_000) * 10) / 10;
}

function parseOllamaMetrics(data: unknown): MessageMetrics | undefined {
  if (!data || typeof data !== "object") return undefined;
  const r = data as Record<string, unknown>;
  const metrics: MessageMetrics = {};
  const totalDurationMs = nsToMs(r.total_duration);
  const loadDurationMs = nsToMs(r.load_duration);
  const promptEvalDurationMs = nsToMs(r.prompt_eval_duration);
  const evalDurationMs = nsToMs(r.eval_duration);
  const promptEvalCount = typeof r.prompt_eval_count === "number" && Number.isFinite(r.prompt_eval_count) ? r.prompt_eval_count : undefined;
  const evalCount = typeof r.eval_count === "number" && Number.isFinite(r.eval_count) ? r.eval_count : undefined;
  if (totalDurationMs !== undefined) metrics.totalDurationMs = totalDurationMs;
  if (loadDurationMs !== undefined) metrics.loadDurationMs = loadDurationMs;
  if (promptEvalDurationMs !== undefined) metrics.promptEvalDurationMs = promptEvalDurationMs;
  if (evalDurationMs !== undefined) metrics.evalDurationMs = evalDurationMs;
  if (promptEvalCount !== undefined) metrics.promptEvalCount = promptEvalCount;
  if (evalCount !== undefined) metrics.evalCount = evalCount;
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

export function useChatState({
  ollamaUrl,
  selectedModel,
  thinkingMode,
  streamingMode,
  systemPrompt,
  generationOptions,
  currentSession,
  onSessionUpdate,
}: UseChatStateProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const currentSessionRef = useRef<ChatSession | null>(currentSession);
  const messagesRef = useRef<Message[]>(messages);
  const activeSessionIdRef = useRef<string | null>(null);
  const activeAssistantMessageIdRef = useRef<string | null>(null);
  const onSessionUpdateRef = useRef(onSessionUpdate);
  const systemPromptRef = useRef(systemPrompt);
  const generationOptionsRef = useRef(generationOptions);
  const lastPersistedSignatureRef = useRef<string>("session:none|messages:[]");
  const loadedSessionIdRef = useRef<string | null>(null);
  const { toast } = useToast();

  // Keep refs in sync during render so async handlers see the latest values.
  currentSessionRef.current = currentSession;
  messagesRef.current = messages;
  onSessionUpdateRef.current = onSessionUpdate;
  systemPromptRef.current = systemPrompt;
  generationOptionsRef.current = generationOptions;

  // Load messages when session changes
  useEffect(() => {
    // Abort any in-flight generation when switching sessions to avoid
    // streaming updates being written into the wrong chat.
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    activeSessionIdRef.current = null;
    activeAssistantMessageIdRef.current = null;
    setIsLoading(false);

    const nextMessages = currentSession?.messages ?? [];
    const nextSessionId = currentSession?.id ?? null;
    const nextModel = currentSession?.model ?? "";
    loadedSessionIdRef.current = nextSessionId;
    lastPersistedSignatureRef.current = `session:${nextSessionId ?? "none"}|model:${nextModel}|messages:${messagesSignature(nextMessages)}`;
    setMessages(nextMessages);
    shouldAutoScrollRef.current = true;
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
    });
    // Intentionally reload only when the session identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSession?.id]);

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 120;
  };

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Save session whenever messages/model actually change (but not on session load).
  useEffect(() => {
    const session = currentSessionRef.current;
    if (!session) return;
    if (loadedSessionIdRef.current !== session.id) return;

    const effectiveModel = selectedModel || session.model || "";
    const signature = `session:${session.id}|model:${effectiveModel}|messages:${messagesSignature(messages)}`;
    if (signature === lastPersistedSignatureRef.current) return;

    // Only persist non-empty chats (empty chats are created explicitly; clearChat persists explicitly).
    if (messages.length === 0) {
      // Keep signature in sync so a later real change can persist.
      lastPersistedSignatureRef.current = signature;
      return;
    }

    const updatedSession: ChatSession = {
      ...session,
      messages,
      updatedAt: new Date(),
      model: effectiveModel || undefined,
    };

    // Auto-generar título desde el primer mensaje si sigue siendo "Nuevo chat"
    if ((updatedSession.title === "Nuevo chat" || updatedSession.title === "New Chat") && messages.length > 0) {
      updatedSession.title = generateSessionTitle(messages);
    }

    // Avoid persisting stale updates from a previous session.
    if (currentSessionRef.current?.id !== session.id) return;

    saveSession(updatedSession);
    lastPersistedSignatureRef.current = signature;
    onSessionUpdateRef.current(updatedSession);
  }, [messages, selectedModel]);

  const clearChat = () => {
    const session = currentSessionRef.current;
    setMessages([]);
    if (session) {
      const updatedSession: ChatSession = {
        ...session,
        messages: [],
        updatedAt: new Date(),
        model: selectedModel || session.model,
      };
      saveSession(updatedSession);
      lastPersistedSignatureRef.current = `session:${session.id}|model:${updatedSession.model ?? ""}|messages:${messagesSignature([])}`;
      onSessionUpdateRef.current(updatedSession);
    }
  };

  const stopGeneration = () => {
    const assistantId = activeAssistantMessageIdRef.current;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      activeSessionIdRef.current = null;
      setIsLoading(false);

      if (assistantId) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId && msg.role === "assistant"
              ? { ...msg, stopped: true }
              : msg
          )
        );
      }
      activeAssistantMessageIdRef.current = null;
    }
  };

  const requestAssistantResponse = async (requestMessages: Message[]) => {
    const session = currentSessionRef.current;
    const sessionId = session?.id;

    if (!selectedModel) {
      toast({
        title: "No hay modelo seleccionado",
        description: "Selecciona un modelo antes de enviar un mensaje.",
        variant: "destructive",
      });
      return;
    }

    if (!sessionId) {
      toast({
        title: "No hay un chat activo",
        description: "Crea o selecciona un chat antes de enviar un mensaje.",
        variant: "destructive",
      });
      return;
    }

    // Prevent overlapping generations from interleaving in the same chat.
    if (abortControllerRef.current) {
      toast({
        title: "Generación en curso",
        description: "Detén la respuesta actual antes de enviar otro mensaje.",
      });
      return;
    }

    if (currentSessionRef.current?.id !== sessionId) return;
    shouldAutoScrollRef.current = true;
    setMessages(requestMessages);
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    activeSessionIdRef.current = sessionId;

    const isRequestActive = () =>
      activeSessionIdRef.current === sessionId &&
      currentSessionRef.current?.id === sessionId &&
      abortControllerRef.current === controller;

    let assistantMessageId: string | null = null;

    try {
      const effectiveSystemPrompt = resolveSystemPrompt(systemPromptRef.current);
      const apiMessages = [
        ...(effectiveSystemPrompt ? [{ role: "system" as const, content: effectiveSystemPrompt }] : []),
        ...requestMessages.map((msg) => ({
          role: msg.role,
          content: msg.content,
        })),
      ];
      const options = buildOllamaOptions(resolveGenerationOptions(generationOptionsRef.current));

      const response = await fetch(`${ollamaUrl}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: apiMessages,
          stream: streamingMode,
          think: thinkingMode,
          ...(options ? { options } : {}),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(await readErrorMessage(response));
      }

      if (streamingMode) {
        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("No se pudo obtener el lector de la respuesta");
        }

        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: "",
          role: "assistant",
          timestamp: new Date(),
          ...(thinkingMode && { thinking: "" }),
        };
        assistantMessageId = assistantMessage.id;
        activeAssistantMessageIdRef.current = assistantMessage.id;

        if (!isRequestActive()) return;
        setMessages((prev) => [...prev, assistantMessage]);

        let fullContent = "";
        let fullThinking = "";
        let buffer = "";
        let streamError: string | null = null;
        const decoder = new TextDecoder();

        let latestMetrics: MessageMetrics | undefined;

        const processLine = (line: string) => {
          if (!line.trim() || !isRequestActive() || !assistantMessageId) return;
          let data: unknown;
          try {
            data = JSON.parse(line);
          } catch {
            // Skip invalid JSON lines/chunks
            return;
          }

          if (!data || typeof data !== "object") return;
          const record = data as Record<string, unknown>;
          const messageRecord =
            record.message && typeof record.message === "object"
              ? (record.message as Record<string, unknown>)
              : null;

          if (typeof record.error === "string" && record.error.trim()) {
            streamError = record.error;
            return;
          }

          let hasUpdate = false;
          const contentChunk =
            (messageRecord && typeof messageRecord.content === "string" ? messageRecord.content : undefined) ??
            (typeof record.response === "string" ? record.response : undefined);
          if (contentChunk && contentChunk.length > 0) {
            fullContent += contentChunk;
            hasUpdate = true;
          }

          if (
            thinkingMode &&
            messageRecord &&
            typeof messageRecord.thinking === "string" &&
            messageRecord.thinking.length > 0
          ) {
            fullThinking += messageRecord.thinking;
            hasUpdate = true;
          }

          const maybeMetrics = parseOllamaMetrics(record);
          if (maybeMetrics) {
            latestMetrics = { ...(latestMetrics || {}), ...maybeMetrics };
            hasUpdate = true;
          }

          if (hasUpdate) {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId
                  ? {
                      ...msg,
                      content: fullContent,
                      ...(thinkingMode && { thinking: fullThinking }),
                      ...(latestMetrics ? { metrics: latestMetrics } : {}),
                    }
                  : msg
              )
            );
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!isRequestActive()) return;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            processLine(line);
            if (streamError) break;
          }
          if (streamError) break;
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
          processLine(buffer);
        }

        if (streamError) {
          throw new Error(streamError);
        }

        if (latestMetrics && isRequestActive() && assistantMessageId) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMessageId ? { ...msg, metrics: latestMetrics } : msg
            )
          );
        }
      } else {
        // Modo sin streaming: esperar la respuesta completa
        const responseData = await response.json();
        if (!isRequestActive()) return;

        if (typeof responseData?.error === "string" && responseData.error.trim()) {
          throw new Error(responseData.error);
        }

        const metrics = parseOllamaMetrics(responseData);
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: responseData.message?.content || responseData.response || "",
          role: "assistant",
          timestamp: new Date(),
          ...(thinkingMode &&
            typeof responseData.message?.thinking === "string" &&
            responseData.message.thinking && {
              thinking: responseData.message.thinking,
            }),
          ...(metrics ? { metrics } : {}),
        };

        setMessages((prev) => [...prev, assistantMessage]);
      }
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") {
        console.log("La solicitud fue cancelada");
      } else {
        console.error("Error al enviar el mensaje:", error);
        const message = getErrorMessage(error);
        if (isRequestActive()) {
          if (assistantMessageId) {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantMessageId && msg.role === "assistant"
                  ? { ...msg, error: message }
                  : msg
              )
            );
          }
          toast({
            title: "Error",
            description: message || "No se pudo enviar el mensaje. Revisa tu conexión con Ollama.",
            variant: "destructive",
          });
        }
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        activeSessionIdRef.current = null;
        activeAssistantMessageIdRef.current = null;
        setIsLoading(false);
      }
    }
  };

  const sendMessage = async (content: string) => {
    if (!content.trim()) return;
    const userMessage: Message = {
      id: Date.now().toString(),
      content,
      role: "user",
      timestamp: new Date(),
    };
    await requestAssistantResponse([...messagesRef.current, userMessage]);
  };

  const regenerateLastResponse = async () => {
    if (isLoading || abortControllerRef.current) return;
    const currentMessages = messagesRef.current;
    if (currentMessages.length === 0) return;

    let lastUserIndex = -1;
    for (let i = currentMessages.length - 1; i >= 0; i--) {
      if (currentMessages[i].role === "user") {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex < 0) return;

    // Keep history up to and including the last user message, then regenerate assistant reply.
    const baseMessages = currentMessages.slice(0, lastUserIndex + 1);
    await requestAssistantResponse(baseMessages);
  };

  const editMessageAndResend = async (messageId: string, newContent: string) => {
    const trimmed = newContent.trim();
    if (!trimmed || isLoading || abortControllerRef.current) return;
    const currentMessages = messagesRef.current;
    const index = currentMessages.findIndex((m) => m.id === messageId);
    if (index < 0) return;
    const target = currentMessages[index];
    if (target.role !== "user") return;

    const editedMessage: Message = {
      ...target,
      content: trimmed,
      timestamp: new Date(),
    };
    const baseMessages = [...currentMessages.slice(0, index), editedMessage];
    await requestAssistantResponse(baseMessages);
  };

  return {
    messages,
    isLoading,
    messagesEndRef,
    messagesContainerRef,
    handleMessagesScroll,
    clearChat,
    stopGeneration,
    sendMessage,
    regenerateLastResponse,
    editMessageAndResend,
  };
}