import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { ChatMessage } from "./ChatMessage";
import { ChatInput } from "./ChatInput";
import { SettingsPanel } from "./SettingsPanel";
import { ChatHistoryNav } from "./ChatHistoryNav";
import { Columns2, ArrowDown, Copy } from "lucide-react";

const ComparePanel = lazy(() => import("./ComparePanel").then((m) => ({ default: m.ComparePanel })));
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { DEFAULT_SYSTEM_PROMPT } from "@/lib/defaults";
import { useChatState } from "@/hooks/useChatState";
import { useSettings } from "@/hooks/useSettings";
import { useToast } from "@/hooks/use-toast";
import type { ChatSession, GenerationOptions } from "@/lib/chatHistory";
import {
  getAllSessions,
  createNewSession,
  deleteSession,
  updateSessionTitle,
  togglePinSession,
  clearAllSessions,
  exportSessionsAsJson,
  exportSessionAsMarkdown,
  importSessionsFromJson,
  mergeImportedSessions,
  saveAllSessions,
  saveSession,
} from "@/lib/chatHistory";
import { createHttpRequestError, describeRequestError, getErrorSuggestion } from "@/lib/errors";

interface OllamaModel {
  name: string;
  model: string;
  size: number;
  digest: string;
}

function getDefaultOllamaUrl(): string {
  if (typeof window !== "undefined") {
    const origin = window.location?.origin;
    if (origin && origin !== "null") {
      // In dev/prod served by Vite/Nginx, same origin lets the /api proxy work for other LAN devices.
      return origin.replace(/\/+$/, "");
    }
  }
  return "http://localhost:11434";
}

const DEFAULT_OLLAMA_URL = getDefaultOllamaUrl();

function normalizeOllamaUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return cleaned || "chat";
}

export function ChatInterface() {
  const [selectedModel, setSelectedModel] = useState(() => {
    try {
      return localStorage.getItem("selectedModel") || "";
    } catch {
      return "";
    }
  });
  const [ollamaUrl, setOllamaUrl] = useState(() => {
    try {
      const saved = localStorage.getItem("ollamaUrl");
      return saved ? normalizeOllamaUrl(saved) || DEFAULT_OLLAMA_URL : DEFAULT_OLLAMA_URL;
    } catch {
      return DEFAULT_OLLAMA_URL;
    }
  });
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState<string | null>(null);
  const [modelFetchErrorSuggestion, setModelFetchErrorSuggestion] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<"checking" | "connected" | "disconnected">("checking");
  const [connectionLatencyMs, setConnectionLatencyMs] = useState<number | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSession, setCurrentSession] = useState<ChatSession | null>(
    null
  );
  const [compareMode, setCompareMode] = useState(false);
  const [compareModelA, setCompareModelA] = useState("");
  const [compareModelB, setCompareModelB] = useState("");
  const [showScrollDownButton, setShowScrollDownButton] = useState(false);
  const { toast } = useToast();
  const modelsRequestIdRef = useRef(0);

  const {
    thinkingMode,
    setThinkingMode,
    streamingMode,
    setStreamingMode,
    globalSystemPrompt,
    setGlobalSystemPrompt,
    globalGenerationOptions,
    setGlobalGenerationOptions,
    configPresets,
    setConfigPresets,
  } = useSettings();

  // Load sessions on mount
  useEffect(() => {
    const loadedSessions = getAllSessions();
    setSessions(loadedSessions);

    // Create or select a session
    if (loadedSessions.length > 0) {
      setCurrentSession(loadedSessions[0]);
    } else {
      const newSession = createNewSession();
      setCurrentSession(newSession);
      setSessions([newSession]);
    }
  }, []);

  const handleSessionUpdate = (updatedSession: ChatSession) => {
    // Defensive guard: ignore late updates from a previously active session.
    setCurrentSession((prev) => {
      if (prev?.id !== updatedSession.id) return prev;
      return updatedSession;
    });
    setSessions((prev) => {
      if (!prev.some((s) => s.id === updatedSession.id)) return prev;
      return prev.map((s) => (s.id === updatedSession.id ? updatedSession : s));
    });
  };

  const effectiveSystemPrompt = (currentSession?.systemPrompt?.trim()
    ? currentSession.systemPrompt
    : globalSystemPrompt
  ).trim();

  const effectiveGenerationOptions: GenerationOptions = {
    ...globalGenerationOptions,
    ...(currentSession?.generationOptions || {}),
  };

  const {
    messages,
    isLoading,
    messagesEndRef,
    messagesContainerRef,
    handleMessagesScroll,
    scrollToBottom,
    stopGeneration,
    sendMessage,
    regenerateLastResponse,
    editMessageAndResend,
  } = useChatState({
    ollamaUrl,
    selectedModel,
    thinkingMode,
    streamingMode,
    systemPrompt: effectiveSystemPrompt,
    generationOptions: effectiveGenerationOptions,
    currentSession,
    onSessionUpdate: handleSessionUpdate,
  });

  const fetchModels = useCallback(async (urlToFetch: string) => {
    const normalizedUrl = normalizeOllamaUrl(urlToFetch);
    if (!normalizedUrl) {
      setModelFetchError("La URL del servidor Ollama es obligatoria.");
      setModelFetchErrorSuggestion(null);
      setModels([]);
      setConnectionStatus("disconnected");
      setConnectionLatencyMs(null);
      return false;
    }
    if (!isValidHttpUrl(normalizedUrl)) {
      setModelFetchError("Introduce una URL válida (http/https), por ejemplo: http://localhost:11434.");
      setModelFetchErrorSuggestion(null);
      setModels([]);
      setConnectionStatus("disconnected");
      setConnectionLatencyMs(null);
      return false;
    }

    const requestId = ++modelsRequestIdRef.current;
    setIsLoadingModels(true);
    setModelFetchError(null);
    setModelFetchErrorSuggestion(null);
    setConnectionStatus("checking");
    const startedAt = performance.now();
    try {
      const response = await fetch(`${normalizedUrl}/api/tags`);
      const latency = Math.round(performance.now() - startedAt);
      if (!response.ok) {
        throw await createHttpRequestError(response);
      }
      const data = await response.json();
      const fetchedModels = Array.isArray(data.models) ? data.models : [];
      if (requestId !== modelsRequestIdRef.current) return false;

      setModels(fetchedModels);
      setModelFetchError(null);
      setModelFetchErrorSuggestion(null);
      setConnectionStatus("connected");
      setConnectionLatencyMs(latency);
      setLastCheckedAt(new Date());

      // Save successful URL to localStorage (normalized)
      localStorage.setItem("ollamaUrl", normalizedUrl);
      setOllamaUrl((prev) => (prev === normalizedUrl ? prev : normalizedUrl));
      return true;
    } catch (error) {
      if (requestId !== modelsRequestIdRef.current) return false;
      console.error("Error al obtener modelos:", error);
      setModels([]);
      const described = describeRequestError(error);
      const suggestion = getErrorSuggestion(error);
      setModelFetchError(described);
      setModelFetchErrorSuggestion(suggestion || null);
      setConnectionStatus("disconnected");
      setConnectionLatencyMs(null);
      setLastCheckedAt(new Date());
      toast({
        title: "Error de conexión",
        description: suggestion ? `${described} · ${suggestion}` : described,
        variant: "destructive",
      });
      return false;
    } finally {
      if (requestId === modelsRequestIdRef.current) {
        setIsLoadingModels(false);
      }
    }
  }, [toast]);

  // Carga inicial solamente. Las siguientes cargas ocurren por acción explícita del usuario (actualizar/Enter/restablecer)
  // para evitar consultar en cada pulsación.
  useEffect(() => {
    void fetchModels(ollamaUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mantener la selección válida sin sobrescribir innecesariamente una preferencia guardada.
  useEffect(() => {
    const modelNames = new Set(models.map((m) => m.name));

    // Si una sesión tiene modelo y el usuario no eligió uno manualmente, preferirlo.
    if (!selectedModel) {
      const sessionModel = currentSession?.model?.trim();
      if (sessionModel && modelNames.has(sessionModel)) {
        setSelectedModel(sessionModel);
        return;
      }
      if (models.length > 0) {
        const firstModel = models[0].name;
        setSelectedModel(firstModel);
        try {
          localStorage.setItem("selectedModel", firstModel);
        } catch {
          // ignore storage errors
        }
      }
      return;
    }

    // Si el modelo seleccionado no está disponible, mantenerlo (preferencia del usuario) pero avisar en la UI.
    if (models.length > 0 && !modelNames.has(selectedModel)) {
      setModelFetchError((prev) => prev ?? `El modelo "${selectedModel}" no está disponible en este servidor.`);
    }
  }, [models, selectedModel, currentSession?.id, currentSession?.model]);

  // Modelos por defecto para comparar cuando hay modelos disponibles.
  useEffect(() => {
    if (models.length === 0) return;
    const names = models.map((m) => m.name);
    setCompareModelA((prev) => (prev && names.includes(prev) ? prev : (selectedModel && names.includes(selectedModel) ? selectedModel : names[0])));
    setCompareModelB((prev) => {
      if (prev && names.includes(prev)) return prev;
      const alt = names.find((n) => n !== (selectedModel || names[0]));
      return alt || names[0];
    });
  }, [models, selectedModel]);

  const handleNewChat = useCallback(() => {
    const newSession = createNewSession(selectedModel || undefined);
    setSessions((prev) => [newSession, ...prev]);
    setCurrentSession(newSession);
  }, [selectedModel]);

  const handleSelectSession = (sessionId: string) => {
    // Recargar desde almacenamiento para obtener la versión más actualizada
    const allSessions = getAllSessions();
    const session = allSessions.find((s) => s.id === sessionId);
    if (session) {
      setCurrentSession(session);
      setSessions(allSessions); // Actualizar estado local

      // Restaurar el modelo de la sesión si existe y está disponible.
      if (session.model && session.model !== selectedModel) {
        const modelExists = models.some((m) => m.name === session.model);
        if (modelExists) {
          setSelectedModel(session.model);
          try {
            localStorage.setItem("selectedModel", session.model);
          } catch {
            // ignore storage errors
          }
        }
      }
    }
  };

  const handleRenameSession = (sessionId: string, newTitle: string) => {
    updateSessionTitle(sessionId, newTitle);
    const updatedSessions = getAllSessions();
    setSessions(updatedSessions);
    if (currentSession?.id === sessionId) {
      const updated = updatedSessions.find((s) => s.id === sessionId);
      if (updated) setCurrentSession(updated);
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    deleteSession(sessionId);
    const updatedSessions = getAllSessions();
    setSessions(updatedSessions);

    if (currentSession?.id === sessionId) {
      if (updatedSessions.length > 0) {
        setCurrentSession(updatedSessions[0]);
      } else {
        const newSession = createNewSession(selectedModel || undefined);
        setSessions([newSession]);
        setCurrentSession(newSession);
      }
    }
  };

  const handleTogglePin = (sessionId: string) => {
    togglePinSession(sessionId);
    const updatedSessions = getAllSessions();
    setSessions(updatedSessions);
    if (currentSession?.id === sessionId) {
      const updated = updatedSessions.find((s) => s.id === sessionId);
      if (updated) setCurrentSession(updated);
    }
  };

  const handleModelChange = (model: string) => {
    // No guardar selecciones de modelo vacías
    if (!model || model.trim() === "") {
      return;
    }

    setSelectedModel(model);
    try {
      localStorage.setItem("selectedModel", model);
    } catch {
      // ignore storage errors
    }
  };


  const handleApplyPresetToGlobal = (preset: { name: string; systemPrompt: string; generationOptions: GenerationOptions }) => {
    setGlobalSystemPrompt(preset.systemPrompt);
    setGlobalGenerationOptions(preset.generationOptions || {});
    toast({ title: "Preset aplicado (global)", description: `Se aplicó "${preset.name}" a la configuración global.` });
  };

  const handleApplyPresetToChat = (preset: { name: string; systemPrompt: string; generationOptions: GenerationOptions }) => {
    if (!currentSession) return;
    const updated: ChatSession = {
      ...currentSession,
      systemPrompt: preset.systemPrompt || "",
      generationOptions: preset.generationOptions || {},
      updatedAt: new Date(),
    };
    saveSession(updated);
    handleSessionUpdate(updated);
    toast({ title: "Preset aplicado (chat)", description: `Se aplicó "${preset.name}" a este chat.` });
  };

  const handleSavePreset = (name: string, source: "global" | "chat") => {
    const preset = {
      id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      systemPrompt: source === "global" ? globalSystemPrompt : (currentSession?.systemPrompt ?? ""),
      generationOptions: source === "global" ? globalGenerationOptions : (currentSession?.generationOptions ?? {}),
    };
    setConfigPresets((prev) => [...prev, preset]);
    toast({ title: "Preset guardado", description: `Se guardó "${name}".` });
  };

  const handleDeletePreset = (presetId: string) => {
    const preset = configPresets.find((p) => p.id === presetId);
    if (!preset || preset.builtIn) return;
    setConfigPresets((prev) => prev.filter((p) => p.id !== presetId));
    toast({ title: "Preset eliminado", description: `Se eliminó "${preset.name}".` });
  };
  const handleResetOllamaUrl = () => {
    const nextUrl = DEFAULT_OLLAMA_URL;
    setOllamaUrl(nextUrl);
    try {
      localStorage.setItem("ollamaUrl", nextUrl);
    } catch {
      // ignore storage errors
    }
    toast({
      title: "URL del servidor restablecida",
      description: "La URL del servidor Ollama se restableció al valor por defecto.",
    });
    void fetchModels(nextUrl);
  };

  const updateCurrentSessionSettings = (patch: Partial<Pick<ChatSession, "systemPrompt" | "generationOptions">>) => {
    setCurrentSession((prev) => {
      if (!prev) return prev;
      const updated: ChatSession = {
        ...prev,
        ...patch,
        updatedAt: new Date(),
      };
      saveSession(updated);
      setSessions((list) => list.map((s) => (s.id === updated.id ? updated : s)));
      return updated;
    });
  };

  const handleSessionSystemPromptChange = (value: string) => {
    const trimmed = value.trim();
    updateCurrentSessionSettings({ systemPrompt: trimmed ? value : undefined });
  };

  const handleSessionGenerationOptionsChange = (options: GenerationOptions) => {
    const cleaned = Object.fromEntries(
      Object.entries(options).filter(([, v]) => v !== undefined && v !== null && !(typeof v === "number" && Number.isNaN(v)))
    ) as GenerationOptions;
    updateCurrentSessionSettings({ generationOptions: Object.keys(cleaned).length > 0 ? cleaned : undefined });
  };

  const handleClearSessionOverrides = () => {
    updateCurrentSessionSettings({ systemPrompt: undefined, generationOptions: undefined });
    toast({
      title: "Configuración local limpiada",
      description: "Este chat volverá a usar la configuración global."
    });
  };

  const handleExportJson = () => {
    const allSessions = getAllSessions();
    if (allSessions.length === 0) {
      toast({ title: "No hay chats para exportar", description: "Crea un chat primero y luego exporta." });
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    downloadTextFile(`simple-ollama-chat-${stamp}.json`, exportSessionsAsJson(allSessions), "application/json");
    toast({ title: "Chats exportados", description: `${allSessions.length} chat(s) exportado(s) como JSON.` });
  };

  const handleExportMarkdown = () => {
    if (!currentSession) {
      toast({ title: "No hay un chat activo", description: "Selecciona un chat para exportar." });
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const name = sanitizeFilename(currentSession.title || "chat");
    downloadTextFile(`${name}-${stamp}.md`, exportSessionAsMarkdown(currentSession), "text/markdown");
    toast({ title: "Chat exportado", description: "El chat actual se exportó como Markdown." });
  };

  const handleCopyChat = async () => {
    if (!currentSession || currentSession.messages.length === 0) {
      toast({
        title: "Nada que copiar",
        description: "Este chat no tiene mensajes todavía.",
        variant: "destructive",
      });
      return;
    }
    try {
      const md = exportSessionAsMarkdown(currentSession);
      await navigator.clipboard.writeText(md);
      toast({ title: "Chat copiado", description: "El chat se copió al portapapeles en formato Markdown." });
    } catch (error) {
      console.error("Error al copiar chat:", error);
      toast({
        title: "No se pudo copiar",
        description: "Tu navegador no permitió copiar al portapapeles.",
        variant: "destructive",
      });
    }
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const imported = importSessionsFromJson(text);
      const existing = getAllSessions();
      const { merged, added, replaced } = mergeImportedSessions(existing, imported);
      saveAllSessions(merged);
      setSessions(merged);

      // Mantener la sesión actual si todavía existe; de lo contrario seleccionar la más reciente
      const currentId = currentSession?.id;
      const nextCurrent = (currentId && merged.find((s) => s.id === currentId)) || merged[0] || null;
      if (nextCurrent) {
        setCurrentSession(nextCurrent);
      } else {
        const fresh = createNewSession(selectedModel || undefined);
        setSessions([fresh]);
        setCurrentSession(fresh);
      }

      toast({
        title: "Chats importados",
        description: `${imported.length} sesión(es) procesada(s) (${added} agregada(s), ${replaced} actualizada(s)).`,
      });
    } catch (error) {
      console.error("Error al importar:", error);
      toast({
        title: "Error al importar",
        description: error instanceof Error ? error.message : "No se pudo importar el archivo seleccionado.",
        variant: "destructive",
      });
    }
  };

  const connectionLabel =
    connectionStatus === "connected"
      ? `Conectado${connectionLatencyMs !== null ? ` (${connectionLatencyMs} ms)` : ""}`
      : connectionStatus === "checking"
        ? "Comprobando conexión..."
        : "Desconectado";

  const connectionDotClass =
    connectionStatus === "connected"
      ? "bg-green-500"
      : connectionStatus === "checking"
        ? "bg-yellow-500 animate-pulse"
        : "bg-red-500";

  const hasSessionOverrides = !!(
    currentSession?.systemPrompt?.trim() ||
    (currentSession?.generationOptions && Object.keys(currentSession.generationOptions).length > 0)
  );

  // Atajo de teclado: Ctrl+N / Cmd+N para nuevo chat.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNewChat]);

  return (
    <div className="flex h-screen bg-gradient-bg">
      <ChatHistoryNav
        sessions={sessions}
        currentSessionId={currentSession?.id || null}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onRenameSession={handleRenameSession}
        onDeleteSession={handleDeleteSession}
        onTogglePin={handleTogglePin}
      />
      <div className="flex flex-col flex-1">
        {/* Encabezado */}
        <div className="border-b border-border/50 bg-card/30 backdrop-blur-sm">
          <div className="flex items-center justify-between pl-8 pr-4 pt-4 pb-4 gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2 min-w-0" title={lastCheckedAt ? `${connectionLabel}. Última comprobación: ${lastCheckedAt.toLocaleTimeString()}` : connectionLabel}>
                <span className={cn("inline-block w-2.5 h-2.5 rounded-full flex-shrink-0", connectionDotClass)} />
                <span className="text-xs text-muted-foreground truncate">{connectionLabel}</span>
              </div>
              <div className="text-[11px] text-muted-foreground truncate max-w-md" title={`URL activa: ${ollamaUrl}`}>
                URL activa: {ollamaUrl}
              </div>
              <div className="text-[11px] text-muted-foreground truncate max-w-md" title={`Configuración efectiva: ${hasSessionOverrides ? "global + local" : "global"}`}>
                Configuración efectiva: {hasSessionOverrides ? "global + local" : "global"} · Guardado en este navegador
              </div>
              {modelFetchError && (
                <p className="text-xs text-destructive max-w-md truncate" title={modelFetchError}>
                  {modelFetchError}
                </p>
              )}
              {modelFetchErrorSuggestion && (
                <p className="text-[11px] text-muted-foreground max-w-md">{modelFetchErrorSuggestion}</p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="ollama-url"
                    className="text-sm text-muted-foreground"
                  >
                    URL del servidor Ollama:
                  </Label>
                  <Input
                    id="ollama-url"
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    onBlur={() => {
                      const normalized = normalizeOllamaUrl(ollamaUrl);
                      if (normalized && normalized !== ollamaUrl) {
                        setOllamaUrl(normalized);
                      }
                      setUrlError(
                        ollamaUrl.trim() !== "" && !isValidHttpUrl(ollamaUrl)
                          ? "La URL debe ser válida (http:// o https://)."
                          : null
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void fetchModels(ollamaUrl);
                      }
                    }}
                    className={cn(
                      "w-48 bg-input/50 border-border/50",
                      "focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
                    )}
                    placeholder="http://localhost:11434"
                  />
                </div>
                {urlError && <p className="text-[11px] text-destructive">{urlError}</p>}
              </div>

              <Button
                variant="outline"
                size="icon"
                onClick={() => void fetchModels(ollamaUrl)}
                disabled={isLoadingModels}
                className={cn(
                  "border-border/50 hover:bg-transparent hover:border-primary hover:text-primary transition-colors",
                  isLoadingModels && "animate-spin"
                )}
                aria-label="Actualizar modelos y conexión"
                title="Actualizar modelos y conexión"
              >
                <RefreshCw className="w-4 h-4" />
              </Button>

              <Button
                variant={compareMode ? "secondary" : "outline"}
                size="sm"
                onClick={() => setCompareMode((v) => !v)}
                className={cn("border-border/50", !compareMode && "hover:bg-transparent hover:border-primary hover:text-primary")}
                title="Comparar dos modelos lado a lado"
              >
                <Columns2 className="w-4 h-4 mr-2" />
                {compareMode ? "Comparando" : "Comparar"}
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleCopyChat()}
                disabled={!currentSession || currentSession.messages.length === 0}
                className="hover:bg-transparent hover:border-primary hover:text-primary"
                title="Copiar chat (Markdown)"
              >
                <Copy className="w-4 h-4 mr-2" />
                Copiar chat
              </Button>

              <SettingsPanel
                streamingMode={streamingMode}
                onStreamingModeChange={setStreamingMode}
                onResetOllamaUrl={handleResetOllamaUrl}
                onExportJson={handleExportJson}
                onExportMarkdown={handleExportMarkdown}
                onImportJson={handleImportJson}
                canExportMarkdown={!!currentSession && currentSession.messages.length > 0}
                globalSystemPrompt={globalSystemPrompt}
                onGlobalSystemPromptChange={setGlobalSystemPrompt}
                globalGenerationOptions={globalGenerationOptions}
                onGlobalGenerationOptionsChange={setGlobalGenerationOptions}
                sessionSystemPrompt={currentSession?.systemPrompt ?? ""}
                onSessionSystemPromptChange={handleSessionSystemPromptChange}
                sessionGenerationOptions={currentSession?.generationOptions ?? {}}
                onSessionGenerationOptionsChange={handleSessionGenerationOptionsChange}
                onClearSessionOverrides={handleClearSessionOverrides}
                hasSessionOverrides={!!(currentSession?.systemPrompt?.trim() || (currentSession?.generationOptions && Object.keys(currentSession.generationOptions).length > 0))}
                configPresets={configPresets}
                onApplyPresetToGlobal={handleApplyPresetToGlobal}
                onApplyPresetToChat={handleApplyPresetToChat}
                onSaveCurrentGlobalAsPreset={(name) => handleSavePreset(name, "global")}
                onSaveCurrentChatAsPreset={(name) => handleSavePreset(name, "chat")}
                onDeletePreset={handleDeletePreset}
                onResetRecommendedPrompt={() => setGlobalSystemPrompt(DEFAULT_SYSTEM_PROMPT)}
                onClearHistory={() => {
                  clearAllSessions();
                  const newSession = createNewSession(selectedModel || undefined);
                  setSessions([newSession]);
                  setCurrentSession(newSession);
                  toast({
                    title: "Historial borrado",
                    description: "Todo el historial de chats fue eliminado.",
                  });
                }}
              />
            </div>
          </div>
        </div>

        {compareMode ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">Cargando comparación...</div>}>
            <ComparePanel
              ollamaUrl={ollamaUrl}
              models={models}
              modelA={compareModelA}
              modelB={compareModelB}
              onModelAChange={setCompareModelA}
              onModelBChange={setCompareModelB}
              systemPrompt={effectiveSystemPrompt}
              options={(() => {
                const o = effectiveGenerationOptions;
                const out: Record<string, number> = {};
                if (typeof o.temperature === "number") out.temperature = o.temperature;
                if (typeof o.topP === "number") out.top_p = o.topP;
                if (typeof o.topK === "number") out.top_k = Math.trunc(o.topK);
                if (typeof o.numCtx === "number") out.num_ctx = Math.trunc(o.numCtx);
                if (typeof o.seed === "number") out.seed = Math.trunc(o.seed);
                if (typeof o.repeatPenalty === "number") out.repeat_penalty = o.repeatPenalty;
                return out;
              })()}
              onClose={() => setCompareMode(false)}
            />
          </Suspense>
        ) : (
        <>
        {/* Mensajes */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={messagesContainerRef}
          onScroll={(e) => {
            handleMessagesScroll();
            const el = e.currentTarget;
            setShowScrollDownButton(el.scrollHeight - el.scrollTop - el.clientHeight > 120);
          }}
          className="flex-1 overflow-y-auto"
        >
          {messages.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              {models.length === 0 && connectionStatus !== "checking" ? (
                <div className="text-center max-w-md mx-auto p-8">
                  <h2 className="text-2xl font-semibold text-foreground mb-4">
                    Sin modelos disponibles
                  </h2>
                  <p className="text-muted-foreground mb-6">
                    No se encontraron modelos en el servidor Ollama configurado.
                  </p>
                  <ol className="text-left space-y-2 text-muted-foreground">
                    <li>
                      1. Verifica la conexión (URL del servidor Ollama y estado).
                    </li>
                    <li>
                      2. Descarga al menos un modelo,{" "}
                      <code className="font-mono text-xs">
                        ollama pull <span className="text-foreground">llama3</span>
                      </code>
                      .
                    </li>
                    <li>
                      3. Haz clic en "Actualizar modelos y conexión" para
                      recargar.
                    </li>
                  </ol>
                  {modelFetchError && (
                    <p className="mt-3 text-sm text-destructive">
                      {modelFetchError}
                    </p>
                  )}
                </div>
              ) : (
                <div className="text-center max-w-md mx-auto p-8">
                  <h2 className="text-2xl font-semibold text-foreground mb-4">
                    Primeros pasos
                  </h2>
                  <ol className="text-left space-y-2 text-muted-foreground">
                    <li>
                      1. Revisa la conexión (URL del servidor Ollama y estado).
                    </li>
                    <li>2. Elige un modelo en el menú de arriba.</li>
                    <li>3. Escribe tu primer mensaje abajo.</li>
                  </ol>
                  {modelFetchError && (
                    <p className="mt-3 text-sm text-destructive">
                      {modelFetchError}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="max-w-4xl mx-auto">
              {messages.map((message, index) => {
                // Check if this is the last message and thinking is currently active
                const isLastMessage = index === messages.length - 1;
                const isThinkingActive =
                  isLastMessage &&
                  message.role === "assistant" &&
                  thinkingMode &&
                  isLoading;
                const isLastAssistant = message.role === "assistant" && isLastMessage;
                const isLastUser =
                  message.role === "user" &&
                  index === messages.map((m) => m.role).lastIndexOf("user");

                return (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    isThinkingActive={isThinkingActive}
                    canRegenerate={isLastAssistant && !isLoading}
                    canEdit={isLastUser && !isLoading}
                    modelName={selectedModel || undefined}
                    onRegenerate={() => void regenerateLastResponse()}
                    onEdit={(messageId, newContent) => void editMessageAndResend(messageId, newContent)}
                  />
                );
              })}
              {isLoading && (
                <div className="flex justify-start p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-gradient-ai flex items-center justify-center shadow-card">
                      <div className="w-4 h-4 rounded-full bg-accent animate-pulse" />
                    </div>
                    <div className="bg-gradient-ai text-ai-message-foreground rounded-lg px-4 py-3 shadow-card">
                      <div className="flex space-x-1">
                        <div className="w-2 h-2 bg-accent rounded-full animate-bounce" />
                        <div
                          className="w-2 h-2 bg-accent rounded-full animate-bounce"
                          style={{ animationDelay: "0.1s" }}
                        />
                        <div
                          className="w-2 h-2 bg-accent rounded-full animate-bounce"
                          style={{ animationDelay: "0.2s" }}
                        />
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">Generando respuesta...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
        {showScrollDownButton && (
          <div className="absolute bottom-2 right-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={scrollToBottom}
              className="shadow-card border-border/50"
            >
              <ArrowDown className="w-3.5 h-3.5 mr-1" />
              Bajar al final
            </Button>
          </div>
        )}
        </div>

        {/* Entrada */}
        <ChatInput
          onSendMessage={sendMessage}
          isLoading={isLoading}
          onStop={stopGeneration}
          disabled={!selectedModel}
          thinkingMode={thinkingMode}
          onThinkingModeChange={setThinkingMode}
          selectedModel={selectedModel}
          onModelChange={handleModelChange}
          models={models}
          isLoadingModels={isLoadingModels}
        />
        </>
        )}
      </div>
    </div>
  );
}