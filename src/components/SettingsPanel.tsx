import { useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Zap, Sun, Moon, Settings, Trash2, Globe, Download, Upload, FileText, RotateCcw } from "lucide-react";
import { useTheme } from "next-themes";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { GenerationOptions } from "@/lib/chatHistory";

interface SettingsPanelProps {
  streamingMode: boolean;
  onStreamingModeChange: (enabled: boolean) => void;
  onClearHistory?: () => void;
  onResetOllamaUrl?: () => void;
  onExportJson?: () => void;
  onExportMarkdown?: () => void;
  onImportJson?: (file: File) => void;
  canExportMarkdown?: boolean;
  globalSystemPrompt: string;
  onGlobalSystemPromptChange: (value: string) => void;
  globalGenerationOptions: GenerationOptions;
  onGlobalGenerationOptionsChange: (options: GenerationOptions) => void;
  sessionSystemPrompt: string;
  onSessionSystemPromptChange: (value: string) => void;
  sessionGenerationOptions: GenerationOptions;
  onSessionGenerationOptionsChange: (options: GenerationOptions) => void;
  onClearSessionOverrides?: () => void;
  hasSessionOverrides?: boolean;
}

type NumericOptionKey = "temperature" | "topP" | "topK" | "numCtx" | "seed" | "repeatPenalty";

const OPTION_FIELDS: Array<{
  key: NumericOptionKey;
  label: string;
  placeholder: string;
  min?: string;
  max?: string;
  step?: string;
}> = [
  { key: "temperature", label: "Temperatura", placeholder: "0.8", min: "0", step: "0.1" },
  { key: "topP", label: "Top P", placeholder: "0.9", min: "0", max: "1", step: "0.05" },
  { key: "topK", label: "Top K", placeholder: "40", min: "0", step: "1" },
  { key: "numCtx", label: "Contexto (num_ctx)", placeholder: "4096", min: "1", step: "1" },
  { key: "seed", label: "Semilla", placeholder: "42", step: "1" },
  { key: "repeatPenalty", label: "Penalización de repetición", placeholder: "1.1", min: "0", step: "0.1" },
];

function parseNumberInput(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function GenerationOptionsGrid({
  options,
  onChange,
  idPrefix,
}: {
  options: GenerationOptions;
  onChange: (next: GenerationOptions) => void;
  idPrefix: string;
}) {
  const setOption = (key: NumericOptionKey, raw: string) => {
    const parsed = parseNumberInput(raw);
    const next: GenerationOptions = { ...options };
    if (parsed === undefined) {
      delete next[key];
    } else {
      next[key] = parsed;
    }
    onChange(next);
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      {OPTION_FIELDS.map((field) => (
        <div key={field.key} className="space-y-1">
          <Label htmlFor={`${idPrefix}-${field.key}`} className="text-xs text-muted-foreground">
            {field.label}
          </Label>
          <Input
            id={`${idPrefix}-${field.key}`}
            type="number"
            inputMode="decimal"
            min={field.min}
            max={field.max}
            step={field.step}
            value={options[field.key] ?? ""}
            onChange={(e) => setOption(field.key, e.target.value)}
            placeholder={field.placeholder}
            className="h-8 text-xs"
          />
        </div>
      ))}
    </div>
  );
}

export function SettingsPanel({
  streamingMode,
  onStreamingModeChange,
  onClearHistory,
  onResetOllamaUrl,
  onExportJson,
  onExportMarkdown,
  onImportJson,
  canExportMarkdown = false,
  globalSystemPrompt,
  onGlobalSystemPromptChange,
  globalGenerationOptions,
  onGlobalGenerationOptionsChange,
  sessionSystemPrompt,
  onSessionSystemPromptChange,
  sessionGenerationOptions,
  onSessionGenerationOptionsChange,
  onClearSessionOverrides,
  hasSessionOverrides = false,
}: SettingsPanelProps) {
  const { theme, setTheme } = useTheme();
  const [showClearDialog, setShowClearDialog] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleClearHistory = () => {
    onClearHistory?.();
    setShowClearDialog(false);
  };

  return (
    <>
      <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="border-border/50 hover:bg-transparent hover:border-primary hover:text-primary transition-colors"
          aria-label="Abrir configuración"
          title="Configuración"
        >
          <Settings className="w-4 h-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[440px] max-h-[80vh] overflow-y-auto bg-card/95 backdrop-blur-sm border-border/50" align="end">
        <div className="space-y-6">
          <div className="space-y-2">
            <h4 className="font-medium text-foreground">Configuración</h4>
            <p className="text-sm text-muted-foreground">
              Ajusta la experiencia de chat. Hay configuración <span className="font-medium text-foreground">global</span> y <span className="font-medium text-foreground">local</span> por chat.
            </p>
          </div>

          <div className="space-y-4">
            {/* Interruptor de tema */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                {theme === "dark" ? (
                  <Moon className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <Sun className="w-4 h-4 text-muted-foreground" />
                )}
                <Label htmlFor="theme-toggle" className="text-sm">
                  Modo oscuro
                </Label>
              </div>
              <Switch
                id="theme-toggle"
                checked={theme === "dark"}
                onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
              />
            </div>

            {/* Interruptor de modo streaming */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Zap className="w-4 h-4 text-muted-foreground" />
                <div className="space-y-0.5">
                  <Label htmlFor="streaming-toggle" className="text-sm">
                    Modo streaming
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Muestra la respuesta en tiempo real
                  </p>
                </div>
              </div>
              <Switch
                id="streaming-toggle"
                checked={streamingMode}
                onCheckedChange={onStreamingModeChange}
              />
            </div>

            <div className="pt-4 border-t border-border/50 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h5 className="text-sm font-medium text-foreground">Configuración global</h5>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/50">Todos los chats</span>
                </div>
                <p className="text-xs text-muted-foreground">Se usa como base en todos los chats (si el chat no tiene su propia configuración).</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="global-system-prompt" className="text-xs text-muted-foreground">Prompt del sistema (global)</Label>
                <Textarea
                  id="global-system-prompt"
                  value={globalSystemPrompt}
                  onChange={(e) => onGlobalSystemPromptChange(e.target.value)}
                  placeholder="Ej.: Eres un asistente útil. Responde de forma clara y concisa."
                  className="min-h-[84px] text-xs"
                />
              </div>

              <details className="rounded-md border border-border/50 bg-muted/10 p-2">
                <summary className="cursor-pointer text-xs font-medium text-foreground">Parámetros de generación (global)</summary>
                <div className="mt-3 space-y-2">
                  <GenerationOptionsGrid
                    options={globalGenerationOptions}
                    onChange={onGlobalGenerationOptionsChange}
                    idPrefix="global"
                  />
                  <p className="text-[11px] text-muted-foreground">Deja un campo vacío para usar el valor por defecto del modelo/servidor.</p>
                </div>
              </details>
            </div>

            <div className="pt-4 border-t border-border/50 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h5 className="text-sm font-medium text-foreground">Configuración local (este chat)</h5>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">Prioridad alta</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Solo afecta al chat actual. Si lo completas, reemplaza la configuración global.</p>
                </div>
                {onClearSessionOverrides && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={onClearSessionOverrides}
                    disabled={!hasSessionOverrides}
                    title="Limpiar configuración local del chat"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Limpiar
                  </Button>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="session-system-prompt" className="text-xs text-muted-foreground">Prompt del sistema (solo este chat)</Label>
                <Textarea
                  id="session-system-prompt"
                  value={sessionSystemPrompt}
                  onChange={(e) => onSessionSystemPromptChange(e.target.value)}
                  placeholder="Opcional: instrucciones específicas para este chat..."
                  className="min-h-[72px] text-xs"
                />
              </div>

              <details className="rounded-md border border-border/50 bg-muted/10 p-2">
                <summary className="cursor-pointer text-xs font-medium text-foreground">Parámetros de generación (solo este chat)</summary>
                <div className="mt-3 space-y-2">
                  <GenerationOptionsGrid
                    options={sessionGenerationOptions}
                    onChange={onSessionGenerationOptionsChange}
                    idPrefix="session"
                  />
                  <p className="text-[11px] text-muted-foreground">Estos valores tienen prioridad sobre los globales cuando están definidos.</p>
                </div>
              </details>
            </div>

            {/* Botones de acción */}
            {(onResetOllamaUrl || onClearHistory || onExportJson || onImportJson || onExportMarkdown) && (
              <div className="pt-4 border-t border-border/50 space-y-2">
                {onExportJson && (
                  <Button variant="outline" className="w-full justify-start" onClick={onExportJson}>
                    <Download className="w-4 h-4 mr-2" />
                    Exportar chats (JSON)
                  </Button>
                )}

                {onImportJson && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onImportJson(file);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      variant="outline"
                      className="w-full justify-start"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Importar chats (JSON)
                    </Button>
                  </>
                )}

                {onExportMarkdown && (
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    onClick={onExportMarkdown}
                    disabled={!canExportMarkdown}
                  >
                    <FileText className="w-4 h-4 mr-2" />
                    Exportar chat actual (Markdown)
                  </Button>
                )}

                {onResetOllamaUrl && (
                    <Button
                    variant="outline"
                    className="w-full justify-start"
                    onClick={onResetOllamaUrl}
                    >
                    <Globe className="w-4 h-4 mr-2" />
                    Usar URL por defecto del servidor
                    </Button>
                )}

                {onClearHistory && (
                  <Button
                    variant="destructive"
                    className="w-full justify-start"
                    onClick={() => setShowClearDialog(true)}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    Borrar todo el historial de chats
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>

    {/* Diálogo de confirmación para borrar historial */}
    <AlertDialog open={showClearDialog} onOpenChange={setShowClearDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Borrar todo el historial de chats</AlertDialogTitle>
          <AlertDialogDescription>
            ¿Seguro que quieres eliminar todas las sesiones de chat? Esta acción
            no se puede deshacer y todo tu historial de chat se eliminará permanentemente
            del almacenamiento local.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleClearHistory}
            className="bg-destructive hover:bg-destructive/90"
          >
            Borrar todo
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
