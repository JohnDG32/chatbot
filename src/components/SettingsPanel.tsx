import { useRef, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Zap, Sun, Moon, Settings, Trash2, Globe, Download, Upload, FileText, RotateCcw, Save, Trash } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ConfigPreset, GenerationOptions } from "@/lib/chatHistory";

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
  configPresets: ConfigPreset[];
  onApplyPresetToGlobal: (preset: ConfigPreset) => void;
  onApplyPresetToChat: (preset: ConfigPreset) => void;
  onSaveCurrentGlobalAsPreset: (name: string) => void;
  onSaveCurrentChatAsPreset: (name: string) => void;
  onDeletePreset: (presetId: string) => void;
  onResetRecommendedPrompt?: () => void;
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
  configPresets,
  onApplyPresetToGlobal,
  onApplyPresetToChat,
  onSaveCurrentGlobalAsPreset,
  onSaveCurrentChatAsPreset,
  onDeletePreset,
  onResetRecommendedPrompt,
}: SettingsPanelProps) {
  const { theme, setTheme } = useTheme();
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedPreset = configPresets.find((p) => p.id === selectedPresetId) || null;

  const promptPresetName = (suggestion: string) => {
    const name = window.prompt("Nombre del preset:", suggestion);
    if (!name) return null;
    const trimmed = name.trim();
    return trimmed || null;
  };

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
      <PopoverContent className="w-[460px] max-h-[80vh] overflow-y-auto bg-card/95 backdrop-blur-sm border-border/50" align="end">
        <div className="space-y-6">
          <div className="space-y-2">
            <h4 className="font-medium text-foreground">Configuración</h4>
            <p className="text-sm text-muted-foreground">
              Ajusta la experiencia de chat. Hay configuración <span className="font-medium text-foreground">global</span> y <span className="font-medium text-foreground">local</span> por chat.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                {theme === "dark" ? (
                  <Moon className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <Sun className="w-4 h-4 text-muted-foreground" />
                )}
                <Label htmlFor="theme-toggle" className="text-sm">Modo oscuro</Label>
              </div>
              <Switch
                id="theme-toggle"
                checked={theme === "dark"}
                onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Zap className="w-4 h-4 text-muted-foreground" />
                <div className="space-y-0.5">
                  <Label htmlFor="streaming-toggle" className="text-sm">Modo streaming</Label>
                  <p className="text-xs text-muted-foreground">Muestra la respuesta en tiempo real</p>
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
                <h5 className="text-sm font-medium text-foreground">Presets de configuración</h5>
                <p className="text-xs text-muted-foreground">Guarda y aplica combinaciones de prompt + parámetros (global o local).</p>
              </div>
              <div className="flex gap-2">
                <Select value={selectedPresetId} onValueChange={setSelectedPresetId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecciona un preset..." />
                  </SelectTrigger>
                  <SelectContent>
                    {configPresets.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {preset.name}{preset.builtIn ? " (base)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-2"
                  disabled={!selectedPreset || selectedPreset.builtIn}
                  onClick={() => selectedPreset && onDeletePreset(selectedPreset.id)}
                  title="Eliminar preset personalizado"
                >
                  <Trash className="w-3.5 h-3.5" />
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" size="sm" className="text-xs" disabled={!selectedPreset} onClick={() => selectedPreset && onApplyPresetToGlobal(selectedPreset)}>
                  Aplicar a global
                </Button>
                <Button type="button" variant="outline" size="sm" className="text-xs" disabled={!selectedPreset} onClick={() => selectedPreset && onApplyPresetToChat(selectedPreset)}>
                  Aplicar a este chat
                </Button>
                <Button type="button" variant="secondary" size="sm" className="text-xs" onClick={() => { const name = promptPresetName("Mi preset global"); if (name) onSaveCurrentGlobalAsPreset(name); }}>
                  <Save className="w-3.5 h-3.5 mr-1" /> Guardar global
                </Button>
                <Button type="button" variant="secondary" size="sm" className="text-xs" onClick={() => { const name = promptPresetName("Mi preset del chat"); if (name) onSaveCurrentChatAsPreset(name); }}>
                  <Save className="w-3.5 h-3.5 mr-1" /> Guardar chat
                </Button>
              </div>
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
                <div className="flex items-center justify-between">
                  <Label htmlFor="global-system-prompt" className="text-xs text-muted-foreground">Prompt del sistema (global)</Label>
                  {onResetRecommendedPrompt && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={onResetRecommendedPrompt}
                      title="Restablecer el prompt recomendado (español, menos alucinaciones)"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1" />
                      Restablecer prompt recomendado
                    </Button>
                  )}
                </div>
                <Textarea
                  id="global-system-prompt"
                  value={globalSystemPrompt}
                  onChange={(e) => onGlobalSystemPromptChange(e.target.value)}
                  placeholder="Ej.: Eres un asistente útil. Responde de forma clara y concisa."
                  className="min-h-[84px] text-xs"
                />
                <p className="text-[11px] text-muted-foreground">Por defecto: responde en español, no inventa datos cuando falta contexto. Edita o vacía el prompt para cambiarlo.</p>
              </div>

              <details className="rounded-md border border-border/50 bg-muted/10 p-2">
                <summary className="cursor-pointer text-xs font-medium text-foreground">Parámetros de generación (global)</summary>
                <div className="mt-3 space-y-2">
                  <GenerationOptionsGrid
                    options={globalGenerationOptions}
                    onChange={onGlobalGenerationOptionsChange}
                    idPrefix="global"
                  />
                  <p className="text-[11px] text-muted-foreground">Valores por defecto: temperatura 0.3, Top P 0.9, penalización de repetición 1.1. Los campos sin definir usan estos valores.</p>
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
                    <Button variant="outline" className="w-full justify-start" onClick={() => fileInputRef.current?.click()}>
                      <Upload className="w-4 h-4 mr-2" />
                      Importar chats (JSON)
                    </Button>
                  </>
                )}

                {onExportMarkdown && (
                  <Button variant="outline" className="w-full justify-start" onClick={onExportMarkdown} disabled={!canExportMarkdown}>
                    <FileText className="w-4 h-4 mr-2" />
                    Exportar chat actual (Markdown)
                  </Button>
                )}

                {onResetOllamaUrl && (
                  <Button variant="outline" className="w-full justify-start" onClick={onResetOllamaUrl}>
                    <Globe className="w-4 h-4 mr-2" />
                    Usar URL por defecto del servidor
                  </Button>
                )}

                {onClearHistory && (
                  <Button variant="destructive" className="w-full justify-start" onClick={() => setShowClearDialog(true)}>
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
          <AlertDialogAction onClick={handleClearHistory} className="bg-destructive hover:bg-destructive/90">
            Borrar todo
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
