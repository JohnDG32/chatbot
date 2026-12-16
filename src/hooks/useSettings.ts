import { useEffect, useState } from "react";
import type { ConfigPreset, GenerationOptions } from "@/lib/chatHistory";
import { DEFAULT_GENERATION_OPTIONS, DEFAULT_SYSTEM_PROMPT } from "@/lib/defaults";

function readBooleanSetting(key: string, defaultValue: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) return defaultValue;
    const parsed = JSON.parse(saved);
    return typeof parsed === "boolean" ? parsed : defaultValue;
  } catch {
    return defaultValue;
  }
}

function readStringSetting(key: string, defaultValue = ""): string {
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) return defaultValue;
    const parsed = JSON.parse(saved);
    return typeof parsed === "string" ? parsed : defaultValue;
  } catch {
    try {
      const raw = localStorage.getItem(key);
      return raw ?? defaultValue;
    } catch {
      return defaultValue;
    }
  }
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function sanitizeGenerationOptions(input: unknown): GenerationOptions {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const r = input as Record<string, unknown>;
  const options: GenerationOptions = {};

  const temperature = asFiniteNumber(r.temperature);
  const topP = asFiniteNumber(r.topP ?? r.top_p);
  const topK = asFiniteNumber(r.topK ?? r.top_k);
  const numCtx = asFiniteNumber(r.numCtx ?? r.num_ctx);
  const seed = asFiniteNumber(r.seed);
  const repeatPenalty = asFiniteNumber(r.repeatPenalty ?? r.repeat_penalty);

  if (temperature !== undefined) options.temperature = temperature;
  if (topP !== undefined) options.topP = topP;
  if (topK !== undefined) options.topK = Math.trunc(topK);
  if (numCtx !== undefined) options.numCtx = Math.trunc(numCtx);
  if (seed !== undefined) options.seed = Math.trunc(seed);
  if (repeatPenalty !== undefined) options.repeatPenalty = repeatPenalty;

  return options;
}

function readGenerationOptionsSetting(key: string): GenerationOptions {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return {};
    return sanitizeGenerationOptions(JSON.parse(saved));
  } catch {
    return {};
  }
}

const BUILT_IN_PRESETS: ConfigPreset[] = [
  {
    id: "builtin-preciso",
    name: "Preciso",
    systemPrompt: "Eres un asistente preciso y directo. Responde con exactitud, evita suposiciones y sé breve cuando sea posible.",
    generationOptions: { temperature: 0.2, topP: 0.9, repeatPenalty: 1.1 },
    builtIn: true,
  },
  {
    id: "builtin-creativo",
    name: "Creativo",
    systemPrompt: "Eres un asistente creativo. Propón ideas originales, variadas y con buen tono, manteniendo utilidad práctica.",
    generationOptions: { temperature: 0.9, topP: 0.95, repeatPenalty: 1.05 },
    builtIn: true,
  },
  {
    id: "builtin-codigo",
    name: "Código",
    systemPrompt: "Eres un asistente de programación. Prioriza soluciones correctas, código claro y explicaciones concretas. Cuando haya cambios, menciona archivos y pasos.",
    generationOptions: { temperature: 0.2, topP: 0.9, repeatPenalty: 1.15 },
    builtIn: true,
  },
  {
    id: "builtin-espanol-preciso",
    name: "Español preciso",
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    generationOptions: { ...DEFAULT_GENERATION_OPTIONS },
    builtIn: true,
  },
];

function sanitizePreset(input: unknown): ConfigPreset | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const r = input as Record<string, unknown>;
  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (!name) return null;
  const idRaw = typeof r.id === "string" && r.id.trim() ? r.id.trim() : `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const systemPrompt = typeof r.systemPrompt === "string" ? r.systemPrompt : "";
  const generationOptions = sanitizeGenerationOptions(r.generationOptions);
  const builtIn = r.builtIn === true;
  return { id: idRaw, name, systemPrompt, generationOptions, ...(builtIn ? { builtIn: true } : {}) };
}

function readPresetsSetting(key: string): ConfigPreset[] {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return [...BUILT_IN_PRESETS];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [...BUILT_IN_PRESETS];
    const custom = parsed.map(sanitizePreset).filter((p): p is ConfigPreset => p !== null && !p.builtIn);
    // Keep built-ins first, then custom (dedupe by id)
    const byId = new Map<string, ConfigPreset>();
    for (const p of [...BUILT_IN_PRESETS, ...custom]) {
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
    return Array.from(byId.values());
  } catch {
    return [...BUILT_IN_PRESETS];
  }
}

export function useSettings() {
  const [thinkingMode, setThinkingMode] = useState(() =>
    readBooleanSetting("thinkingMode", false)
  );
  const [streamingMode, setStreamingMode] = useState(() =>
    readBooleanSetting("streamingMode", true)
  );
  const [globalSystemPrompt, setGlobalSystemPrompt] = useState(() =>
    readStringSetting("globalSystemPrompt", DEFAULT_SYSTEM_PROMPT)
  );
  const [globalGenerationOptions, setGlobalGenerationOptions] = useState<GenerationOptions>(() => {
    const saved = readGenerationOptionsSetting("globalGenerationOptions");
    return Object.keys(saved).length > 0 ? saved : { ...DEFAULT_GENERATION_OPTIONS };
  });
  const [configPresets, setConfigPresets] = useState<ConfigPreset[]>(() =>
    readPresetsSetting("configPresets")
  );

  useEffect(() => {
    localStorage.setItem("thinkingMode", JSON.stringify(thinkingMode));
  }, [thinkingMode]);

  useEffect(() => {
    localStorage.setItem("streamingMode", JSON.stringify(streamingMode));
  }, [streamingMode]);

  useEffect(() => {
    localStorage.setItem("globalSystemPrompt", JSON.stringify(globalSystemPrompt));
  }, [globalSystemPrompt]);

  useEffect(() => {
    localStorage.setItem("globalGenerationOptions", JSON.stringify(globalGenerationOptions));
  }, [globalGenerationOptions]);

  useEffect(() => {
    // Persist only custom presets (built-ins are always injected)
    const custom = configPresets.filter((p) => !p.builtIn);
    localStorage.setItem("configPresets", JSON.stringify(custom));
  }, [configPresets]);

  return {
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
  };
}
