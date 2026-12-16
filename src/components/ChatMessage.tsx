import { cn } from "@/lib/utils";
import { Bot, User, Brain, Copy, Check } from "lucide-react";
import { Suspense, lazy, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const LazyCodeBlock = lazy(() => import("./CodeBlock"));

import type { MessageMetrics } from "@/lib/chatHistory";

interface ChatMessageProps {
  message: {
    id: string;
    content: string;
    role: "user" | "assistant";
    timestamp: Date;
    thinking?: string;
    error?: string;
    errorSuggestion?: string;
    stopped?: boolean;
    metrics?: MessageMetrics;
  };
  isThinkingActive?: boolean;
  canRegenerate?: boolean;
  canEdit?: boolean;
  modelName?: string;
  onRegenerate?: () => void;
  onEdit?: (messageId: string, newContent: string) => void;
}

function formatDuration(ms?: number): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms >= 10000 ? 1 : 2)} s`;
}

function formatMetricNumber(value?: number): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value).toLocaleString("es-ES");
}

function formatTokensPerSecond(metrics?: MessageMetrics): string | null {
  if (!metrics || typeof metrics.evalCount !== "number" || typeof metrics.evalDurationMs !== "number") return null;
  if (!Number.isFinite(metrics.evalCount) || !Number.isFinite(metrics.evalDurationMs) || metrics.evalDurationMs <= 0) return null;
  const tps = metrics.evalCount / (metrics.evalDurationMs / 1000);
  if (!Number.isFinite(tps) || tps <= 0) return null;
  return `${tps.toFixed(tps >= 10 ? 1 : 2)} tok/s`;
}

function extractText(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (node && typeof node === "object" && "props" in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    return extractText(props?.children);
  }
  return "";
}

function CodeBlock({ className, children }: { className?: string; children?: unknown }) {
  const languageMatch = /language-([\w-]+)/.exec(className || "");
  const language = languageMatch?.[1] || "text";
  const code = extractText(children).replace(/\n$/, "");
  return (
    <Suspense
      fallback={
        <div className="my-3 overflow-hidden rounded-md border border-border/50 bg-muted/40">
          <div className="flex items-center justify-between gap-2 border-b border-border/40 px-3 py-1.5">
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{language}</span>
            <span className="text-[11px] text-muted-foreground">Cargando...</span>
          </div>
          <pre className="overflow-x-auto p-3 text-xs leading-5"><code>{code}</code></pre>
        </div>
      }
    >
      <LazyCodeBlock className={className}>{children}</LazyCodeBlock>
    </Suspense>
  );
}

export function ChatMessage({
  message,
  isThinkingActive = false,
  canRegenerate = false,
  canEdit = false,
  modelName,
  onRegenerate,
  onEdit,
}: ChatMessageProps) {
  const isUser = message.role === "user";
  const [showThinking, setShowThinking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const hasThinking = message.thinking && message.thinking.length > 0;
  const canCopy = !isUser && message.content.trim().length > 0;

  useEffect(() => {
    if (!isEditing) setDraft(message.content);
  }, [message.content, isEditing]);

  // Auto-open when thinking is active, auto-collapse when done
  useEffect(() => {
    if (isThinkingActive && hasThinking) {
      setShowThinking(true);
    }
  }, [isThinkingActive, hasThinking]);

  // Separate effect to handle auto-collapse when thinking is complete
  useEffect(() => {
    if (!isThinkingActive && hasThinking && showThinking) {
      // Add a small delay before collapsing to let user see the final thinking
      const timer = setTimeout(() => setShowThinking(false), 1000);
      return () => clearTimeout(timer);
    }
  }, [isThinkingActive, hasThinking, showThinking]);

  const handleCopy = async () => {
    if (!canCopy) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Fallback for environments where clipboard API is unavailable
      const textarea = document.createElement("textarea");
      textarea.value = message.content;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div
      className={cn(
        "flex gap-3 p-4 animate-slide-up",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <div className="flex-shrink-0 w-9 h-9 rounded-full bg-gradient-ai flex items-center justify-center shadow-card">
          <Bot className="w-6 h-6 text-accent" />
        </div>
      )}

      <div
        className={cn(
          "max-w-[80%] space-y-2",
          isUser ? "ml-12" : "mr-12"
        )}
      >
        {/* Proceso de pensamiento */}
        {hasThinking && !isUser && (
          <Collapsible open={showThinking} onOpenChange={setShowThinking}>
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs text-muted-foreground transition-colors"
              >
                <Brain className="w-4 h-4" />
                {showThinking ? "Ocultar" : "Mostrar"} proceso de pensamiento
              </Button>
            </CollapsibleTrigger>

            <CollapsibleContent className="space-y-2">
              <div className={cn(
                "bg-muted/30 border border-border/30 rounded-lg px-3 py-2",
                isThinkingActive ? "thinking-shimmer" : ""
              )}>
                <div className="flex items-center gap-2 mb-2">
                  <Brain className={cn(
                    "w-3 h-3 text-muted-foreground",
                    isThinkingActive ? "animate-pulse" : ""
                  )} />
                  <span className="text-xs text-muted-foreground font-medium">
                    {isThinkingActive ? "Pensando..." : "Proceso de pensamiento"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                  {message.thinking}
                </p>
              </div>
            </CollapsibleContent>
          </Collapsible>
        )}

        {/* Mensaje principal */}
        <div
          className={cn(
            "rounded-lg px-4 py-3 shadow-card",
            isUser
              ? "bg-gradient-user text-user-message-foreground"
              : "bg-gradient-ai text-ai-message-foreground"
          )}
        >
          {isUser ? (
            isEditing ? (
              <div className="space-y-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="w-full min-h-[96px] rounded-md border border-primary/20 bg-background/20 px-3 py-2 text-sm text-foreground"
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      setDraft(message.content);
                      setIsEditing(false);
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      const trimmed = draft.trim();
                      if (!trimmed) return;
                      onEdit?.(message.id, trimmed);
                      setIsEditing(false);
                    }}
                    disabled={!draft.trim()}
                  >
                    Guardar y reenviar
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
            )
          ) : (
            <div className="prose prose-sm dark:prose-invert max-w-none prose-pre:bg-transparent prose-pre:p-0 prose-pre:m-0 prose-code:before:content-none prose-code:after:content-none">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  pre({ children }) {
                    return <>{children}</>;
                  },
                  code({ className, children, ...props }) {
                    const codeText = extractText(children);
                    const isBlock = /language-/.test(className || "") || codeText.includes("\n");
                    if (!isBlock) {
                      return (
                        <code className={cn("rounded bg-muted/50 px-1 py-0.5 text-[0.85em]", className)} {...props}>
                          {children}
                        </code>
                      );
                    }
                    return <CodeBlock className={className}>{children}</CodeBlock>;
                  },
                }}
              >
                {message.content || (message.error ? "_Sin contenido de respuesta._" : "")}
              </ReactMarkdown>
            </div>
          )}

          {!isUser && message.error && (
            <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {message.error}
              {message.errorSuggestion && (
                <div className="mt-1 text-[11px] text-muted-foreground">{message.errorSuggestion}</div>
              )}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="text-xs opacity-70 block">
                {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
              {!isUser && message.stopped && (
                <span className="text-[11px] opacity-70 italic">Detenido</span>
              )}
              {!isUser && message.error && (
                <span className="text-[11px] opacity-70 italic">Error</span>
              )}
              {!isUser && modelName && (
                <span className="text-[11px] text-muted-foreground/90 truncate" title={`Modelo: ${modelName}`}>
                  {modelName}
                </span>
              )}
              {!isUser && (formatDuration(message.metrics?.totalDurationMs) || formatMetricNumber(message.metrics?.evalCount) || formatTokensPerSecond(message.metrics)) && (
                <span className="text-[11px] text-muted-foreground/90 truncate" title="Métricas de generación">
                  {[
                    formatDuration(message.metrics?.totalDurationMs) ? `Tiempo ${formatDuration(message.metrics?.totalDurationMs)}` : null,
                    formatMetricNumber(message.metrics?.evalCount) ? `${formatMetricNumber(message.metrics?.evalCount)} tokens` : null,
                    formatTokensPerSecond(message.metrics),
                  ].filter(Boolean).join(" · ")}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {isUser && canEdit && !isEditing && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  className="h-7 px-2 text-xs text-user-message-foreground/80 hover:text-user-message-foreground hover:bg-white/10"
                >
                  Editar
                </Button>
              )}
              {!isUser && canRegenerate && onRegenerate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onRegenerate}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Regenerar
                </Button>
              )}
              {canCopy && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleCopy}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  aria-label={copied ? "Respuesta copiada" : "Copiar respuesta"}
                  title={copied ? "Copiado" : "Copiar respuesta"}
                >
                  {copied ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                  {copied ? "Copiado" : "Copiar"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {isUser && (
        <div className="flex-shrink-0 w-9 h-9 rounded-full bg-gradient-user flex items-center justify-center shadow-glow">
          <User className="w-5 h-5 text-user-message-foreground" />
        </div>
      )}
    </div>
  );
}