import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Send, Square, Copy, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ModelOption { name: string; size: number }
interface ComparePanelProps {
  ollamaUrl: string;
  models: ModelOption[];
  modelA: string;
  modelB: string;
  onModelAChange: (v: string) => void;
  onModelBChange: (v: string) => void;
  systemPrompt?: string;
  options?: Record<string, number>;
  onClose: () => void;
}

type SlotState = { content: string; error?: string; loading: boolean; done: boolean };

async function readErrorMessage(response: Response): Promise<string> {
  const fallback = `HTTP error! status: ${response.status}`;
  try {
    const ct = response.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const data = await response.json();
      if (typeof data?.error === "string") return data.error;
    } else {
      const t = (await response.text()).trim();
      if (t) return t.slice(0, 300);
    }
  } catch {
    // ignore parse errors
  }
  return fallback;
}

function extractChunk(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const d = data as Record<string, unknown>;
  const msg = d.message && typeof d.message === "object" ? (d.message as Record<string, unknown>) : null;
  if (msg && typeof msg.content === "string") return msg.content;
  if (typeof d.response === "string") return d.response;
  return "";
}

export function ComparePanel({ ollamaUrl, models, modelA, modelB, onModelAChange, onModelBChange, systemPrompt, options, onClose }: ComparePanelProps) {
  const [prompt, setPrompt] = useState("");
  const [left, setLeft] = useState<SlotState>({ content: "", loading: false, done: false });
  const [right, setRight] = useState<SlotState>({ content: "", loading: false, done: false });
  const [copiedSide, setCopiedSide] = useState<"left" | "right" | null>(null);
  const abortA = useRef<AbortController | null>(null);
  const abortB = useRef<AbortController | null>(null);
  const running = left.loading || right.loading;

  useEffect(() => () => { abortA.current?.abort(); abortB.current?.abort(); }, []);

  const runOne = async (
    model: string,
    setState: React.Dispatch<React.SetStateAction<SlotState>>,
    ref: React.MutableRefObject<AbortController | null>
  ) => {
    const controller = new AbortController();
    ref.current = controller;
    setState({ content: "", loading: true, done: false });
    try {
      const messages = [
        ...(systemPrompt?.trim() ? [{ role: "system", content: systemPrompt.trim() }] : []),
        { role: "user", content: prompt.trim() },
      ];
      const res = await fetch(`${ollamaUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: true, ...(options && Object.keys(options).length ? { options } : {}) }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(await readErrorMessage(res));
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");
      let buffer = "";
      let full = "";
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);
            if (typeof data?.error === "string" && data.error) throw new Error(data.error);
            const chunk = extractChunk(data);
            if (chunk) {
              full += chunk;
              setState((s) => ({ ...s, content: full }));
            }
          } catch (e) {
            if (e instanceof Error && e.message && !line.includes('"message"') && !line.includes('"response"')) {
              // rethrow real errors, ignore parse noise
              if (e.message !== "Unexpected end of JSON input") throw e;
            }
          }
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        try {
          const data = JSON.parse(buffer);
          const chunk = extractChunk(data);
          if (chunk) {
            full += chunk;
            setState((s) => ({ ...s, content: full }));
          }
        } catch {
          // ignore trailing partial JSON
        }
      }
      setState((s) => ({ ...s, loading: false, done: true }));
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === "AbortError") setState((s) => ({ ...s, loading: false, done: true, error: s.content ? "Detenido." : undefined }));
      else setState((s) => ({ ...s, loading: false, done: true, error: e instanceof Error ? e.message : "Error" }));
    } finally {
      if (ref.current === controller) ref.current = null;
    }
  };

  const handleSend = async () => {
    if (!prompt.trim() || !modelA || !modelB || running) return;
    void runOne(modelA, setLeft, abortA);
    void runOne(modelB, setRight, abortB);
  };

  const handleStop = () => { abortA.current?.abort(); abortB.current?.abort(); };

  const copy = async (side: "left" | "right", text: string) => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
    }
    setCopiedSide(side); setTimeout(() => setCopiedSide(null), 1500);
  };

  const renderSlot = (title: string, model: string, setModel: (v: string) => void, state: SlotState, side: "left" | "right") => (
    <div className="flex-1 min-w-0 flex flex-col border border-border/50 rounded-lg bg-card/20 overflow-hidden">
      <div className="p-3 border-b border-border/50 flex items-center gap-2">
        <span className="text-xs text-muted-foreground font-medium w-6">{title}</span>
        <Select value={model} onValueChange={setModel} disabled={running}>
          <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Selecciona un modelo..." /></SelectTrigger>
          <SelectContent className="border-border/50">
            {models.map((m) => (
              <SelectItem key={m.name} value={m.name}>
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="truncate">{m.name}</span>
                  <span className="text-xs text-muted-foreground">{(m.size / (1024*1024*1024)).toFixed(1)}GB</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="ghost" size="sm" className="ml-auto h-7 px-2" onClick={() => copy(side, state.content)} disabled={!state.content}>
          {copiedSide === side ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
          {copiedSide === side ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <div className="flex-1 overflow-auto p-4 min-h-[260px]">
        {state.error && <div className="mb-3 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded px-2 py-1.5">{state.error}</div>}
        {state.content ? (
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{state.content}</ReactMarkdown>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{state.loading ? "Generando..." : "La respuesta aparecerá aquí."}</p>
        )}
      </div>
      <div className="px-3 py-2 border-t border-border/50 text-[11px] text-muted-foreground">
        {state.loading ? "Transmitiendo..." : state.done ? "Listo" : "En espera"}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-border/50 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Comparar modelos</h2>
          <p className="text-xs text-muted-foreground">Envía el mismo prompt a dos modelos lado a lado.</p>
        </div>
        <Button variant="outline" size="sm" onClick={onClose} disabled={running}>Volver al chat</Button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto p-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-full">
          {renderSlot("A", modelA, onModelAChange, left, "left")}
          {renderSlot("B", modelB, onModelBChange, right, "right")}
        </div>
      </div>
      <div className="p-4 border-t border-border/50 bg-card/30">
        <div className="max-w-5xl mx-auto space-y-2">
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); } }}
            placeholder="Escribe un prompt para comparar..."
            className="min-h-[72px] max-h-[140px] resize-none rounded-xl bg-input/50 border-border/50"
            disabled={running}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Usa la configuración global o la configuración local del chat actual (si existe).</p>
            {running ? (
              <Button type="button" variant="destructive" onClick={handleStop}><Square className="w-4 h-4 mr-2" />Detener</Button>
            ) : (
              <Button type="button" onClick={() => void handleSend()} disabled={!prompt.trim() || !modelA || !modelB}>
                <Send className="w-4 h-4 mr-2" />Comparar
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
